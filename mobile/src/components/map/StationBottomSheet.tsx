import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { getHourlyWeather } from '../../api/dustEndpoints';
import { getAirQualityMeta, getPm10Label, getPm10Tone } from '../../features/airQuality/airQualityGrade';
import { buildDashboardWeatherHourlyItems } from '../../features/dashboard/dashboardData';
import { forecastHour, wetNow, wetNowText } from '../../features/dashboard/forecastHour';
import { humidityStatus, rainStatus, windStatus } from '../../features/dashboard/homeMetricPresenter';
import type { MapForecastWeather } from '../../features/regionMap/mapForecast';
import { regionAt } from '../../features/regionMap/regionMap';
import { sggRegions } from '../../features/regionMap/sggRegions';
import { weatherStateFromStation } from '../../features/weather/weatherData';
import { TAB_BAR_CORNER } from '../../navigation/tabBarAutoHide';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';
import type { StationDustItem } from '../../types/dust';
import type { WeatherHourlyItem } from '../../types/weather';
import { toCompactDate, toIsoDate } from '../../utils/date';
import { toNumber } from '../../utils/format';
import { FORECAST_STRIP_HEIGHT, HomeForecastHourStrip } from '../home/HomeForecastHourStrip';
import { DoodleIcon, type DoodleIconName } from '../shared/DoodleIcon';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';
import { MAP_SHEET_HEIGHT } from './regionMapPage';

const DETAIL_HEIGHT = 80;

const hourOf = (time?: string) => (time && time.length >= 13 ? Number(time.slice(11, 13)) : undefined);

type RegionForecast = { failed?: boolean; items: WeatherHourlyItem[]; station: StationDustItem };

// 전국 지도에서 구를 누르면 올라오는 창: 지금 날씨·미세먼지와 시간별 예보. 비·눈이 오면 언제 그치는지 한 줄.
// 위로 올리면(또는 손잡이를 누르면) 습도·바람 등이 더 나오고, 아래로 내리면 닫힘.
export function StationBottomSheet({ closing, isFavorite, onClose, onHeightChange, onToggleFavorite, picked, station }: {
  // 지도의 바다를 눌러 닫는 중: 내려간 뒤 onClose
  closing: boolean;
  isFavorite: boolean;
  onClose: () => void;
  // 창이 차지한 높이(내려가기 시작하면 0). 지도의 범례가 따라 움직임
  onHeightChange: (height: number) => void;
  onToggleFavorite: (station: StationDustItem) => void;
  // 지도에서 미래 시각을 보고 있으면 그 시각의 예보. 기온·날씨만 바꾸고 나머지는 현재 값이라고 적음
  picked: (MapForecastWeather & { time: string }) | null;
  station: StationDustItem;
}) {
  const slideAnim = useState(() => new Animated.Value(80))[0];
  const opacityAnim = useState(() => new Animated.Value(0))[0];
  const [expanded, setExpanded] = useState(false);
  const [forecast, setForecast] = useState<RegionForecast | null>(null);
  // 예보 줄에서 지금 보이는 날. 기온 선 높이를 그날 최저~최고에 맞춤.
  const [visible, setVisible] = useState<{ date: string; station: StationDustItem } | null>(null);
  const settle = () => Animated.spring(slideAnim, { damping: 18, stiffness: 180, toValue: 0, useNativeDriver: true }).start();
  const expand = () => {
    setExpanded(true);
    slideAnim.setValue(DETAIL_HEIGHT);
    settle();
  };
  const heightRef = useRef(0);
  const slideOut = () => {
    onHeightChange(0);
    Animated.parallel([
      Animated.timing(slideAnim, { duration: 180, toValue: MAP_SHEET_HEIGHT + DETAIL_HEIGHT, useNativeDriver: true }),
      Animated.timing(opacityAnim, { duration: 180, toValue: 0, useNativeDriver: true }),
      // 내려가는 중에 다른 구를 누르면(finished가 거짓) 닫지 않음
    ]).start(({ finished }) => { if (finished) onClose(); });
  };
  const collapse = () => Animated.timing(slideAnim, { duration: 160, toValue: DETAIL_HEIGHT, useNativeDriver: true }).start(() => {
    setExpanded(false);
    slideAnim.setValue(0);
  });
  const panResponder = useMemo(
    () => {
      // 옆으로 미는 손짓은 시간별 예보가 받게 위아래로 더 움직였을 때만 가로챕니다.
      const isVertical = (dx: number, dy: number) => Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx);
      return PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => isVertical(gesture.dx, gesture.dy),
        onMoveShouldSetPanResponderCapture: (_, gesture) => isVertical(gesture.dx, gesture.dy),
        onPanResponderMove: (_, gesture) => slideAnim.setValue(Math.max(0, gesture.dy)),
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy < -30 && !expanded) return expand();
          if (gesture.dy > 40 && gesture.dy < 140 && expanded) return collapse();
          if (gesture.dy > 60) return slideOut();
          settle();
        },
        onPanResponderTerminate: () => slideAnim.setValue(0),
      });
    },
    // 끄는 도중에 손짓 처리기가 바뀌지 않게 onClose는 뺍니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expanded, opacityAnim, slideAnim],
  );
  useEffect(() => {
    slideAnim.setValue(80);
    opacityAnim.setValue(0);
    Animated.parallel([
      Animated.spring(slideAnim, { damping: 18, stiffness: 180, toValue: 0, useNativeDriver: true }),
      Animated.timing(opacityAnim, { duration: 160, toValue: 1, useNativeDriver: true }),
    ]).start();
    // 내려가던 창이 다른 구로 다시 올라올 때
    if (heightRef.current) onHeightChange(heightRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opacityAnim, slideAnim, station.areaName, station.lat, station.lng]);

  useEffect(() => {
    if (closing) slideOut();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  // 누른 구의 시간별 예보. 다른 구를 누르면 앞 요청의 답은 버림.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (station.lat == null || station.lng == null) throw new Error('좌표 없음');
      const now = new Date();
      const data = await getHourlyWeather({ date: toCompactDate(now), forecastHours: 24, lat: station.lat, lng: station.lng });
      return buildDashboardWeatherHourlyItems(data, weatherStateFromStation(station), toIsoDate(now));
    };
    load()
      .then((items) => { if (!cancelled) setForecast({ failed: items.length === 0, items, station }); })
      .catch(() => { if (!cancelled) setForecast({ failed: true, items: [], station }); });
    return () => { cancelled = true; };
  }, [station]);

  const now = new Date();
  const today = toIsoDate(now);
  const loaded = forecast?.station === station ? forecast : null;
  const hours = (loaded?.items ?? []).map((item, index) => ({ ...forecastHour(item, index, today, now), index, isPast: false }));
  const temperature = toNumber(station.weatherTemperature);
  const humidity = toNumber(station.weatherHumidity);
  const windSpeed = toNumber(station.weatherWindSpeed);
  const rainMm = toNumber(station.weatherRainMm);
  const pm10 = toNumber(station.pm10);
  const pm25 = toNumber(station.pm25);
  const weatherHour = hourOf(station.weatherTime);
  const dustHour = hourOf(station.time);
  const wet = wetNow(station.weatherLabel, rainMm);
  // 측정소가 없는 구는 옆 구의 값을 빌려 오므로, 그때는 어디 값인지 적음
  const sourceArea = station.lat != null && station.lng != null ? regionAt(sggRegions(), station.lat, station.lng)?.name : undefined;
  const area = station.areaName ?? sourceArea ?? station.city ?? station.name ?? '측정소';
  const meta = [station.sido, picked ? `${picked.time} 예보` : weatherHour !== undefined && `${weatherHour}시 기준`, sourceArea && sourceArea !== area && `${sourceArea} 값`].filter(Boolean).join(' · ');
  const dust25 = getAirQualityMeta('pm25', pm25);
  // 비가 온다는데 잰 양이 아직 0이면 '비 없음'이라 하지 않음
  const rain = rainStatus(wet === 'rain' ? Math.max(rainMm ?? 0, 0.1) : rainMm);
  // 두 칸씩 두 줄
  const details: { icon: DoodleIconName; label: string; status: string; tone: string; value?: string }[][] = [
    [
      { icon: 'leaf-outline', label: '초미세먼지', status: dust25.label, tone: dust25.tone, value: pm25 === undefined ? undefined : `${Math.round(pm25)}㎍` },
      { icon: 'water-outline', label: '습도', ...humidityStatus(humidity), value: humidity === undefined ? undefined : `${Math.round(humidity)}%` },
    ],
    [
      { icon: 'wind', label: '바람', ...windStatus(windSpeed), value: windSpeed === undefined ? undefined : `${Math.round(windSpeed * 10) / 10}m/s` },
      { icon: 'umbrella-outline', label: wet === 'snow' ? '눈' : '비', ...rain, ...(wet === 'snow' && { status: '오는 중' }), value: rainMm === undefined ? undefined : `${rainMm}mm` },
    ],
  ];

  return (
    <Animated.View
      onLayout={(event) => {
        heightRef.current = event.nativeEvent.layout.height;
        onHeightChange(heightRef.current);
      }}
      style={[sheet.container, { opacity: opacityAnim, transform: [{ translateY: slideAnim }] }]} {...panResponder.panHandlers}>
      <Pressable
        accessibilityLabel={expanded ? '자세한 날씨 접기' : '자세한 날씨 펼치기'}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        hitSlop={{ left: 60, right: 60, top: 8 }}
        onPress={expanded ? collapse : expand}
        style={sheet.handleArea}
      >
        <View style={sheet.handle} />
      </Pressable>
      <View style={sheet.row}>
        <Text numberOfLines={1} style={sheet.title}>{area}</Text>
        <Text numberOfLines={1} style={sheet.meta}>{meta}</Text>
        <Pressable
          accessibilityLabel={isFavorite ? '즐겨찾기 삭제' : '즐겨찾기 추가'}
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => onToggleFavorite(station)}
          style={({ pressed }) => pressed && styles.pressedFeedback}
        >
          <DoodleIcon name={isFavorite ? 'star' : 'star-outline'} size={26} />
        </Pressable>
      </View>
      <View style={sheet.row}>
        <Text style={[sheet.temperature, { color: accentTone }]}>{picked ? `${Math.round(picked.temperature)}°` : temperature === undefined ? '-' : `${Math.round(temperature)}°`}</Text>
        {picked ? !!picked.label && <Text style={sheet.label}>{picked.label}</Text> : !wet && !!station.weatherLabel && <Text style={sheet.label}>{station.weatherLabel}</Text>}
        <View style={sheet.divider} />
        <Text style={sheet.label}>{picked ? '현재 미세먼지' : dustHour !== undefined && dustHour !== weatherHour ? `미세먼지(${dustHour}시)` : '미세먼지'}</Text>
        <View style={[sheet.dot, { backgroundColor: getPm10Tone(pm10) }]} />
        <Text style={[sheet.grade, { color: getPm10Tone(pm10) }]}>{getPm10Label(pm10)}</Text>
        {pm10 !== undefined && <Text style={sheet.label}>{Math.round(pm10)}</Text>}
      </View>
      {wet && (
        <View style={[sheet.row, sheet.wetRow]}>
          <WeatherIcon kind={weatherIconKind(wet === 'snow' ? '눈' : '비')} size={28} />
          <Text numberOfLines={1} style={[sheet.wetText, { color: accentTone }]}>{wetNowText(hours, now, station.weatherLabel, rainMm)}</Text>
        </View>
      )}
      <View style={sheet.forecast}>
        {hours.length > 0
          ? <HomeForecastHourStrip compact dayKey={visible?.station === station ? visible.date : today} items={hours} jump={{ date: today, nonce: 0 }} key={`${area}-${station.lat}`} onVisibleDateChange={(date) => setVisible({ date, station })} />
          : loaded ? <Text style={sheet.empty}>시간별 예보를 불러오지 못했어요</Text> : <ActivityIndicator color={accentTone} />}
      </View>
      {expanded && (
        <View style={sheet.details}>
          {picked && <Text style={sheet.nowNote}>현재 값</Text>}
          {details.map((line) => (
            <View key={line[0].label} style={sheet.detailLine}>
              {line.map(({ icon, label, status, tone, value }, column) => (
                <View accessible key={label} style={[sheet.detail, column === 0 && sheet.detailWide]}>
                  <DoodleIcon name={icon} noSpark size={24} />
                  <Text style={sheet.detailLabel}>{label}</Text>
                  <Text adjustsFontSizeToFit numberOfLines={1} style={sheet.detailValue}>
                    <Text style={[sheet.detailStatus, { color: tone }]}>{status}</Text>
                    {value && ` ${value}`}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
    </Animated.View>
  );
}

const sheet = StyleSheet.create({
  // 아래 여백은 탭 바에서 솟은 캘린더 버튼 자리
  container: { backgroundColor: '#FFFFFF', bottom: 0, elevation: 8, left: 0, paddingBottom: 26 + TAB_BAR_CORNER, position: 'absolute', right: 0, shadowColor: '#14284F', shadowOffset: { height: -3, width: 0 }, shadowOpacity: 0.13, shadowRadius: 10, zIndex: 5 },
  detail: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 6 },
  detailLabel: { color: textColors.muted, fontSize: 13, fontWeight: '500' },
  detailLine: { flexDirection: 'row', gap: 18 },
  detailStatus: { fontSize: 14, fontWeight: '700' },
  detailValue: { color: textColors.muted, flex: 1, fontSize: 12, fontWeight: '500', textAlign: 'right' },
  // 이름이 긴 초미세먼지 쪽을 넓게
  detailWide: { flex: 1.25 },
  details: { borderTopColor: '#ECECEF', borderTopWidth: 1, gap: 8, height: DETAIL_HEIGHT - 8, marginHorizontal: 18, marginTop: 8, paddingTop: 9 },
  divider: { backgroundColor: '#D3D8E0', height: 13, marginHorizontal: 4, width: 1 },
  dot: { borderRadius: 5, height: 9, width: 9 },
  empty: { color: textColors.muted, fontSize: 13, textAlign: 'center' },
  forecast: { height: FORECAST_STRIP_HEIGHT, justifyContent: 'center', marginTop: 4 },
  grade: { fontSize: 14, fontWeight: '700', marginLeft: -2 },
  handle: { backgroundColor: '#C9CFD9', borderRadius: 2, height: 4, width: 38 },
  handleArea: { alignItems: 'center', height: 18, paddingTop: 8 },
  label: { color: textColors.muted, fontSize: 14, fontWeight: '500' },
  meta: { color: textColors.muted, flex: 1, fontSize: 12, fontWeight: '500', marginTop: 4 },
  nowNote: { backgroundColor: '#FFFFFF', color: textColors.muted, fontSize: 11, left: 0, lineHeight: 14, paddingRight: 6, position: 'absolute', top: -8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 18 },
  temperature: { fontSize: 20, fontWeight: '700' },
  title: { color: textColors.primary, fontSize: 20, fontWeight: '700' },
  wetRow: { marginLeft: -4, marginTop: 2 },
  wetText: { flex: 1, fontSize: 16, fontWeight: '700' },
});

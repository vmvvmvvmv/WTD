import { Animated, Easing, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { DoodleIcon } from '../shared/DoodleIcon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { styles } from '../../styles/appStyles';
import type { HourlyDustItem, PastDustItem } from '../../types/dust';
import type { WeatherHourlyItem, WeatherState } from '../../types/weather';
import { toNumber } from '../../utils/format';
import { addDays, toIsoDate } from '../../utils/date';
import { weekdayLabels } from '../calendar/calendarUtils';
import { bestOutingWindowText, type findBestOutingWindow } from '../../features/dashboard/bestOutingWindow';
import { buildHomeMetricSlides, rainOutlookText } from '../../features/dashboard/homeMetricPresenter';
import { getWeatherVisualKind } from '../../utils/weather';
import { AppActionIcon } from '../shared/AppActionIcon';
import { WeatherIcon, weatherIconKind, type WeatherIconKind } from '../shared/WeatherIcon';
import { HomeForecastHourStrip } from './HomeForecastHourStrip';
import { HomeBannerSkeleton } from './HomeBannerSkeleton';
import { getHomeWeatherMotionKind, HomeBannerScene } from './HomeWeatherScene';
import { isDustHazy, SCENE_ACCENT, SceneInkContext, sceneInk, WEATHER_SCENE_COLORS, weatherScene } from '../../theme/weatherTheme';
import { HomeInfoGaugeSlide } from './HomeMetricGauge';
import { toduLine, toduMood, toduTapLines } from '../../features/todu/toduLine';
import { setToduSay } from '../../features/todu/toduSay';
import { pickProps, type ToduPropName } from '../../features/todu/toduProps';
import { COPY } from '../../constants/copy';
import { accentTone } from '../../theme/appTheme';
import type { ScrollViewInstance } from 'react-native';

// 시간별 예보에서 고른 시간의 값을 "지금"과 비교하는 문구입니다.
function comparedToNow(value: number | undefined, nowValue: number | undefined, unit: string, decimals: number) {
  if (value === undefined || nowValue === undefined) return '지금 값과 비교할 수 없어요';
  const difference = Number((value - nowValue).toFixed(decimals));
  if (difference === 0) return '지금과 같아요';
  return `지금보다 ${Math.abs(difference)}${unit} ${difference > 0 ? '높아요' : '낮아요'}`;
}

// 홈 맨 위 배너: 지표 슬라이드(미세먼지·기온 등), 시간별 예보 줄, 산책하기 좋은 시간.
// 예보 줄에서 시간을 고르면 기온·강수량 슬라이드와 배너 날씨 효과가 그 시간을 따라갑니다.
// 홈 위 날씨 표시를 누르면 아래 날짜별 예보에서 '오늘'을 펼친다(헤더와 배너가 따로 그려져서 신호로 잇는다).
const todayForecastListeners = new Set<() => void>();
export function openTodayForecast() {
  todayForecastListeners.forEach((listener) => listener());
}

export function HomeHeroBanner({
  bestOutingWindow,
  currentO3,
  currentPm10,
  currentPm25,
  whoDust = false,
  dataResolved = true,
  dustHourlyItems = [],
  loadFailed,
  loading,
  onAddForDate,
  pastItems,
  todayDateLabel,
  weather,
  weatherHourlyItems,
  weatherTodayPastItems = [],
  yesterdayWeather,
}: {
  bestOutingWindow: ReturnType<typeof findBestOutingWindow>;
  currentO3?: number;
  currentPm10?: number;
  currentPm25?: number;
  // 설정에서 WHO 미세먼지 기준을 골랐을 때(등급·먼지 효과·외출 시간 글자).
  whoDust?: boolean;
  // 첫 불러오기가 끝났는지. 끝나기 전 빈 값은 '불러오는 중'(게이지가 돌아감), 끝난 뒤 빈 값은 '자료 없음'.
  dataResolved?: boolean;
  dustHourlyItems?: HourlyDustItem[];
  loadFailed: boolean;
  loading: boolean;
  // 날씨 줄에서 펼친 날짜로 일정 입력 창 열기(캘린더 탭으로 이동).
  onAddForDate?: (date: string) => void;
  pastItems: PastDustItem[];
  todayDateLabel: string;
  weather?: WeatherState | null;
  weatherHourlyItems: WeatherHourlyItem[];
  weatherTodayPastItems?: WeatherHourlyItem[];
  yesterdayWeather?: WeatherState | null;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const infoCarouselRef = useRef<ScrollViewInstance>(null);
  const carouselIndexRef = useRef(1);
  const pauseCarouselUntil = useRef(0);
  const carouselResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeInfoSlide, setActiveInfoSlide] = useState(0);
  const reduceMotion = useReducedMotion();
  // 한 번이라도 화면에 들어온 게이지 슬라이드. 처음 들어올 때만 호가 차오릅니다.
  const [revealedSlides, setRevealedSlides] = useState<ReadonlySet<string>>(() => new Set());
  const [carouselIndex, setCarouselIndex] = useState(1);
  const [infoSlideWidth, setInfoSlideWidth] = useState(windowWidth);
  const infoGaugeSize = infoSlideWidth < 290 ? 106 : infoSlideWidth < 350 ? 114 : 120;
  const infoSlideHeight = Math.max(146, infoGaugeSize + 34);
  const now = new Date();
  // 오늘 이미 지난 시간(실측)을 앞에 붙여 '오늘' 칸에서 00시부터 볼 수 있게 합니다. 지금 시각부터는 원래 예보 목록을 씁니다.
  const pastToday = weatherTodayPastItems.filter((item) => (
    (item.date || item.measuredAt?.slice(0, 10)) === todayDateLabel
    && Number((item.hour || item.measuredAt?.slice(11, 13) || '99').slice(0, 2)) < now.getHours()
  ));
  const hourlyForecastItems = [...pastToday, ...weatherHourlyItems]
    .map((item, index) => {
      const itemDate = item.date || item.measuredAt?.slice(0, 10) || '';
      const itemTime = item.hour?.slice(0, 5) || item.measuredAt?.slice(11, 16) || '--:--';
      const isCurrent = itemDate === todayDateLabel && Number(itemTime.slice(0, 2)) === now.getHours();
      const rainProbability = toNumber(item.rain_probability);
      const visualKind = getWeatherVisualKind(item.label);
      return {
        date: itemDate,
        hour: itemTime,
        isCurrent,
        isPast: index < pastToday.length,
        // 비·눈이 예보됐거나 강수확률 60% 이상인 시간은 파란색으로 강조합니다.
        isRainy: visualKind === 'rain' || visualKind === 'snow' || (rainProbability ?? 0) >= 60 || (toNumber(item.rain_mm) ?? 0) > 0,
        key: `${itemDate || item.measuredAt || 'hour'}-${item.hour || index}`,
        label: item.label || '날씨 확인 중',
        rainMm: toNumber(item.rain_mm),
        rainProbability,
        temperature: toNumber(item.temperature),
        windSpeed: item.wind_speed,
        // 시간별 줄은 하루씩 보여서 날짜는 빼고 '3시'처럼 짧게 적는다.
        timeLabel: isCurrent ? '지금' : `${Number(itemTime.slice(0, 2))}시`,
      };
    });
  const bannerForecastItems = hourlyForecastItems;
  const [selectedForecastDate, setSelectedForecastDate] = useState<string | null>(null);
  const forecastDays = Array.from({ length: 4 }, (_, index) => {
    const day = addDays(new Date(`${todayDateLabel}T12:00:00`), index);
    const date = toIsoDate(day);
    const items = bannerForecastItems.filter((item) => item.date === date);
    const summary = items.reduce((best, item) => Math.abs(Number(item.hour.slice(0, 2)) - 12) < Math.abs(Number(best.hour.slice(0, 2)) - 12) ? item : best, items[0]);
    const temperatures = items.map((item) => item.temperature).filter((value): value is number => value !== undefined);
    // 그날 한 시간이라도 비·눈이 오면 무엇인지(대표 날씨가 맑음이어도 아이콘 절반으로 보여 주려고).
    const precipitation: WeatherIconKind | null = items.some((item) => getWeatherVisualKind(item.label) === 'snow')
      ? 'snow'
      : items.some((item) => item.isRainy) ? 'rain' : null;
    // 오늘만 '오늘', 나머지는 날짜로 적습니다(예: 31일(토)).
    return { date, items, label: index === 0 ? '오늘' : `${day.getDate()}일(${weekdayLabels[day.getDay()]})`, precipitation, summary, temperatures };
  });
  // 펼친 날짜 이름(예: 12일(토)). 펼친 날짜 아래 '+ 그날 일정 추가'에 쓴다.
  const selectedDayLabel = forecastDays.find((day) => day.date === selectedForecastDate)?.label;
  // 시간별 예보 줄에서 고른 시간. null이면 "지금"입니다. 고른 시간이 지나가 목록에서 빠지면 저절로 "지금"으로 돌아갑니다.
  const [selectedForecastKey, setSelectedForecastKey] = useState<string | null>(null);
  useEffect(() => {
    const open = () => {
      setSelectedForecastKey(null);
      setSelectedForecastDate(todayDateLabel);
    };
    todayForecastListeners.add(open);
    return () => { todayForecastListeners.delete(open); };
  }, [todayDateLabel]);
  const selectedForecastIndex = selectedForecastKey ? bannerForecastItems.findIndex((item) => item.key === selectedForecastKey) : -1;
  // 배너에서 고른 시간을 따라가는 값은 기온과 강수량뿐입니다. 습도·바람·미세먼지는 계속 "지금" 값입니다.
  // "지금" 칸이 맨 앞이 아닐 수 있습니다(직전 시각의 실측이 먼저 오는 경우). 그래서 위치가 아니라 isCurrent로 찾습니다.
  const nowForecastIndex = Math.max(0, bannerForecastItems.findIndex((item) => item.isCurrent));
  const peekForecast = selectedForecastIndex >= 0 && selectedForecastIndex !== nowForecastIndex ? bannerForecastItems[selectedForecastIndex] : undefined;
  // 강수량 칸 한 줄: 지금부터 24시간 안에 비·눈이 언제 오거나 그치는지.
  const rainOutlook = rainOutlookText(bannerForecastItems.filter((item) => !item.isPast), now, weather ?? undefined);
  const firstDayTemperatures = forecastDays[0]?.temperatures.join(',');
  const secondDayTemperatures = forecastDays[1]?.temperatures.join(',');
  const infoSlides = useMemo(() => buildHomeMetricSlides({
    currentO3,
    currentPm10,
    currentPm25,
    whoDust,
    gaugeSize: infoGaugeSize,
    pastItems,
    rainOutlook,
    todayDateLabel,
    todayDustItems: dustHourlyItems,
    todayTemperatures: forecastDays[0]?.temperatures,
    tomorrowTemperatures: forecastDays[1]?.temperatures,
    weather: peekForecast && weather
      ? { ...weather, label: peekForecast.label, rainMm: peekForecast.rainMm, temperature: peekForecast.temperature }
      : weather,
    yesterdayWeather,
  }).map((slide) => {
    if (slide.value === '-' || slide.value === '--') {
      if (loadFailed) return { ...slide, comparison: '연결되면 다시 보여 드려요', status: '연결 안 됨' };
      if (!dataResolved) return { ...slide, comparison: '최신 값을 받아오고 있어요', pending: true, status: COPY.loading };
      return { ...slide, comparison: '이 지역은 아직 값이 없어요', status: '자료 없음' };
    }
    if (!peekForecast) return slide;
    if (slide.label === '기온') return { ...slide, comparison: comparedToNow(peekForecast.temperature, weather?.temperature, '°', 0) };
    if (slide.label === '강수량') return { ...slide, comparison: comparedToNow(peekForecast.rainMm, weather?.rainMm, 'mm', 1) };
    return { ...slide, title: `${slide.title} · 지금` };
  // forecastDays는 그릴 때마다 새로 만들어서, 기온 목록은 값으로 비교한다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [currentO3, currentPm10, currentPm25, dataResolved, dustHourlyItems, infoGaugeSize, loadFailed, pastItems, peekForecast, rainOutlook, todayDateLabel, weather, whoDust, yesterdayWeather, firstDayTemperatures, secondDayTemperatures]);
  const infoSlideCount = infoSlides.length;
  const carouselSlides = [infoSlides[infoSlideCount - 1], ...infoSlides, infoSlides[0]];
  const visibleSlideLabels = [infoSlides[activeInfoSlide]?.label, carouselSlides[carouselIndex]?.label].filter((label): label is string => !!label);
  if (!loading && !visibleSlideLabels.every((label) => revealedSlides.has(label))) {
    setRevealedSlides(new Set([...revealedSlides, ...visibleSlideLabels]));
  }
  // 지역을 바꾸면(뼈대 로딩) 고른 시간과 "이미 본 슬라이드"를 처음 상태로 돌립니다.
  const bannerOpacity = useState(() => new Animated.Value(1))[0];
  const wasLoading = useRef(loading);
  useEffect(() => {
    if (loading) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 로딩 시작 때 고른 값을 비우면서 배너 투명도도 함께 맞춘다(애니메이션과 같은 때)
      setSelectedForecastKey(null);
      setSelectedForecastDate(null);
      setRevealedSlides(new Set());
      // 배너가 다시 나타날 때 한 프레임이라도 그대로 보이지 않게 미리 투명하게 둡니다.
      if (!reduceMotion) bannerOpacity.setValue(0);
    } else if (wasLoading.current) {
      // 뼈대에서 실제 화면으로 0.3초에 걸쳐 바뀝니다.
      if (reduceMotion) bannerOpacity.setValue(1);
      else Animated.timing(bannerOpacity, { duration: 300, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: true }).start();
    }
    wasLoading.current = loading;
  }, [bannerOpacity, loading, reduceMotion]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (infoSlideCount < 2 || Date.now() < pauseCarouselUntil.current) return;
      const next = Math.min(carouselIndexRef.current + 1, infoSlideCount + 1);
      carouselIndexRef.current = next;
      setCarouselIndex(next);
      setActiveInfoSlide((next - 1) % infoSlideCount);
      infoCarouselRef.current?.scrollTo({ animated: true, x: next * infoSlideWidth });
      if (next === infoSlideCount + 1) {
        if (carouselResetTimer.current) clearTimeout(carouselResetTimer.current);
        carouselResetTimer.current = setTimeout(() => {
          infoCarouselRef.current?.scrollTo({ animated: false, x: infoSlideWidth });
          carouselIndexRef.current = 1;
          setCarouselIndex(1);
          setActiveInfoSlide(0);
        }, 650);
      }
    }, 8000);
    return () => {
      clearInterval(timer);
      if (carouselResetTimer.current) clearTimeout(carouselResetTimer.current);
    };
  }, [infoSlideCount, infoSlideWidth]);
  useEffect(() => {
    infoCarouselRef.current?.scrollTo({ animated: false, x: carouselIndexRef.current * infoSlideWidth });
  }, [infoSlideWidth]);
  const nowHour = now.getHours();
  const bestOutingText = bestOutingWindow ? bestOutingWindowText(bestOutingWindow, whoDust) : null;
  const hasHourlyForecast = bannerForecastItems.length > 0;
  // 배너 배경과 날씨 효과도 고른 시간의 날씨를 따라갑니다.
  const bannerWeatherLabel = peekForecast ? peekForecast.label : weather?.label;
  const bannerWindSpeed = toNumber(peekForecast ? peekForecast.windSpeed : weather?.windSpeed);
  const weatherMotionKind = getHomeWeatherMotionKind(bannerWeatherLabel, bannerWindSpeed);
  const bannerHour = peekForecast ? Number(peekForecast.hour.slice(0, 2)) : nowHour;
  const weatherBackgroundKind = weatherScene(weatherIconKind(bannerWeatherLabel, bannerWindSpeed), bannerHour);
  // 배너 글자는 배너 그림을 따른다(예보를 엿보면 머리와 다른 장면일 수 있다).
  const bannerInk = sceneInk(weatherBackgroundKind);
  // 먼지 효과는 지금 측정값 기준이라 다른 시간을 골라 보면 끈다.
  const bannerHazy = !peekForecast && isDustHazy(currentPm10, currentPm25, whoDust);
  // 시간별 예보 줄: 칸을 누르면 그 시간을 고릅니다. 줄은 원래대로 맨 왼쪽부터 시작합니다.
  const shownForecastIndex = selectedForecastIndex >= 0 ? selectedForecastIndex : nowForecastIndex;
  const selectForecastIndex = (index: number) => {
    const item = bannerForecastItems[index];
    if (!item || index === shownForecastIndex) return;
    setSelectedForecastKey(index === nowForecastIndex ? null : item.key);
    Haptics.selectionAsync().catch(() => {});
  };

  // 토두는 탭 바 위를 돌아다님(AppContent의 ToduRoamer). 날씨를 아는 여기서 기분·한마디·파란 면 색만 정해 둠.
  const mood = toduMood(weatherBackgroundKind, weatherMotionKind);
  const toduSayLine = toduLine({ day: now.getDate(), hour: bannerHour, mood, rainOutlook });
  const toduLines = toduTapLines({ mood, now: weather?.temperature ?? undefined, rainOutlook, tomorrow: forecastDays[1]?.temperatures, yesterday: yesterdayWeather?.temperature ?? undefined }).join('|');
  const toduAccent = SCENE_ACCENT[weatherBackgroundKind].blue;
  // 소품은 배너가 보여 주는 시간의 날씨·기온과 지금 미세먼지(먼지 효과와 같은 기준)로
  const toduProps = pickProps({ dusty: bannerHazy, rain: mood === 'rain' || mood === 'thunder', temperature: toNumber(peekForecast ? peekForecast.temperature : weather?.temperature) }).join();
  useEffect(() => {
    if (!loading) setToduSay({ accent: toduAccent, line: toduSayLine, lines: toduLines.split('|'), mood, props: toduProps ? (toduProps.split(',') as ToduPropName[]) : [] });
  }, [loading, mood, toduAccent, toduLines, toduProps, toduSayLine]);

  if (loading) return <HomeBannerSkeleton bannerHeight={infoSlideHeight + 12} reduceMotion={reduceMotion} />;
  return (
    <Animated.View
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        if (width > 0 && Math.abs(width - infoSlideWidth) > 1) setInfoSlideWidth(width);
      }}
      style={[styles.homeHeroBanner, { opacity: bannerOpacity }]}
    >
      <View style={styles.homeHeroBannerImage}>
        <View style={styles.homeHeroBannerBottom}>
          <View style={[styles.homeGaugeFeature, { backgroundColor: WEATHER_SCENE_COLORS[weatherBackgroundKind] }]}>
          <SceneInkContext.Provider value={bannerInk}>
            <HomeBannerScene animate={!reduceMotion} precipitation={{ mm: peekForecast ? peekForecast.rainMm : weather?.rainMm, windSpeed: bannerWindSpeed }} scene={{ background: weatherBackgroundKind, hazy: bannerHazy, motion: weatherMotionKind }} />
          <View style={[styles.homeInfoCarouselViewport, { height: infoSlideHeight }]}>
            <ScrollView
              ref={infoCarouselRef}
              contentOffset={{ x: infoSlideWidth, y: 0 }}
              horizontal
              pagingEnabled
              onTouchStart={() => {
                pauseCarouselUntil.current = Date.now() + 15000;
              }}
              // 손으로 밀기 시작하면 양옆 슬라이드를 미리 채웁니다. 멈춘 뒤에야 차오르면 넘기는 동안 값이 비어 보여서.
              onScrollBeginDrag={() => {
                const neighbors = [carouselSlides[carouselIndexRef.current - 1]?.label, carouselSlides[carouselIndexRef.current + 1]?.label]
                  .filter((label): label is string => !!label);
                setRevealedSlides((current) => (neighbors.every((label) => current.has(label)) ? current : new Set([...current, ...neighbors])));
              }}
              style={[styles.homeInfoCarousel, { height: infoSlideHeight, width: infoSlideWidth }]}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(event) => {
                const next = Math.round(event.nativeEvent.contentOffset.x / infoSlideWidth);
                if (carouselResetTimer.current) clearTimeout(carouselResetTimer.current);
                if (next === 0) {
                  infoCarouselRef.current?.scrollTo({ animated: false, x: infoSlideCount * infoSlideWidth });
                  carouselIndexRef.current = infoSlideCount;
                  setCarouselIndex(infoSlideCount);
                  setActiveInfoSlide(infoSlideCount - 1);
                  return;
                }
                if (next === infoSlideCount + 1) {
                  infoCarouselRef.current?.scrollTo({ animated: false, x: infoSlideWidth });
                  carouselIndexRef.current = 1;
                  setCarouselIndex(1);
                  setActiveInfoSlide(0);
                  return;
                }
                carouselIndexRef.current = next;
                setCarouselIndex(next);
                setActiveInfoSlide(next - 1);
              }}
            >
              {carouselSlides.map((slide, index) => (
                <HomeInfoGaugeSlide
                  key={`${slide.label}-${index}`}
                  {...slide}
                  animate={!reduceMotion}
                  revealed={revealedSlides.has(slide.label)}
                  slideHeight={infoSlideHeight}
                  width={infoSlideWidth}
                />
              ))}
            </ScrollView>
            <View pointerEvents="none" style={styles.homeInfoCarouselDots}>
              {Array.from({ length: infoSlideCount }, (_, index) => (
                <View key={`info-dot-${index}`} style={[styles.homeInfoCarouselDot, { backgroundColor: bannerInk.faint }, index === activeInfoSlide && { backgroundColor: bannerInk.main, width: 15 }]} />
              ))}
            </View>
          </View>
          </SceneInkContext.Provider>
          </View>
          <View style={styles.homeHeroBannerForecastSection}>
            {hasHourlyForecast ? (
              <>
                <View style={styles.homeForecastDayRow}>
                  {forecastDays.map((day) => {
                    const expanded = selectedForecastDate === day.date;
                    const minimum = day.temperatures.length ? Math.round(Math.min(...day.temperatures)) : null;
                    const maximum = day.temperatures.length ? Math.round(Math.max(...day.temperatures)) : null;
                    return (
                      <Pressable
                        accessibilityLabel={`${day.label}, ${day.date}, ${day.summary?.label ?? COPY.noForecastLabel}${minimum === null ? '' : `, 최저 ${minimum}도, 최고 ${maximum}도`}${day.precipitation ? `, ${day.precipitation === 'snow' ? '눈' : '비'} 오는 시간 있음` : ''}`}
                        accessibilityRole="button"
                        accessibilityState={{ expanded }}
                        key={day.date}
                        onPress={() => {
                          // 날짜를 바꾸거나 접으면 배너도 "지금"으로 돌립니다. 안 보이는 시각이 배너에 남지 않게.
                          setSelectedForecastKey(null);
                          setSelectedForecastDate(expanded ? null : day.date);
                        }}
                        style={[styles.homeForecastDay, expanded && styles.homeForecastDaySelected]}
                      >
                        <Text numberOfLines={1} style={[styles.homeForecastDayTitle, expanded && styles.homeHeroBannerForecastTimeCurrent]}>{day.label}</Text>
                        {day.summary
                          ? <DayWeatherIcon main={weatherIconKind(day.summary.label)} precipitation={day.precipitation} size={23} />
                          : <DoodleIcon name="time-outline" size={23} />}
                        {minimum === null || maximum === null
                          ? <Text numberOfLines={1} style={styles.homeForecastDayTemp}>{COPY.noForecastLabel}</Text>
                          : (
                            <View style={styles.homeForecastDayTempRow}>
                              <Text numberOfLines={1} style={styles.homeForecastDayTemp}>{`${minimum}°`}</Text>
                              <TemperatureLine id={day.date} max={maximum} min={minimum} />
                              <Text numberOfLines={1} style={styles.homeForecastDayTemp}>{`${maximum}°`}</Text>
                            </View>
                          )}
                      </Pressable>
                    );
                  })}
                </View>
                {selectedForecastDate && (() => {
                  const dayItems = bannerForecastItems
                    .map((item, index) => ({ ...item, index }))
                    // 지난 시간은 시간별 줄에서 뺍니다(오늘 최저·최고 기온 계산에는 그대로 씀).
                    .filter((item) => item.date === selectedForecastDate && !item.isPast);
                  if (!dayItems.length) return <Text style={styles.homeHeroBannerForecastEmptyText}>이 날짜의 시간별 예보가 아직 없어요.</Text>;
                  return (
                    <HomeForecastHourStrip
                      dayKey={selectedForecastDate}
                      items={dayItems}
                      onSelect={selectForecastIndex}
                      selectedIndex={shownForecastIndex}
                      startIndex={Math.max(0, dayItems.findIndex((item) => item.isCurrent))}
                    />
                  );
                })()}
                {selectedDayLabel && onAddForDate && (
                  <Pressable
                    accessibilityLabel={`${selectedDayLabel} ${COPY.addEvent}`}
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => onAddForDate(selectedForecastDate as string)}
                    style={({ pressed }) => [styles.homeForecastAddButton, pressed && styles.pressedFeedback]}
                  >
                    <Text style={[styles.homeTodayAddText, { color: accentTone }]}>{`+ ${selectedDayLabel} ${COPY.addEvent}`}</Text>
                  </Pressable>
                )}
              </>
            ) : (
              <View style={styles.homeHeroBannerForecastEmpty}>
                <DoodleIcon name={loadFailed ? 'cloud-offline-outline' : 'time-outline'} size={18} />
                <Text style={styles.homeHeroBannerForecastEmptyText}>
                  {loadFailed ? '서버에 연결되지 않아 예보를 불러오지 못했어요' : '시간별 예보를 준비 중이에요'}
                </Text>
              </View>
            )}
            {hasHourlyForecast && nowHour < 22 && (
              <View
                accessible
                accessibilityLabel={bestOutingText
                  ? `오늘 산책하기 좋은 시간 ${bestOutingText.time}. ${bestOutingText.details}`
                  : COPY.noGoodTime}
                style={styles.homeBestOutingRow}
              >
                <AppActionIcon name="activityOutdoor" size={26} style={bestOutingText ? undefined : { opacity: 0.45 }} />
                {bestOutingText ? (
                  <Text numberOfLines={1} style={styles.homeBestOutingText}>
                    산책하기 좋은 시간 <Text style={styles.homeBestOutingTime}>{bestOutingText.time}</Text>
                    {!!bestOutingText.details && <Text style={styles.homeBestOutingDetails}>{`  ${bestOutingText.details}`}</Text>}
                  </Text>
                ) : (
                  <Text numberOfLines={1} style={styles.homeBestOutingDetails}>{COPY.noGoodTime}</Text>
                )}
              </View>
            )}
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

// 날짜 칸 대표 아이콘. 대표 날씨(낮 12시 무렵)가 맑거나 흐린데 그날 비·눈이 오는 시간이 있으면
// 대표 날씨 아이콘 오른쪽 아래에 작은 비·눈 아이콘을 겹쳐 그립니다(맑다가 잠깐 비 오는 날).
function DayWeatherIcon({ main, precipitation, size }: { main: WeatherIconKind; precipitation: WeatherIconKind | null; size: number }) {
  if (!precipitation || main === 'rain' || main === 'snow' || main === 'thunder') return <WeatherIcon kind={main} size={size} />;
  const badge = Math.round(size * 0.62);
  return (
    <View style={{ height: size, width: size + badge * 0.35 }}>
      <WeatherIcon kind={main} size={size} />
      <View style={{ alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: badge, bottom: -badge * 0.18, height: badge + 2, justifyContent: 'center', position: 'absolute', right: 0, width: badge + 2 }}>
        <WeatherIcon kind={precipitation} size={badge} />
      </View>
    </View>
  );
}

// 날짜 칸 최저~최고 사이의 기온 선. 0°(파랑)·16°(초록)·27°(주황)·33°(빨강)으로 칠한 고정 색 띠에서
// 그날 구간만 잘라 보여 줘서, 추운 날은 파란 쪽·더운 날은 빨간 쪽 색이 된다(체감 낱말 추움·선선함·따뜻함·매우 더움 기준).
const TEMPERATURE_LINE_WIDTH = 14;
function TemperatureLine({ id, max, min }: { id: string; max: number; min: number }) {
  const range = Math.max(max - min, 1);
  const x = (temperature: number) => ((temperature - min) / range) * TEMPERATURE_LINE_WIDTH;
  return (
    <Svg height={3} width={TEMPERATURE_LINE_WIDTH}>
      <Defs>
        <LinearGradient gradientUnits="userSpaceOnUse" id={`temperature-${id}`} x1={x(0)} x2={x(33)} y1={0} y2={0}>
          <Stop offset={0} stopColor="#3E63E6" />
          <Stop offset={16 / 33} stopColor="#2F9B69" />
          <Stop offset={27 / 33} stopColor="#E18B2D" />
          <Stop offset={1} stopColor="#E05263" />
        </LinearGradient>
      </Defs>
      <Rect fill={`url(#temperature-${id})`} height={3} rx={1.5} width={TEMPERATURE_LINE_WIDTH} />
    </Svg>
  );
}

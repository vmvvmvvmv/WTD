import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import Reanimated, { FadeInRight, ReduceMotion } from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Polyline } from 'react-native-svg';

import { styles } from '../../styles/appStyles';
import { addDays, toIsoDate } from '../../utils/date';
import { accentTone } from '../../theme/appTheme';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';
import { dateAtScroll, dayChangeMark, dayStartIndex, hourGraphSummary, nightIconKind, SKY_STRIP_COLORS, skyBand, skyBandName, sunHours, type SunHours } from './hourGraph';

export type ForecastHourItem = {
  date: string;
  hour: string;
  index: number;
  isCurrent?: boolean;
  isPast: boolean;
  isRainy: boolean;
  key: string;
  label: string;
  rainProbability?: number;
  temperature?: number;
  timeLabel: string;
};

// 화면 폭에 맞춰 한 화면에 4~6칸을 꽉 채웁니다.
function cellsPerScreen(width: number) {
  return width < 300 ? 4 : width < 380 ? 5 : 6;
}

// 칸 안 위에서부터: 시간 · 아이콘 · 기온 숫자 · 기온 선 · 비 확률 · 하늘 띠(+띠 이름).
const TIME = 20;
const ICON = 32;
const TEMP = 26;
// 기온 선 칸. 숫자 바로 밑에 붙여 선이 기온 숫자와 한 덩어리로 읽히게 낮게 둔다.
const LINE = 24;
const RAIN = 22;
// 하늘 띠 이름('비'·'밤')은 띠 안에 적는다(띠 아래 따로 두면 대부분 빈 줄로 남아서).
const STRIP = 14;
const LINE_TOP = TIME + ICON + TEMP;
const STRIP_TOP = LINE_TOP + LINE + RAIN;
const HEIGHT = STRIP_TOP + STRIP;
// compact(전국 지도 창)일 때 높이: 요약 줄과 하늘 띠가 없음.
export const FORECAST_STRIP_HEIGHT = STRIP_TOP;

function RainDrop({ color }: { color: string }) {
  return (
    <Svg height={10} viewBox="0 0 8 10" width={8}>
      <Path d="M4 0C4 0 0 4.6 0 6.6a4 4 0 0 0 8 0C8 4.6 4 0 4 0Z" fill={color} />
    </Svg>
  );
}

// 날짜를 고르면(오늘은 처음부터) 열리는 시간별 예보. 지금부터 며칠치가 한 줄로 이어지고, 날이 바뀌는 칸에 '21일'과 세로 선.
// 날짜 줄에서 날을 누르면(jump) 그날 첫 칸으로 넘어가고, 손으로 넘기면 화면 맨 왼쪽 칸의 날짜를 onVisibleDateChange로 알린다.
// 숫자가 주인공이고, 기온 선은 가늘게 거든다(높이는 줄 전체 최저~최고 기준). 하늘 시간대는 맨 아래 얇은 띠로만.
// 보기 전용이라 칸을 눌러도 배너는 바뀌지 않는다. 위 요약 줄은 dayKey 하루치: 비·눈이 오면 아이콘 + '7시부터 비', 오른쪽에 최저·최고.
// dayRange: 그날 하루 전체(지난 시간 포함) 최저·최고. 위 날짜 줄 숫자와 맞추려고 요약 줄 오른쪽에 쓴다.
// coords: 지금 지역 좌표(하늘 띠의 일출·일몰 시각 계산).
// compact: 요약 줄과 맨 아래 하늘 띠를 뺌.
export function HomeForecastHourStrip({ compact, coords, dayKey, dayRange, items, jump, onVisibleDateChange }: {
  compact?: boolean;
  coords?: { lat: number; lng: number } | null;
  dayKey: string;
  dayRange?: { max: number; min: number };
  items: ForecastHourItem[];
  jump: { date: string; nonce: number };
  onVisibleDateChange: (date: string) => void;
}) {
  const height = compact ? FORECAST_STRIP_HEIGHT : HEIGHT;
  const [width, setWidth] = useState(0);
  const cellWidth = width ? width / cellsPerScreen(width) : 0;
  const scrollRef = useRef<ScrollViewInstance>(null);
  // 날짜를 눌러 넘어가는 동안엔 지나가는 날짜로 밑줄이 흔들리지 않게, 목표 날짜에 닿거나 손으로 밀 때까지 알리지 않는다.
  const jumpingTo = useRef<string | null>(null);
  const reportedDate = useRef(dayKey);
  // 요약 문구는 그날 칸으로 만들되, 비가 그날 끝까지 오면 뒤 칸에서 그치는 시각을 찾는다(오늘 다음 날은 '내일', 그 뒤는 '22일').
  const tomorrow = items[0] ? toIsoDate(addDays(new Date(`${items[0].date}T12:00:00`), 1)) : '';
  const summary = hourGraphSummary(
    items.filter((item) => item.date === dayKey),
    items.filter((item) => item.date > dayKey).map((item) => ({ ...item, dayPrefix: item.date === tomorrow ? '내일 ' : `${Number(item.date.slice(8, 10))}일 ` })),
  );
  const sunByDate = new Map<string, SunHours>();
  const sunOf = (date: string) => {
    if (!sunByDate.has(date)) sunByDate.set(date, sunHours(date, coords?.lat, coords?.lng));
    return sunByDate.get(date) as SunHours;
  };
  const iconOf = (item: ForecastHourItem) => nightIconKind(weatherIconKind(item.label), item.date, Number(item.hour.slice(0, 2)), sunOf(item.date));
  const bandNameOf = (item: ForecastHourItem) => skyBandName(skyBand(item, sunOf(item.date)), Number(item.hour.slice(0, 2)), sunOf(item.date));
  const jumpIndex = dayStartIndex(items, jump.date);
  // 화면 맨 왼쪽 칸. 이 칸은 늘 강수확률을 진하게, 하늘 띠 이름을 적어 둔다(앞 칸이 화면 밖이면 기준 값·이름이 안 보여서).
  const [firstVisible, setFirstVisible] = useState(jumpIndex);
  useEffect(() => {
    if (!cellWidth) return;
    jumpingTo.current = jump.date;
    reportedDate.current = jump.date;
    scrollRef.current?.scrollTo({ animated: true, x: jumpIndex * cellWidth });
  // 날을 새로 눌렀을 때(nonce)와 칸 폭이 정해졌을 때만 넘긴다. 예보가 새로 와도 보던 자리는 그대로 둔다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump.nonce, cellWidth]);
  // 선 높이는 지금 보이는 날(dayKey) 최저~최고 기준(4일 전체로 잡으면 하루 오르내림이 납작해짐). 다른 날 점은 선 칸 위아래 끝에 붙는다.
  const dayTemperatures = items.filter((item) => item.date === dayKey).map((item) => item.temperature).filter((value): value is number => value !== undefined);
  const temperatures = dayTemperatures.length ? dayTemperatures : items.map((item) => item.temperature).filter((value): value is number => value !== undefined);
  // 범위는 최소 4°: 남은 시간이 적어 하루 기온이 거의 같을 때(밤늦게 '지금' 한 칸) 1° 차이로 선이 끝까지 튀지 않게. 그때는 가운데에 둔다.
  const low = temperatures.length ? Math.min(...temperatures) : 0;
  const high = temperatures.length ? Math.max(...temperatures) : 0;
  const range = Math.max(high - low, 4);
  const min = (low + high) / 2 - range / 2;
  const x = (position: number) => position * cellWidth + cellWidth / 2;
  const y = (temperature: number) => LINE_TOP + 4 + (1 - Math.min(1, Math.max(0, (temperature - min) / range))) * (LINE - 8);
  const points = items.flatMap((item, position) => (item.temperature === undefined ? [] : [`${x(position)},${y(item.temperature)}`])).join(' ');

  return (
    <Reanimated.View
      entering={FadeInRight.duration(240).reduceMotion(ReduceMotion.System)}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        if (next > 0 && Math.abs(next - width) > 1) setWidth(next);
      }}
      style={!compact && styles.homeHeroBannerForecastScroll}
    >
      {!compact && <View style={styles.homeHourGraphHeader}>
        {summary.kind && <WeatherIcon kind={summary.kind} size={22} />}
        {summary.kind && <Text numberOfLines={1} style={[styles.homeHourGraphHeadline, { color: accentTone }]}>{summary.headline}</Text>}
        {!!(dayRange || summary.range) && <Text numberOfLines={1} style={[styles.homeHourGraphRange, { marginLeft: 'auto' }]}>{dayRange ? `최저 ${dayRange.min}° · 최고 ${dayRange.max}°` : summary.range}</Text>}
      </View>}
      {cellWidth > 0 && (
        <ScrollView
          contentOffset={{ x: cellWidth * jumpIndex, y: 0 }}
          decelerationRate="fast"
          horizontal
          nestedScrollEnabled
          onScroll={(event) => {
            const offsetX = event.nativeEvent.contentOffset.x;
            const first = Math.max(0, Math.round(offsetX / cellWidth));
            if (first !== firstVisible) setFirstVisible(first);
            const date = dateAtScroll(items, offsetX, cellWidth);
            if (!date) return;
            if (jumpingTo.current) {
              if (date !== jumpingTo.current) return;
              jumpingTo.current = null;
            }
            if (date === reportedDate.current) return;
            reportedDate.current = date;
            onVisibleDateChange(date);
          }}
          onScrollBeginDrag={() => { jumpingTo.current = null; }}
          ref={scrollRef}
          scrollEventThrottle={100}
          showsHorizontalScrollIndicator={false}
          snapToInterval={cellWidth}
        >
          <View style={{ height, width: cellWidth * items.length }}>
            <Svg height={height} style={{ left: 0, position: 'absolute', top: 0 }} width={cellWidth * items.length}>
              {/* 날이 바뀌는 곳: 경계에 위아래 끝까지 아주 얇고 옅은 회색 선(눈에 덜 띄게, 12-20 사용자 요청). 날짜는 굵은 강조색 글자로 알린다 */}
              {items.map((item, position) => dayChangeMark(items, position) && (
                <Line key={`day-${item.key}`} stroke="#8A93A3" strokeOpacity={0.35} strokeWidth={0.75} x1={position * cellWidth} x2={position * cellWidth} y1={0} y2={height} />
              ))}
              {!!points && <Polyline fill="none" opacity={0.55} points={points} stroke={accentTone} strokeLinejoin="round" strokeWidth={2} />}
              {items.map((item, position) => item.temperature !== undefined && (
                <Circle
                  cx={x(position)}
                  cy={y(item.temperature)}
                  fill={item.isCurrent ? '#FFD66B' : accentTone}
                  key={`dot-${item.key}`}
                  r={item.isCurrent ? 5 : 3}
                  stroke={item.isCurrent ? accentTone : 'none'}
                  strokeWidth={1.5}
                />
              ))}
            </Svg>
            {!compact && items.map((item, position) => {
              const band = skyBand(item, sunOf(item.date));
              return <View key={`strip-${item.key}`} style={[styles.homeHourGraphStrip, { backgroundColor: SKY_STRIP_COLORS[band], left: position * cellWidth, top: STRIP_TOP, width: cellWidth + 0.5 }]} />;
            })}
            {items.map((item, position) => {
              const bandName = bandNameOf(item);
              const bandStarts = position === 0 || position === firstVisible || bandName !== bandNameOf(items[position - 1]);
              const rainColor = item.isRainy ? accentTone : '#8DB1E3';
              // 앞 칸과 같은 강수확률은 살짝만 옅게(0.75, 아이콘과 같게). 값이 바뀌는 칸만 진하게.
              const rainRepeats = position > 0 && position !== firstVisible && item.rainProbability !== undefined && Math.round(item.rainProbability) === Math.round(items[position - 1].rainProbability ?? -1);
              const dayMark = dayChangeMark(items, position);
              // 앞 칸과 같은 날씨 아이콘은 살짝만 옅게(0.75, 너무 옅으면 흐림 아이콘처럼 보여서 12-20 사용자 요청). 바뀌는 칸·맨 왼쪽 칸은 진하게.
              const iconRepeats = position > 0 && position !== firstVisible && iconOf(item) === iconOf(items[position - 1]);
              return (
                <View
                  accessible
                  accessibilityLabel={`${dayMark ? `${dayMark} ` : ''}${item.timeLabel} ${item.label} ${item.temperature === undefined ? '' : `${Math.round(item.temperature)}도`}${item.rainProbability === undefined ? '' : `, 강수확률 ${Math.round(item.rainProbability)}%`}${!compact && /\d/.test(bandName) ? `, ${bandName}` : ''}`}
                  key={item.key}
                  style={[styles.homeHourGraphCell, { left: position * cellWidth, width: cellWidth }]}
                >
                  <Text maxFontSizeMultiplier={1.3} style={[styles.homeHourGraphTime, { height: TIME }, (item.isCurrent || !!dayMark) && { color: accentTone, fontWeight: '700' }]}>{dayMark ?? item.timeLabel}</Text>
                  <View style={[styles.homeHourGraphIcon, { height: ICON }, iconRepeats && { opacity: 0.75 }]}><WeatherIcon kind={iconOf(item)} size={24} /></View>
                  <Text style={[styles.homeHourGraphTemp, { height: TEMP }, item.isCurrent && { color: accentTone }]}>
                    {item.temperature === undefined ? '-' : `${Math.round(item.temperature)}°`}
                  </Text>
                  <View style={[styles.homeHourGraphRain, { marginTop: LINE, height: RAIN }, rainRepeats && { opacity: 0.75 }]}>
                    {item.rainProbability !== undefined && <RainDrop color={rainColor} />}
                    <Text style={[styles.homeHourGraphRainText, { color: rainColor }, item.isRainy && !rainRepeats && { fontWeight: '700' }]}>
                      {item.rainProbability === undefined ? '-' : `${Math.round(item.rainProbability)}%`}
                    </Text>
                  </View>
                  {!compact && bandStarts && <View style={[styles.homeHourGraphBand, { height: STRIP, top: STRIP_TOP }]}><Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={styles.homeHourGraphBandName}>{bandName}</Text></View>}
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
    </Reanimated.View>
  );
}

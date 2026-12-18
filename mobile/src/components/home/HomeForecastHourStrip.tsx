import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Reanimated, { FadeInRight, ReduceMotion } from 'react-native-reanimated';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';
import { hourGraphSummary, SKY_BAND_NAMES, SKY_STRIP_COLORS, skyBand, sunHours } from './hourGraph';

export type ForecastHourItem = {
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
const LINE = 34;
const RAIN = 22;
const STRIP = 8;
const STRIP_LABEL = 18;
const LINE_TOP = TIME + ICON + TEMP;
const STRIP_TOP = LINE_TOP + LINE + RAIN;
const HEIGHT = STRIP_TOP + STRIP + STRIP_LABEL;

function RainDrop({ color }: { color: string }) {
  return (
    <Svg height={10} viewBox="0 0 8 10" width={8}>
      <Path d="M4 0C4 0 0 4.6 0 6.6a4 4 0 0 0 8 0C8 4.6 4 0 4 0Z" fill={color} />
    </Svg>
  );
}

// 날짜를 고르면(오늘은 처음부터) 열리는 시간별 예보. 숫자가 주인공이고, 기온 선은 가늘게 거든다.
// 선 높이는 그날 하루 최저~최고 기준이라 넘겨 보면 낮에 올라가는 게 보인다. 하늘 시간대는 맨 아래 얇은 띠로만.
// 보기 전용이라 칸을 눌러도 배너는 바뀌지 않는다. 위 요약 줄: 비·눈이 오면 아이콘 + '7시부터 비', 오른쪽에 최저·최고.
export function HomeForecastHourStrip({ dayKey, items, startIndex }: {
  dayKey: string;
  items: ForecastHourItem[];
  startIndex: number;
}) {
  const [width, setWidth] = useState(0);
  const cellWidth = width ? width / cellsPerScreen(width) : 0;
  const summary = hourGraphSummary(items);
  const sun = sunHours(dayKey);
  const temperatures = items.map((item) => item.temperature).filter((value): value is number => value !== undefined);
  const min = temperatures.length ? Math.min(...temperatures) : 0;
  const range = Math.max((temperatures.length ? Math.max(...temperatures) : 0) - min, 1);
  const x = (position: number) => position * cellWidth + cellWidth / 2;
  const y = (temperature: number) => LINE_TOP + 7 + (1 - (temperature - min) / range) * (LINE - 14);
  const points = items.flatMap((item, position) => (item.temperature === undefined ? [] : [`${x(position)},${y(item.temperature)}`])).join(' ');

  return (
    <Reanimated.View
      entering={FadeInRight.duration(240).reduceMotion(ReduceMotion.System)}
      key={dayKey}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        if (next > 0 && Math.abs(next - width) > 1) setWidth(next);
      }}
      style={styles.homeHeroBannerForecastScroll}
    >
      <View style={styles.homeHourGraphHeader}>
        {summary.kind && <WeatherIcon kind={summary.kind} size={22} />}
        {summary.kind && <Text numberOfLines={1} style={[styles.homeHourGraphHeadline, { color: accentTone }]}>{summary.headline}</Text>}
        {!!summary.range && <Text numberOfLines={1} style={[styles.homeHourGraphRange, summary.kind && { marginLeft: 'auto' }]}>{summary.range}</Text>}
      </View>
      {cellWidth > 0 && (
        <ScrollView
          contentOffset={{ x: cellWidth * Math.max(0, startIndex - 1), y: 0 }}
          decelerationRate="fast"
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          snapToInterval={cellWidth}
        >
          <View style={{ height: HEIGHT, width: cellWidth * items.length }}>
            <Svg height={HEIGHT} style={{ left: 0, position: 'absolute', top: 0 }} width={cellWidth * items.length}>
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
            {items.map((item, position) => {
              const band = skyBand(item, sun);
              return <View key={`strip-${item.key}`} style={[styles.homeHourGraphStrip, { backgroundColor: SKY_STRIP_COLORS[band], left: position * cellWidth, top: STRIP_TOP, width: cellWidth + 0.5 }]} />;
            })}
            {items.map((item, position) => {
              const band = skyBand(item, sun);
              const bandStarts = position === 0 || band !== skyBand(items[position - 1], sun);
              const rainColor = item.isRainy ? accentTone : '#8DB1E3';
              return (
                <View
                  accessible
                  accessibilityLabel={`${item.timeLabel} ${item.label} ${item.temperature === undefined ? '' : `${Math.round(item.temperature)}도`}${item.rainProbability === undefined ? '' : `, 강수확률 ${Math.round(item.rainProbability)}%`}`}
                  key={item.key}
                  style={[styles.homeHourGraphCell, { left: position * cellWidth, width: cellWidth }]}
                >
                  <Text style={[styles.homeHourGraphTime, { height: TIME }, item.isCurrent && { color: accentTone, fontWeight: '700' }]}>{item.timeLabel}</Text>
                  <View style={[styles.homeHourGraphIcon, { height: ICON }]}><WeatherIcon kind={weatherIconKind(item.label)} size={24} /></View>
                  <Text style={[styles.homeHourGraphTemp, { height: TEMP }, item.isCurrent && { color: accentTone }]}>
                    {item.temperature === undefined ? '-' : `${Math.round(item.temperature)}°`}
                  </Text>
                  <View style={[styles.homeHourGraphRain, { marginTop: LINE, height: RAIN }]}>
                    {item.rainProbability !== undefined && <RainDrop color={rainColor} />}
                    <Text style={[styles.homeHourGraphRainText, { color: rainColor }, item.isRainy && { fontWeight: '700' }]}>
                      {item.rainProbability === undefined ? '-' : `${Math.round(item.rainProbability)}%`}
                    </Text>
                  </View>
                  {bandStarts && <Text numberOfLines={1} style={[styles.homeHourGraphBandName, { top: STRIP_TOP + STRIP + 2 }]}>{SKY_BAND_NAMES[band]}</Text>}
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}
    </Reanimated.View>
  );
}

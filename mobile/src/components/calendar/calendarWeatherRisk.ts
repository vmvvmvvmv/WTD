import { Ionicons } from '@expo/vector-icons';

import type { CalendarEvent } from '../../types/calendar';
import { semanticColors } from '../../theme/semanticColors';
import { isDateInEventRange } from './calendarUtils';
import type { CalendarRiskResult } from './calendarRiskEvaluator';
import { weatherIconKind, type WeatherIconKind } from '../shared/WeatherIcon';
import type { WeatherHourlyItem, WeatherMidTermItem } from '../../types/weather';
import { closestToNoon } from '../../utils/weather';

export type CalendarWeatherRiskIndicator = {
  icon: keyof typeof Ionicons.glyphMap;
  imageKind?: WeatherIconKind;
  key: 'thunder' | 'snow' | 'cold' | 'heat' | 'rain' | 'wind' | 'caution';
  label: string;
  priority: number;
  tone: string;
};

function hasThunder(risk?: CalendarRiskResult) {
  const label = risk?.weatherLabel ?? '';
  const lowerLabel = label.toLowerCase();
  return label.includes('\uCC9C\uB465')
    || label.includes('\uBC88\uAC1C')
    || label.includes('\uB099\uB8B0')
    || label.includes('\uB1CC\uC6B0')
    || lowerLabel.includes('thunder')
    || lowerLabel.includes('lightning')
    || lowerLabel.includes('storm');
}

function hasRain(risk?: CalendarRiskResult) {
  const label = risk?.weatherLabel ?? '';
  return !!risk?.rainTimeRange
    || label.includes('\uBE44')
    || (typeof risk?.rainProbability === 'number' && risk.rainProbability >= 60)
    || (typeof risk?.rainMm === 'number' && risk.rainMm > 0);
}

function hasSnow(risk?: CalendarRiskResult) {
  const label = risk?.weatherLabel ?? '';
  return label.includes('눈') || label.toLowerCase().includes('snow');
}

function hasWind(risk?: CalendarRiskResult) {
  return typeof risk?.windSpeed === 'number' && risk.windSpeed >= 8;
}

function hasHeat(risk?: CalendarRiskResult) {
  return (typeof risk?.temperatureMax === 'number' && risk.temperatureMax >= 30)
    || (typeof risk?.temperatureMax !== 'number' && typeof risk?.temperature === 'number' && risk.temperature >= 30);
}

export function weatherRiskIndicators(risk?: CalendarRiskResult): CalendarWeatherRiskIndicator[] {
  const indicators: CalendarWeatherRiskIndicator[] = [];
  if (hasSnow(risk)) {
    indicators.push({
      icon: 'snow-outline',
      imageKind: 'snow',
      key: 'snow',
      label: '눈 예상',
      priority: 50,
      tone: semanticColors.weather.danger.tone,
    });
  }
  // 눈과 따로 둔다. 묶으면 맑고 춥기만 한 날에도 눈 그림이 붙는다.
  const lowTemperature = risk?.temperatureMin ?? risk?.temperature;
  if (typeof lowTemperature === 'number' && lowTemperature <= 0) {
    indicators.push({
      icon: 'thermometer-outline',
      key: 'cold',
      label: `저온 주의 ${Math.round(lowTemperature)}°C`,
      priority: 35,
      tone: semanticColors.weather.danger.tone,
    });
  }
  if (hasThunder(risk)) {
    indicators.push({
      icon: 'thunderstorm-outline',
      imageKind: 'thunder',
      key: 'thunder',
      label: '\uCC9C\uB465\u00B7\uBC88\uAC1C \uC8FC\uC758',
      priority: 40,
      tone: semanticColors.weather.danger.tone,
    });
  }
  if (hasHeat(risk)) {
    const highTemperature = risk?.temperatureMax ?? risk?.temperature;
    indicators.push({
      icon: 'sunny-outline',
      imageKind: 'clear',
      key: 'heat',
      label: typeof highTemperature === 'number' ? `\uACE0\uC628 \uC8FC\uC758 ${Math.round(highTemperature)}\u00B0C` : '\uACE0\uC628 \uC8FC\uC758',
      priority: 35,
      tone: highTemperature && highTemperature >= 33 ? semanticColors.weather.danger.tone : semanticColors.weather.caution.tone,
    });
  }
  if (hasRain(risk)) {
    indicators.push({
      icon: 'rainy-outline',
      imageKind: 'rain',
      key: 'rain',
      label: risk?.rainTimeRange ? `${risk.rainTimeRange} \uBE44 \uC608\uC0C1` : '\uBE44 \uC608\uC0C1',
      priority: 30,
      tone: semanticColors.weather.normal.tone,
    });
  }
  if (hasWind(risk)) {
    indicators.push({
      icon: 'leaf-outline',
      imageKind: 'wind',
      key: 'wind',
      label: risk?.windTimeRange ? `${risk.windTimeRange} \uAC15\uD48D \uC8FC\uC758` : '\uAC15\uD48D \uC8FC\uC758',
      priority: 20,
      tone: semanticColors.weather.caution.tone,
    });
  }
  if (indicators.length === 0 && (risk?.level === 'bad' || risk?.level === 'adjust')) {
    indicators.push({
      icon: 'alert-circle-outline',
      key: 'caution',
      label: risk.badge,
      priority: 10,
      tone: risk.tone,
    });
  }
  return indicators.sort((a, b) => b.priority - a.priority);
}

export function topWeatherRiskForDate(date: string, events: CalendarEvent[], riskByEvent: Record<string, CalendarRiskResult>) {
  return events
    .filter((event) => isDateInEventRange(date, event))
    .flatMap((event) => weatherRiskIndicators(riskByEvent[event.id]))
    .sort((a, b) => b.priority - a.priority)[0];
}

// 일정이 없어도 달력 칸 구석에 보여 줄 그날 날씨(오늘부터 예보가 있는 날까지).
// 비·눈·천둥처럼 한 시간이라도 있으면 그걸, 아니면 낮 12시에 가장 가까운 하늘 상태를 고른다(홈 날짜별 예보·날짜 창과 같은 기준). 시간별 예보가 없는 날은 중기예보(오전·오후)로 본다.
// 비·눈이 오는 날은 언제 오는지도 함께 준다(예: "14~18시", 중기예보는 "오전"·"오후").
// hours: 비·눈이 오는 시각(시간별 예보가 있을 때). 일정 시간과 겹치는지 볼 때 쓴다.
export type CalendarDailyWeather = { kind: WeatherIconKind; time?: string; hours?: number[] };

const DAILY_WEATHER_ORDER: WeatherIconKind[] = ['thunder', 'snow', 'rain', 'cloudy', 'partlyCloudy', 'clear'];
const PRECIPITATION: WeatherIconKind[] = ['thunder', 'snow', 'rain'];

type DailySlot = { kind: WeatherIconKind; hour?: number; half?: '오전' | '오후' };

function precipitationTime(slots: DailySlot[]) {
  const wet = slots.filter((slot) => PRECIPITATION.includes(slot.kind));
  const hours = wet.map((slot) => slot.hour).filter((hour): hour is number => Number.isFinite(hour));
  if (hours.length > 0) {
    const start = Math.min(...hours);
    const end = Math.max(...hours) + 1;
    return start === 0 && end >= 24 ? '종일' : `${start}~${end}시`;
  }
  const halves = [...new Set(wet.map((slot) => slot.half).filter(Boolean))];
  return halves.length === 1 ? halves[0] : undefined;
}

function dailyWeather(slots: DailySlot[]): CalendarDailyWeather | undefined {
  const kinds = slots.map((slot) => slot.kind);
  const precipitation = PRECIPITATION.find((kind) => kinds.includes(kind));
  if (precipitation) {
    const hours = slots.filter((slot) => PRECIPITATION.includes(slot.kind)).map((slot) => slot.hour).filter((hour): hour is number => Number.isFinite(hour));
    return { kind: precipitation, time: precipitationTime(slots), ...(hours.length ? { hours } : {}) };
  }
  // 중기예보는 오후를 낮으로 본다.
  const noon = closestToNoon(slots, (slot) => (slot.half ? (slot.half === '오후' ? 12 : 9) : slot.hour ?? 0));
  return noon && { kind: noon.kind };
}

// '흐림 4°' 글자 옆 그림. 오늘 글자는 지금 날씨라 하루 대표 그림과 다를 수 있어 글자에 맞추고, 비·눈이 있는 날은 그 그림을 둔다.
export function weatherTextIconKind(text: string, daily?: CalendarDailyWeather): WeatherIconKind {
  return daily && PRECIPITATION.includes(daily.kind) ? daily.kind : weatherIconKind(text);
}

export function dailyWeatherByDate({ todayDateLabel, weatherHourlyItems = [], weatherMidTermItems = [] }: {
  todayDateLabel: string;
  weatherHourlyItems?: WeatherHourlyItem[];
  weatherMidTermItems?: WeatherMidTermItem[];
}) {
  const slotsByDate: Record<string, DailySlot[]> = {};
  const add = (date: string, label: string | undefined, slot: Omit<DailySlot, 'kind'>) => {
    const kind = weatherIconKind(label);
    if (DAILY_WEATHER_ORDER.includes(kind)) (slotsByDate[date] ??= []).push({ kind, ...slot });
  };
  weatherHourlyItems.forEach((item) => {
    if (item.date && item.date >= todayDateLabel) add(item.date, item.label, { hour: Number.parseInt(item.hour ?? '', 10) });
  });
  weatherMidTermItems.forEach((item) => {
    if (!item.date || item.date < todayDateLabel || slotsByDate[item.date]) return;
    add(item.date, item.weatherAm, { half: '오전' });
    add(item.date, item.weatherPm, { half: '오후' });
  });
  const result: Record<string, CalendarDailyWeather> = {};
  Object.entries(slotsByDate).forEach(([date, slots]) => {
    const weather = dailyWeather(slots);
    if (weather) result[date] = weather;
  });
  return result;
}

// 날짜를 눌렀을 때 아래 시트에 보여 줄 그날 비·눈 시간대 배지(일정이 없어도). 같은 종류의 일정 배지가 있으면 그쪽을 쓴다.
export function dailyPrecipitationIndicator(weather?: CalendarDailyWeather): CalendarWeatherRiskIndicator | undefined {
  if (!weather || !PRECIPITATION.includes(weather.kind)) return undefined;
  const when = weather.time ? `${weather.time} ` : '';
  if (weather.kind === 'thunder') {
    return { icon: 'thunderstorm-outline', imageKind: 'thunder', key: 'thunder', label: `${when}천둥·번개 예상`, priority: 40, tone: semanticColors.weather.danger.tone };
  }
  if (weather.kind === 'snow') {
    return { icon: 'snow-outline', imageKind: 'snow', key: 'snow', label: `${when}눈 예상`, priority: 50, tone: semanticColors.weather.danger.tone };
  }
  return { icon: 'rainy-outline', imageKind: 'rain', key: 'rain', label: `${when}비 예상`, priority: 30, tone: semanticColors.weather.normal.tone };
}

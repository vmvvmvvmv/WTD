import type { CalendarRiskResult } from '../components/calendar/calendarRiskEvaluator';
import type { WeatherIconKind } from '../components/shared/WeatherIcon';
import type { WidgetIconName } from './widgetIcons';
import type { WidgetData } from './widgetData';
import type { CalendarEvent } from '../types/calendar';
import { COPY } from '../constants/copy';
import { shortHolidayName } from '../features/calendar/holidayData';
import { airQualityThresholds, badAirAbove } from '../features/airQuality/airQualityGrade';
import { buildMonthCells, clockText, eventTone, formatDate, isDateInEventRange, monthLabel } from '../components/calendar/calendarUtils';

// 날씨·시간마다 바뀌는 배경 그림(assets/widget). 글자 색은 배경 밝기에 맞춘다(밝은 그림엔 진한 글자).
export type WidgetBackground = 'clear' | 'night' | 'nightCloudy' | 'cloudy' | 'rain' | 'snow';
type Hex = `#${string}`;

// accent: 아이콘의 해·달·빗방울 같은 강조색. 배경 그림에 쓴 색에서 골랐다.
export const WIDGET_TEXT: Record<WidgetBackground, { accent: Hex; main: Hex; sub: Hex }> = {
  clear: { accent: '#F59F00', main: '#2E4A22', sub: '#466338' },
  cloudy: { accent: '#FFB547', main: '#0C3A6B', sub: '#1E5A96' },
  night: { accent: '#FFE7A3', main: '#FFFFFF', sub: '#B5D4F4' },
  nightCloudy: { accent: '#B5D4F4', main: '#FFFFFF', sub: '#C9D6E6' },
  rain: { accent: '#9FD3FF', main: '#FFFFFF', sub: '#DCE6F0' },
  snow: { accent: '#4C8BD6', main: '#1D3D5E', sub: '#35587C' },
};

// 지금 날씨 아이콘. 밤이면 맑음·구름 조금도 달로 그린다.
export function widgetWeatherIcon(kind: WeatherIconKind, background: WidgetBackground): WidgetIconName {
  if (kind === 'rain' || kind === 'snow' || kind === 'thunder') return kind;
  if (background === 'night') return 'night';
  return kind === 'clear' || kind === 'partlyCloudy' ? 'clear' : 'cloudy';
}

// 판단 줄 아이콘: 비가 이유면 우산, 괜찮으면 체크, 그 밖엔 주의.
export function widgetRiskIcon(risk: CalendarRiskResult): WidgetIconName {
  if (typeof risk.rainProbability === 'number' && risk.rainProbability >= 30 && risk.level !== 'good') return 'umbrella';
  return risk.level === 'good' || risk.level === 'watch' ? 'ok' : 'alert';
}

// 비·눈은 밤에도 그 그림, 나머지는 저녁 7시~아침 6시면 밤 그림(맑으면 별·달, 흐리면 구름 낀 밤).
export function widgetBackground(kind: WeatherIconKind, hour: number): WidgetBackground {
  if (kind === 'rain' || kind === 'thunder') return 'rain';
  if (kind === 'snow') return 'snow';
  if (hour >= 19 || hour < 6) return kind === 'clear' || kind === 'partlyCloudy' ? 'night' : 'nightCloudy';
  return kind === 'clear' || kind === 'partlyCloudy' ? 'clear' : 'cloudy';
}

function endTimeOf(event: CalendarEvent) {
  return event.endTime || event.time;
}

// 오늘 일정 중 아직 끝나지 않은 첫 일정. 종일·여러 날 일정은 오늘 계속되면 남겨 둔다.
export function pickNextEvent(todayEvents: CalendarEvent[], today: string, now: Date) {
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return [...todayEvents]
    .sort((a, b) => a.time.localeCompare(b.time))
    .find((event) => (event.endDate ?? event.date) > today || endTimeOf(event) >= nowTime);
}

// 오른쪽 둘째 줄: "나쁨 · 비 60%" 처럼 판단과 이유 하나.
export function widgetRiskLine(risk: CalendarRiskResult, whoDust = false, sensitive = false) {
  const pm10 = risk.pm10;
  const dustReason = typeof pm10 !== 'number' ? ''
    : pm10 > badAirAbove('pm10', whoDust) ? '먼지 나쁨'
    // 민감군은 '보통'부터 조심하라고 알려 준다(설정 설명과 같게).
    : sensitive && pm10 > airQualityThresholds('pm10', whoDust)[0] ? '먼지 보통' : '';
  const reason = typeof risk.rainProbability === 'number' && risk.rainProbability >= 30
    ? `비 ${Math.round(risk.rainProbability)}%`
    : dustReason;
  return reason ? `${risk.badge} · ${reason}` : risk.badge;
}

// 오른쪽 셋째 줄: 옮기기 제안이 있으면 그 시간, 없으면 빈 칸. 실제로 옮기는 건 앱에서 확인 후에 한다.
export function widgetSuggestionLine(risk: CalendarRiskResult) {
  const suggestion = risk.rainFreeSuggestion;
  if (!suggestion) return '';
  return suggestion.date ? '하루 미루면 피할 수 있어요' : `${suggestion.time}로 옮기면 피할 수 있어요`;
}

// 남은 일정이 없을 때의 글(위젯·알림창 날씨 공통).
export const noNextEventText = (data: Pick<WidgetData, 'eventsDone'>) => (data.eventsDone ? COPY.eventsDoneToday : COPY.noEventsToday);

// 알림창 날씨 글: 제목은 기온·날씨·미세먼지, 본문은 다음 일정(위젯과 같은 말), 머리글은 동네.
export function statusBarWeatherContent(data: Pick<WidgetData, 'dustLabel' | 'eventsDone' | 'nextEvent' | 'regionLabel' | 'temperature' | 'weatherLabel'>) {
  const weather = [typeof data.temperature === 'number' ? `${Math.round(data.temperature)}°` : '', data.weatherLabel].filter(Boolean).join(' ');
  const event = data.nextEvent;
  return {
    body: event ? `${[clockText(event.time), event.title].filter(Boolean).join(' ')} · ${event.riskLine}` : noNextEventText(data),
    // 시각은 폰이 알림 옆에 따로 적어 준다. 머리글을 짧게 둬야 접힌 알림에서 제목이 안 잘린다.
    subtitle: data.regionLabel,
    title: [weather, `미세먼지 ${data.dustLabel}`].filter(Boolean).join(' · '),
  };
}

// "부산 대신동" → "대신동". 좁은 왼쪽 칸에서 잘리지 않게 동 이름만 쓴다.
export function shortRegionLabel(label: string) {
  return label.trim().split(/\s+/).pop() ?? label;
}

export type WidgetMonthCell = {
  date: string;
  day: number;
  events: { rainy: boolean; title: string; tone: string }[];
  holiday?: string;
  more: number;
  weather?: WidgetIconName;
} | null;

const MONTH_EVENTS_PER_DAY = 2;
const WET: WidgetIconName[] = ['rain', 'snow', 'thunder'];

// 달력 칸: 날짜마다 공휴일 이름, 일정 두 개까지(나머지는 +N), 그날 날씨 그림. 비·눈 오는 날의 실외 일정엔 우산 표시.
// offset: 이번 달에서 몇 달 앞(+)·뒤(-)를 보여 줄지.
export function buildWidgetMonth(
  events: CalendarEvent[],
  daily: Record<string, { kind: WeatherIconKind } | undefined>,
  now: Date,
  { holidays = {}, offset = 0 }: { holidays?: Record<string, string>; offset?: number } = {},
) {
  const shown = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const sorted = [...events].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const cells: WidgetMonthCell[] = buildMonthCells(shown.getFullYear(), shown.getMonth()).map((cell) => {
    if (!cell) return null;
    const dayWeather = daily[cell.date];
    const weather = dayWeather ? widgetWeatherIcon(dayWeather.kind, 'clear') : undefined;
    const dayEvents = sorted.filter((event) => isDateInEventRange(cell.date, event));
    return {
      date: cell.date,
      day: cell.day,
      events: dayEvents.slice(0, MONTH_EVENTS_PER_DAY).map((event) => ({
        rainy: !!weather && WET.includes(weather) && event.activityType === 'outdoor',
        title: event.title,
        tone: eventTone(event),
      })),
      holiday: holidays[cell.date] && shortHolidayName(holidays[cell.date]),
      more: Math.max(0, dayEvents.length - MONTH_EVENTS_PER_DAY),
      weather,
    };
  });
  return { cells, title: monthLabel(shown.getFullYear(), shown.getMonth()), today: formatDate(now.getFullYear(), now.getMonth(), now.getDate()) };
}


// 날씨·먼지를 못 받았을 때(잠깐 끊김 등) 같은 동네의 마지막 값을 3시간까지 그대로 쓴다. 갱신 한 번 실패로 온도가 '-'로 바뀌던 문제.
type WidgetWeatherFields = { background: WidgetBackground; dustLabel: string; regionLabel: string; temperature?: number; weatherIcon: WidgetIconName; weatherLabel: string; weatherTime?: string };
export const KEEP_LAST_WEATHER_MS = 3 * 60 * 60 * 1000;
export function keepLastWeather<T extends WidgetWeatherFields, D>(
  next: { base: T; daily: D },
  missing: { dust: boolean; weather: boolean },
  last: { base?: WidgetWeatherFields; daily?: D; savedAt?: number } | null | undefined,
  now: number,
): { base: T; daily: D } {
  const prev = last?.base && last.base.regionLabel === next.base.regionLabel && now - (last.savedAt ?? 0) < KEEP_LAST_WEATHER_MS ? last : undefined;
  if (!prev?.base) return next;
  const base = { ...next.base };
  if (missing.dust) base.dustLabel = prev.base.dustLabel;
  if (!missing.weather) return { base, daily: next.daily };
  const { background, temperature, weatherIcon, weatherLabel, weatherTime } = prev.base;
  return { base: { ...base, background, temperature, weatherIcon, weatherLabel, weatherTime }, daily: prev.daily ?? next.daily };
}

import type { WeatherIconKind } from '../../components/shared/WeatherIcon';
import type { CalendarEvent } from '../../types/calendar';
import { nightIconKind } from '../../components/home/hourGraph';
import { eventHours } from './dayCapsules';
import type { ActivityWeatherKind } from './homeActivityGuidePresenter';

// 일정 아이콘: 활동 종류(실내·야외·이동) 대신 그 일정 시간대의 날씨를 보여줍니다(홈 활동 가이드·캘린더 날짜 시트 공통).
export const ACTIVITY_WEATHER_ICONS: Record<ActivityWeatherKind, { color: string; kind: WeatherIconKind }> = {
  clear: { color: '#F3B43F', kind: 'clear' },
  cloudy: { color: '#7A889C', kind: 'cloudy' },
  rain: { color: '#3E63E6', kind: 'rain' },
  snow: { color: '#4BA3D9', kind: 'snow' },
  thunder: { color: '#C58A19', kind: 'thunder' },
  wind: { color: '#2F9B69', kind: 'wind' },
  unknown: { color: '#B7C0CC', kind: 'unknown' },
};

// 그날(date) 일정 한가운데 시각이 밤이면 맑음을 달로(홈 캡슐·캘린더 날짜 창·메모 미리보기 공통)
export function eventWeatherIcon(kind: ActivityWeatherKind, event: Pick<CalendarEvent, 'date' | 'endDate' | 'endTime' | 'time'>, date: string) {
  const { end, start } = eventHours(event, date);
  return nightIconKind(ACTIVITY_WEATHER_ICONS[kind].kind, date, (start + end) / 2);
}

// 예보 문구 색: 맑음·흐림은 차분한 회색, 비·눈·강풍은 아이콘 색으로 눈에 띄게.
export function activityForecastColor(kind: ActivityWeatherKind) {
  return kind === 'clear' || kind === 'cloudy' ? '#55575F' : ACTIVITY_WEATHER_ICONS[kind].color;
}

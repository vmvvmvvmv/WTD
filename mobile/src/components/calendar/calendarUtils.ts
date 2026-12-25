import type { CalendarEvent } from '../../types/calendar';
import type { CalendarDailyWeather } from './calendarWeatherRisk';

export const MAX_EVENT_TITLE_LENGTH = 50;
export const weekdayLabels = ['일', '월', '화', '수', '목', '금', '토'];
export const minuteOptions = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, '0'));

export function makeCalendarId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function dateTime(value: string) {
  const time = new Date(`${value}T00:00:00`).getTime();
  return Number.isNaN(time) ? undefined : time;
}

export function parseDateParts(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  const fallback = new Date();
  return {
    day: Number.isFinite(day) ? day : 1,
    month: Number.isFinite(month) ? month - 1 : fallback.getMonth(),
    year: Number.isFinite(year) ? year : fallback.getFullYear(),
  };
}

export function formatDate(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function monthLabel(year: number, month: number) {
  return `${year}년 ${month + 1}월`;
}

export type CalendarMonthCell = { date: string; day: number; inMonth: boolean } | null;

export function buildMonthCells(year: number, month: number) {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: CalendarMonthCell[] = [];
  for (let index = 0; index < firstDay; index += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ date: formatDate(year, month, day), day, inMonth: true });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function addDays(value: string, days: number) {
  const { day, month, year } = parseDateParts(value);
  const date = new Date(year, month, day + days);
  return formatDate(date.getFullYear(), date.getMonth(), date.getDate());
}

// 그 날짜가 들어 있는 주의 일요일.
export function startOfWeek(value: string) {
  const { day, month, year } = parseDateParts(value);
  return addDays(value, -new Date(year, month, day).getDay());
}

export function buildWeekCells(weekStart: string) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index);
    return { date, day: parseDateParts(date).day, inMonth: true };
  });
}

// "2026년 10월 11~17일", 달이 걸치면 "9월 27일 ~ 10월 3일".
export function weekLabel(weekStart: string) {
  const start = parseDateParts(weekStart);
  const end = parseDateParts(addDays(weekStart, 6));
  if (start.month === end.month) return `${start.year}년 ${start.month + 1}월 ${start.day}~${end.day}일`;
  return `${start.month + 1}월 ${start.day}일 ~ ${end.month + 1}월 ${end.day}일`;
}

// "10월 11일 (일)"
export function dayLabel(value: string) {
  const { day, month, year } = parseDateParts(value);
  return `${month + 1}월 ${day}일 (${weekdayLabels[new Date(year, month, day).getDay()]})`;
}

// 14일(월)처럼 달 없이 짧게. 좁은 줄에 날짜 여러 개를 늘어놓을 때 쓴다.
export function shortDayLabel(value: string) {
  const { day, month, year } = parseDateParts(value);
  return `${day}일(${weekdayLabels[new Date(year, month, day).getDay()]})`;
}

export function formatDateDisplay(value: string) {
  const { day, month, year } = parseDateParts(value);
  const date = new Date(year, month, day);
  return `${year}. ${month + 1}. ${day}.(${weekdayLabels[date.getDay()]})`;
}

export function formatSelectedDateTitle(value: string) {
  const { day, month, year } = parseDateParts(value);
  const date = new Date(year, month, day);
  return `${month + 1}. ${day}. ${weekdayLabels[date.getDay()]}`;
}

export function normalizeDate(value: string, fallback: string) {
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

export function normalizeEndDate(value: string, startDate: string) {
  const normalized = normalizeDate(value, startDate);
  const start = dateTime(startDate);
  const end = dateTime(normalized);
  return typeof start === 'number' && typeof end === 'number' && end >= start ? normalized : startDate;
}

export function normalizeTime(value: string) {
  const trimmed = value.trim();
  if (/^\d{1,2}$/.test(trimmed)) return `${trimmed.padStart(2, '0')}:00`;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return '09:00';
  const hour = Math.max(0, Math.min(23, Number(match[1])));
  const minute = Math.max(0, Math.min(59, Number(match[2])));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function parseTimeParts(value: string) {
  const normalized = normalizeTime(value);
  const [hour, minute] = normalized.split(':');
  const nearestMinute = minuteOptions.includes(minute)
    ? minute
    : minuteOptions.reduce((closest, option) => (
      Math.abs(Number(option) - Number(minute)) < Math.abs(Number(closest) - Number(minute)) ? option : closest
    ), minuteOptions[0]);
  return { hour, minute: nearestMinute };
}

export function addMinutesToDateTime(date: string, timeValue: string, minutes: number) {
  const base = new Date(`${date}T${normalizeTime(timeValue)}:00`);
  base.setMinutes(base.getMinutes() + minutes);
  return {
    date: formatDate(base.getFullYear(), base.getMonth(), base.getDate()),
    time: `${String(base.getHours()).padStart(2, '0')}:${String(base.getMinutes()).padStart(2, '0')}`,
  };
}

// 기본 종료 시각용: 시작 + 분이 자정을 넘으면 그날 23:59로 자릅니다. 자정을 넘는 일정은 종료 시각을 직접 골라서 만듭니다.
export function addMinutesWithinDay(date: string, timeValue: string, minutes: number) {
  const end = addMinutesToDateTime(date, timeValue, minutes);
  return end.date === date ? end : { date, time: '23:59' };
}

export function compareDateTime(startDate: string, startTime: string, endDate: string, endTime: string) {
  const start = new Date(`${startDate}T${normalizeTime(startTime)}:00`).getTime();
  const end = new Date(`${endDate}T${normalizeTime(endTime)}:00`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return start - end;
}

export function durationMinutes(startDate: string, startTime: string, endDate: string, endTime: string) {
  return Math.round(-compareDateTime(startDate, startTime, endDate, endTime) / 60000);
}

// 날짜만 옮길 때의 새 종료: 시각과 일정 길이는 그대로(DateTimePicker의 시작 옮기기와 같게, 길이가 0 이하면 1시간).
export function endAfterMove(date: string, startDate: string, startTime: string, endDate: string, endTime: string) {
  const duration = durationMinutes(startDate, startTime, endDate, endTime);
  return addMinutesToDateTime(date, startTime, duration > 0 ? duration : 60);
}

// 매주 반복에 요일이 하나뿐이면 옮긴 날의 요일로(안 바꾸면 옮긴 날엔 일정이 안 생김). 여러 요일이면 그대로.
export function weekdaysAfterMove(date: string, weekdays: number[]) {
  if (weekdays.length !== 1) return weekdays;
  const { day, month, year } = parseDateParts(date);
  return [new Date(year, month, day).getDay()];
}

// 날짜별 날씨에서 맑은 날(맑음·구름 조금)만 가까운 순으로. 야외 일정 입력 창의 날짜 후보로 쓴다.
export function clearDays(byDate: Record<string, CalendarDailyWeather | undefined> = {}, limit = 4) {
  return Object.keys(byDate).filter((date) => byDate[date]?.kind === 'clear' || byDate[date]?.kind === 'partlyCloudy').sort().slice(0, limit);
}

// 끝나는 시각만 고른 경우: 시작 시각과 같거나 이르면 다음 날로 본다(예: 23:00 시작, 01:00 종료).
export function endForTime(startDate: string, startTime: string, endTime: string) {
  const sameDay = compareDateTime(startDate, startTime, startDate, endTime) < 0;
  return { date: sameDay ? startDate : stepDatePart(startDate, 'day', 1), time: normalizeTime(endTime) };
}

export function formatDuration(minutes: number) {
  if (minutes <= 0) return '';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}분`;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}

function clampDay(year: number, month: number, day: number) {
  return Math.min(day, new Date(year, month + 1, 0).getDate());
}

export function stepDatePart(value: string, unit: 'year' | 'month' | 'day', direction: 1 | -1) {
  const parts = parseDateParts(value);
  if (unit === 'day') {
    const date = new Date(parts.year, parts.month, parts.day + direction);
    return formatDate(date.getFullYear(), date.getMonth(), date.getDate());
  }
  if (unit === 'month') {
    const date = new Date(parts.year, parts.month + direction, 1);
    date.setDate(clampDay(date.getFullYear(), date.getMonth(), parts.day));
    return formatDate(date.getFullYear(), date.getMonth(), date.getDate());
  }
  return formatDate(parts.year + direction, parts.month, clampDay(parts.year + direction, parts.month, parts.day));
}

export function isDateInEventRange(date: string, event: CalendarEvent) {
  const target = dateTime(date);
  const start = dateTime(event.date);
  const end = dateTime(event.endDate ?? event.date);
  if (typeof target !== 'number' || typeof start !== 'number' || typeof end !== 'number') return date === event.date;
  return target >= start && target <= end;
}

export function eventRangeLength(event: CalendarEvent) {
  const start = dateTime(event.date);
  const end = dateTime(event.endDate ?? event.date);
  if (typeof start !== 'number' || typeof end !== 'number') return 1;
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
}

export function eventDateLabel(event: CalendarEvent) {
  const endDate = event.endDate && event.endDate !== event.date ? event.endDate : '';
  return endDate ? `${event.date}~${endDate}` : event.date;
}

// 일정 종류 색(홈 캡슐·캘린더·위젯 공통). 밝은 색이라 위에 얹는 글자는 EVENT_TEXT_COLOR
const EVENT_TONES: Record<CalendarEvent['activityType'], string> = { indoor: '#FFB877', outdoor: '#7EDCA8', transit: '#8FC1FF' };
export const EVENT_TEXT_COLOR = '#1C1C22';

export function eventTone(event: Pick<CalendarEvent, 'activityType'>) {
  return EVENT_TONES[event.activityType] ?? EVENT_TONES.indoor;
}

// 새 일정의 기본 시작: 오늘이면 다음 정시, 다른 날은 오전 9시.
// 밤(다음 정시가 23시 이후·자정 넘김)에는 내일 오전 9시, 새벽(7시 전)에는 오늘 오전 9시(밤 11시에 0시 일정이 잡히던 것)
export function nextWholeHourDateTime(selectedDate: string, now = new Date()) {
  const todayDate = formatDate(now.getFullYear(), now.getMonth(), now.getDate());
  if (selectedDate !== todayDate) return { date: selectedDate, time: '09:00' };
  const hour = now.getHours() + (now.getMinutes() > 0 || now.getSeconds() > 0 || now.getMilliseconds() > 0 ? 1 : 0);
  if (hour >= 23) return { date: addDays(todayDate, 1), time: '09:00' };
  if (hour < 7) return { date: todayDate, time: '09:00' };
  return { date: todayDate, time: `${String(hour).padStart(2, '0')}:00` };
}

// from에서 to까지 며칠(같은 날 0, 지난 날은 음수). 날짜 글자 'YYYY-MM-DD'끼리
export function daysUntil(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

// 일정 입력 창의 비·눈 줄: 일정 시간과 겹치는지 알려 준다. 시각이 없는 먼 날짜(중기예보)는 빈 문자열.
export function eventPrecipitationText(weather: CalendarDailyWeather | undefined, startMinutes: number, endMinutes: number) {
  if (!weather?.hours?.length) return '';
  const word = weather.kind === 'snow' ? '눈' : weather.kind === 'thunder' ? '천둥·번개' : '비';
  const overlap = weather.hours.filter((hour) => hour * 60 < endMinutes && (hour + 1) * 60 > startMinutes);
  if (overlap.length) return `일정 시간에 ${word} 예보 · ${Math.min(...overlap)}~${Math.max(...overlap) + 1}시`;
  return `일정 시간엔 ${word} 없어요 · ${weather.time}에 ${word}`;
}

// 문구 속 시각을 알림용으로: '14:00~16:00' → '오후 2:00~4:00', '11:00~13:00' → '오전 11:00~오후 1:00'.
export function clockText(text: string) {
  return text
    .replace(/(\d{1,2}):(\d{2})/g, (_, hour, minute) => `${Number(hour) < 12 ? '오전' : '오후'} ${Number(hour) % 12 || 12}:${minute}`)
    .replace(/(오전|오후)( \d+:\d+~)\1 /g, '$1$2');
}

export function isLocationResolved(event: CalendarEvent) {
  return typeof event.locationLat === 'number' && typeof event.locationLng === 'number';
}

// 검색으로 고른 가게·건물은 그 이름을, 지도·측정소로 고른 곳은 동네 이름을. 빈 문자열이면 다음 값으로 넘어갑니다.
export function eventLocationName(event: CalendarEvent) {
  if (!event.location) return '';
  if (!isLocationResolved(event)) return event.location;
  return (event.locationSource === 'naver_local' ? event.location : '') || event.locationRegion || event.locationCity || event.location;
}

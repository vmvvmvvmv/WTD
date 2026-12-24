import type { CalendarEvent } from '../../types/calendar';
import type { OutingHour } from './bestOutingWindow';

const LAST_HOUR = 22;

const hourOfTime = (time: string) => Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;

// 오늘 안에서 일정이 차지하는 시각. 어제부터면 0시부터, 내일로 넘어가면 24시까지, 끝 시각이 없으면 한 시간.
export function eventHours(event: Pick<CalendarEvent, 'date' | 'endDate' | 'endTime' | 'time'>, today: string) {
  const start = event.date < today ? 0 : hourOfTime(event.time);
  const end = (event.endDate ?? event.date) > today ? 24 : event.endTime ? hourOfTime(event.endTime) : Math.min(24, start + 1);
  return { end: Math.max(start, end), start };
}

// 기상·일정·수면을 시간 순서로. 수면이 기상보다 이르면 자정을 넘긴 것이라 맨 뒤. 시각이 같으면 기상은 일정 앞, 수면은 뒤.
// free: 앞의 것들이 모두 끝나고 비는 시간이 있는지
export function dayOrder<T extends { end: number; start: number }>(events: T[], frame: { sleep: string; wake: string }) {
  const wake = hourOfTime(frame.wake);
  const sleep = hourOfTime(frame.sleep) + (frame.sleep <= frame.wake ? 24 : 0);
  const rows = [
    { end: wake, kind: 'wake' as const, start: wake },
    ...events.map((event) => ({ end: event.end, event, kind: 'event' as const, start: event.start })),
    { end: sleep, kind: 'sleep' as const, start: sleep },
  ].sort((a, b) => a.start - b.start);
  return rows.map((row, index) => ({ ...row, free: row.start > Math.max(...rows.slice(0, index).map((before) => before.end)) }));
}

// 일정 시간 중 가장 나쁜 미세먼지. 시간별 예보가 없는 시각뿐이면 undefined
export function worstDust(hours: OutingHour[], { end, start }: { end: number; start: number }) {
  const values = hours.flatMap((item) => (item.pm10 !== undefined && item.hour < end && item.hour + 1 > start ? [item.pm10] : []));
  return values.length > 0 ? Math.max(...values) : undefined;
}

// 산책 추천 이름: '아침 산책 추천'. 시작 시각으로 부름
export const walkTitle = (startHour: number) => `${startHour < 11 ? '아침' : startHour < 17 ? '낮' : startHour < 20 ? '저녁' : '밤'} 산책 추천`;

// 캡슐 높이: 한 시간 52, 두 시간 86. 아주 짧거나 긴 일정은 읽기 좋은 범위에서 멈춤
export const capsuleHeight = ({ end, start }: { end: number; start: number }) => Math.round(Math.min(120, Math.max(50, 18 + (end - start) * 34)));

// 밤 10시 전 처음 나빠지는 때: '19시부터 비', '15~17시 비', 이미 나쁘면 '18시까지 비'. 없으면 undefined
export function badTimeText(hours: OutingHour[], nowHour: number) {
  const open = hours.filter((item) => item.hour >= nowHour && item.hour < LAST_HOUR);
  const index = open.findIndex((item) => item.badReason);
  if (index < 0) return undefined;
  const { badReason, hour: start } = open[index];
  let end = start;
  while (open[index + end - start]?.hour === end && open[index + end - start].badReason === badReason) end += 1;
  if (start <= nowHour) return `${end >= LAST_HOUR ? '밤' : `${end}시`}까지 ${badReason}`;
  return end >= LAST_HOUR ? `${start}시부터 ${badReason}` : `${start}~${end}시 ${badReason}`;
}

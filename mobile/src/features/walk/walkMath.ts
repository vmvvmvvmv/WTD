import type { CalendarEvent } from '../../types/calendar';
import type { StepMinute } from './stepLog';

// 어느 일정의 걸음인지와 칼로리. 근거와 예는 docs/superpowers/specs/2026-12-25-walk-log-design.md '계산'.
export type WalkSpan = { id: string; start: number; end: number };
// load: 강도 × 분의 합. 몸무게를 곱하기 전 값이라 몸무게를 바꿔도 다시 읽지 않고 칼로리만 계산한다.
export type WalkSum = { steps: number; meters: number; walkMinutes: number; load: number };

export const MIN_STEPS = 500;
const HOUR = 3_600_000;

// 자전거는 페달이 걸음으로 잡혀 걸음 수로는 못 거른다.
const CYCLING = /자전거|라이딩|사이클|따릉이/;

// 걸음을 붙일 일정의 시간. 대상이 아니면 null
export function walkSpan(event: CalendarEvent): WalkSpan | null {
  if (event.activityType !== 'outdoor' || CYCLING.test(event.title)) return null;
  const at = (date: string, time: string) => new Date(`${date}T${time}:00`).getTime();
  const start = at(event.date, event.time);
  const lastDay = event.endDate ?? event.date;
  const end = event.endTime ? at(lastDay, event.endTime) : at(lastDay, event.time) + HOUR;
  return end > start && end - start <= 24 * HOUR ? { end, id: event.id, start } : null;
}

// 1분은 한 일정에만: 겹치면 더 짧은 일정, 길이가 같으면 먼저 시작한 일정
export function assignSteps(spans: WalkSpan[], minutes: StepMinute[]) {
  const order = [...spans].sort((a, b) => (a.end - a.start) - (b.end - b.start) || a.start - b.start);
  const assigned = new Map<string, StepMinute[]>();
  for (const minute of minutes) {
    const owner = order.find((span) => minute.start >= span.start && minute.start < span.end);
    if (owner) assigned.set(owner.id, [...(assigned.get(owner.id) ?? []), minute]);
  }
  return assigned;
}

// 1분 20걸음 미만은 차·버스의 흔들림으로 보고 뺀다. 거리는 걸음마다 1.5m까지만(차로 간 거리가 섞이지 않게).
export function sumSteps(minutes: StepMinute[]): WalkSum {
  const sum: WalkSum = { load: 0, meters: 0, steps: 0, walkMinutes: 0 };
  for (const minute of minutes) {
    const pace = minute.steps / minute.minutes;
    if (pace < 20) continue;
    sum.steps += minute.steps;
    sum.meters += Math.min(minute.meters, minute.steps * 1.5);
    if (pace >= 40) sum.walkMinutes += minute.minutes;
    sum.load += (pace < 100 ? (3 * pace) / 100 : Math.min(9, 3 + (pace - 100) / 10)) * minute.minutes;
  }
  return sum;
}

export const walkKcal = (load: number, kg: number) => Math.round((load * kg) / 600) * 10;

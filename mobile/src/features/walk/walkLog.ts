import type { CalendarEvent } from '../../types/calendar';
import type { StepMinute } from './stepLog';
import { assignSteps, sumSteps, walkSpan } from './walkMath';
import type { WalkRecord } from './walkViews';

// 걸음 기록. 이 휴대폰에만 저장하고 서버·AI·위젯·알림으로 보내지 않는다.
export type WalkLog = { enabled: boolean; kg: number | null; records: Record<string, WalkRecord> };
export const EMPTY_WALK_LOG: WalkLog = { enabled: false, kg: null, records: {} };

// 구글이 10일치만 두므로 하루 여유를 두고 읽는다.
export const READ_DAYS = 9;

const validKg = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 20 && (value as number) <= 300;

// 비우면 null(칼로리 없이 걸음만), 범위 밖이면 undefined
export function parseKg(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  return /^\d+$/.test(value) && validKg(Number(value)) ? Number(value) : undefined;
}

const NUMBERS = ['start', 'end', 'steps', 'meters', 'walkMinutes', 'load'] as const;
const isRecord = (value: unknown): value is WalkRecord => {
  const record = value as WalkRecord | null;
  return !!record && typeof record.id === 'string' && NUMBERS.every((key) => Number.isFinite(record[key]))
    && (record.weather === undefined || typeof record.weather?.label === 'string');
};

export function parseWalkLog(raw: string | null): WalkLog {
  try {
    const parsed = JSON.parse(raw ?? 'null') as Partial<WalkLog> | null;
    return {
      enabled: parsed?.enabled === true,
      kg: validKg(parsed?.kg) ? parsed.kg : null,
      records: Object.fromEntries(Object.entries(parsed?.records ?? {}).filter(([, record]) => isRecord(record))),
    };
  } catch {
    return EMPTY_WALK_LOG;
  }
}

// 새로 읽은 걸음을 저장된 기록에 합친다. unreadable: 일정 파일을 못 읽어 목록이 비어 보이는 상태라 아무것도 지우지 않는다.
export function mergeWalkRecords({ events, minutes, now, records, unreadable }: {
  events: CalendarEvent[]; minutes: StepMinute[]; now: number; records: WalkLog['records']; unreadable: boolean;
}): WalkLog['records'] {
  if (unreadable) return records;
  const spans = new Map(events.flatMap((event) => { const span = walkSpan(event); return span ? [[event.id, span] as const] : []; }));
  const assigned = assignSteps([...spans.values()], minutes);
  const next: WalkLog['records'] = {};
  for (const { id } of events) {
    const saved = records[id];
    const span = spans.get(id);
    if (span && span.end > now) continue;
    if (!span || span.start < now - READ_DAYS * 86_400_000) {
      if (saved) next[id] = saved;
      continue;
    }
    const sameTime = saved?.start === span.start && saved.end === span.end;
    // 권한이 없으면 오류 없이 빈 목록이 온다. 이 시간에 읽힌 것이 하나도 없으면 저장한 값을 믿는다.
    if (minutes.some((minute) => minute.start >= span.start && minute.start < span.end)) {
      next[id] = { ...span, ...sumSteps(assigned.get(id) ?? []), ...(sameTime && saved.weather ? { weather: saved.weather } : {}) };
    } else if (sameTime) {
      next[id] = saved;
    }
  }
  return next;
}

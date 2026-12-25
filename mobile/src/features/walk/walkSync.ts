import type { CalendarEvent } from '../../types/calendar';
import type { WeatherHourlyItem } from '../../types/weather';
import { toNumber } from '../../utils/format';
import { getWeatherVisualKind } from '../../utils/weather';
import type { StepMinute } from './stepLog';
import { mergeWalkRecords, READ_DAYS, type WalkLog } from './walkLog';
import { MIN_STEPS, type WalkSpan } from './walkMath';
import type { WalkRecord } from './walkViews';

// 걸음을 한 번 읽어 기록에 합친다. 걸음부터 넘기고, 날씨는 받는 대로 한 번 더 넘긴다(인터넷이 느려도 걸음은 바로 보이게).
// 구독보다 읽기가 먼저: 구글 안내에 구독을 갱신한 뒤의 기록만 보인다고 적혀 있다.
export async function syncWalkOnce({ apply, events, isCurrent, now, read, records, subscribe, unreadable, weatherOf }: {
  apply: (records: WalkLog['records']) => void;
  events: CalendarEvent[];
  isCurrent: () => boolean;
  now: number;
  read: (from: number, to: number) => Promise<StepMinute[]>;
  records: WalkLog['records'];
  subscribe: () => Promise<void>;
  unreadable: boolean;
  weatherOf: (event: CalendarEvent, span: WalkSpan) => Promise<WalkRecord['weather']>;
}) {
  const from = now - READ_DAYS * 86_400_000;
  const minutes = await read(from, now).catch(() => null);
  if (!minutes || !isCurrent()) return;
  const merged = mergeWalkRecords({ events, minutes, now, records, unreadable });
  apply(merged);
  await subscribe().catch(() => undefined);

  const missing = events.filter(({ id }) => merged[id] && merged[id].start >= from && merged[id].steps >= MIN_STEPS && !merged[id].weather);
  const found = await Promise.all(missing.map(async (event) => {
    const weather = await weatherOf(event, merged[event.id]).catch(() => undefined);
    return weather ? [[event.id, { ...merged[event.id], weather }] as const] : [];
  }));
  if (found.flat().length && isCurrent()) apply({ ...merged, ...Object.fromEntries(found.flat()) });
}

// 일정 시간의 날씨: 비나 눈이 있었으면 그것, 없으면 시작 시각 것
export function weatherDuring(items: WeatherHourlyItem[], { end, start }: Pick<WalkSpan, 'end' | 'start'>): WalkRecord['weather'] {
  const during = items.filter((item) => {
    const day = item.date || item.measuredAt?.slice(0, 10);
    const hour = item.hour?.slice(0, 2) ?? item.measuredAt?.slice(11, 13);
    const from = new Date(`${day}T${hour}:00:00`).getTime();
    return !!item.label && from < end && from + 3_600_000 > start;
  });
  const item = during.find(({ label }) => ['rain', 'snow'].includes(getWeatherVisualKind(label))) ?? during[0];
  if (!item?.label) return undefined;
  const temperature = toNumber(item.temperature);
  return { label: item.label, ...(typeof temperature === 'number' ? { temperature } : {}) };
}

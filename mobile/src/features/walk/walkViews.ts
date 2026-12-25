import { addDays, eventLocationName } from '../../components/calendar/calendarUtils';
import type { CalendarEvent } from '../../types/calendar';
import { getWeatherVisualKind, type WeatherVisualKind } from '../../utils/weather';
import { MIN_STEPS, walkKcal, walkSpan, type WalkSpan, type WalkSum } from './walkMath';

// 건강 탭에 보여 줄 모양으로 묶기. 저장된 기록에는 걸음만 있고 제목·시간은 지금 일정에서 가져온다.
export type WalkRecord = WalkSum & WalkSpan & { weather?: { label: string; temperature?: number } };
export type WalkRow = { record: WalkRecord; title: string; date: string; timeLabel: string; place?: string; kcal?: number };

export function walkRows(records: Record<string, WalkRecord>, events: CalendarEvent[], kg: number | null): WalkRow[] {
  return events
    .flatMap((event) => {
      const record = records[event.id];
      if (!record || record.steps < MIN_STEPS || !walkSpan(event)) return [];
      return [{
        date: event.date,
        place: eventLocationName(event) || undefined,
        record,
        timeLabel: event.endTime ? `${event.time}~${event.endTime}` : event.time,
        title: event.title,
        ...(kg === null ? {} : { kcal: walkKcal(record.load, kg) }),
      }];
    })
    .sort((a, b) => b.record.start - a.record.start);
}

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

export function weekOf(rows: WalkRow[], sunday: string) {
  const last = addDays(sunday, 6);
  const inWeek = rows.filter((row) => row.date >= sunday && row.date <= last);
  const walked = [...new Set(inWeek.map((row) => row.date))];
  const kcals = inWeek.flatMap((row) => row.kcal ?? []);
  return {
    count: inWeek.length,
    days: walked.map((date) => ({ date, rows: inWeek.filter((row) => row.date === date) })),
    steps: total(inWeek.map((row) => row.record.steps)),
    walked,
    ...(kcals.length ? { kcal: total(kcals) } : {}),
  };
}

const WEATHER_KINDS: WeatherVisualKind[] = ['clear', 'cloudy', 'rain', 'snow'];

// 최근 28일, 날씨마다 일정 하나당 평균 걸음. 견줄 날씨가 둘은 있어야 보여 준다.
export function weatherAverages(rows: WalkRow[], today: string): { kind: WeatherVisualKind; steps: number }[] {
  const from = addDays(today, -27);
  const recent = rows.filter((row) => row.date >= from && row.date <= today);
  const averages = WEATHER_KINDS.flatMap((kind) => {
    const steps = recent.filter(({ record }) => record.weather && getWeatherVisualKind(record.weather.label) === kind).map((row) => row.record.steps);
    return steps.length ? [{ kind, steps: Math.round(total(steps) / steps.length) }] : [];
  });
  return averages.length < 2 ? [] : averages;
}

// 제목이 같은 바로 앞 일정. rows는 최근 것부터
export function previousSame(rows: WalkRow[], row: WalkRow) {
  return rows.find((other) => other.title === row.title && other.record.start < row.record.start);
}

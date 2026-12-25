import { type BestOutingWindow, findBestOutingWindow, type OutingHour } from '../dashboard/bestOutingWindow';

export type WalkTip = { date: string; endHour: number; label?: string; pm10?: number; startHour: number; temperature?: number };

const tipOf = (date: string, window: BestOutingWindow | null): WalkTip | null => window && {
  date, endHour: window.endHour, label: window.weatherLabel, pm10: window.pm10, startHour: window.startHour, temperature: window.temperature,
};

// 걷기 좋은 시간: 오늘 남은 시간에서 먼저 찾고 없으면 내일. 일정으로 넣을 수 있게 이미 시작한 시각은 뺀다.
export function walkTip({ clockHour, today, tomorrow }: {
  clockHour: number;
  today: { date: string; hours: OutingHour[] };
  tomorrow: { date: string; hours: OutingHour[] };
}): WalkTip | null {
  return tipOf(today.date, findBestOutingWindow({ hours: today.hours, nowHour: clockHour + 1 }))
    ?? tipOf(tomorrow.date, findBestOutingWindow({ hours: tomorrow.hours, nowHour: 0 }));
}

import { addDays } from '../../components/calendar/calendarUtils';
import { walkKcal } from './walkMath';
import type { WalkRow } from './walkViews';

export const KG_MIN = 20;
export const KG_MAX = 300;
// 몸무게를 처음 고를 때 눈금이 서 있는 자리
export const KG_START = 65;

// 구름 언덕에 보이는 눈금만(가운데에서 14kg까지). angle은 언덕 꼭대기에서 기운 각도
export function hillTicks(at: number) {
  const from = Math.max(KG_MIN, Math.ceil(at - 14));
  const to = Math.min(KG_MAX, Math.floor(at + 14));
  return Array.from({ length: to - from + 1 }, (_, index) => ({ angle: (from + index - at) * 1.5, value: from + index }));
}

// 켜기 창의 휴대폰 그림에 넣는 견본(건강 탭 9안 시안과 같은 값). 저장하지 않는다.
export function sampleWalkRows(sunday: string): WalkRow[] {
  return ([
    [4, '산책', '09:00~10:00', '흐림', 5250, 157.5],
    [3, '한강 걷기', '15:00~16:30', '맑음', 8020, 240],
    [1, '점심 산책', '12:30~13:00', '구름 조금', 2760, 83],
  ] as const).map(([day, title, timeLabel, label, steps, load]) => ({
    date: addDays(sunday, day),
    kcal: walkKcal(load, KG_START),
    record: { end: 0, id: title, load, meters: 0, start: 0, steps, walkMinutes: 0, weather: { label } },
    timeLabel,
    title,
  }));
}

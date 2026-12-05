import type { CalendarRiskResult } from '../components/calendar/calendarRiskEvaluator';
import type { AirQualityGrade } from '../features/airQuality/airQualityGrade';
import type { CalendarEvent } from '../types/calendar';

// 위젯 왼쪽은 미세먼지 등급 색(진하게), 오른쪽은 같은 계열의 옅은 색. 칸 안에 칸·배지 상자는 두지 않는다.
type Hex = `#${string}`;
export type WidgetPalette = { left: Hex; leftSub: Hex; right: Hex; rightText: Hex; rightSub: Hex; accent: Hex; warn: Hex };

const LIGHT: Record<'blue' | 'amber' | 'red', WidgetPalette> = {
  blue: { accent: '#185FA5', left: '#185FA5', leftSub: '#B5D4F4', right: '#E6F1FB', rightSub: '#185FA5', rightText: '#042C53', warn: '#A32D2D' },
  amber: { accent: '#633806', left: '#854F0B', leftSub: '#FAC775', right: '#FAEEDA', rightSub: '#854F0B', rightText: '#412402', warn: '#854F0B' },
  red: { accent: '#791F1F', left: '#A32D2D', leftSub: '#F7C1C1', right: '#FCEBEB', rightSub: '#A32D2D', rightText: '#501313', warn: '#A32D2D' },
};
const DARK: Record<'blue' | 'amber' | 'red', WidgetPalette> = {
  blue: { accent: '#B5D4F4', left: '#0C447C', leftSub: '#85B7EB', right: '#042C53', rightSub: '#85B7EB', rightText: '#E6F1FB', warn: '#F09595' },
  amber: { accent: '#FAC775', left: '#633806', leftSub: '#FAC775', right: '#412402', rightSub: '#EF9F27', rightText: '#FAEEDA', warn: '#FAC775' },
  red: { accent: '#F7C1C1', left: '#791F1F', leftSub: '#F7C1C1', right: '#501313', rightSub: '#F09595', rightText: '#FCEBEB', warn: '#F7C1C1' },
};

export function widgetPalette(grade: AirQualityGrade, dark: boolean) {
  const tone = grade === 'bad' ? 'amber' : grade === 'veryBad' ? 'red' : 'blue';
  return (dark ? DARK : LIGHT)[tone];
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

// 오른쪽 둘째 줄: "부적합 · 비 60%" 처럼 판단과 이유 하나.
export function widgetRiskLine(risk: CalendarRiskResult) {
  const reason = typeof risk.rainProbability === 'number' && risk.rainProbability >= 30
    ? `비 ${Math.round(risk.rainProbability)}%`
    : typeof risk.pm10 === 'number' && risk.pm10 > 80 ? '먼지 나쁨' : '';
  return reason ? `${risk.badge} · ${reason}` : risk.badge;
}

// 오른쪽 셋째 줄: 옮기기 제안이 있으면 그 시간, 없으면 빈 칸. 실제로 옮기는 건 앱에서 확인 후에 한다.
export function widgetSuggestionLine(risk: CalendarRiskResult) {
  const suggestion = risk.rainFreeSuggestion;
  if (!suggestion) return '';
  return suggestion.date ? '하루 미루면 피할 수 있어요' : `${suggestion.time}로 옮기면 피할 수 있어요`;
}

// "부산 대신동" → "대신동". 좁은 왼쪽 칸에서 잘리지 않게 동 이름만 쓴다.
export function shortRegionLabel(label: string) {
  return label.trim().split(/\s+/).pop() ?? label;
}

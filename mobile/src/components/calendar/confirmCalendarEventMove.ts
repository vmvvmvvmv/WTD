import { askConfirm } from '../shared/ConfirmSheet';

import type { CalendarEvent } from '../../types/calendar';
import type { RainFreeSuggestion } from './calendarRiskEvaluator';

export function suggestionRangeText(suggestion: RainFreeSuggestion) {
  return `${suggestion.date ? `${suggestion.date.slice(5)} ` : ''}${suggestion.time}${suggestion.endTime ? `~${suggestion.endTime}` : ''}`;
}

export const movedEvent = (event: CalendarEvent, suggestion: Pick<RainFreeSuggestion, 'date' | 'endTime' | 'time'>): CalendarEvent => ({
  ...event,
  date: suggestion.date ?? event.date,
  endDate: suggestion.date && event.endDate ? suggestion.date : event.endDate,
  endTime: suggestion.endTime ?? event.endTime,
  time: suggestion.time,
});

// 날씨를 피하는 시간 제안을 누르면 확인하고 그 회차만 옮긴다(반복 일정도 회차마다 따로 저장돼 있음). 캘린더·홈 공통.
export function confirmCalendarEventMove(event: CalendarEvent, suggestion: RainFreeSuggestion, update: (event: CalendarEvent) => void) {
  askConfirm('일정 시간 옮기기', `'${event.title}' 일정을 ${suggestionRangeText(suggestion)}로 옮길까요?`, [
    { style: 'cancel', text: '취소' },
    { onPress: () => update(movedEvent(event, suggestion)), description: '날짜와 시간만 바뀌어요', text: '옮기기' },
  ], 'schedule');
}

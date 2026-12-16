import { askConfirm } from '../shared/ConfirmSheet';

import type { CalendarEvent } from '../../types/calendar';

// 일정 삭제 전 확인. 반복 일정이면 "이 일정만 / 이후 일정 모두"를 고르게 한다(캘린더·홈 공통).
export function confirmCalendarEventRemoval(event: CalendarEvent, actions: { removeFollowing: () => void; removeOne: () => void }) {
  const cancel = { style: 'cancel' as const, text: '취소' };
  const day = `${Number(event.date.slice(5, 7))}월 ${Number(event.date.slice(8, 10))}일`;
  if (!event.repeatGroupId) {
    askConfirm('일정 삭제', `'${event.title}' 일정을 삭제할까요?`, [
      cancel,
      { description: '지운 일정은 되돌릴 수 없어요', onPress: actions.removeOne, style: 'destructive', text: '삭제' },
    ], 'delete');
    return;
  }
  askConfirm('반복 일정 삭제', `'${event.title}' 반복 일정을 어떻게 삭제할까요?`, [
    cancel,
    { description: `${day} 하나만 지워요`, onPress: actions.removeOne, style: 'destructive', text: '이 일정만' },
    { description: `${day}부터 뒤로 전부 지워요`, onPress: actions.removeFollowing, style: 'destructive', text: '이후 일정 모두' },
  ], 'delete');
}

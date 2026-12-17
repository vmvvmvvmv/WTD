import { useMemo } from 'react';
import { PanResponder } from 'react-native';

type Params = {
  isExpanded: boolean;
  onDismiss: () => void;
  onExpandStateChange?: (expanded: boolean) => void;
  // 좌우로 밀면 다음 날(-1: 오른쪽으로 밀어 전날, 1: 왼쪽으로 밀어 다음 날)
  onSwipeDate?: (direction: -1 | 1) => void;
};

// 날짜 창 끌기: 아래로 끌면 닫고(크게 보기 중이면 작게), 위로 끌면 크게, 좌우로 밀면 다른 날.
// 일정 목록(세로 스크롤) 위에서는 목록이 먼저 세로 움직임을 가져가므로, 세로 끌기는 머리 부분에서만 먹힘.
export function useCalendarDaySheetDrag({ isExpanded, onDismiss, onExpandStateChange, onSwipeDate }: Params) {
  return useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => {
      const horizontal = Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5;
      return (!!onSwipeDate && horizontal) || (Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx));
    },
    onPanResponderRelease: (_, gesture) => {
      if (onSwipeDate && Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
        if (gesture.dx < -50 || gesture.vx < -0.5) onSwipeDate(1);
        else if (gesture.dx > 50 || gesture.vx > 0.5) onSwipeDate(-1);
        return;
      }
      if (gesture.dy < -34 || gesture.vy < -0.7) {
        onExpandStateChange?.(true);
        return;
      }

      if (gesture.dy > 34 || gesture.vy > 0.7) {
        if (isExpanded) onExpandStateChange?.(false);
        else onDismiss();
      }
    },
  }).panHandlers, [isExpanded, onDismiss, onExpandStateChange, onSwipeDate]);
}

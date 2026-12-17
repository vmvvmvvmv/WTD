import { useEffect, useState } from 'react';
import { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

// 카드 최대 높이의 하한(작은 화면에서도 일정 한두 개는 보이게)
const DAY_CARD_MIN_HEIGHT = 300;
const EASING = Easing.out(Easing.cubic);

// 날짜 창(그날 날씨·일정)을 달력 위에 떠 있는 카드로 보여 줍니다(삼성 캘린더처럼). 뒤는 어둡게, 달력은 그대로 둡니다.
// progress: 날짜를 고르면 카드가 살짝 커지며 나타나고, 닫으면 흐려지며 사라집니다.
// Reanimated로 화면 스레드에서 돌려 JS가 바쁠 때도 끊기지 않게 합니다.
export function useCalendarDaySheet(panelHeight: number) {
  const reduceMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const [shouldRender, setShouldRender] = useState(false);
  const progress = useSharedValue(0);

  // 카드는 내용만큼 커지고 최대 화면의 3/4쯤(최대 620). 위치는 그 최대 크기 기준 가운데에 고정해, 날을 넘겨 높이가 바뀌어도 위끝이 움직이지 않게 합니다.
  const height = Math.min(620, Math.max(DAY_CARD_MIN_HEIGHT, Math.round(panelHeight * 0.74)), Math.max(0, panelHeight - 32));
  const top = Math.max(16, Math.round((panelHeight - height) / 2));

  const close = () => setIsOpen(false);
  const finishClose = () => setShouldRender(false);

  if (isOpen && !shouldRender) setShouldRender(true);
  useEffect(() => {
    if (isOpen) {
      progress.value = reduceMotion ? 1 : withTiming(1, { duration: 200, easing: EASING });
      return;
    }
    if (reduceMotion) {
      progress.value = 0;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- '애니메이션 줄이기'면 닫는 애니메이션 없이 그 자리에서 정리한다(애니메이션이 끝날 때 부르는 정리와 같은 함수)
      finishClose();
      return;
    }
    progress.value = withTiming(0, { duration: 160, easing: EASING }, (finished) => {
      if (finished) scheduleOnRN(finishClose);
    });
  }, [isOpen, progress, reduceMotion]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => ({
    maxHeight: height,
    opacity: progress.value,
    top,
    transform: [{ scale: 0.96 + 0.04 * progress.value }],
  }));
  return { backdropStyle, close, isOpen, setIsOpen, sheetStyle, shouldRender };
}

import { useState } from 'react';

import { saveCalendarTipSeen, saveTutorialSeen } from '../storage/appStorage';
import type { TabKey } from '../types/navigation';

// 첫 시작 흐름: 시작 화면('start') → "첫 일정 적어 보기"면 캘린더 AI 일정 등록을 열고, 거기서 일정을 넣으면 알림 안내('notify').
// "나중에"면 바로 끝. 캘린더 말풍선은 첫 일정을 넣지 않은 사람에게만 캘린더를 처음 열 때 보여 줍니다. 저장된 값은 앱 시작 때 hydrate로 채웁니다.
export function useAppTutorial({ notify, switchTab }: {
  notify: (message: string) => void;
  switchTab: (tab: TabKey) => void;
}) {
  const [tutorialMode, setTutorialMode] = useState<'none' | 'start' | 'notify'>('none');
  const [calendarTipSeen, setCalendarTipSeen] = useState(true);
  // 시작 화면에서 연 AI 일정 등록이 아직 열려 있는 동안 true. 그때 일정을 넣으면 알림 안내로 이어집니다.
  const [memoFromStart, setMemoFromStart] = useState(false);
  // 캘린더 탭에 AI 일정 등록을 열어 달라는 신호. CalendarPanel이 연 뒤에 끕니다.
  const [openCalendarMemo, setOpenCalendarMemo] = useState(false);
  const hydrate = (stored: { calendarTipSeen: boolean; tutorialSeen: boolean }) => {
    setTutorialMode(stored.tutorialSeen ? 'none' : 'start');
    setCalendarTipSeen(stored.calendarTipSeen);
  };
  const finishTutorial = () => {
    void saveTutorialSeen();
    setTutorialMode('none');
  };
  const startFirstEvent = () => {
    finishTutorial();
    setMemoFromStart(true);
    switchTab('calendar');
    setOpenCalendarMemo(true);
  };
  const skipTutorialForNow = () => {
    finishTutorial();
    notify('설정 > 앱 정보에서 언제든 다시 볼 수 있어요.');
  };
  const dismissCalendarTip = () => {
    void saveCalendarTipSeen();
    setCalendarTipSeen(true);
  };
  // AI 일정 등록에서 일정을 넣었을 때. 시작 화면에서 온 거면 알림 안내를 띄우고, 이미 일정을 넣었으니 캘린더 말풍선은 넘깁니다.
  const onMemoAdded = () => {
    if (!memoFromStart) return;
    dismissCalendarTip();
    setTutorialMode('notify');
  };
  return {
    calendarTipSeen,
    dismissCalendarTip,
    finishTutorial,
    hydrate,
    memoFromStart,
    onMemoAdded,
    onMemoClosed: () => setMemoFromStart(false),
    openCalendarMemo,
    clearOpenCalendarMemo: () => setOpenCalendarMemo(false),
    setTutorialMode,
    skipTutorialForNow,
    startFirstEvent,
    tutorialMode,
  };
}

import { useState } from 'react';

import { saveCalendarTipSeen, saveTutorialSeen } from '../storage/appStorage';
import type { TabKey } from '../types/navigation';

// 첫 시작 흐름: 홈 위 가운데 안내 배너('start') → '사용법 보기'면 사용법 페이지('guide') → "일정 추가"(배너의 '일정 추가'도 같음)면 캘린더의 일정 입력 창을 열고,
// 거기서 저장하면 받을 알림 고르기 시트와 OS 알림 권한 창('notify', 답할 때까지 일정 알림 예약을 멈춤). 배너의 '다시 보지 않기'는 끝(저장), '닫기'는 이번만 닫아 다음 실행 때 또 뜸. 캘린더 말풍선은 첫 일정을 넣지 않은 사람에게만 캘린더를 처음 열 때 보여 줍니다. 저장된 값은 앱 시작 때 hydrate로 채웁니다.
export function useAppTutorial({ askNotifications, notify, openCalendarAdd, switchTab }: {
  askNotifications: () => Promise<unknown>;
  notify: (message: string) => void;
  openCalendarAdd: () => void;
  switchTab: (tab: TabKey) => void;
}) {
  const [tutorialMode, setTutorialMode] = useState<'none' | 'start' | 'guide' | 'notify'>('none');
  const [calendarTipSeen, setCalendarTipSeen] = useState(true);
  // 시작 화면에서 연 일정 입력 창이 아직 열려 있는 동안 true. 그때 저장하면 알림 권한을 묻습니다.
  const [firstEventPending, setFirstEventPending] = useState(false);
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
    setFirstEventPending(true);
    switchTab('calendar');
    openCalendarAdd();
  };
  // 배너 '닫기': 저장하지 않으므로 다음 실행 때 다시 뜬다.
  const closeTutorialForNow = () => setTutorialMode('none');
  // '다시 보지 않기'·사용법 페이지 뒤로: 끝으로 저장하고, 사용법은 설정에서 다시 볼 수 있다고 알려 줌.
  const finishTutorialWithHint = () => {
    finishTutorial();
    notify('사용법은 설정 > 앱 정보에서 언제든 볼 수 있어요.');
  };
  const dismissCalendarTip = () => {
    void saveCalendarTipSeen();
    setCalendarTipSeen(true);
  };
  // 일정 입력 창에서 저장했을 때. 이미 일정을 넣었으니 캘린더 말풍선은 넘기고, 시작 화면에서 온 거면 받을 알림을 고르게 합니다.
  const onEventSaved = () => {
    if (!calendarTipSeen) dismissCalendarTip();
    if (!firstEventPending) return;
    setFirstEventPending(false);
    setTutorialMode('notify');
    void askNotifications().catch(() => {}).finally(() => setTutorialMode('none'));
  };
  return {
    calendarTipSeen,
    closeTutorialForNow,
    dismissCalendarTip,
    finishTutorial,
    finishTutorialWithHint,
    firstEventPending,
    hydrate,
    onEditorClosed: () => setFirstEventPending(false),
    onEventSaved,
    setTutorialMode,
    startFirstEvent,
    tutorialMode,
  };
}

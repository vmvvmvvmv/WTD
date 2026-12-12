import { useEffect, useLayoutEffect, useRef } from 'react';
import { BackHandler, Keyboard, Linking } from 'react-native';

import type { TabKey } from '../types/navigation';

// 홈에서 뒤로가기를 두 번 누를 때 '한 번 더'로 볼 시간.
const EXIT_BACK_INTERVAL_MS = 2000;

// 앱 바깥에서 오는 탭 이동: 홈 화면 위젯 링크와 Android 뒤로가기의 마지막 단계.
export function useAppNavigationEvents(
  activeTab: TabKey,
  setActiveTab: (tab: TabKey) => void,
  notify: (message: string) => void,
  links: { openCalendarAdd?: () => void; openCalendarDate?: (date: string) => void; openWidgetSettings?: () => void } = {},
) {
  // 홈 화면 위젯 링크:
  // weathertodo://calendar → 캘린더 탭, ?date=2026-12-08 → 그 날짜 창까지, ?add=today → 오늘 일정 입력 창.
  // weathertodo://settings?widget=month → 달력 위젯의 '위젯 설정' 화면(배경 색상·투명도).
  useEffect(() => {
    const openCalendar = (url: string | null | undefined) => {
      if (url?.startsWith('weathertodo://settings')) {
        links.openWidgetSettings?.();
        return;
      }
      if (!url?.startsWith('weathertodo://calendar')) return;
      setActiveTab('calendar');
      const date = /[?&]date=(\d{4}-\d{2}-\d{2})/.exec(url)?.[1];
      if (date) links.openCalendarDate?.(date);
      else if (/[?&]add=/.test(url)) links.openCalendarAdd?.();
    };
    void Linking.getInitialURL().then(openCalendar);
    const subscription = Linking.addEventListener('url', ({ url }) => openCalendar(url));
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 다른 탭이면 홈으로, 홈이면 한 번은 토스트로 알리고 2초 안에 한 번 더 누르면 나갑니다.
  // 한 번만 등록합니다. 뒤로가기 처리는 나중에 등록한 것부터 불리므로, 패널·시트·지도처럼 그때그때 등록되는 처리가 먼저 받습니다.
  const activeTabRef = useRef(activeTab);
  useLayoutEffect(() => { activeTabRef.current = activeTab; });
  const lastHomeBackAtRef = useRef(0);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeTabRef.current !== 'home') {
        Keyboard.dismiss();
        setActiveTab('home');
        return true;
      }
      const now = Date.now();
      if (now - lastHomeBackAtRef.current < EXIT_BACK_INTERVAL_MS) return false;
      lastHomeBackAtRef.current = now;
      notify('한 번 더 누르면 앱이 종료돼요');
      return true;
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notify]);
}

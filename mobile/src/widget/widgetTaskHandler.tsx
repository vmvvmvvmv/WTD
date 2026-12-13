import type { WidgetTaskHandlerProps } from 'react-native-android-widget';

import { refreshCalendarRemindersOnce } from '../features/calendar/calendarReminderBackground';
import { loadWidgetMonthPrefs, saveWidgetMonthPrefs } from '../storage/appStorage';
import { toIsoDate } from '../utils/date';
import { refreshStatusBarWeather, refreshWidget } from './refreshWidget';
import { isWidgetName, MONTH_ACTIONS, renderTodayWidget, WIDGET_NAME } from './TodayWidget';
import { loadWidgetData, loadWidgetDataQuick } from './widgetData';

const MONTH_STEP: Record<string, number | undefined> = { [MONTH_ACTIONS.next]: 1, [MONTH_ACTIONS.prev]: -1, [MONTH_ACTIONS.today]: 0 };

// 위젯을 추가·갱신·크기 변경할 때 안드로이드가 호출합니다. 앱을 여는 클릭(날짜·설정·+)은 라이브러리가 직접 처리하고,
// 달력 위젯의 ‹ › 오늘만 여기로 옵니다.
export async function widgetTaskHandler({ clickAction, renderWidget, widgetAction, widgetInfo }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED') return;
  const name = isWidgetName(widgetInfo.widgetName) ? widgetInfo.widgetName : WIDGET_NAME;
  if (widgetAction === 'WIDGET_CLICK') {
    const step = clickAction ? MONTH_STEP[clickAction] : undefined;
    if (step === undefined) return;
    const prefs = await loadWidgetMonthPrefs();
    await saveWidgetMonthPrefs({ ...prefs, offset: step === 0 ? 0 : prefs.offset + step, offsetDate: toIsoDate(new Date()) });
    // 누른 위젯만 바로 다시 그린다(날씨는 저장된 값). 다른 달력 위젯은 다음 갱신 때 같은 달로 맞춰진다.
    renderWidget(renderTodayWidget(await loadWidgetDataQuick().catch(() => null), widgetInfo, name));
    return;
  }
  const data = await loadWidgetData().catch(() => null);
  renderWidget(renderTodayWidget(data, widgetInfo, name));
  // 위젯 갱신이 앱을 깨우면 expo 백그라운드 작업이 30분 뒤로 다시 밀린다. 그래서 알림창 날씨와 일정 알림도 여기서 같이 바꾼다.
  await refreshStatusBarWeather(undefined, async () => data).catch(() => undefined);
  await refreshCalendarRemindersOnce().catch((error) => console.warn('위젯 갱신 때 일정 알림을 갱신하지 못했습니다.', error));
  // 막 올린 위젯은 런처가 크기를 늦게 알려 줘 첫 그림이 비어 보일 수 있다(눌러야 보이던 문제). 잠깐 뒤 크기를 다시 읽어 한 번 더 그린다.
  if (widgetAction === 'WIDGET_ADDED') {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await refreshWidget();
  }
}

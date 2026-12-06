import type { WidgetTaskHandlerProps } from 'react-native-android-widget';

import { refreshWidget } from './refreshWidget';
import { isWidgetName, renderTodayWidget, WIDGET_NAME } from './TodayWidget';
import { loadWidgetData } from './widgetData';

// 위젯을 추가·갱신·크기 변경할 때 안드로이드가 호출합니다. 클릭(앱 열기·+ 버튼)은 라이브러리가 직접 처리합니다.
export async function widgetTaskHandler({ renderWidget, widgetAction, widgetInfo }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  const data = await loadWidgetData().catch(() => null);
  renderWidget(renderTodayWidget(data, widgetInfo, isWidgetName(widgetInfo.widgetName) ? widgetInfo.widgetName : WIDGET_NAME));
  // 막 올린 위젯은 런처가 크기를 늦게 알려 줘 첫 그림이 비어 보일 수 있다(눌러야 보이던 문제). 잠깐 뒤 크기를 다시 읽어 한 번 더 그린다.
  if (widgetAction === 'WIDGET_ADDED') {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await refreshWidget();
  }
}

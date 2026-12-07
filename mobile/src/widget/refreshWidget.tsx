// 일정이 바뀌면 위젯도 바로 갱신합니다. Expo Go에는 위젯 네이티브 모듈이 없어 require 실패를 무시합니다.
// quick: 날씨를 새로 받지 않고 마지막 값으로 바로 다시 그린다(위젯 설정을 바꿨을 때).
export async function refreshWidget({ quick = false } = {}) {
  try {
    const { requestWidgetUpdate } = require('react-native-android-widget') as typeof import('react-native-android-widget');
    const { renderTodayWidget, WIDGET_NAMES } = require('./TodayWidget') as typeof import('./TodayWidget');
    const { loadWidgetData, loadWidgetDataQuick } = require('./widgetData') as typeof import('./widgetData');
    // 크기별 위젯이 여럿이어도 데이터는 한 번만 받는다.
    let data: Promise<Awaited<ReturnType<typeof loadWidgetData>>> | undefined;
    const load = () => (data ??= (quick ? loadWidgetDataQuick() : loadWidgetData()).catch(() => null));
    await Promise.all(WIDGET_NAMES.map((widgetName) => requestWidgetUpdate({
      renderWidget: async (widgetInfo) => renderTodayWidget(await load(), widgetInfo, widgetName),
      widgetName,
    }).catch(() => undefined)));
  } catch {
    // 위젯이 없거나 지원되지 않는 환경이면 조용히 넘어갑니다.
  }
}

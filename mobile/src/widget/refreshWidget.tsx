import { dismissStatusBarWeatherNotification, showStatusBarWeatherNotification } from '../notifications/expoPush';
import { loadNotificationSettings } from '../storage/appStorage';
import type { WidgetData } from './widgetData';
import { statusBarWeatherContent } from './widgetSummary';

// 일정이 바뀌면 위젯도 바로 갱신합니다. Expo Go에는 위젯 네이티브 모듈이 없어 require 실패를 무시합니다.
// quick: 날씨를 새로 받지 않고 마지막 값으로 바로 다시 그린다(위젯 설정을 바꿨을 때).
export async function refreshWidget({ quick = false } = {}) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo Go에는 위젯 네이티브 모듈이 없어 try 안에서 늦게 불러야 함
    const { requestWidgetUpdate } = require('react-native-android-widget') as typeof import('react-native-android-widget');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo Go에는 위젯 네이티브 모듈이 없어 try 안에서 늦게 불러야 함
    const { renderTodayWidget, WIDGET_NAMES } = require('./TodayWidget') as typeof import('./TodayWidget');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo Go에는 위젯 네이티브 모듈이 없어 try 안에서 늦게 불러야 함
    const { loadWidgetData, loadWidgetDataQuick } = require('./widgetData') as typeof import('./widgetData');
    // 크기별 위젯이 여럿이어도, 알림창 날씨까지 데이터는 한 번만 받는다.
    let data: Promise<Awaited<ReturnType<typeof loadWidgetData>>> | undefined;
    const load = () => (data ??= (quick ? loadWidgetDataQuick() : loadWidgetData()).catch(() => null));
    await Promise.all(WIDGET_NAMES.map((widgetName) => requestWidgetUpdate({
      renderWidget: async (widgetInfo) => renderTodayWidget(await load(), widgetInfo, widgetName),
      widgetName,
    }).catch(() => undefined)));
    await refreshStatusBarWeather(undefined, load);
  } catch {
    // 위젯이 없거나 지원되지 않는 환경이면 조용히 넘어갑니다(알림 권한이 꺼져 알림창 날씨를 못 띄울 때도).
  }
}

// 알림창 날씨: 켰으면 위젯과 같은 데이터로 알림을 새로 쓰고, 껐으면 지운다.
// enabled를 안 주면 저장된 설정을 보고(위젯 갱신·백그라운드), load를 안 주면 날씨를 새로 받는다.
export async function refreshStatusBarWeather(enabled?: boolean, load?: () => Promise<WidgetData | null>) {
  const isOn = () => loadNotificationSettings().then((settings) => settings.enabled && settings.statusBarWeather);
  if (!(enabled ?? await isOn())) return dismissStatusBarWeatherNotification();
  const loadData = load ?? (await import('./widgetData')).loadWidgetData;
  const data = await loadData();
  // 날씨를 받는 사이에 껐으면 띄우지 않는다(밀어도 안 지워지는 알림이 남지 않게).
  if (data && await isOn()) await showStatusBarWeatherNotification(statusBarWeatherContent(data));
}

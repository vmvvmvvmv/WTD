import { StatusBar } from 'expo-status-bar';
import type { WidgetConfigurationScreenProps } from 'react-native-android-widget';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { WidgetSettingsBody } from '../components/settings/WidgetSettingsScreen';
import { isWidgetName, renderTodayWidget, WIDGET_NAME } from './TodayWidget';
import { loadWidgetDataQuick } from './widgetData';

// 갤럭시 위젯 목록에서 위젯을 추가할 때, 홈 화면 위젯을 길게 눌러 설정할 때 런처가 띄우는 화면.
// 지금 저장된 그 크기 설정부터 보여 준다(같은 크기 위젯은 설정을 함께 쓴다). ✕·뒤로 가기는 추가를 취소한다.
export function WidgetConfigurationScreen({ renderWidget, setResult, widgetInfo }: WidgetConfigurationScreenProps) {
  const name = isWidgetName(widgetInfo.widgetName) ? widgetInfo.widgetName : WIDGET_NAME;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <WidgetSettingsBody
        onClose={() => setResult('cancel')}
        onConfirmed={async (save) => {
          await save();
          renderWidget(renderTodayWidget(await loadWidgetDataQuick().catch(() => null), widgetInfo, name));
          setResult('ok');
        }}
        widget={name}
      />
    </SafeAreaProvider>
  );
}

import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { requestPinWidget, WidgetPreview } from 'react-native-android-widget';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { renderTodayWidget, WIDGET_LAYOUTS, WIDGET_NAMES, type WidgetName } from '../../widget/TodayWidget';
import { loadWidgetData, type WidgetData } from '../../widget/widgetData';
import { DoodleIcon } from '../shared/DoodleIcon';

const PIN_UNSUPPORTED = '이 홈 화면은 앱에서 바로 추가할 수 없어요.\n홈 화면을 길게 눌러 위젯에서 웨더투두를 골라 주세요.';

// 설정 화면 '홈 화면 위젯': 크기별 위젯을 지금 데이터로 미리 보여 주고, 누르면 런처의 추가 창을 띄운다.
export function WidgetShelf() {
  const [data, setData] = useState<WidgetData | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    loadWidgetData().then((next) => { if (alive) setData(next); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (Platform.OS !== 'android') return null;

  const add = async (widgetName: WidgetName) => {
    const accepted = await requestPinWidget({ widgetName }).catch(() => false);
    setMessage(accepted ? '' : PIN_UNSUPPORTED);
  };

  return (
    <View style={styles.settingsSection}>
      <View style={styles.settingsSectionHeader}>
        <View style={styles.settingsSectionIcon}>
          <DoodleIcon name="sparkles" size={24} />
        </View>
        <View style={styles.settingsSectionTitleGroup}>
          <Text style={styles.settingsSectionTitle}>홈 화면 위젯</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ alignItems: 'flex-end', gap: 20, paddingVertical: 14 }} horizontal showsHorizontalScrollIndicator={false}>
        {WIDGET_NAMES.map((name) => {
          const { height, label, width } = WIDGET_LAYOUTS[name];
          return (
            <Pressable
              accessibilityLabel={`${label} 위젯 홈 화면에 추가`}
              accessibilityRole="button"
              key={name}
              onPress={() => { add(name); }}
              style={({ pressed }) => [{ gap: 8 }, pressed && styles.pressedFeedback]}
            >
              <View pointerEvents="none">
                <WidgetPreview height={height} renderWidget={() => renderTodayWidget(data, { height, width }, name)} width={width} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.settingsInfoLabel}>{label}</Text>
                <Text style={[styles.settingsInfoValue, { color: accentTone }]}>추가 ›</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      {!!message && <Text style={styles.accountMessage}>{message}</Text>}
    </View>
  );
}

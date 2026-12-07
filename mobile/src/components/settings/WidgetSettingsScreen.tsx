import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Modal, PanResponder, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { WidgetPreview } from 'react-native-android-widget';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { loadWidgetMonthPrefs, saveWidgetMonthPrefs, type WidgetMonthPrefs } from '../../storage/appStorage';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';
import { refreshWidget } from '../../widget/refreshWidget';
import { renderTodayWidget, WIDGET_LAYOUTS } from '../../widget/TodayWidget';
import { loadWidgetDataQuick, type WidgetData } from '../../widget/widgetData';
import { DoodleIcon } from '../shared/DoodleIcon';

const MONTH = WIDGET_LAYOUTS.TodayMonthWidget;
const THEMES: { label: string; value: WidgetMonthPrefs['theme'] }[] = [{ label: '흰색', value: 'light' }, { label: '검은색', value: 'dark' }];
const LINE = '#E7EDF5';

// 달력 위젯의 ⚙로 여는 '위젯 설정'(카카오 캘린더 위젯 설정처럼): 위에 큰 미리보기, 아래에 배경 색상과 배경 투명도.
// 바꾸는 즉시 미리보기와 홈 화면 위젯에 반영한다.
export function WidgetSettingsScreen({ onClose, open }: { onClose: () => void; open: boolean }) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [data, setData] = useState<WidgetData | null>(null);
  const [prefs, setPrefs] = useState<WidgetMonthPrefs | null>(null);
  // 안드로이드 모달은 뜨는 순간의 상태 표시줄 색을 베껴 가므로, 글자를 짙게 바꾼 뒤에 띄운다.
  const [modalVisible, setModalVisible] = useState(false);

  useEffect(() => {
    if (!open) {
      setModalVisible(false);
      return;
    }
    const timer = setTimeout(() => setModalVisible(true), 50);
    loadWidgetMonthPrefs().then(setPrefs).catch(() => undefined);
    loadWidgetDataQuick().then(setData).catch(() => undefined);
    return () => clearTimeout(timer);
  }, [open]);

  const change = (next: Partial<WidgetMonthPrefs>, save = true) => {
    if (!prefs) return;
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    if (save) void saveWidgetMonthPrefs(merged).then(() => refreshWidget());
  };

  const previewScale = Math.min(1, (screenWidth - 48) / MONTH.width);
  const preview = data?.month && prefs ? { ...data, month: { ...data.month, ...prefs } } : null;

  return (
    <>
      {open && <StatusBar style="dark" />}
      <Modal animationType="slide" onRequestClose={onClose} visible={modalVisible}>
        <View style={{ backgroundColor: '#FFFFFF', flex: 1 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', minHeight: 56 + insets.top, paddingHorizontal: 8, paddingTop: insets.top }}>
            <Pressable accessibilityLabel="위젯 설정 닫기" accessibilityRole="button" onPress={onClose} style={({ pressed }) => [{ padding: 10 }, pressed && styles.pressedFeedback]}>
              <DoodleIcon name="chevron-back" size={26} />
            </Pressable>
            <Text style={{ color: textColors.primary, fontSize: 19, fontWeight: '700', marginLeft: 4 }}>위젯 설정</Text>
          </View>
          {/* 투명도가 보이도록 회색 판 위에 미리보기를 올린다. */}
          <View style={{ alignItems: 'center', backgroundColor: '#C9CFD8', height: MONTH.height * previewScale + 40, justifyContent: 'center' }}>
            {preview && (
              <View style={{ transform: [{ scale: previewScale }] }}>
                <WidgetPreview height={MONTH.height} renderWidget={() => renderTodayWidget(preview, MONTH, 'TodayMonthWidget')} width={MONTH.width} />
              </View>
            )}
          </View>
          {prefs && (
            <View style={{ paddingHorizontal: 20 }}>
              <Text style={{ color: textColors.secondary, fontSize: 13, fontWeight: '600', marginTop: 20 }}>배경 색상</Text>
              {THEMES.map((theme) => {
                const selected = prefs.theme === theme.value;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={theme.value}
                    onPress={() => change({ theme: theme.value })}
                    style={({ pressed }) => [{ alignItems: 'center', borderBottomColor: LINE, borderBottomWidth: 1, flexDirection: 'row', minHeight: 56 }, pressed && styles.pressedFeedback]}
                  >
                    <Text style={{ color: textColors.primary, flex: 1, fontSize: 17, fontWeight: '600' }}>{theme.label}</Text>
                    <View style={{ alignItems: 'center', borderColor: selected ? accentTone : '#B8C0CC', borderRadius: 12, borderWidth: 2, height: 24, justifyContent: 'center', width: 24 }}>
                      {selected && <View style={{ backgroundColor: accentTone, borderRadius: 6, height: 12, width: 12 }} />}
                    </View>
                  </Pressable>
                );
              })}
              <Text style={{ color: textColors.secondary, fontSize: 13, fontWeight: '600', marginTop: 20 }}>배경 투명도</Text>
              <View style={{ alignItems: 'center', flexDirection: 'row', minHeight: 56 }}>
                <Text style={{ color: textColors.primary, fontSize: 17, fontWeight: '600', width: 56 }}>{`${prefs.opacity}%`}</Text>
                <PercentSlider onChange={(opacity, done) => change({ opacity }, done)} value={prefs.opacity} />
              </View>
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

// 0~100%를 5% 단위로 끄는 막대. 끄는 동안은 화면만 바꾸고, 손을 떼면 저장한다(done).
function PercentSlider({ onChange, value }: { onChange: (value: number, done: boolean) => void; value: number }) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ onChange, width });
  latest.current = { onChange, width };
  const toValue = (x: number) => Math.round(Math.max(0, Math.min(1, x / Math.max(1, latest.current.width))) * 20) * 5;
  // 손가락이 막대 밖으로 나가도 맞게, 처음 누른 자리에서 움직인 거리(dx)로 계산한다.
  const startX = useRef(0);
  const responder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      startX.current = event.nativeEvent.locationX;
      latest.current.onChange(toValue(startX.current), false);
    },
    onPanResponderMove: (_event, gesture) => latest.current.onChange(toValue(startX.current + gesture.dx), false),
    onPanResponderRelease: (_event, gesture) => latest.current.onChange(toValue(startX.current + gesture.dx), true),
    onPanResponderTerminationRequest: () => false,
    onStartShouldSetPanResponder: () => true,
  })).current;
  const knob = 26;
  return (
    <View
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityLabel="배경 투명도"
      accessibilityRole="adjustable"
      accessibilityValue={{ max: 100, min: 0, now: value, text: `${value}%` }}
      onAccessibilityAction={(event) => onChange(Math.max(0, Math.min(100, value + (event.nativeEvent.actionName === 'increment' ? 5 : -5))), true)}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flex: 1, height: 44, justifyContent: 'center' }}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={{ backgroundColor: LINE, borderRadius: 2, height: 4 }}>
        <View style={{ backgroundColor: accentTone, borderRadius: 2, height: 4, width: (width * value) / 100 }} />
      </View>
      <View
        pointerEvents="none"
        style={{ backgroundColor: '#FFFFFF', borderColor: accentTone, borderRadius: knob / 2, borderWidth: 2, height: knob, left: (width - knob) * (value / 100), position: 'absolute', width: knob }}
      />
    </View>
  );
}

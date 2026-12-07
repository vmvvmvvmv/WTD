import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { WidgetPreview } from 'react-native-android-widget';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DEFAULT_WIDGET_LOOK, loadWidgetLooks, loadWidgetMonthPrefs, saveWidgetLook, saveWidgetMonthPrefs, type WidgetLook, type WidgetMonthTheme } from '../../storage/appStorage';
import { styles } from '../../styles/appStyles';
import { accentSoftTone, accentTone } from '../../theme/appTheme';
import { refreshWidget } from '../../widget/refreshWidget';
import { monthPalette, renderTodayWidget, rgba, WIDGET_LAYOUTS, type WidgetName } from '../../widget/TodayWidget';
import { loadWidgetDataQuick, type WidgetData } from '../../widget/widgetData';
import { DoodleIcon } from '../shared/DoodleIcon';

// 자동은 지금 날씨에 따라 앱 화면 윗부분 색처럼 바뀐다. 나머지는 고정.
const THEMES: { label: string; value: WidgetMonthTheme }[] = [
  { label: '날씨에 따라 자동 변환', value: 'weather' }, { label: '흰색', value: 'light' }, { label: '검은색', value: 'dark' }, { label: '맑음', value: 'clear' },
  { label: '흐림', value: 'cloudy' }, { label: '비', value: 'rain' }, { label: '눈', value: 'snow' }, { label: '밤', value: 'night' },
];
const SWATCH = 28;
// 미리보기 아래 설정(색 견본 한 줄 + 투명도)이 차지하는 높이(dp). 미리보기는 남은 높이에 맞춰 줄인다.
const OPTIONS_HEIGHT = 260;
const LINE = '#E7EDF5';
// 새로 추가할 때 처음 보여 줄 값: 4×4는 흰색, 작은 위젯은 자동(날씨 따라). 투명도는 0%.
const addingLook = (widget: WidgetName): WidgetLook => (widget === 'TodayMonthWidget' ? { opacity: 0, theme: 'light' } : DEFAULT_WIDGET_LOOK);

// onConfirmed: 확인을 누르면 저장하지 않고 save를 넘긴다. 부른 쪽이 알맞은 때(홈 화면에 실제로 올라간 뒤 등) 저장한다.
type Props = { onClose: () => void; onConfirmed?: (save: () => Promise<void>) => void; widget?: WidgetName };

// 위젯 설정 화면(앱 안 모달). 홈 위젯 ⚙·설정의 위젯 등록에서 연다.
export function WidgetSettingsScreen({ open, ...props }: Props & { open: boolean }) {
  // 안드로이드 모달은 뜨는 순간의 상태 표시줄 색을 베껴 가므로, 글자를 짙게 바꾼 뒤에 띄운다.
  const [modalVisible, setModalVisible] = useState(false);
  useEffect(() => {
    if (!open) {
      setModalVisible(false);
      return;
    }
    const timer = setTimeout(() => setModalVisible(true), 50);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <>
      {open && <StatusBar style="dark" />}
      <Modal animationType="slide" onRequestClose={props.onClose} visible={modalVisible}>
        {open && <WidgetSettingsBody adding={!!props.onConfirmed} {...props} />}
      </Modal>
    </>
  );
}

// 위젯 설정(카카오 캘린더 위젯 설정처럼): 위에 큰 미리보기, 아래에 배경 색상과 배경 투명도. 크기마다 따로 저장한다.
// adding: 새로 추가할 때라 기본값부터 보여 준다. 아니면 지금 저장된 설정. 확인을 누르면 저장하고 onConfirmed(없으면 onClose).
// 갤럭시 위젯 목록에서 추가할 때·위젯을 길게 눌러 설정할 때는 위젯 설정 액티비티가 이 화면만 띄운다(widgetConfigurationScreen).
export function WidgetSettingsBody({ adding = false, onClose, onConfirmed, widget = 'TodayMonthWidget' }: Props & { adding?: boolean }) {
  const insets = useSafeAreaInsets();
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const [data, setData] = useState<WidgetData | null>(null);
  const [prefs, setPrefs] = useState<WidgetLook | null>(null);
  const isMonth = widget === 'TodayMonthWidget';
  const size = WIDGET_LAYOUTS[widget];

  useEffect(() => {
    const saved = isMonth ? loadWidgetMonthPrefs() : loadWidgetLooks().then((looks) => looks[widget] ?? DEFAULT_WIDGET_LOOK);
    saved.then(({ opacity, theme }) => setPrefs(adding ? addingLook(widget) : { opacity, theme })).catch(() => undefined);
    loadWidgetDataQuick().then(setData).catch(() => undefined);
  }, [adding, isMonth, widget]);

  // 고르는 동안은 미리보기만 바꾸고, '확인'을 눌러야 저장해 홈 화면 위젯에 반영한다. ✕·뒤로 가기는 바꾼 것을 버린다.
  const change = (next: Partial<WidgetLook>) => {
    if (prefs) setPrefs({ ...prefs, ...next });
  };
  const confirm = async () => {
    if (!prefs) return;
    const chosen = prefs;
    const save = async () => {
      if (isMonth) await saveWidgetMonthPrefs({ ...(await loadWidgetMonthPrefs()), ...chosen });
      else await saveWidgetLook(widget, chosen);
      // 같은 크기 위젯이 모두 바로 바뀌게, 저장된 날씨로 바로 다시 그린다.
      await refreshWidget({ quick: true });
    };
    if (onConfirmed) onConfirmed(save);
    else {
      await save();
      onClose();
    }
  };

  // 투명도 막대가 화면 맨 아래(시스템 제스처 영역)로 밀려 끌리지 않던 문제: 미리보기를 남은 높이에 맞춰 줄인다.
  const fitHeight = (screenHeight - insets.top - insets.bottom - 64 - 40 - OPTIONS_HEIGHT) / size.height;
  const previewScale = Math.min(1, (screenWidth - 48) / size.width, Math.max(0.4, fitHeight));
  // 위젯 그림은 바탕을 비운 채(투명도 100%) 색이 바뀔 때만 다시 그린다. 투명도는 뒤에 깐 색 판만 바꿔 끄는 동안 바로 따라오게 한다
  // (매번 위젯 전체를 다시 그리면 버벅였다). 작은 위젯의 날씨 그림(투명도 0%)만은 그림째 그린다.
  const theme = prefs?.theme;
  const sceneImage = !isMonth && theme !== 'light' && theme !== 'dark' && prefs?.opacity === 0;
  const renderPreview = useCallback(
    () => renderTodayWidget(
      !data || !theme ? null
        : isMonth ? (data.month ? { ...data, month: { ...data.month, opacity: 100, theme } } : null)
          : { ...data, looks: { [widget]: { opacity: sceneImage ? 0 : 100, theme } } },
      size,
      widget,
    ),
    [data, isMonth, sceneImage, size, theme, widget],
  );
  const previewBackground = theme ? rgba(monthPalette(theme, data?.background ?? 'cloudy').bg, (100 - (prefs?.opacity ?? 0)) / 100) : undefined;
  const ready = !!data && !!theme && (!isMonth || !!data.month);

  return (
    <View style={{ backgroundColor: '#FFFFFF', flex: 1 }}>
      {/* 머리줄은 일정 입력 화면과 같게(✕, 가운데 제목). */}
      <View style={[styles.calendarEditorHeader, { minHeight: 64 + insets.top, paddingTop: Math.max(12, insets.top) }]}>
        <Pressable accessibilityLabel="위젯 설정 닫기" accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.calendarEditorHeaderButton, pressed && styles.pressedFeedback]}>
          <DoodleIcon name="close" size={32} />
        </Pressable>
        <Text style={styles.calendarEditorHeaderTitle}>위젯 설정</Text>
        <Pressable accessibilityLabel="위젯 설정 저장" accessibilityRole="button" disabled={!prefs} onPress={() => { void confirm(); }} style={({ pressed }) => [styles.calendarEditorHeaderButton, pressed && styles.pressedFeedback]}>
          <Text style={{ color: accentTone, fontSize: 17, fontWeight: '900' }}>확인</Text>
        </Pressable>
      </View>
      {/* 투명도가 보이도록 앱 강조색의 옅은 판 위에 미리보기를 올린다. */}
      <View style={{ alignItems: 'center', backgroundColor: accentSoftTone, height: size.height * previewScale + 40, justifyContent: 'center' }}>
        {ready && (
          <View style={{ borderRadius: 22, overflow: 'hidden', transform: [{ scale: previewScale }] }}>
            <View style={{ backgroundColor: previewBackground, bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }} />
            <WidgetPreview height={size.height} renderWidget={renderPreview} width={size.width} />
          </View>
        )}
      </View>
      {prefs && (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
          {/* 색 견본은 한 줄로 작게(8칸이 두 줄이면 많아 보였다). 이름은 고른 것만 제목 옆에. */}
          <View style={styles.outfitSensitivitySection}>
            <Text style={styles.outfitSensitivityLabel}>
              배경 색상  <Text style={{ color: accentTone }}>{THEMES.find((item) => item.value === prefs.theme)?.label}</Text>
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {THEMES.map((item) => {
                const selected = prefs.theme === item.value;
                const palette = monthPalette(item.value, data?.background ?? 'cloudy');
                return (
                  <Pressable
                    accessibilityLabel={`배경 색상 ${item.label}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    key={item.value}
                    onPress={() => change({ theme: item.value })}
                    style={({ pressed }) => [{ alignItems: 'center', padding: 4 }, pressed && styles.pressedFeedback]}
                  >
                    <View style={{ alignItems: 'center', borderColor: selected ? accentTone : 'transparent', borderRadius: (SWATCH + 8) / 2, borderWidth: 2, height: SWATCH + 8, justifyContent: 'center', width: SWATCH + 8 }}>
                      <View style={{ alignItems: 'center', backgroundColor: palette.bg, borderColor: LINE, borderRadius: SWATCH / 2, borderWidth: 1, height: SWATCH, justifyContent: 'center', width: SWATCH }}>
                        {item.value === 'weather' && <DoodleIcon color={palette.main} name="sync" noSpark size={14} />}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.outfitSensitivitySection}>
            <Text style={styles.outfitSensitivityLabel}>배경 투명도</Text>
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row', minHeight: 48 }}>
            <Text style={{ color: accentTone, fontSize: 15, fontWeight: '900', width: 52 }}>{`${prefs.opacity}%`}</Text>
            <PercentSlider onChange={(opacity) => change({ opacity })} value={prefs.opacity} />
          </View>
          {/* 크기별로 저장돼 같은 크기 위젯이 함께 바뀌는 걸 미리 알린다. */}
          <Text style={{ color: '#7A8594', fontSize: 13, marginTop: 12 }}>{`홈 화면의 ${size.label} 위젯에 모두 적용돼요.`}</Text>
        </ScrollView>
      )}
    </View>
  );
}

// 0~100%를 5% 단위로 끄는 막대. done은 손을 뗐을 때 true(지금은 저장을 '확인'에서 해 쓰지 않는다).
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
    // 다른 동작(스크롤 등)이 터치를 가져가도 끈 데까지는 저장한다.
    onPanResponderTerminate: (_event, gesture) => latest.current.onChange(toValue(startX.current + gesture.dx), true),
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

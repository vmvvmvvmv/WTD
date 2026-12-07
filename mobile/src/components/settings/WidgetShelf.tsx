import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Platform, Pressable, Text, View } from 'react-native';
import { getWidgetInfo, requestPinWidget, WidgetPreview } from 'react-native-android-widget';

import { styles } from '../../styles/appStyles';
import { loadWidgetMonthPrefs, saveWidgetMonthPrefs, WIDGET_OPACITIES, type WidgetMonthPrefs } from '../../storage/appStorage';
import { accentTone } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';
import { refreshWidget } from '../../widget/refreshWidget';
import { renderTodayWidget, WIDGET_LAYOUTS, type WidgetName } from '../../widget/TodayWidget';
import { loadWidgetData, type WidgetData } from '../../widget/widgetData';
import { DoodleIcon } from '../shared/DoodleIcon';

const PIN_UNSUPPORTED = '이 홈 화면은 앱에서 바로 추가할 수 없어요.\n홈 화면을 길게 눌러 위젯에서 웨더투두를 골라 주세요.';
// 작은 것부터 큰 것 순서로 보여 준다.
const TAB_ORDER: WidgetName[] = ['TodaySmallWidget', 'TodayLineWidget', 'TodayWidget', 'TodayTallWidget', 'TodayMonthWidget'];
// 가장 큰 미리보기(2×3) 높이로 칸을 고정해 크기를 바꿔도 아래 글이 들썩이지 않게 한다.
// 미리보기는 0.6배로 줄여 보여 준다(위젯 글자 크기는 그대로라 크기를 줄여 그리면 글이 넘친다).
const PREVIEW_SCALE = 0.6;
// 칸 높이는 2×3 기준으로 고정하고, 더 큰 위젯(4×4)은 그 높이에 맞게 더 줄인다.
const PREVIEW_AREA = WIDGET_LAYOUTS.TodayTallWidget.height * PREVIEW_SCALE;
const previewScale = (name: WidgetName) => Math.min(PREVIEW_SCALE, PREVIEW_AREA / WIDGET_LAYOUTS[name].height);

const WAIT_FOR_PIN_MS = 60_000;
const POLL_MS = 700;

// 런처 추가 창에서 사용자가 '추가'를 누르면 그 위젯 수가 늘어난다. 늘면 true, 취소하거나 시간이 지나면 false.
async function waitForNewWidget(widgetName: WidgetName, before: number, isCancelled: () => boolean) {
  for (let waited = 0; waited < WAIT_FOR_PIN_MS && !isCancelled(); waited += POLL_MS) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const now = await getWidgetInfo(widgetName).then((list) => list.length).catch(() => before);
    if (now > before) return true;
  }
  return false;
}

// 설정 '홈 화면 위젯 등록': 크기를 고르면 그 위젯 하나를 지금 날씨로 크게 보여 주고, 추가를 누르면 런처의 추가 창을 띄운다.
export function WidgetShelf({ focusKey = 0, scrollTo }: { focusKey?: number; scrollTo?: (view: View) => void }) {
  const rootRef = useRef<View>(null);
  const [prefs, setPrefs] = useState<WidgetMonthPrefs | null>(null);
  const [data, setData] = useState<WidgetData | null>(null);
  const [selected, setSelected] = useState<WidgetName>('TodayWidget');
  const [message, setMessage] = useState('');
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  // 크기를 바꿀 때 미리보기가 살짝 작게·아래에서 떠오르며 나타난다.
  const appear = useRef(new Animated.Value(1)).current;
  // 탭 밑줄이 고른 크기로 미끄러져 간다.
  const tabIndex = useRef(new Animated.Value(TAB_ORDER.indexOf('TodayWidget'))).current;
  const [tabsWidth, setTabsWidth] = useState(0);

  useEffect(() => {
    appear.setValue(0);
    Animated.parallel([
      Animated.spring(appear, { friction: 7, tension: 80, toValue: 1, useNativeDriver: true }),
      Animated.spring(tabIndex, { friction: 9, tension: 90, toValue: TAB_ORDER.indexOf(selected), useNativeDriver: true }),
    ]).start();
  }, [appear, selected, tabIndex]);

  // 달력 위젯의 설정 버튼으로 왔으면 4×4를 골라 두고 이 칸으로 스크롤한다(탭 화면이 그려진 뒤).
  useEffect(() => {
    if (!focusKey) return;
    setSelected('TodayMonthWidget');
    const timer = setTimeout(() => { if (rootRef.current) scrollTo?.(rootRef.current); }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  useEffect(() => {
    loadWidgetMonthPrefs().then(setPrefs).catch(() => undefined);
  }, []);

  // 바탕색·투명도를 바꾸면 미리보기와 홈 화면 위젯을 함께 바꾼다. 보고 있는 달은 그대로 둔다.
  const changePrefs = (change: Partial<WidgetMonthPrefs>) => {
    if (!prefs) return;
    const next = { ...prefs, ...change };
    setPrefs(next);
    setData((current) => (current?.month ? { ...current, month: { ...current.month, ...change } } : current));
    void saveWidgetMonthPrefs(next).then(() => refreshWidget());
  };

  useEffect(() => {
    let alive = true;
    loadWidgetData().then((next) => { if (alive) setData(next); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (Platform.OS !== 'android') return null;

  const { height, label, width } = WIDGET_LAYOUTS[selected];
  const add = async () => {
    const widgetName = selected;
    const before = await getWidgetInfo(widgetName).then((list) => list.length).catch(() => 0);
    const accepted = await requestPinWidget({ widgetName }).catch(() => false);
    setMessage(accepted ? '' : PIN_UNSUPPORTED);
    // 홈 화면에 실제로 올라가면 앱을 뒤로 보내 홈 화면을 보여 준다(앱은 꺼지지 않는다).
    if (accepted && await waitForNewWidget(widgetName, before, () => !mounted.current)) BackHandler.exitApp();
  };

  return (
    <View ref={rootRef} style={styles.settingsSection}>
      <View style={styles.settingsSectionHeader}>
        <View style={styles.settingsSectionIcon}>
          <DoodleIcon name="sparkles" size={24} />
        </View>
        <View style={styles.settingsSectionTitleGroup}>
          <Text style={styles.settingsSectionTitle}>홈 화면 위젯 등록</Text>
        </View>
      </View>
      <View style={styles.outfitSensitivitySection}>
        <View onLayout={(event) => setTabsWidth(event.nativeEvent.layout.width)} style={styles.outfitSensitivityOptions}>
          {TAB_ORDER.map((name) => {
            const isSelected = name === selected;
            return (
              <Pressable
                accessibilityLabel={`${WIDGET_LAYOUTS[name].label} 위젯 미리 보기`}
                accessibilityState={{ selected: isSelected }}
                key={name}
                onPress={() => { setSelected(name); setMessage(''); }}
                style={({ pressed }) => [styles.outfitSensitivityButton, pressed && styles.pressedFeedback]}
              >
                <Text style={[styles.outfitSensitivityButtonText, isSelected && { color: accentTone }]}>{WIDGET_LAYOUTS[name].label}</Text>
              </Pressable>
            );
          })}
          {tabsWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={{
                backgroundColor: accentTone,
                bottom: -1,
                height: 2,
                left: 0,
                position: 'absolute',
                transform: [{ translateX: Animated.multiply(tabIndex, tabsWidth / TAB_ORDER.length) }],
                width: tabsWidth / TAB_ORDER.length,
              }}
            />
          )}
        </View>
      </View>
      <View pointerEvents="none" style={{ alignItems: 'center', height: PREVIEW_AREA, justifyContent: 'center', marginTop: 10 }}>
        <Animated.View
          style={{
            opacity: appear,
            transform: [
              { translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
              { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [previewScale(selected) * 0.92, previewScale(selected)] }) },
            ],
          }}
        >
          <WidgetPreview height={height} key={selected} showBorder={selected === 'TodayMonthWidget'} renderWidget={() => renderTodayWidget(data, { height, width }, selected)} width={width} />
        </Animated.View>
      </View>
      {selected === 'TodayMonthWidget' && prefs && (
        <View style={{ marginTop: 8 }}>
          <OptionRow
            label="바탕"
            onSelect={(theme) => changePrefs({ theme })}
            options={[{ label: '밝게', value: 'light' }, { label: '어둡게', value: 'dark' }] as const}
            value={prefs.theme}
          />
          <OptionRow
            label="투명도"
            onSelect={(opacity) => changePrefs({ opacity })}
            options={WIDGET_OPACITIES.map((value) => ({ label: `${value}%`, value }))}
            value={prefs.opacity}
          />
        </View>
      )}
      <Pressable
        accessibilityLabel={`${label} 위젯 홈 화면에 추가`}
        accessibilityRole="button"
        onPress={() => { add(); }}
        style={({ pressed }) => [{ alignSelf: 'flex-end', paddingVertical: 8 }, pressed && styles.pressedFeedback]}
      >
        <Text style={{ color: accentTone, fontSize: 15, fontWeight: '700' }}>홈 화면에 추가 ›</Text>
      </Pressable>
      {!!message && <Text style={styles.accountMessage}>{message}</Text>}
    </View>
  );
}

// 이름 + 글자 선택지 한 줄(상자 없이 고른 것만 강조색).
function OptionRow<T extends string | number>({ label, onSelect, options, value }: {
  label: string;
  onSelect: (value: T) => void;
  options: readonly { label: string; value: T }[];
  value: T;
}) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', minHeight: 40 }}>
      <Text style={{ color: textColors.secondary, fontSize: 14, fontWeight: '600', width: 64 }}>{label}</Text>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            accessibilityLabel={`${label} ${option.label}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            key={String(option.value)}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [{ paddingHorizontal: 10, paddingVertical: 8 }, pressed && styles.pressedFeedback]}
          >
            <Text style={{ color: isSelected ? accentTone : textColors.secondary, fontSize: 14, fontWeight: isSelected ? '700' : '500' }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

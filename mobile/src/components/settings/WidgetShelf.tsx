import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Image, Platform, Pressable, Text, View } from 'react-native';
import { getWidgetInfo, requestPinWidget, WidgetPreview } from 'react-native-android-widget';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { renderTodayWidget, WIDGET_LAYOUTS, type WidgetName } from '../../widget/TodayWidget';
import { loadWidgetData, type WidgetData } from '../../widget/widgetData';
import { DoodleIcon } from '../shared/DoodleIcon';
import { WidgetSettingsScreen } from './WidgetSettingsScreen';

const PIN_UNSUPPORTED = '이 홈 화면은 앱에서 바로 추가할 수 없어요.\n홈 화면을 길게 눌러 위젯에서 웨더투두를 골라 주세요.';
// 작은 것부터 큰 것 순서로 보여 준다.
const TAB_ORDER: WidgetName[] = ['TodaySmallWidget', 'TodayLineWidget', 'TodayWidget', 'TodayTallWidget', 'TodayMonthWidget'];
// 가장 큰 미리보기(2×3) 높이로 칸을 고정해 크기를 바꿔도 아래 글이 들썩이지 않게 한다.
// 미리보기는 0.6배로 줄여 보여 준다(위젯 글자 크기는 그대로라 크기를 줄여 그리면 글이 넘친다).
const PREVIEW_SCALE = 0.6;
// 칸 높이는 2×3 기준으로 고정하고, 더 큰 위젯(4×4)은 그 높이에 맞게 더 줄인다.
const PREVIEW_AREA = WIDGET_LAYOUTS.TodayTallWidget.height * PREVIEW_SCALE;
const previewScale = (name: WidgetName) => Math.min(PREVIEW_SCALE, PREVIEW_AREA / WIDGET_LAYOUTS[name].height);

// 4×4는 내 일정·색이 그대로 보이면 내 홈 화면과 똑같아 보여서, 갤럭시 위젯 목록과 같은 예시 그림(흰색·예시 일정)을 보여 준다.
const MONTH_SAMPLE = require('../../../assets/widget-preview-month.png');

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
export function WidgetShelf() {
  const [data, setData] = useState<WidgetData | null>(null);
  const [selected, setSelected] = useState<WidgetName>('TodayWidget');
  const [message, setMessage] = useState('');
  // 위젯을 누르면 위젯 설정(색·투명도)부터 열고, 확인하면 홈 화면 추가로 이어 간다(카카오 캘린더 위젯처럼).
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  // 크기를 바꿀 때 미리보기가 살짝 작게·아래에서 떠오르며 나타난다.
  const appear = useState(() => new Animated.Value(1))[0];
  // 탭 밑줄이 고른 크기로 미끄러져 간다.
  const tabIndex = useState(() => new Animated.Value(TAB_ORDER.indexOf('TodayWidget')))[0];
  const [tabsWidth, setTabsWidth] = useState(0);

  useEffect(() => {
    appear.setValue(0);
    Animated.parallel([
      Animated.spring(appear, { friction: 7, tension: 80, toValue: 1, useNativeDriver: true }),
      Animated.spring(tabIndex, { friction: 9, tension: 90, toValue: TAB_ORDER.indexOf(selected), useNativeDriver: true }),
    ]).start();
  }, [appear, selected, tabIndex]);

  useEffect(() => {
    let alive = true;
    loadWidgetData().then((next) => { if (alive) setData(next); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (Platform.OS !== 'android') return null;

  const { height, label, width } = WIDGET_LAYOUTS[selected];
  // save: 위젯 설정에서 고른 색. 홈 화면에 실제로 올라갔을 때만 저장한다(추가 창에서 취소하면 있던 위젯 색이 바뀌던 문제).
  const add = async (widgetName: WidgetName, save: () => Promise<void>) => {
    const before = await getWidgetInfo(widgetName).then((list) => list.length).catch(() => 0);
    const accepted = await requestPinWidget({ widgetName }).catch(() => false);
    setMessage(accepted ? '' : PIN_UNSUPPORTED);
    // 홈 화면에 실제로 올라가면 저장하고 앱을 뒤로 보내 홈 화면을 보여 준다(앱은 꺼지지 않는다).
    if (accepted && await waitForNewWidget(widgetName, before, () => !mounted.current)) {
      await save();
      BackHandler.exitApp();
    }
  };

  return (
    <View style={styles.settingsSection}>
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
      {/* 위젯 그림을 누르면 위젯 설정을 거쳐 홈 화면에 추가한다. 누르는 자리는 줄여 보이는 크기만큼만. */}
      <View style={{ alignItems: 'center', height: PREVIEW_AREA, justifyContent: 'center', marginVertical: 10 }}>
        <Pressable
          accessibilityHint="눌러서 색과 투명도를 고른 뒤 홈 화면에 추가해요"
          accessibilityLabel={`${label} 위젯 홈 화면에 추가`}
          accessibilityRole="button"
          onPress={() => setSettingsOpen(true)}
          style={({ pressed }) => [{ alignItems: 'center', height: height * previewScale(selected), justifyContent: 'center', width: width * previewScale(selected) }, pressed && styles.pressedFeedback]}
        >
          <Animated.View
            pointerEvents="none"
            style={{
              opacity: appear,
              transform: [
                { translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
                { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [previewScale(selected) * 0.92, previewScale(selected)] }) },
              ],
            }}
          >
            {selected === 'TodayMonthWidget'
              ? <Image source={MONTH_SAMPLE} style={{ borderColor: '#DDE3EC', borderRadius: 22, borderWidth: 2, height, width }} />
              : <WidgetPreview height={height} key={selected} renderWidget={() => renderTodayWidget(data, { height, width }, selected)} width={width} />}
          </Animated.View>
        </Pressable>
      </View>
      <Text style={[styles.mutedText, { textAlign: 'center' }]}>그림을 누르면 홈 화면에 추가할 수 있어요.</Text>
      {!!message && <Text style={styles.accountMessage}>{message}</Text>}
      <WidgetSettingsScreen
        onClose={() => setSettingsOpen(false)}
        onConfirmed={(save) => {
          setSettingsOpen(false);
          // 설정 창이 닫힌 뒤에 런처 추가 창을 띄운다(겹치면 안 뜰 수 있다).
          setTimeout(() => { void add(selected, save); }, 350);
        }}
        open={settingsOpen}
        widget={selected}
      />
    </View>
  );
}

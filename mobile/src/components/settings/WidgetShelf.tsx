import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { requestPinWidget, WidgetPreview } from 'react-native-android-widget';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { renderTodayWidget, WIDGET_LAYOUTS, type WidgetName } from '../../widget/TodayWidget';
import { loadWidgetData, type WidgetData } from '../../widget/widgetData';
import { DoodleIcon } from '../shared/DoodleIcon';

const PIN_UNSUPPORTED = '이 홈 화면은 앱에서 바로 추가할 수 없어요.\n홈 화면을 길게 눌러 위젯에서 웨더투두를 골라 주세요.';
// 작은 것부터 큰 것 순서로 보여 준다.
const TAB_ORDER: WidgetName[] = ['TodaySmallWidget', 'TodayLineWidget', 'TodayWidget', 'TodayTallWidget'];
// 가장 큰 미리보기(2×3) 높이로 칸을 고정해 크기를 바꿔도 아래 글이 들썩이지 않게 한다.
// 미리보기는 0.75배로 줄여 보여 준다(위젯 글자 크기는 그대로라 크기를 줄여 그리면 글이 넘친다).
const PREVIEW_SCALE = 0.75;
const PREVIEW_AREA = Math.max(...TAB_ORDER.map((name) => WIDGET_LAYOUTS[name].height)) * PREVIEW_SCALE;

// 설정 '홈 화면 위젯 등록': 크기를 고르면 그 위젯 하나를 지금 날씨로 크게 보여 주고, 추가를 누르면 런처의 추가 창을 띄운다.
export function WidgetShelf() {
  const [data, setData] = useState<WidgetData | null>(null);
  const [selected, setSelected] = useState<WidgetName>('TodayWidget');
  const [message, setMessage] = useState('');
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

  useEffect(() => {
    let alive = true;
    loadWidgetData().then((next) => { if (alive) setData(next); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (Platform.OS !== 'android') return null;

  const { height, label, width } = WIDGET_LAYOUTS[selected];
  const add = async () => {
    const accepted = await requestPinWidget({ widgetName: selected }).catch(() => false);
    setMessage(accepted ? '' : PIN_UNSUPPORTED);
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
      <View pointerEvents="none" style={{ alignItems: 'center', height: PREVIEW_AREA, justifyContent: 'center', marginTop: 10 }}>
        <Animated.View
          style={{
            opacity: appear,
            transform: [
              { translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
              { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [PREVIEW_SCALE * 0.92, PREVIEW_SCALE] }) },
            ],
          }}
        >
          <WidgetPreview height={height} key={selected} renderWidget={() => renderTodayWidget(data, { height, width }, selected)} width={width} />
        </Animated.View>
      </View>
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

import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, type LayoutChangeEvent, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { DoodleIcon } from './DoodleIcon';

import { semanticColors } from '../../theme/semanticColors';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { onAccentChange, recolorStyles } from '../../theme/appTheme';
import { AppActionIcon } from './AppActionIcon';
import { WeatherIcon } from './WeatherIcon';
import { HomeBannerScene, type HomeWeatherMotionKind } from '../home/HomeWeatherScene';
import { sceneInk, type WeatherScene } from '../../theme/weatherTheme';

// 첫 시작 흐름: 시작 화면 → (첫 일정 적어 보기) 캘린더 일정 입력 창 → 일정을 저장하면 알림 안내 → OS 알림 권한 창.
// "나중에"를 고르면 캘린더를 처음 열 때 오늘 날짜를 가리키는 말풍선(CalendarTip)만 한 번 뜬다. 손가락으로 가리키며 설명하는 투어는 두지 않는다.
// 말풍선이 가리킬 요소에는 ref={tutorialTarget('이름')}을 붙인다.

type Measurable = { measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void };
type Rect = { height: number; width: number; x: number; y: number };

const targets = new Map<string, Measurable | null>();
const targetRefs = new Map<string, (node: Measurable | null) => void>();

export function tutorialTarget(name: string) {
  let ref = targetRefs.get(name);
  if (!ref) {
    ref = (node) => { targets.set(name, node); };
    targetRefs.set(name, ref);
  }
  return ref;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function measureInWindow(node: Measurable) {
  return new Promise<Rect>((resolve) => node.measureInWindow((x, y, width, height) => resolve({ height, width, x, y })));
}

// 강조할 요소의 자리를 앱 화면 맨 위(ref={tutorialTarget('appRoot')}, 화면 꼭대기부터 그려짐) 기준으로 잰다.
// 둘 다 같은 창에서 measureInWindow로 재서 빼므로, 안드로이드에서 상태 표시줄 높이만큼 어긋나는 값(기기·화면 비율마다 다름)이 서로 지워진다.
// 튜토리얼 화면(Modal)도 화면 꼭대기부터 그려지므로 이 값을 그대로 쓴다.
async function measureTarget(name: string) {
  const node = targets.get(name);
  if (!node) return null;
  const root = targets.get('appRoot');
  const [target, origin] = await Promise.all([measureInWindow(node), root ? measureInWindow(root) : Promise.resolve({ height: 0, width: 0, x: 0, y: 0 })]);
  if (target.width <= 0 || target.height <= 0) return null;
  return { height: target.height, width: target.width, x: target.x - origin.x, y: target.y - origin.y };
}

// 튜토리얼 화면의 실제 크기. 화면 비율·내비게이션 바에 따라 창 크기(useWindowDimensions)와 다를 수 있어서 직접 잰다.
function useOverlayFrame() {
  const window = useWindowDimensions();
  const [size, setSize] = useState<{ height: number; width: number } | null>(null);
  const onLayout = (event: LayoutChangeEvent) => {
    const { height, width } = event.nativeEvent.layout;
    setSize({ height, width });
  };
  return { onLayout, size: size ?? { height: window.height, width: window.width } };
}

function useFadeIn(visible: boolean) {
  const reduceMotion = useReducedMotion();
  const opacity = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      return;
    }
    Animated.timing(opacity, { duration: reduceMotion ? 0 : 150, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: true }).start();
  }, [opacity, reduceMotion, visible]);
  return opacity;
}

// 설명 카드의 작은 화살표가 강조 대상을 가리킨다. 아래에 자리가 없으면 설명을 위에 둔다.
function Bubble({ children, frame, rect, visible }: { children: ReactNode; frame: { height: number; width: number }; rect: Rect; visible: boolean }) {
  const { height: screenHeight, width: screenWidth } = frame;
  const opacity = useFadeIn(visible);
  // 카드 높이는 문구 줄 수·글자 크기에 따라 달라서 실제로 잰 값을 쓴다. 재기 전에는 넉넉히 잡는다.
  const [bubbleHeight, setBubbleHeight] = useState(260);
  const below = rect.y + rect.height + 14 + bubbleHeight + 16 < screenHeight;
  const arrowLeft = Math.min(Math.max(rect.x + rect.width / 2 - 28, 16), screenWidth - 56);
  return (
    <Animated.View
      onLayout={(event) => setBubbleHeight(event.nativeEvent.layout.height)}
      style={[
        styles.bubble,
        { opacity, width: screenWidth - 40 },
        below ? { top: rect.y + rect.height + 14 } : { bottom: screenHeight - rect.y + 14 },
      ]}
    >
      <View pointerEvents="none" style={[styles.arrow, { left: arrowLeft }, below ? styles.arrowUp : styles.arrowDown]} />
      {children}
    </Animated.View>
  );
}

// 시작 화면 위쪽 그림: 일정 → 그때 날씨 → 옷차림 순서로 한 번만 떠오른다. 동작 줄이기면 바로 다 보인다.
function WelcomeMotion({ arrowColor }: { arrowColor: string }) {
  const reduceMotion = useReducedMotion();
  const steps = useState(() => [0, 1, 2].map(() => new Animated.Value(reduceMotion ? 1 : 0)))[0];
  useEffect(() => {
    if (reduceMotion) return;
    Animated.stagger(450, steps.map((value) => Animated.timing(value, { delay: 200, duration: 320, easing: Easing.out(Easing.back(1.6)), toValue: 1, useNativeDriver: true }))).start();
  }, [reduceMotion, steps]);
  const tiles = [
    <AppActionIcon key="schedule" name="schedule" size={34} />,
    <WeatherIcon key="rain" kind="rain" size={34} />,
    <AppActionIcon key="outfit" name="outfit" size={34} />,
  ];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.motionRow}>
      {tiles.map((tile, index) => (
        <View key={index} style={styles.motionItem}>
          {index > 0 && (
            <Animated.View style={[styles.motionArrow, { opacity: steps[index] }]}>
              <DoodleIcon color={arrowColor} name="chevron-forward" size={20} />
            </Animated.View>
          )}
          <Animated.View style={[styles.sheetIcon, { opacity: steps[index], transform: [{ translateY: steps[index].interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }, { scale: steps[index].interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}>
            {tile}
          </Animated.View>
        </View>
      ))}
    </View>
  );
}

/// 첫 시작 화면(전체 화면). 설명 대신 바로 첫 일정을 적어 보게 한다: "첫 일정 적어 보기"를 누르면 캘린더의 일정 입력 창이 열리고,
// 저장하면 그날 창에서 그 일정의 날씨를 바로 본다. AI 일정 등록은 하루 한도를 쓰므로 여기서 열지 않는다. "나중에"는 그냥 홈으로. 위치 권한은 처음 실행할 때만 두 버튼 중 하나를 누른 뒤에 묻는다.
// 시작·알림 안내 화면 위쪽 띠: 홈 배너와 같은 지금 날씨 장면(구름·비 움직임). 글자는 띠 밖(아래 흰 바탕)에만 둔다.
function IntroBand({ children, motion, scene }: { children: ReactNode; motion: HomeWeatherMotionKind; scene: WeatherScene }) {
  const reduceMotion = useReducedMotion();
  return (
    <View style={styles.introBand}>
      <HomeBannerScene animate={!reduceMotion} scene={{ background: scene, motion }} />
      {children}
    </View>
  );
}

export function OnboardingStart({ busy, motion, onLater, onStart, scene }: { busy: boolean; motion: HomeWeatherMotionKind; onLater: () => void; onStart: () => void; scene: WeatherScene }) {
  return (
    <Modal animationType="fade" navigationBarTranslucent onRequestClose={onLater} statusBarTranslucent visible>
      <View style={styles.introScreen}>
      <IntroBand motion={motion} scene={scene}>
        <WelcomeMotion arrowColor={sceneInk(scene).main} />
      </IntroBand>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={styles.introTitle}>일정에 맞춰{'\n'}날씨를 챙겨 드려요</Text>
        <Text style={styles.introBody}>일정을 하나 적으면 그 시간·장소의 날씨를 바로 보여 드려요.</Text>
        <Text style={styles.introExample}>예) 토요일 2시 한강 피크닉</Text>
        <View style={styles.introRow}>
          <AppActionIcon name="location" size={24} />
          <Text style={styles.introRowBody}>지금 있는 곳의 날씨를 보려고 위치를 물어봐요. 위치는 휴대폰 안에서만 쓰고 서버로 보내지 않아요. 허용하지 않아도 지역 검색으로 고를 수 있어요.</Text>
        </View>
        <View style={styles.introSpacer} />
        <Pressable accessibilityRole="button" disabled={busy} onPress={onStart} style={({ pressed }) => [styles.sheetPrimary, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color={bauhausColors.white} /> : <Text style={[styles.primaryText, styles.sheetPrimaryText]}>첫 일정 적어 보기</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={onLater} style={({ pressed }) => [styles.introLater, pressed && styles.pressed]}>
          <Text style={styles.secondary}>나중에</Text>
        </Pressable>
      </View>
      </View>
    </Modal>
  );
}

// 첫 일정을 넣은 바로 뒤, 알림 권한을 묻기 전에 한 번 보여 준다. "확인"을 누르면 OS 알림 권한 창이 뜬다.
// 앱은 이 화면과 설정에서 알림을 켤 때 말고는 스스로 알림 권한을 묻지 않는다(useNotificationSettings).
export function NotifyIntro({ motion, onDone, scene }: { motion: HomeWeatherMotionKind; onDone: () => void; scene: WeatherScene }) {
  return (
    <Modal animationType="fade" navigationBarTranslucent onRequestClose={onDone} statusBarTranslucent visible>
      <View style={styles.introScreen}>
      <IntroBand motion={motion} scene={scene}>
        <View style={styles.motionRow}>
          <View style={styles.sheetIcon}><AppActionIcon name="notification" size={34} /></View>
        </View>
      </IntroBand>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={styles.introTitle}>일정 전에{'\n'}날씨를 알려 드릴게요</Text>
        <Text style={styles.introBody}>방금 넣은 일정 시간에 비가 오거나 미세먼지가 나쁘면 미리 알려 드려요. 다음 창에서 알림을 허용해 주세요.{'\n'}알림은 설정에서 언제든 끌 수 있어요.</Text>
        <View style={styles.introSpacer} />
        <Pressable accessibilityRole="button" onPress={onDone} style={({ pressed }) => [styles.sheetPrimary, pressed && styles.pressed]}>
          <Text style={[styles.primaryText, styles.sheetPrimaryText]}>확인</Text>
        </Pressable>
      </View>
      </View>
    </Modal>
  );
}

// 캘린더를 처음 열 때 오늘 날짜 칸을 가리키며 한 번 뜨는 말풍선(오늘을 눌러 일정을 추가한다고 안내). 오늘이 화면에 없으면 띄우지 않는다. 화면을 어둡게 덮지 않고, 아무 데나 누르면 닫힌다.
export function CalendarTip({ onDone }: { onDone: () => void }) {
  const frame = useOverlayFrame();
  const [rect, setRect] = useState<Rect | null>(null);
  useEffect(() => {
    let cancelled = false;
    // 탭 전환과 일정 추가 버튼의 등장 애니메이션이 끝난 뒤에 잰다.
    wait(500).then(() => measureTarget('calendarToday')).then((next) => {
      if (cancelled) return;
      if (next) setRect(next);
      else onDone();
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!rect) return null;
  return (
    <Modal animationType="none" navigationBarTranslucent onRequestClose={onDone} statusBarTranslucent transparent visible>
      <Pressable accessibilityLabel="말풍선 닫기" onLayout={frame.onLayout} onPress={onDone} style={StyleSheet.absoluteFill}>
        <Bubble frame={frame.size} rect={rect} visible>
          <Text accessibilityRole="header" style={styles.title}>일정 추가</Text>
          <Text style={styles.body}>오늘 날짜를 눌러 보세요. 아래에 “+ 일정 추가”가 나와요. 직접 적거나, AI로 한 번에 넣을 수 있어요.</Text>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onDone} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
              <Text style={styles.primaryText}>확인</Text>
            </Pressable>
          </View>
        </Bubble>
      </Pressable>
    </Modal>
  );
}

const accent = semanticColors.outfit.accent;

const baseStyles = StyleSheet.create({
  actions: { alignItems: 'center', flexDirection: 'row', gap: 18, justifyContent: 'flex-end', marginTop: 18 },
  body: { color: textColors.secondary, fontSize: 14, fontWeight: '500', lineHeight: 21, marginTop: 8 },
  bubble: { backgroundColor: bauhausColors.white, borderColor: bauhausColors.border, borderRadius: 14, borderWidth: 1, elevation: 8, left: 20, padding: 18, position: 'absolute', shadowColor: bauhausColors.foreground, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.12, shadowRadius: 16 },
  arrow: { borderLeftColor: 'transparent', borderLeftWidth: 8, borderRightColor: 'transparent', borderRightWidth: 8, position: 'absolute' },
  arrowDown: { borderTopColor: bauhausColors.white, borderTopWidth: 10, bottom: -10 },
  arrowUp: { borderBottomColor: bauhausColors.white, borderBottomWidth: 10, top: -10 },
  intro: { flex: 1, paddingBottom: 40, paddingHorizontal: 28, paddingTop: 30 },
  introBand: { height: 300, justifyContent: 'flex-end', overflow: 'hidden', paddingBottom: 30, paddingHorizontal: 28 },
  introExample: { color: accent, fontSize: 15, fontWeight: '700', marginTop: 10 },
  introScreen: { backgroundColor: bauhausColors.white, flex: 1 },
  introBody: { color: textColors.secondary, fontSize: 15, fontWeight: '600', lineHeight: 23 },
  introLater: { alignItems: 'center', justifyContent: 'center', marginTop: 8, minHeight: 44 },
  introRow: { alignItems: 'flex-start', borderTopColor: bauhausColors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 14, marginTop: 28, paddingTop: 20 },
  introRowBody: { color: textColors.secondary, flex: 1, fontSize: 13, fontWeight: '500', lineHeight: 20 },
  introSpacer: { flex: 1 },
  introTitle: { color: textColors.heading, fontSize: 28, fontWeight: '700', lineHeight: 36, marginBottom: 14 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] }, // 앱 공통 pressedFeedback과 같게.
  primary: { alignItems: 'center', backgroundColor: accent, borderRadius: 999, justifyContent: 'center', minHeight: 42, paddingHorizontal: 20 },
  primaryText: { color: bauhausColors.white, fontSize: 14, fontWeight: '600' },
  secondary: { color: textColors.secondary, fontSize: 14, fontWeight: '600' },
  motionArrow: { marginHorizontal: 8 },
  motionItem: { alignItems: 'center', flexDirection: 'row' },
  motionRow: { alignItems: 'center', flexDirection: 'row' },
  // 날씨 띠 위에 뜬 동그란 그림 자리(밤 장면에서도 남색 그림이 보이게 흰 바탕).
  sheetIcon: { alignItems: 'center', backgroundColor: 'rgba(255, 255, 255, 0.94)', borderRadius: 34, height: 68, justifyContent: 'center', width: 68 },
  sheetPrimary: { alignItems: 'center', backgroundColor: accent, borderRadius: 999, justifyContent: 'center', minHeight: 52 },
  sheetPrimaryText: { fontSize: 16 },
  title: { color: textColors.heading, fontSize: 18, fontWeight: '700', lineHeight: 24, marginTop: 10 },
});
// 장면 색이 바뀌면 강조색만 바꾼 스타일로 갈아 끼운다.
let styles = baseStyles;
onAccentChange(() => {
  styles = recolorStyles(baseStyles);
});


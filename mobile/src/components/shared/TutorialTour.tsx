import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, type LayoutChangeEvent, Modal, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { DoodleIcon } from './DoodleIcon';

import { semanticColors } from '../../theme/semanticColors';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { onAccentChange, recolorStyles } from '../../theme/appTheme';
import { AppActionIcon } from './AppActionIcon';
import { ToduCat, TODU_INK } from '../home/Todu';
import { HomeBannerScene, type HomeWeatherMotionKind } from '../home/HomeWeatherScene';
import type { WeatherScene } from '../../theme/weatherTheme';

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

// 첫 실행 때 홈 위 가운데에 뜨는 안내 배너(날씨돌이 첫 팝업 같은 틀). 카드는 지금 날씨 장면 + 토두, 아래 '사용법 보기'를 누르면 사용법 페이지.
// 카드 밑 '다시 보지 않기'는 다시 안 띄우고, '닫기'는 이번만 닫아 다음 실행 때 또 뜬다. 위치 권한은 처음 실행할 때 셋 중 하나를 누른 뒤에 묻는다(그래서 위치 안내도 카드에 둔다).
export function WelcomeBanner({ busy, motion, onClose, onGuide, onNeverShow, scene }: {
  busy: boolean; motion: HomeWeatherMotionKind; onClose: () => void; onGuide: () => void; onNeverShow: () => void; scene: WeatherScene;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <Modal animationType="fade" navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent transparent visible>
      <View style={styles.bannerRoot}>
        <View accessibilityViewIsModal style={styles.bannerCard}>
          <View style={styles.bannerScene}>
            <HomeBannerScene animate={!reduceMotion} scene={{ background: scene, motion }} />
            <Text style={styles.bannerKicker}>처음 오셨나요?</Text>
            <Text accessibilityRole="header" style={styles.bannerTitle}>일정만 적으면{'\n'}날씨는 토두가 챙겨요</Text>
            <View style={styles.bannerChip}><Text style={styles.bannerChipText}>비·옷차림·알림까지 한 번에</Text></View>
            <View style={styles.bannerTodu}><ToduCat accent={accent} animate={!reduceMotion} color={TODU_INK} mood="clear" size={64} /></View>
            <Text style={styles.bannerNote}>위치는 휴대폰 안에서만 쓰고 서버로 보내지 않아요</Text>
          </View>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onGuide} style={({ pressed }) => [styles.bannerAction, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator color={bauhausColors.white} /> : <Text style={styles.bannerActionText}>사용법 보기  →</Text>}
          </Pressable>
        </View>
        <View style={styles.bannerLinks}>
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={10} onPress={onNeverShow}><Text style={styles.bannerLinkText}>다시 보지 않기</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={10} onPress={onClose}><Text style={styles.bannerLinkText}>닫기</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}

// 사용법 장(처음 쓰는 순서대로): 장마다 실제 앱 화면 캡처 전체 + 볼 곳만 밝게 남기고 노란 테두리(그림에 그려 넣음).
// 예시 일정 '한강 피크닉'(12/19 14~16시)·'저녁 산책'(비 오는 날)으로 찍고 휴대폰 상단바는 잘라 냄. 캡처 크기 720×1498.
const GUIDE_PAGES = [
  { body: '지금 날씨와 산책하기 좋은 시간을\n홈에서 한눈에 봐요.', image: require('../../../assets/guide/guide-1.jpg'), title: '홈에서 지금 날씨' },
  { body: "캘린더에서 + 를 누르거나\n'AI로 입력'에 말하듯 적어요.", image: require('../../../assets/guide/guide-2.jpg'), title: '일정 적기' },
  { body: '일정 밑에 그 시간·장소의 날씨가\n바로 나와요.', image: require('../../../assets/guide/guide-3.jpg'), title: '그 시간 날씨' },
  { body: '일정 시간에 비가 오면 비 없는 시간을 권하고,\n눌러서 옮길 수 있어요.', image: require('../../../assets/guide/guide-4.jpg'), title: '비 오면 시간 옮기기' },
  { body: '일정 날씨에 맞는 옷과\n챙길 것을 알려 줘요.', image: require('../../../assets/guide/guide-5.jpg'), title: '옷차림' },
  { body: '일정 전에 비나 나쁜 미세먼지를\n미리 알려 드려요.', image: require('../../../assets/guide/guide-6.jpg'), title: '미리 알림' },
];
const GUIDE_IMAGE_RATIO = 720 / 1498;

// 사용법 페이지(전체 화면). 첫 실행 배너의 '사용법 보기'와 설정 > 앱 정보 > 사용법에서 연다.
// 옆으로 넘기는 장(처음 쓰는 순서: 홈 → 일정 적기 → 그 시간 날씨 → 비 오면 옮기기 → 옷차림 → 알림): 한 장에 캡처 하나 + 제목·설명. '다음'으로 넘기고, 마지막 장은 '첫 일정 적어 보기'. '건너뛰기'·뒤로는 닫기.
export function UsageGuide({ busy, headerColor, onBack, onStart }: { busy: boolean; headerColor: string; onBack: () => void; onStart: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(0);
  const last = page === GUIDE_PAGES.length - 1;
  const next = () => {
    if (last) { onStart(); return; }
    pager.current?.scrollTo({ animated: true, x: (page + 1) * width });
    setPage(page + 1);
  };
  return (
    <Modal animationType="slide" navigationBarTranslucent onRequestClose={onBack} statusBarTranslucent visible>
      <View style={styles.introScreen}>
        <View style={[styles.guideHeader, { backgroundColor: headerColor, paddingTop: insets.top + 8 }]}>
          <Pressable accessibilityLabel="뒤로" accessibilityRole="button" disabled={busy} hitSlop={12} onPress={onBack}>
            <DoodleIcon color={bauhausColors.white} name="chevron-back" size={24} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.guideHeaderTitle}>사용법</Text>
          <Text style={styles.guideCount}>{page + 1} / {GUIDE_PAGES.length}</Text>
        </View>
        <ScrollView
          horizontal
          onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}
          pagingEnabled
          ref={pager}
          showsHorizontalScrollIndicator={false}
          style={styles.guidePager}
        >
          {GUIDE_PAGES.map((item, index) => (
            <View key={item.title} style={[styles.guidePage, { width }]}>
              <View style={styles.guideShotArea}>
                <Image accessibilityIgnoresInvertColors accessible={false} source={item.image} style={[styles.guideShot, { aspectRatio: GUIDE_IMAGE_RATIO }]} />
              </View>
              <Text style={styles.guideTitle}>{item.title}</Text>
              <Text style={styles.guideBody}>{item.body}</Text>
              {index === GUIDE_PAGES.length - 1 && <Text style={styles.guideNote}>위치는 휴대폰 안에서만 쓰고 서버로 보내지 않아요. 허용하지 않아도 지역 검색으로 고를 수 있어요.</Text>}
            </View>
          ))}
        </ScrollView>
        <View style={[styles.guideFooter, { paddingBottom: insets.bottom + 10 }]}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.guideDots}>
            {GUIDE_PAGES.map((item, index) => <View key={item.title} style={[styles.guideDot, index === page && styles.guideDotOn]} />)}
          </View>
          <Pressable accessibilityRole="button" disabled={busy} onPress={next} style={({ pressed }) => [styles.sheetPrimary, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator color={bauhausColors.white} /> : <Text style={[styles.primaryText, styles.sheetPrimaryText]}>{last ? '첫 일정 적어 보기' : '다음'}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy || last} hitSlop={8} onPress={onBack} style={[styles.guideSkip, last && styles.guideSkipHidden]}>
            <Text style={styles.secondary}>건너뛰기</Text>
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
  bannerAction: { alignItems: 'center', backgroundColor: accent, justifyContent: 'center', minHeight: 58 },
  bannerActionText: { color: bauhausColors.white, fontSize: 16, fontWeight: '700' },
  bannerCard: { borderRadius: 24, overflow: 'hidden', width: '100%' },
  bannerChip: { alignSelf: 'center', backgroundColor: bauhausColors.white, borderRadius: 999, marginTop: 12, paddingHorizontal: 14, paddingVertical: 6 },
  bannerChipText: { color: accent, fontSize: 13, fontWeight: '700' },
  bannerKicker: { color: 'rgba(255,255,255,0.82)', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  bannerLinkText: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '600' },
  bannerLinks: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, paddingHorizontal: 6, width: '100%' },
  bannerNote: { color: 'rgba(255,255,255,0.78)', fontSize: 11, fontWeight: '500', marginTop: 14, textAlign: 'center' },
  bannerRoot: { alignItems: 'center', backgroundColor: 'rgba(10, 14, 22, 0.86)', flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  bannerScene: { alignItems: 'stretch', overflow: 'hidden', paddingBottom: 16, paddingHorizontal: 20, paddingTop: 26 },
  bannerTitle: { color: bauhausColors.white, fontSize: 24, fontWeight: '800', lineHeight: 32, marginTop: 4, textAlign: 'center' },
  bannerTodu: { alignItems: 'center', alignSelf: 'center', backgroundColor: 'rgba(255, 255, 255, 0.94)', borderRadius: 60, height: 120, justifyContent: 'center', marginTop: 22, width: 120 },
  guideBody: { color: textColors.secondary, fontSize: 14, fontWeight: '500', lineHeight: 21, marginTop: 6, textAlign: 'center' },
  guideCount: { color: 'rgba(255,255,255,0.82)', fontSize: 14, fontWeight: '600', minWidth: 24, textAlign: 'right' },
  guideDot: { backgroundColor: '#D5D8DE', borderRadius: 4, height: 7, width: 7 },
  guideDotOn: { backgroundColor: accent, width: 18 },
  guideDots: { alignSelf: 'center', flexDirection: 'row', gap: 6, marginBottom: 14 },
  guideFooter: { paddingHorizontal: 20, paddingTop: 10 },
  guideHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 14, paddingHorizontal: 20 },
  guideHeaderTitle: { color: bauhausColors.white, fontSize: 18, fontWeight: '700' },
  guideNote: { color: textColors.secondary, fontSize: 12, fontWeight: '500', lineHeight: 18, marginTop: 10, paddingHorizontal: 12, textAlign: 'center' },
  guidePage: { alignItems: 'center', paddingBottom: 6, paddingHorizontal: 24, paddingTop: 18 },
  guidePager: { flex: 1 },
  guideShot: { borderColor: '#DADDE3', borderRadius: 18, borderWidth: 1.5, height: '100%' },
  guideShotArea: { alignItems: 'center', alignSelf: 'stretch', flex: 1, marginBottom: 16 },
  guideSkip: { alignItems: 'center', minHeight: 40, justifyContent: 'center', marginTop: 4 },
  guideSkipHidden: { opacity: 0 },
  guideTitle: { color: textColors.heading, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  arrow: { borderLeftColor: 'transparent', borderLeftWidth: 8, borderRightColor: 'transparent', borderRightWidth: 8, position: 'absolute' },
  arrowDown: { borderTopColor: bauhausColors.white, borderTopWidth: 10, bottom: -10 },
  arrowUp: { borderBottomColor: bauhausColors.white, borderBottomWidth: 10, top: -10 },
  intro: { flex: 1, paddingBottom: 40, paddingHorizontal: 28, paddingTop: 30 },
  introBand: { height: 300, justifyContent: 'flex-end', overflow: 'hidden', paddingBottom: 30, paddingHorizontal: 28 },
  introScreen: { backgroundColor: bauhausColors.white, flex: 1 },
  introBody: { color: textColors.secondary, fontSize: 15, fontWeight: '600', lineHeight: 23 },
  introRow: { alignItems: 'flex-start', borderTopColor: bauhausColors.border, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 14, marginTop: 28, paddingTop: 20 },
  introRowBody: { color: textColors.secondary, flex: 1, fontSize: 13, fontWeight: '500', lineHeight: 20 },
  introSpacer: { flex: 1 },
  introTitle: { color: textColors.heading, fontSize: 28, fontWeight: '700', lineHeight: 36, marginBottom: 14 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] }, // 앱 공통 pressedFeedback과 같게.
  primary: { alignItems: 'center', backgroundColor: accent, borderRadius: 999, justifyContent: 'center', minHeight: 42, paddingHorizontal: 20 },
  primaryText: { color: bauhausColors.white, fontSize: 14, fontWeight: '600' },
  secondary: { color: textColors.secondary, fontSize: 14, fontWeight: '600' },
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


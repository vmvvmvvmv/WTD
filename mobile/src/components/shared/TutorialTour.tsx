import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, type LayoutChangeEvent, Modal, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { DoodleIcon } from './DoodleIcon';

import { semanticColors } from '../../theme/semanticColors';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { onAccentChange, recolorStyles } from '../../theme/appTheme';
import { ToduCat, TODU_INK } from '../home/Todu';
import { HomeBannerScene, type HomeWeatherMotionKind } from '../home/HomeWeatherScene';
import { SCENE_ACCENT, sceneInk, type WeatherScene } from '../../theme/weatherTheme';
import { useToduStore } from '../../features/todu/toduSay';

// 첫 시작 흐름: 시작 화면 → (일정 추가) 캘린더 일정 입력 창 → 일정을 저장하면 OS 알림 권한 창.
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

// 첫 실행 때 홈 위 가운데에 뜨는 안내 배너. 카드는 지금 날씨 장면 구름 위에 앉은 토두(소품은 홈과 같은 지금 날씨 소품), 아래 '사용법 보기'는 사용법 페이지, '일정 추가'는 바로 일정 입력 창.
// 카드 밑 '다시 보지 않기'는 다시 안 띄우고, '닫기'는 이번만 닫아 다음 실행 때 또 뜬다. 위치 권한은 처음 실행할 때 사용법 말고 다른 하나를 누른 뒤에 묻는다.
export function WelcomeBanner({ busy, motion, onAdd, onClose, onGuide, onNeverShow, scene }: {
  busy: boolean; motion: HomeWeatherMotionKind; onAdd: () => void; onClose: () => void; onGuide: () => void; onNeverShow: () => void; scene: WeatherScene;
}) {
  const reduceMotion = useReducedMotion();
  const props = useToduStore().say?.props;
  // 흐림의 기본 글자색은 이 하늘색 위에서 대비가 3.9:1이라 더 짙은 남색을 쓴다.
  const titleColor = scene === 'cloudy' ? '#062748' : sceneInk(scene).main;
  return (
    <Modal animationType="fade" navigationBarTranslucent onRequestClose={() => { if (!busy) onClose(); }} statusBarTranslucent transparent visible>
      <View style={styles.bannerRoot}>
        <View accessibilityViewIsModal style={styles.bannerCard}>
          <View style={styles.bannerScene}>
            <HomeBannerScene animate={!reduceMotion} groundHeight={232} scene={{ background: scene, motion }} />
            <Text accessibilityRole="header" style={[styles.bannerTitle, { color: titleColor }]}>일정에 맞춰{'\n'}날씨를 알려 줘요</Text>
            <View style={styles.bannerTodu}><ToduCat accent={SCENE_ACCENT[scene].blue} animate={!reduceMotion} color={TODU_INK} mood="clear" props={props} size={150} /></View>
          </View>
          <View style={styles.bannerActions}>
            {busy ? <ActivityIndicator color={bauhausColors.white} style={styles.bannerAction} /> : (
              <>
                <Pressable accessibilityRole="button" onPress={onGuide} style={({ pressed }) => [styles.bannerAction, pressed && styles.pressed]}>
                  <Text style={styles.bannerActionText}>사용법 보기</Text>
                </Pressable>
                <View style={styles.bannerDivider} />
                <Pressable accessibilityRole="button" onPress={onAdd} style={({ pressed }) => [styles.bannerAction, pressed && styles.pressed]}>
                  <Text style={styles.bannerActionText}>일정 추가</Text><DoodleIcon color={bauhausColors.white} name="chevron-forward" size={20} />
                </Pressable>
              </>
            )}
          </View>
        </View>
        <View style={styles.bannerLinks}>
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={10} onPress={onNeverShow}><Text style={styles.bannerLinkText}>다시 보지 않기</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={10} onPress={onClose}><Text style={styles.bannerLinkText}>닫기</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}

// 사용법 장(처음 쓰는 순서대로): 장마다 실제 앱 화면 캡처 전체 + 볼 곳만 밝게 남기고 파란 테두리(그림에 그려 넣음).
// 예시 일정 '해변 피크닉'(14~16시)·'아침 산책'(비 오는 날)으로, 지역은 부산 좌동으로 찍고 휴대폰 상단바는 잘라 냄. 캡처 크기 720×1498.
const GUIDE_PAGES = [
  { body: '지금 날씨와 시간별 예보', image: require('../../../assets/guide/guide-1.jpg'), title: '홈' },
  { body: "캘린더에서 + 또는 'AI로 입력'", image: require('../../../assets/guide/guide-2.jpg'), title: '일정 추가' },
  { body: '일정 시간과 장소의 날씨 표시', image: require('../../../assets/guide/guide-3.jpg'), title: '일정 날씨' },
  { body: '비 예보가 있으면 비 없는 시간으로 변경', image: require('../../../assets/guide/guide-4.jpg'), title: '일정 시간 변경' },
  { body: '오늘 날씨에 맞는 옷과 챙길 것', image: require('../../../assets/guide/guide-5.jpg'), title: '옷차림' },
  { body: '일정 전 비·미세먼지 알림', image: require('../../../assets/guide/guide-6.jpg'), title: '알림' },
];
const GUIDE_IMAGE_RATIO = 720 / 1498;

// 사용법 페이지(전체 화면). 첫 실행 배너의 '사용법 보기'와 설정 > 앱 정보 > 사용법에서 연다.
// 옆으로 넘기는 장(처음 쓰는 순서: 홈 → 일정 추가 → 일정 날씨 → 일정 시간 변경 → 옷차림 → 알림): 한 장에 캡처 하나 + 제목·설명. '다음'으로 넘기고, 마지막 장은 '일정 추가'. '건너뛰기'·뒤로는 닫기.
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
    <Modal animationType="slide" navigationBarTranslucent onRequestClose={() => { if (!busy) onBack(); }} statusBarTranslucent visible>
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
              {index === GUIDE_PAGES.length - 1 && <Text style={styles.guideNote}>위치를 허용하지 않아도 지역을 검색해서 쓸 수 있어요.</Text>}
            </View>
          ))}
        </ScrollView>
        <View style={[styles.guideFooter, { paddingBottom: insets.bottom + 10 }]}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.guideDots}>
            {GUIDE_PAGES.map((item, index) => <View key={item.title} style={[styles.guideDot, index === page && styles.guideDotOn]} />)}
          </View>
          <Pressable accessibilityRole="button" disabled={busy} onPress={next} style={({ pressed }) => [styles.sheetPrimary, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator color={bauhausColors.white} /> : <Text style={[styles.primaryText, styles.sheetPrimaryText]}>{last ? '일정 추가' : '다음'}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={onBack} style={styles.guideSkip}>
            <Text style={styles.secondary}>{last ? '닫기' : '건너뛰기'}</Text>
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
          <Text style={styles.body}>오늘 날짜를 눌러 보세요.{'\n'}아래에 “+ 일정 추가”가 나와요.{'\n'}직접 적거나, AI로 한 번에 넣을 수 있어요.</Text>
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
  bannerAction: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 4, justifyContent: 'center', minHeight: 60, paddingHorizontal: 6 },
  bannerActions: { alignItems: 'center', backgroundColor: accent, flexDirection: 'row' },
  bannerActionText: { color: bauhausColors.white, fontSize: 16, fontWeight: '700' },
  bannerCard: { borderRadius: 28, maxWidth: 400, overflow: 'hidden', width: '100%' },
  bannerDivider: { backgroundColor: 'rgba(255,255,255,0.3)', height: 20, width: 1 },
  bannerLinkText: { color: bauhausColors.white, fontSize: 14, fontWeight: '600' },
  bannerLinks: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, maxWidth: 400, paddingHorizontal: 6, width: '100%' },
  bannerRoot: { alignItems: 'center', backgroundColor: 'rgba(10, 14, 22, 0.96)', flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  bannerScene: { alignItems: 'center', overflow: 'hidden', paddingBottom: 52, paddingHorizontal: 20, paddingTop: 32 },
  // 아래 여백은 머리 위 우산이 글자에 닿지 않을 만큼.
  bannerTitle: { fontSize: 27, fontWeight: '800', lineHeight: 36, marginBottom: 44, textAlign: 'center' },
  // 그림 칸 가운데는 꼬리까지 합친 가운데라, 얼굴·몸이 카드 가운데에 오게 오른쪽으로 민다.
  bannerTodu: { transform: [{ translateX: 12 }] },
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
  guideTitle: { color: textColors.heading, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  arrow: { borderLeftColor: 'transparent', borderLeftWidth: 8, borderRightColor: 'transparent', borderRightWidth: 8, position: 'absolute' },
  arrowDown: { borderTopColor: bauhausColors.white, borderTopWidth: 10, bottom: -10 },
  arrowUp: { borderBottomColor: bauhausColors.white, borderBottomWidth: 10, top: -10 },
  introScreen: { backgroundColor: bauhausColors.white, flex: 1 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] }, // 앱 공통 pressedFeedback과 같게.
  primary: { alignItems: 'center', backgroundColor: accent, borderRadius: 999, justifyContent: 'center', minHeight: 42, paddingHorizontal: 20 },
  primaryText: { color: bauhausColors.white, fontSize: 14, fontWeight: '600' },
  secondary: { color: textColors.secondary, fontSize: 14, fontWeight: '600' },
  sheetPrimary: { alignItems: 'center', backgroundColor: accent, borderRadius: 999, justifyContent: 'center', minHeight: 52 },
  sheetPrimaryText: { fontSize: 16 },
  title: { color: textColors.heading, fontSize: 18, fontWeight: '700', lineHeight: 24, marginTop: 10 },
});
// 장면 색이 바뀌면 강조색만 바꾼 스타일로 갈아 끼운다.
let styles = baseStyles;
onAccentChange(() => {
  styles = recolorStyles(baseStyles);
});


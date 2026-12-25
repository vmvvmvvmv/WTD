import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type AccessibilityActionEvent, Image, Modal, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';

import { TODU_WALK_FPS } from '../../features/todu/toduWalk';
import { hillTicks, KG_MAX, KG_MIN, KG_START, sampleWalkRows } from '../../features/walk/walkIntro';
import { walkKcal } from '../../features/walk/walkMath';
import { weekOf } from '../../features/walk/walkViews';
import { styles as appStyles } from '../../styles/appStyles';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { semanticColors } from '../../theme/semanticColors';
import { SCENE_ACCENT, SceneInkContext, sceneInk, WEATHER_SCENE_COLORS, type WeatherScene } from '../../theme/weatherTheme';
import { toIsoDate } from '../../utils/date';
import { addDays, startOfWeek } from '../calendar/calendarUtils';
import { HOME_BANNER_BACKGROUNDS } from '../home/HomeWeatherScene';
import { DoodleIcon } from '../shared/DoodleIcon';
import { ToduWalker, toduWalkerHeight } from './ToduWalker';
import { WalkWeek } from './WalkWeek';

// on: 켜기 전 안내, weight: 막 켠 뒤 몸무게, kg: 설정에서 몸무게 고치기, off: 끄기 전 확인
export type WalkDialogMode = 'kg' | 'off' | 'on' | 'weight';

const DANGER = semanticColors.weather.danger.tone;
// 배너 그림(home-banner-*)의 맨 아래 색. 그림이 끝난 아래를 같은 색으로 잇는다.
const GROUND: Record<WeatherScene, string> = { clear: '#CFDDC7', cloudy: '#D3E6F9', night: '#2D62A4', nightCloudy: '#2F5C97', rain: '#315AA5', snow: '#E2EDF7' };
const KG_STEP = 12; // 눈금 한 칸의 폭(dp)
const STEP_MS = 220;
// 1시간 걷기: 1분에 약 88걸음(건강 탭 시안의 산책과 같은 빠르기)
const HOUR_LOAD = 157.5;

// 걸음·칼로리 기록 창(12-25 사용자 확정). 켜기: 건강 탭을 휴대폰 그림에 줄여 보여 준다. 몸무게: 구름 언덕의 눈금을 밀면 토두가 넘어가고 칼로리가 바뀐다.
// 바깥·뒤로 가기는 아무것도 바꾸지 않고 닫는다.
export function WalkDialog({ initialKg, mode, onClose, onSaveKg, onTurnOff, onTurnOn, scene }: {
  initialKg: number | null;
  mode: WalkDialogMode;
  onClose: () => void;
  onSaveKg: (kg: number) => void;
  onTurnOff: () => void;
  onTurnOn: () => void;
  scene: WeatherScene;
}) {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const cardWidth = Math.min(360, width - 40);
  const cardHeight = Math.min(650, height - insets.top - insets.bottom - 32);
  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent visible>
      <View style={[local.root, { paddingBottom: insets.bottom + 16, paddingTop: insets.top + 16 }]}>
        <Pressable accessibilityLabel="닫기" onPress={onClose} style={StyleSheet.absoluteFill} />
        {mode === 'off' ? <OffWindow onClose={onClose} onTurnOff={onTurnOff} /> : (
          <SceneInkContext.Provider value={sceneInk(scene)}>
            <View accessibilityViewIsModal style={[local.card, { backgroundColor: GROUND[scene], height: cardHeight, width: cardWidth }]}>
              {mode === 'on'
                ? <IntroWindow onClose={onClose} onTurnOn={onTurnOn} scene={scene} width={cardWidth} />
                : <WeightWindow initialKg={initialKg} onClose={onClose} onSave={onSaveKg} scene={scene} height={cardHeight} skipLabel={mode === 'weight' ? '건너뛰기' : '취소'} width={cardWidth} />}
            </View>
          </SceneInkContext.Provider>
        )}
      </View>
    </Modal>
  );
}

// 하늘은 글자 뒤가 비게 맨 위 색만, 그림은 from부터.
function Sky({ children, from, scene, width }: { children?: ReactNode; from: number; scene: WeatherScene; width: number }) {
  const imageHeight = 300;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* 그림 맨 위에 잘린 별이 있어 조금 덮는다. */}
      <View style={{ backgroundColor: WEATHER_SCENE_COLORS[scene], height: from + 1, zIndex: 1 }} />
      <View style={{ height: imageHeight, marginTop: -7, overflow: 'hidden' }}>
        {/* 달·해가 없는 쪽이 보이게 왼쪽으로 치우쳐 자른다. */}
        <Image accessibilityIgnoresInvertColors resizeMode="cover" source={HOME_BANNER_BACKGROUNDS[scene]} style={{ height: imageHeight, left: (width - imageHeight * 2) * 0.3, position: 'absolute', width: imageHeight * 2 }} />
      </View>
      {children}
    </View>
  );
}

function Buttons({ color, left, onLeft, onRight, right, scene, textColor }: { color?: string; left: string; onLeft: () => void; onRight: () => void; right: string; scene: WeatherScene; textColor?: string }) {
  const ink = sceneInk(scene);
  const dark = !ink.light && !color;
  return (
    <View style={local.buttons}>
      <Pressable accessibilityRole="button" onPress={onLeft} style={({ pressed }) => [local.button, { backgroundColor: color ?? (dark ? '#FFFFFF' : SCENE_ACCENT[scene].blueText) }, pressed && appStyles.pressedFeedback]}>
        <Text style={[local.buttonText, { color: dark ? SCENE_ACCENT[scene].blueText : '#FFFFFF' }]}>{left}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onRight} style={({ pressed }) => [local.button, pressed && appStyles.pressedFeedback]}>
        <Text style={[local.buttonText, { color: textColor ?? ink.main }]}>{right}</Text>
      </Pressable>
    </View>
  );
}

const PHONE_WIDTH = 392; // 휴대폰 그림 안에 줄여 그리는 화면의 원래 폭

function IntroWindow({ onClose, onTurnOn, scene, width }: { onClose: () => void; onTurnOn: () => void; scene: WeatherScene; width: number }) {
  const ink = sceneInk(scene);
  const reduceMotion = useReducedMotion();
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (reduceMotion) return undefined;
    const timer = setInterval(() => setFrame((value) => value + 1), 1000 / TODU_WALK_FPS);
    return () => clearInterval(timer);
  }, [reduceMotion]);
  const [sunday] = useState(() => startOfWeek(toIsoDate(new Date())));
  const [week] = useState(() => weekOf(sampleWalkRows(sunday), sunday));
  const phone = width - 54;
  const scale = (phone - 12) / PHONE_WIDTH;
  const sky = WEATHER_SCENE_COLORS[scene];
  return (
    <>
      <Sky from={150} scene={scene} width={width} />
      <View style={local.words}>
        <Text accessibilityRole="header" style={[local.title, { color: ink.main }]}>일정마다 걸음·칼로리 기록</Text>
        <Text style={[local.reason, { color: ink.main }]}>걸음을 세려면 신체 활동 권한이 필요해요</Text>
      </View>
      {/* 화면이 낮거나 글자가 크면 그림 아래쪽이 구름에 가려진다. 제목과 단추는 늘 보인다. */}
      <View
        accessibilityLabel="건강 탭 미리 보기. 이번 주 걸음과 일정마다 걸은 걸음, 칼로리가 보여요"
        accessibilityRole="image"
        accessible
        pointerEvents="none"
        style={local.picture}
      >
        <View importantForAccessibility="no-hide-descendants" style={[local.phone, { width: phone }]}>
          <View style={{ transform: [{ scale }], transformOrigin: 'top left', width: PHONE_WIDTH }}>
            <View style={[local.phoneHead, { backgroundColor: sky }]}>
              <Text allowFontScaling={false} style={[local.phoneTitle, { color: ink.main }]}>건강</Text>
              <DoodleIcon color={ink.main} name="settings" noSpark size={23} />
            </View>
            <WalkWeek firstWeek={addDays(sunday, -7)} headColor={sky} sunday={sunday} today={addDays(sunday, 5)} week={week} />
          </View>
        </View>
        <Svg height={62} style={local.puff} viewBox="0 0 360 62" width={width} preserveAspectRatio="none">
          {[[28, 46], [92, 42], [152, 46], [218, 46], [286, 48], [346, 44]].map(([cx, r], index) => <Circle cx={cx} cy={52 + (index % 2) * 9} fill={GROUND[scene]} key={cx} r={r} />)}
          <Rect fill={GROUND[scene]} height={12} width={360} y={50} />
        </Svg>
        <View style={local.walker}><ToduWalker accent={SCENE_ACCENT[scene].blue} frame={frame} width={122} /></View>
      </View>
      <View style={{ backgroundColor: GROUND[scene] }}><Buttons left="켜기" onLeft={onTurnOn} onRight={onClose} right="끄기" scene={scene} /></View>
    </>
  );
}

function WeightWindow({ height, initialKg, onClose, onSave, scene, skipLabel, width }: { height: number; initialKg: number | null; onClose: () => void; onSave: (kg: number) => void; scene: WeatherScene; skipLabel: string; width: number }) {
  const ink = sceneInk(scene);
  const accent = SCENE_ACCENT[scene];
  const scrollRef = useRef<ScrollViewInstance>(null);
  // 미는 동안의 자리(소수). 저장하는 값은 반올림한 kg
  const [at, setAt] = useState(initialKg ?? KG_START);
  const kg = Math.round(at);
  const kcal = walkKcal(HOUR_LOAD, kg);
  // 토두 걸음. 눈금을 빨리 밀어도 STEP_MS보다 빨리 걷지 않는다.
  const [frame, setFrame] = useState(0);
  const lastStep = useRef({ at, time: 0 });
  const onSlide = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.min(KG_MAX, Math.max(KG_MIN, KG_MIN + nativeEvent.contentOffset.x / KG_STEP));
    setAt(next);
    const now = Date.now();
    if (Math.abs(next - lastStep.current.at) < 1 || now - lastStep.current.time < STEP_MS) return;
    lastStep.current = { at: next, time: now };
    setFrame((value) => value + 1);
  };
  const onAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    const next = Math.min(KG_MAX, Math.max(KG_MIN, kg + (nativeEvent.actionName === 'increment' ? 1 : -1)));
    setAt(next);
    scrollRef.current?.scrollTo({ animated: false, x: (next - KG_MIN) * KG_STEP });
  };
  // 낮은 화면이나 큰 글자에서는 언덕과 토두가 남은 자리에 맞춰 줄고, 토두가 들어갈 자리가 없으면 뺀다.
  const hill = Math.min(250, Math.max(168, height - 400));
  const [room, setRoom] = useState(0);
  const walker = Math.min(172, (room * 172) / toduWalkerHeight(172));
  return (
    <>
      <Sky from={222} scene={scene} width={width} />
      <View style={local.words}>
        <Text accessibilityRole="header" style={[local.title, { color: ink.main }]}>몸무게</Text>
        <Text adjustsFontSizeToFit maxFontSizeMultiplier={1.2} numberOfLines={1} style={[local.kg, { color: ink.main }]}>{kg}<Text style={local.kgUnit}> kg</Text></Text>
        <Text style={[local.hour, { color: ink.main }]}>1시간 걸으면 <Text style={!ink.light && { color: '#FFE7A3' }}>{`약 ${kcal}kcal`}</Text></Text>
      </View>
      <View onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.height)} style={local.picture} />
      <View style={{ height: hill }}>
        {walker >= 60 && (
          <View pointerEvents="none" style={[local.hillWalker, { left: (width - walker) / 2, top: -toduWalkerHeight(walker) + 14 }]}>
            <ToduWalker accent={accent.blue} frame={frame} width={walker} />
          </View>
        )}
        <Svg height={hill} pointerEvents="none" width={width}>
          <Circle cx={width / 2} cy={530} fill={accent.blueSoft} r={520} />
          {hillTicks(at).map(({ angle, value }) => (
            <G key={value} transform={`rotate(${angle} ${width / 2} 530)`}>
              <Line opacity={value % 10 === 0 ? 1 : 0.45} stroke={accent.blueText} strokeLinecap="round" strokeWidth={2.5} x1={width / 2} x2={width / 2} y1={18} y2={value % 10 === 0 ? 46 : value % 5 === 0 ? 38 : 31} />
              {value % 10 === 0 && <SvgText fill={accent.blueText} fontSize={15} fontWeight="600" textAnchor="middle" x={width / 2} y={70}>{value}</SvgText>}
            </G>
          ))}
          <Line stroke="#F08A5D" strokeLinecap="round" strokeWidth={5} x1={width / 2} x2={width / 2} y1={18} y2={49} />
        </Svg>
        {/* 눈금은 위 그림이고, 미는 것은 그 위에 덮은 빈 스크롤이 받는다. */}
        <ScrollView
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          accessibilityLabel="몸무게"
          accessibilityRole="adjustable"
          accessibilityValue={{ text: `${kg}킬로그램, 1시간 걸으면 약 ${kcal}킬로칼로리` }}
          accessible
          horizontal
          onAccessibilityAction={onAction}
          onContentSizeChange={() => scrollRef.current?.scrollTo({ animated: false, x: ((initialKg ?? KG_START) - KG_MIN) * KG_STEP })}
          // 안드로이드는 마지막 onScroll을 건너뛸 수 있어 멈춘 자리로 한 번 더 맞춘다.
          onMomentumScrollEnd={onSlide}
          onScroll={onSlide}
          ref={scrollRef}
          scrollEventThrottle={16}
          showsHorizontalScrollIndicator={false}
          snapToInterval={KG_STEP}
          style={local.slider}
        >
          <View style={{ width: width + (KG_MAX - KG_MIN) * KG_STEP }} />
        </ScrollView>
        <View style={local.hillButtons}>
          <Buttons color={accent.blueText} left="저장" onLeft={() => onSave(kg)} onRight={onClose} right={skipLabel} scene={scene} textColor={accent.blueText} />
        </View>
      </View>
    </>
  );
}

function OffWindow({ onClose, onTurnOff }: { onClose: () => void; onTurnOff: () => void }) {
  return (
    <View accessibilityViewIsModal style={local.off}>
      <Text accessibilityRole="header" style={local.offTitle}>걸음·칼로리 기록 끄기</Text>
      <Text style={local.offMessage}>지금까지의 기록과 몸무게가 지워져요</Text>
      <View style={local.offButtons}>
        <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [local.offButton, pressed && appStyles.pressedFeedback]}>
          <Text style={[local.buttonText, { color: textColors.secondary }]}>취소</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onTurnOff} style={({ pressed }) => [local.offButton, local.offButtonRight, pressed && appStyles.pressedFeedback]}>
          <Text style={[local.buttonText, { color: DANGER }]}>끄기</Text>
        </Pressable>
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  button: { alignItems: 'center', borderRadius: 999, flex: 1, justifyContent: 'center', minHeight: 50, paddingHorizontal: 8 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: 8, paddingBottom: 18, paddingHorizontal: 22, paddingTop: 12 },
  card: { borderRadius: 26, overflow: 'hidden' },
  hillButtons: { bottom: 0, left: 0, position: 'absolute', right: 0 },
  hillWalker: { position: 'absolute' },
  hour: { fontSize: 20, fontWeight: '700', lineHeight: 28, textAlign: 'center' },
  kg: { fontSize: 88, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -3, lineHeight: 104, textAlign: 'center' },
  kgUnit: { fontSize: 24, letterSpacing: 0 },
  off: { backgroundColor: bauhausColors.white, borderRadius: 22, maxWidth: 400, overflow: 'hidden', paddingHorizontal: 20, paddingTop: 22, width: '86%' },
  offButton: { alignItems: 'center', flex: 1, justifyContent: 'center', minHeight: 54 },
  offButtonRight: { borderLeftColor: '#ECECEF', borderLeftWidth: 1 },
  offButtons: { borderTopColor: '#ECECEF', borderTopWidth: 1, flexDirection: 'row', marginHorizontal: -20 },
  offMessage: { color: textColors.secondary, fontSize: 14, fontWeight: '500', lineHeight: 20, marginBottom: 22, marginTop: 8 },
  offTitle: { color: textColors.heading, fontSize: 18, fontWeight: '700' },
  // 아래 끝이 늘 구름 뒤로 들어가게 그림 칸보다 길게
  phone: { alignSelf: 'center', backgroundColor: '#FFFFFF', borderColor: '#1C1C22', borderRadius: 32, borderWidth: 6, height: '110%', overflow: 'hidden' },
  // 줄여 그릴 때 아래 칸과 사이에 가는 틈이 보이지 않게 1만큼 겹침
  phoneHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: -1, paddingBottom: 1, paddingHorizontal: 20, paddingTop: 18 },
  phoneTitle: { fontSize: 27, fontWeight: '700' },
  picture: { flex: 1, marginTop: 12, minHeight: 0, overflow: 'hidden' },
  puff: { bottom: 0, left: 0, position: 'absolute' },
  reason: { fontSize: 14.5, fontWeight: '500', lineHeight: 22, marginTop: 4, textAlign: 'center' },
  root: { alignItems: 'center', backgroundColor: 'rgba(15, 20, 30, 0.45)', flex: 1, justifyContent: 'center' },
  slider: { bottom: 80, left: 0, position: 'absolute', right: 0, top: 0 },
  title: { fontSize: 21, fontWeight: '700', lineHeight: 28, textAlign: 'center' },
  walker: { bottom: 0, position: 'absolute', right: 24 },
  words: { paddingHorizontal: 16, paddingTop: 26 },
});

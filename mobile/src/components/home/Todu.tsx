import { useEffect, useRef, useState } from 'react';
import { AppState, Text, View, type GestureResponderEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';

import { styles } from '../../styles/appStyles';
import type { ToduMood } from '../../features/todu/toduLine';
import { TODU_VIEW_BOX as VB, ToduMotion, type ToduCue, type ToduPropShape, type ToduTemper, type ToduWeather } from '../../features/todu/toduMotion';
import type { ToduPropName } from '../../features/todu/toduProps';

// 토두 그림: ChatGPT 기준 그림을 따라 뜬 손그림체(검은 선·흰 몸·왼쪽 아래 파란 면). 파란 면은 날씨 테마색.
// 움직임·반응은 features/todu/toduMotion(미리보기: docs/agent-character/todu-motion.html).
export const TODU_INK = '#1C1C22';
export const TODU_PEACH = '#F6C3AF';
// 한 번 그릴 때 폰 CPU를 20ms쯤 씀(계산·화면 반영·그리기에 고루): 움직일 땐 24번, 숨쉬기만 할 땐 6번만 그림(배터리)
const FPS = 24;
const IDLE_FPS = 6;
const PET_DIST = 45; // 그림 칸: 누른 채 이만큼 넘게 움직이면 쓰다듬기
const DOUBLE_MS = 320; // 이 안에 두 번 누르면 신남
const LONG_MS = 450;
const LONG_SLOP_DP = 10; // 꾹 누르는 동안 손끝이 이만큼 안에서 흔들려도 꾹 누르기로 봄(쓰다듬기로 바뀌었어도) // 움직이지 않고 이만큼 누르고 있으면 목덜미를 집음(옮길 수 없는 곳에선 눈인사)
const TEMPER: Record<ToduMood, ToduTemper> = {
  clear: 'normal', cloudy: 'normal', night: 'sleepy', nightCloudy: 'sleepy', rain: 'normal', snow: 'normal', wind: 'normal', thunder: 'alert',
};
const WEATHER: Partial<Record<ToduMood, ToduWeather>> = { rain: 'rain', snow: 'snow', thunder: 'thunder', wind: 'wind' };
export const toduHeight = (size: number) => (size * VB.h) / VB.w;
// 그림 칸 아래 여유(비율): 목덜미 잡혀 몸이 늘어나고 발을 버둥대도 잘리지 않게 그림만 아래로 더 그림(자리는 그대로)
const SPILL = 0.45;
// 그림 칸 위 여유(비율): 머리 위 우산이 잘리지 않게 그림만 위로 더 그림
const TOP_SPILL = 0.25;
const NO_PROPS: readonly ToduPropName[] = [];
export type ToduTouch = 'tap' | 'double' | 'long' | 'pet';
export type ToduCueSignal = { at: number; gx?: number; gy?: number; n: number; name: ToduCue };
// 몸통·꼬리를 잡고 끌 때 화면 좌표(pageX·pageY)를 넘김
// start의 localX·localY: 처음 잡은 자리(그림 안, dp)
export type ToduGrab = { end: () => void; move: (pageX: number, pageY: number) => void; start: (pageX: number, pageY: number, localX: number, localY: number) => void };

// 정면으로 앉은 토두. 누르면 부위별로 반응, 두 번 톡=신남, 길게 누름=눈인사, 머리를 문지르면 골골(그림만), 꾹 누르면 목덜미가 집혀 끄는 대로 따라옴(grab).
// asleep: 눈 감고 Zz(누르면 잠깐 깸). cue: 밖에서 시키는 동작(n이 바뀔 때마다 한 번).
// props: 날씨 소품(우산·목도리·마스크·부채·혀). 움직임과 같이 휨(움직임 줄이기 설정이면 안 보임)
export function ToduCat({ accent, animate, asleep = false, bond = 0, color, cue, grab, mood, onTouched, props = NO_PROPS, size }: {
  accent: string; animate: boolean; asleep?: boolean; bond?: number; color: string; cue?: ToduCueSignal; grab?: ToduGrab; mood: ToduMood; onTouched?: (kind: ToduTouch) => void; props?: readonly ToduPropName[]; size: number;
}) {
  const [motion] = useState(() => new ToduMotion());
  const [frame, setFrame] = useState(() => motion.frame());
  const touch = useRef({ dist: 0, far: 0, grabbing: false, lastTap: 0, lastX: 0, lastY: 0, long: false, pageX: 0, pageY: 0, x: 0, y: 0 });
  const longTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [zz, setZz] = useState(false);
  const height = toduHeight(size);

  useEffect(() => { motion.setTemper(asleep ? 'asleep' : TEMPER[mood]); motion.setWeather(WEATHER[mood] ?? null); }, [asleep, motion, mood]);
  // 걷다가 다시 앉아 새로 그려질 때 지난 신호를 되풀이하지 않게, 방금(1초 안) 온 신호만
  useEffect(() => { if (cue && Date.now() - cue.at < 1000) motion.perform(cue.name, cue.gx, cue.gy); }, [cue, motion]);
  useEffect(() => { motion.setProps(props); }, [motion, props]);
  // 친한 단계(toduBond): 친구=스스로 눈인사, 단짝=꾹꾹이
  useEffect(() => { motion.setBond(bond); }, [bond, motion]);
  useEffect(() => () => clearTimeout(longTimer.current), []);

  // 앱이 앞에 있을 때만 1초에 30번 그림. 움직임 줄이기 설정이면 멈춘 그림.
  useEffect(() => {
    if (!animate) return undefined;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!last) { last = now; return; }
      const dt = (now - last) / 1000;
      if (dt < 1 / (motion.isLively ? FPS : IDLE_FPS) - 0.004) return;
      last = now;
      motion.step(Math.min(dt, 0.1));
      setFrame(motion.frame());
      setZz(motion.isAsleep);
    };
    const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    if (AppState.currentState === 'active') start();
    const subscription = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
    return () => { stop(); subscription.remove(); };
  }, [animate, motion]);

  const toArt = (event: GestureResponderEvent) => [
    VB.x + (event.nativeEvent.locationX / size) * VB.w,
    VB.y + (event.nativeEvent.locationY / height) * VB.h,
  ] as const;

  return (
    <View
      onResponderGrant={(event) => {
        const [x, y] = toArt(event);
        touch.current = { ...touch.current, dist: 0, far: 0, grabbing: false, lastX: x, lastY: y, long: false, pageX: event.nativeEvent.pageX, pageY: event.nativeEvent.pageY, x, y };
        clearTimeout(longTimer.current);
        longTimer.current = setTimeout(() => {
          const slop = (LONG_SLOP_DP / size) * VB.w;
          // 처음 누른 자리에서 가장 멀어진 거리로 봄(제자리 흔들림은 아무리 오래 해도 쌓이지 않게)
          if (touch.current.grabbing || touch.current.far >= slop) return;
          if (!grab && motion.isPetting) return;
          touch.current.long = true;
          if (grab) {
            motion.petEnd();
            // 꾹 누르면 집기: 그 자리에서 목덜미를 잡고 이후 끄는 대로 따라옴
            const t = touch.current;
            t.grabbing = true;
            motion.perform('held');
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            grab.start(t.pageX, t.pageY, ((t.x - VB.x) / VB.w) * size, ((t.y - VB.y) / VB.h) * height);
            return;
          }
          motion.perform('loveBlink');
          onTouched?.('long');
        }, LONG_MS);
      }}
      onResponderMove={(event) => {
        const t = touch.current;
        const { pageX, pageY } = event.nativeEvent;
        if (t.grabbing) { grab?.move(pageX, pageY); return; }
        const [x, y] = toArt(event);
        const dx = x - t.lastX;
        t.dist += Math.hypot(dx, y - t.lastY);
        t.far = Math.max(t.far, Math.hypot(x - t.x, y - t.y));
        t.lastX = x;
        t.lastY = y;
        if (!motion.isPetting && t.dist > PET_DIST && motion.canPet(t.x, t.y)) motion.petStart();
        motion.petMove(dx);
      }}
      onResponderRelease={() => {
        clearTimeout(longTimer.current);
        const t = touch.current;
        if (t.grabbing) { t.grabbing = false; grab?.end(); return; }
        if (motion.isPetting) { motion.petEnd(); onTouched?.('pet'); return; }
        if (t.long || t.dist >= PET_DIST || !motion.tap(t.x, t.y)) return;
        const now = Date.now();
        const double = now - t.lastTap < DOUBLE_MS;
        t.lastTap = double ? 0 : now;
        if (double) motion.perform('happy');
        onTouched?.(double ? 'double' : 'tap');
      }}
      onResponderTerminate={() => {
        clearTimeout(longTimer.current);
        motion.petEnd();
        if (touch.current.grabbing) { touch.current.grabbing = false; grab?.end(); }
      }}
      // 쓰다듬거나 들고 있는 중엔 화면 스크롤이 손을 가져가지 않게
      onResponderTerminationRequest={() => !motion.isPetting && !touch.current.grabbing}
      onStartShouldSetResponder={() => animate}
      style={{ height, width: size }}
    >
      {/* 그림은 터치를 받지 않음: 누른 자리는 늘 바깥 칸(그림 칸 기준)으로 계산 */}
      <Svg pointerEvents="none" height={height * (1 + SPILL + TOP_SPILL)} style={{ left: 0, position: 'absolute', top: -height * TOP_SPILL }} viewBox={`${VB.x} ${VB.y - VB.h * TOP_SPILL} ${VB.w} ${VB.h * (1 + SPILL + TOP_SPILL)}`} width={size}>
        {frame.props.filter((p) => p.layer === 'back').map((p, i) => <PropPath accent={accent} key={`b${i}`} shape={p} />)}
        <Path d={frame.blue} fill={accent} fillRule="evenodd" />
        <Path d={frame.white} fill="#FFFFFF" fillRule="evenodd" />
        <Path d={frame.peach} fill={TODU_PEACH} fillRule="evenodd" />
        {/* 얇은 같은 색 테두리: 꼬리를 크게 휠 때 흰 면이 검은 선 밖으로 살짝 삐져나오는 걸 덮음 */}
        <Path d={frame.ink} fill={TODU_INK} fillRule="evenodd" stroke={TODU_INK} strokeLinejoin="round" strokeWidth={8} />
        <Path d={frame.hl} fill="#FFFFFF" fillRule="evenodd" opacity={frame.hlOpacity} />
        {frame.props.filter((p) => p.layer === 'front').map((p, i) => <PropPath accent={accent} key={`f${i}`} shape={p} />)}
      </Svg>
      {zz ? <Text style={[styles.toduPurr, { color }]}>Zz</Text> : null}
    </View>
  );
}

const PROP_FILL = { ink: TODU_INK, none: 'none', peach: TODU_PEACH, white: '#FFFFFF' } as const;
// 소품 한 조각: 면 색 + 검은(또는 흰) 손그림 선. 걷는 그림에서도 씀(transform: 걸음에 맞춘 흔들기)
export function PropPath({ accent, shape, transform }: { accent: string; shape: ToduPropShape; transform?: string }) {
  return (
    <Path
      d={shape.d}
      transform={transform}
      fill={shape.fill === 'accent' ? accent : PROP_FILL[shape.fill]}
      stroke={shape.line === 'white' ? '#FFFFFF' : TODU_INK}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={shape.stroke ?? 20}
    />
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import Reanimated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { mapHourText, mapTickNames } from '../../features/regionMap/mapForecast';
import { TAB_BAR_CORNER } from '../../navigation/tabBarAutoHide';
import { accentSoftTone, accentTone } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';
import { DoodleIcon } from '../shared/DoodleIcon';

const TICK = 12;
// 지도 맨 아래에서 서랍 위쪽 끝까지(탭 바 뒤로 들어간 만큼과 솟은 캘린더 버튼 자리 포함). 범례가 그 위로 올라감
export const MAP_RULER_TOP = 104 + TAB_BAR_CORNER;
// 접었을 때의 동그란 단추. bottom은 지도 맨 아래에서, side는 화면 오른쪽에서
const BUTTON = { bottom: TAB_BAR_CORNER + 22, side: 14, size: 46 };
const HIDDEN = 30; // 펼친 서랍이 탭 바 뒤로 더 내려가 있는 만큼
const HEAD_MIDDLE = 24; // 서랍 위에서 시각·접기 화살표의 가운데까지
const DROP = MAP_RULER_TOP - BUTTON.bottom - BUTTON.size / 2 - HEAD_MIDDLE; // 그것들이 단추 가운데로 내려오는 거리
const CLOCK = 24;

// 전국 지도 아래의 시간 자: 탭 바와 이어진 서랍. 밀면 한 시간씩 바뀜(0 = 현재).
// 접으면 서랍이 오른쪽 아래 시계 단추로 모이고, 다른 시각을 골랐으면 그 시각도 단추 안으로 들어감.
export function MapTimeRuler({ collapsed, covered, hours, onChange, onCollapse, step }: {
  collapsed: boolean;
  // 상세 창에 가려진 동안
  covered: boolean;
  hours: Date[];
  onChange: (step: number) => void;
  onCollapse: (collapsed: boolean) => void;
  step: number;
}) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [screen, setScreen] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const width = Math.max(0, screen - 48);
  const last = hours.length;
  const goTo = (next: number, animated = true) => scrollRef.current?.scrollTo({ animated, x: Math.max(0, Math.min(last, next)) * TICK });

  // 손잡이 쪽을 아래로 밀어도 접힘(자를 옆으로 미는 손짓과는 자리가 다름)
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 8 && gesture.dy > Math.abs(gesture.dx),
    onPanResponderRelease: (_, gesture) => { if (gesture.dy > 20) onCollapse(true); },
  }), [onCollapse]);

  const names = mapTickNames(hours);
  const now = new Date();
  const text = step ? mapHourText(hours[step - 1], now) : '현재';

  // 0 = 단추, 1 = 서랍
  const reduceMotion = useReducedMotion();
  const open = useSharedValue(collapsed ? 0 : 1);
  useEffect(() => {
    open.value = withTiming(collapsed ? 0 : 1, { duration: reduceMotion ? 0 : 380, easing: Easing.inOut(Easing.cubic) });
  }, [collapsed, open, reduceMotion]);
  const buttonWidth = step ? 11 + CLOCK + 6 + textWidth + 15 : BUTTON.size;
  const surfaceStyle = useAnimatedStyle(() => {
    const bottomRadius = interpolate(open.value, [0, 1], [BUTTON.size / 2, 0]);
    return {
      borderBottomLeftRadius: bottomRadius,
      borderBottomRightRadius: bottomRadius,
      bottom: interpolate(open.value, [0, 1], [BUTTON.bottom, -HIDDEN]),
      height: interpolate(open.value, [0, 1], [BUTTON.size, MAP_RULER_TOP + HIDDEN]),
      right: interpolate(open.value, [0, 1], [BUTTON.side, 0]),
      width: interpolate(open.value, [0, 1], [buttonWidth, screen]),
    };
  });
  // 자는 서랍이 화면 폭만큼 넓어진 뒤에 나타남
  const bodyStyle = useAnimatedStyle(() => ({ opacity: interpolate(open.value, [0.7, 1], [0, 1], 'clamp') }));
  const timeStyle = useAnimatedStyle(() => ({
    opacity: step ? 1 : interpolate(open.value, [0.7, 1], [0, 1], 'clamp'),
    transform: [{ translateX: interpolate(open.value, [0, 1], [screen / 2 - BUTTON.side - 15 - textWidth / 2, 0]) }, { translateY: interpolate(open.value, [0, 1], [DROP, 0]) }],
  }));
  // 시계는 시각 글자 왼쪽에 붙어 움직이다 사라지고(시각이 없으면 접기 화살표 자리로), 화살표는 서랍 오른쪽 끝에서 나타남
  const clockStyle = useAnimatedStyle(() => ({
    opacity: interpolate(open.value, step ? [0.1, 0.5] : [0.3, 0.7], [1, 0], 'clamp'),
    transform: [{ translateX: interpolate(open.value, [0, 1], [screen - BUTTON.side - buttonWidth + 11, step ? (screen - textWidth) / 2 - 6 - CLOCK : screen - 20 - CLOCK]) }, { translateY: interpolate(open.value, [0, 1], [DROP, 0]) }],
  }));
  const chevronStyle = useAnimatedStyle(() => ({
    opacity: interpolate(open.value, [0.5, 0.9], [0, 1], 'clamp'),
    transform: [{ translateX: screen - 20 - CLOCK - interpolate(open.value, [0, 1], [BUTTON.side, 0]) }, { translateY: interpolate(open.value, [0, 1], [DROP, 0]) }],
  }));

  return (
    <View importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} onLayout={(event) => setScreen(event.nativeEvent.layout.width)} pointerEvents="box-none" style={ruler.container}>
      <Reanimated.View style={[ruler.surface, { backgroundColor: accentSoftTone }, surfaceStyle]} />
      <Reanimated.View importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'} pointerEvents={collapsed ? 'none' : 'auto'} style={[ruler.body, bodyStyle]}>
        <View {...panResponder.panHandlers} style={ruler.head}>
          <View style={ruler.handle} />
        </View>
        <View
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          accessibilityLabel="지도 예보 시각"
          accessibilityRole="adjustable"
          accessibilityValue={{ text }}
          accessible
          onAccessibilityAction={({ nativeEvent }) => goTo(step + (nativeEvent.actionName === 'increment' ? 1 : -1))}
          style={ruler.track}
        >
          {/* 폭을 안 뒤에 그려야 펼칠 때 고른 시각 자리로 감 */}
          {width > 0 && <ScrollView
            contentContainerStyle={{ paddingHorizontal: width / 2 }}
            decelerationRate="fast"
            horizontal
            onScroll={(event) => {
              const next = Math.max(0, Math.min(last, Math.round(event.nativeEvent.contentOffset.x / TICK)));
              if (next !== step) onChange(next);
            }}
            onContentSizeChange={() => goTo(step, false)}
            overScrollMode="never"
            ref={scrollRef}
            scrollEventThrottle={16}
            showsHorizontalScrollIndicator={false}
            snapToInterval={TICK}
          >
            <View style={{ height: 32, width: last * TICK }}>
              {[null, ...hours].map((date, index) => {
                // 현재를 보는 중이면 바로 위에 '현재'가 있어 눈금 이름은 뺌
                const name = index === 0 && step === 0 ? '' : names[index];
                return (
                  <View key={date?.getTime() ?? 'now'} style={[ruler.tickSlot, { left: index * TICK - 20 }]}>
                    <View style={[ruler.tick, !!names[index] && ruler.tickLong]} />
                    {!!name && <Text style={[ruler.tickName, !name.endsWith('시') && { color: accentTone, fontWeight: '700' }]}>{name}</Text>}
                  </View>
                );
              })}
            </View>
          </ScrollView>}
          <View pointerEvents="none" style={[ruler.needle, { backgroundColor: accentTone, left: width / 2 - 1.5 }]} />
        </View>
      </Reanimated.View>
      <Reanimated.View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[ruler.timeRow, timeStyle]}>
        <Text onLayout={(event) => setTextWidth(event.nativeEvent.layout.width)} style={[ruler.time, { color: accentTone }]}>{text}</Text>
      </Reanimated.View>
      <Reanimated.View pointerEvents="none" style={[ruler.icon, clockStyle]}><DoodleIcon name="time-outline" noSpark size={CLOCK} /></Reanimated.View>
      <Reanimated.View pointerEvents="none" style={[ruler.icon, chevronStyle]}><DoodleIcon name="chevron-down" size={20} /></Reanimated.View>
      <Pressable
        accessibilityLabel={collapsed ? `지도 예보 시각 펼치기, ${text}` : '지도 예보 시각 접기'}
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        onPress={() => onCollapse(!collapsed)}
        style={collapsed ? [ruler.openButton, { width: buttonWidth }] : ruler.closeButton}
      />
    </View>
  );
}

const ruler = StyleSheet.create({
  body: { bottom: 0, left: 0, paddingHorizontal: 24, position: 'absolute', right: 0, top: 0 },
  closeButton: { height: HEAD_MIDDLE * 2 - 8, position: 'absolute', right: 6, top: 2, width: 52 },
  container: { bottom: 0, height: MAP_RULER_TOP, left: 0, position: 'absolute', right: 0, zIndex: 3 },
  head: { height: 36 },
  handle: { alignSelf: 'center', backgroundColor: '#B9C3D4', borderRadius: 2, height: 4, marginTop: 6, width: 36 },
  icon: { alignItems: 'center', height: CLOCK, justifyContent: 'center', left: 0, position: 'absolute', top: HEAD_MIDDLE - CLOCK / 2, width: CLOCK },
  needle: { borderRadius: 2, height: 17, position: 'absolute', top: 0, width: 3 },
  openButton: { bottom: BUTTON.bottom, height: BUTTON.size, position: 'absolute', right: BUTTON.side },
  // 펼치면 아래쪽은 탭 바 뒤로 들어가 막대와 한 덩어리로 보임
  surface: { borderTopLeftRadius: TAB_BAR_CORNER, borderTopRightRadius: TAB_BAR_CORNER, boxShadow: '0 0 8px rgba(20, 40, 80, 0.2)', position: 'absolute' },
  tick: { backgroundColor: '#B8C1D2', height: 8, marginTop: 4, width: 1.5 },
  tickLong: { backgroundColor: '#7C8BA6', height: 12, marginTop: 0 },
  tickName: { color: textColors.muted, fontSize: 11, fontWeight: '500', lineHeight: 14, marginTop: 3 },
  tickSlot: { alignItems: 'center', position: 'absolute', top: 2, width: 40 },
  time: { fontSize: 15, fontWeight: '700', lineHeight: 24 },
  timeRow: { alignItems: 'center', left: 0, position: 'absolute', right: 0, top: HEAD_MIDDLE - 12 },
  track: { height: 34 },
});

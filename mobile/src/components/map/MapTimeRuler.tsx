import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { mapHourText } from '../../features/regionMap/mapForecast';
import { TAB_BAR_CORNER } from '../../navigation/tabBarAutoHide';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';

const TICK = 12;
const PLAY_MS = 700;
const HEIGHT = 70;
// 탭 바에서 솟은 캘린더 버튼 위
const BOTTOM = TAB_BAR_CORNER + 32;
// 지도 맨 아래에서 자의 위쪽 끝까지. 범례가 그 위로 올라감
export const MAP_RULER_TOP = HEIGHT + BOTTOM;

// 전국 지도 아래의 시간 자: 밀면 한 시간씩 바뀌고(0 = 현재), 재생을 누르면 저절로 흘러감.
export function MapTimeRuler({ covered, hours, onChange, step }: {
  // 상세 창에 가려진 동안은 멈춤
  covered: boolean;
  hours: Date[];
  onChange: (step: number) => void;
  step: number;
}) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = hours.length;
  const running = playing && !covered && step < last;
  const goTo = (next: number, animated = true) => scrollRef.current?.scrollTo({ animated, x: Math.max(0, Math.min(last, next)) * TICK });

  // 값은 늘 스크롤 위치에서만 정해지게, 재생도 자를 한 칸 미는 것으로 함
  useEffect(() => {
    if (!running) return undefined;
    const timer = setTimeout(() => scrollRef.current?.scrollTo({ animated: true, x: (step + 1) * TICK }), PLAY_MS);
    return () => clearTimeout(timer);
  }, [running, step]);

  const togglePlay = () => {
    if (!running && step >= last) goTo(0, false);
    setPlaying(!running);
  };
  const now = new Date();
  const text = step ? mapHourText(hours[step - 1], now) : '현재';

  return (
    <View importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} style={ruler.container}>
      <Pressable
        accessibilityLabel={running ? '예보 멈추기' : '예보 재생'}
        accessibilityRole="button"
        hitSlop={8}
        onPress={togglePlay}
        style={({ pressed }) => [ruler.play, { backgroundColor: accentTone }, pressed && styles.pressedFeedback]}
      >
        <Svg height={18} viewBox="0 0 18 18" width={18}>
          <Path d={running ? 'M5.5 3.5V14.5M12.5 3.5V14.5' : 'M5.5 3.5 14.5 9 5.5 14.5Z'} fill="#FFFFFF" stroke="#FFFFFF" strokeLinecap="round" strokeLinejoin="round" strokeWidth={running ? 3 : 2} />
        </Svg>
      </Pressable>
      <View style={ruler.body}>
        <View style={ruler.head}>
          <Text style={[ruler.time, { color: accentTone }]}>{text}</Text>
          {step > 0 && (
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => { setPlaying(false); goTo(0); }} style={({ pressed }) => pressed && styles.pressedFeedback}>
              <Text style={[ruler.reset, { color: accentTone }]}>현재로</Text>
            </Pressable>
          )}
        </View>
        <View
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          accessibilityLabel="지도 예보 시각"
          accessibilityRole="adjustable"
          accessibilityValue={{ text }}
          accessible
          onAccessibilityAction={({ nativeEvent }) => goTo(step + (nativeEvent.actionName === 'increment' ? 1 : -1))}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        >
          <ScrollView
            contentContainerStyle={{ paddingHorizontal: width / 2 }}
            decelerationRate="fast"
            horizontal
            onScroll={(event) => {
              const next = Math.max(0, Math.min(last, Math.round(event.nativeEvent.contentOffset.x / TICK)));
              if (next !== step) onChange(next);
            }}
            onScrollBeginDrag={() => setPlaying(false)}
            overScrollMode="never"
            ref={scrollRef}
            scrollEventThrottle={16}
            showsHorizontalScrollIndicator={false}
            snapToInterval={TICK}
          >
            <View style={{ height: 32, width: last * TICK }}>
              {[null, ...hours].map((date, index) => {
                const hour = date?.getHours();
                // 첫 세 칸은 '현재' 글자와 겹쳐 비움
                const name = !date ? '현재' : index <= 3 || hour! % 6 ? '' : hour ? `${hour}시` : `${date.getDate()}일`;
                return (
                  <View key={date?.getTime() ?? 'now'} style={[ruler.tickSlot, { left: index * TICK - 20 }]}>
                    <View style={[ruler.tick, !!name && ruler.tickLong]} />
                    {!!name && <Text style={[ruler.tickName, (!date || hour === 0) && { color: accentTone, fontWeight: '700' }]}>{name}</Text>}
                  </View>
                );
              })}
            </View>
          </ScrollView>
          <View pointerEvents="none" style={[ruler.needle, { backgroundColor: accentTone, left: width / 2 - 1.5 }]} />
        </View>
      </View>
    </View>
  );
}

const ruler = StyleSheet.create({
  body: { flex: 1 },
  container: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, bottom: BOTTOM, elevation: 3, flexDirection: 'row', gap: 12, height: HEIGHT, left: 14, paddingHorizontal: 12, position: 'absolute', right: 14, shadowColor: '#14284F', shadowOffset: { height: 2, width: 0 }, shadowOpacity: 0.13, shadowRadius: 8, zIndex: 3 },
  head: { alignItems: 'center', flexDirection: 'row', height: 24, justifyContent: 'space-between' },
  needle: { borderRadius: 2, height: 17, position: 'absolute', top: 0, width: 3 },
  play: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  reset: { fontSize: 13, fontWeight: '700' },
  tick: { backgroundColor: '#B8C1D2', height: 8, marginTop: 4, width: 1.5 },
  tickLong: { height: 12, marginTop: 0 },
  tickName: { color: textColors.muted, fontSize: 11, fontWeight: '500', lineHeight: 14, marginTop: 3 },
  tickSlot: { alignItems: 'center', position: 'absolute', top: 2, width: 40 },
  time: { fontSize: 15, fontWeight: '700' },
});

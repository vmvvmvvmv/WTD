import { DoodleIcon } from '../components/shared/DoodleIcon';
import { ToduRoamer } from '../components/shared/ToduRoamer';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { styles } from '../styles/appStyles';
import type { TabKey } from '../types/navigation';
import { tabRoutes } from './routes';
import { accentBorderTone, accentTone } from '../theme/appTheme';
import type { ViewInstance } from 'react-native';
import { setContentBehind, setTabBarHidden, useTabBarHidden } from './tabBarAutoHide';
import { setToduPrefs, useToduStore } from '../features/todu/toduSay';
import { loadToduPrefs } from '../storage/appStorage';

// 가운데 캘린더 동그라미가 막대 위로 솟는 높이(appStyles의 tabBarSurface top·tabItem marginTop과 같음).
const CALENDAR_RAISE = 24;

type AppTabBarProps = {
  activeTab: TabKey;
  onNavigate: (tabKey: TabKey) => void;
  onTopMeasured?: (top: number) => void;
};

export function AppTabBar({
  activeTab,
  onNavigate,
  onTopMeasured,
}: AppTabBarProps) {
  const insets = useSafeAreaInsets();
  const barRef = useRef<ViewInstance>(null);
  const [barHeight, setBarHeight] = useState(0);
  // 아래로 스크롤하면 숨고, 위로 올리거나 멈추면 다시 보임(tabBarAutoHide). 탭을 바꾸면 늘 보임.
  const { hidden, seq } = useTabBarHidden();
  const toduPrefs = useToduStore().prefs;
  // 토두 설정(보이기·조용히)은 앱을 열 때 한 번 불러옴
  useEffect(() => { loadToduPrefs().then(setToduPrefs).catch(() => {}); }, []);
  // 탭을 바꾸면 새 화면은 맨 위부터라 토두 뒤 글 여부는 스크롤할 때 다시 봄
  useEffect(() => { setTabBarHidden(false); setContentBehind(false); }, [activeTab]);
  // 움직임: 숨을 땐 아래로 미끄러져 내려간 '뒤에' 자리를 비워 화면이 넓어지고, 보일 땐 자리를 먼저 잡고 살짝 튕기며 올라옴.
  // slide 0=보임, 1=다 내려감. 토두도 같은 값으로 흰 막대 윗선을 타고 오르내림.
  const [slide] = useState(() => new Animated.Value(hidden ? 1 : 0));
  const [slidDownSeq, setSlidDownSeq] = useState(-1);
  const collapsed = hidden && slidDownSeq === seq;
  useEffect(() => {
    if (hidden) {
      Animated.timing(slide, { duration: 220, easing: Easing.in(Easing.cubic), toValue: 1, useNativeDriver: true })
        .start(({ finished }) => { if (finished) setSlidDownSeq(seq); });
    } else {
      Animated.spring(slide, { friction: 7, tension: 90, toValue: 0, useNativeDriver: true }).start();
    }
  }, [hidden, seq, slide]);

  const onLayout = (event: { nativeEvent: { layout: { height: number } } }) => {
    setBarHeight(event.nativeEvent.layout.height);
    // 화면엔 펼친 탭 바의 흰 막대 윗선만 알려 줌(숨을 때마다 홈 지도 미리보기 크기가 바뀌지 않게)
    barRef.current?.measureInWindow((_x, y) => onTopMeasured?.(y + CALENDAR_RAISE));
  };
  const barDrop = slide.interpolate({ inputRange: [0, 1], outputRange: [0, barHeight] });
  // 토두 땅: 펼쳤을 땐 흰 막대 윗선, 다 내려가면 폰 아래 제스처 줄 바로 위
  const catLift = slide.interpolate({ inputRange: [0, 1], outputRange: [-(barHeight - CALENDAR_RAISE - insets.bottom), 0] });

  return (
    <>
      {/* 토두는 탭 바보다 먼저 그려 캘린더 동그라미 뒤로 지나가게. 탭 바는 언제나 화면 맨 아래라 부모 기준 bottom으로 흰 막대 윗선에 세움 */}
      {/* 일정 추천은 행사 사진 목록이라 토두 없이 */}
      {barHeight > 0 && toduPrefs.show && activeTab !== 'recommend' && <ToduRoamer groundFromBottom={insets.bottom} hidden={hidden} lift={catLift} />}
      {collapsed ? (
        // 다 내려간 뒤엔 폰 아래 제스처 줄 높이만 남김
        <View pointerEvents="none" style={{ height: insets.bottom }} />
      ) : (
        <Animated.View
          ref={barRef}
          // 솟은 부분만큼 화면 위로 겹쳐 올려, 동그라미 양옆으로 화면 내용이 그대로 보이고 눌리게 합니다(box-none).
          // 화면에는 흰 막대 윗선을 탭 막대 위치로 알려 줍니다.
          onLayout={onLayout}
          pointerEvents="box-none"
          style={[styles.tabBar, { marginTop: -CALENDAR_RAISE, paddingBottom: Math.max(8, insets.bottom), transform: [{ translateY: barDrop }] }]}
        >
          <View pointerEvents="none" style={[styles.tabBarSurface, { borderTopColor: accentBorderTone }]} />
          {tabRoutes.map((route) => {
            const isActive = route.key === activeTab;

            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                onPress={() => onNavigate(route.key)}
                style={({ pressed }) => [
                  styles.tabItem,
                  route.key === 'calendar' && styles.calendarTabItem,
                  route.key !== 'calendar' && isActive && { borderTopColor: accentTone },
                  pressed && styles.pressedFeedback,
                ]}
              >
                {route.key === 'calendar' ? (
                  // 선택됐을 때만 파랗게 채워, 지금 어느 탭인지 다른 탭과 같은 방식으로 보이게 합니다.
                  <View style={[styles.calendarTabCircle, !isActive && styles.calendarTabCircleIdle]}>
                    <DoodleIcon name={route.icon} noSpark size={34} solid={isActive} />
                  </View>
                ) : (
                  <DoodleIcon name={route.icon} noSpark size={30} style={!isActive && { opacity: 0.5 }} />
                )}
                <Text style={[styles.tabText, isActive && { color: accentTone }]}>
                  {route.label}
                </Text>
              </Pressable>
            );
          })}
        </Animated.View>
      )}
    </>
  );
}

import { Pressable, Text, View } from 'react-native';
import { DoodleIcon } from '../shared/DoodleIcon';
import { useEffect, useState } from 'react';
import Reanimated, { Easing, FadeIn, FadeOut, ReduceMotion, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { buildHomeActivityGuideItems } from '../../features/dashboard/homeActivityGuidePresenter';
import { loadHomeTodayOpen, saveHomeTodayOpen } from '../../storage/appStorage';
import { AppActionIcon } from '../shared/AppActionIcon';
import { COPY } from '../../constants/copy';

const LINE_HEIGHT = 44;
let rememberedOpen: boolean | null = null;
// 캘린더·설정 탭으로 가면 돌아왔을 때 접힌 처음 상태로(앱을 다시 켜도 접힘)
export function resetHomeTodayOpen() {
  if (rememberedOpen === false) return;
  rememberedOpen = false;
  saveHomeTodayOpen(false);
}
const ROTATE_MS = 5000;
const EASING = Easing.out(Easing.cubic);
const fadeIn = FadeIn.duration(300).reduceMotion(ReduceMotion.System);
const fadeOut = FadeOut.duration(300).reduceMotion(ReduceMotion.System);

// 5초마다 다음 순서로 넘기는 번호. withGap이면 보이는 5초 뒤에 비는 5초(null)를 끼웁니다.
// active가 아니거나 '애니메이션 줄이기'면 첫 번째에 멈춥니다.
function useRotation(count: number, active: boolean, withGap: boolean, resetKey: string) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState<number | null>(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 돌리기 타이머를 새로 걸 때 처음 번호로 돌리는 것이라 타이머와 함께 둔다
    setIndex(0);
    if (!active || reduceMotion || (count < 2 && !withGap)) return;
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      if (withGap) setIndex(step % 2 === 1 ? null : (step / 2) % count);
      else setIndex(step % count);
    }, ROTATE_MS);
    return () => clearInterval(timer);
  }, [active, count, reduceMotion, resetKey, withGap]);
  return index;
}

// 홈 배너 위 '오늘 일정' 접기 띠.
// - 접힘(기본): 띠 없이 배너 위 가운데에 작은 손잡이 탭만 매달립니다. 탭 안에 남은 일정이 5초마다 하나씩 넘어갑니다(없으면 '오늘 일정 없음'이 그대로).
// - 탭을 누르면 위로 한 줄이 미끄러지듯 열립니다: 남은 일정을 가까운 순서대로 5초마다 넘기며 그때 날씨와 함께(누르면 캘린더),
//   없으면 '오늘 일정이 없습니다 · 일정 추가'(누르면 오늘 날짜로 일정 추가).
// 열림·닫힘은 기억해서 다음에 앱을 열어도 그대로입니다.
export function HomeTodayScheduleCard({
  activityGuideRows,
  onAddToday,
  onOpenCalendar,
}: {
  activityGuideRows: ReturnType<typeof buildHomeActivityGuideItems>;
  onAddToday?: () => void;
  onOpenCalendar?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  // 홈은 큰 지도에 갔다 오면 새로 그려지므로, 열림 상태를 메모리에 두고 처음부터 그 상태로 그립니다(다시 불러오며 줄이 튀지 않게).
  const [open, setOpen] = useState(rememberedOpen ?? false);
  const progress = useSharedValue(rememberedOpen ? 1 : 0);
  useEffect(() => {
    if (rememberedOpen !== null) return;
    let cancelled = false;
    loadHomeTodayOpen().then((value) => {
      rememberedOpen = value;
      if (cancelled) return;
      setOpen(value);
      progress.value = value ? 1 : 0; // 처음 불러올 때는 애니메이션 없이 제자리.
    });
    return () => { cancelled = true; };
  }, [progress]);
  const toggle = () => {
    const next = !open;
    rememberedOpen = next;
    setOpen(next);
    saveHomeTodayOpen(next);
    progress.set(reduceMotion ? (next ? 1 : 0) : withTiming(next ? 1 : 0, { duration: 240, easing: EASING }));
  };
  const lineStyle = useAnimatedStyle(() => ({ height: progress.value * LINE_HEIGHT, opacity: progress.value }));
  const handleIconStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${interpolate(progress.value, [0, 1], [0, 180])}deg` }] }));

  const upcoming = activityGuideRows.filter((item) => !item.isCompleted);
  const upcomingKey = upcoming.map((item) => item.id).join('|');
  const lineIndex = useRotation(upcoming.length, open, false, upcomingKey) ?? 0;
  const shown = upcoming[lineIndex % Math.max(1, upcoming.length)];

  // 접힌 띠에 잠깐씩 보여 줄 문구: 남은 일정마다 "20:00 · test · 맑음 · 16°", 없으면 '오늘 일정 없음'.
  const peekTexts = upcoming.length
    ? upcoming.map((item) => [item.timeLabel.split('~')[0], item.title, item.forecastLabel].filter(Boolean).join(' · '))
    : [COPY.noEventsToday];
  // 쉬는 틈 없이 늘 보인다. 글자가 사라졌다 나타나며 손잡이(˅)만 남는 순간이 '깜빡이는 버튼'처럼 보였다.
  const peekIndex = useRotation(peekTexts.length, !open, false, peekTexts.join('|'));
  const peekText = peekIndex === null ? null : peekTexts[peekIndex % peekTexts.length];

  return (
    <View style={styles.homeTodayWrap}>
      <Reanimated.View pointerEvents={open ? 'auto' : 'none'} style={[styles.homeTodayLineWrap, lineStyle]}>
        {shown ? (
          <Pressable
            accessibilityLabel={`오늘 일정 ${upcoming.length}개. ${upcoming.map((item) => `${item.timeLabel} ${item.title}`).join(', ')}`}
            accessibilityRole="button"
            onPress={onOpenCalendar}
            style={({ pressed }) => [styles.homeTodayLine, pressed && styles.pressedFeedback]}
          >
            <AppActionIcon name="schedule" size={24} />
            <Reanimated.Text entering={fadeIn} exiting={fadeOut} key={shown.id} numberOfLines={1} style={styles.homeTodayLineText}>
              {lineIndex === 0 ? '오늘 ' : '다음 '}
              <Text style={styles.homeBestOutingTime}>{shown.timeLabel.split('~')[0]}</Text> {shown.title}
              <Text style={styles.homeBestOutingDetails}>{`  ${shown.forecastLabel || shown.advice}`}</Text>
            </Reanimated.Text>
            {upcoming.length > 1 && <Text style={styles.homeTodayCounter}>{`${lineIndex + 1}/${upcoming.length}`}</Text>}
            <DoodleIcon name="chevron-forward" size={16} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityLabel={`${COPY.noEventsToday}. ${COPY.addEvent}`}
            accessibilityRole="button"
            onPress={onAddToday}
            style={({ pressed }) => [styles.homeTodayLine, pressed && styles.pressedFeedback]}
          >
            <AppActionIcon name="schedule" size={24} />
            <Text numberOfLines={1} style={styles.homeTodayLineText}>{COPY.noEventsToday}</Text>
            <Text style={[styles.homeTodayAddText, { color: accentTone }]}>{`+ ${COPY.addEvent}`}</Text>
          </Pressable>
        )}
      </Reanimated.View>
      {/* 손잡이 탭: 띠 아래 가운데에 매달려 배너 윗부분만 살짝(20) 덮습니다. 접혀 있으면 5초마다 일정이 탭 안에 잠깐 보입니다. */}
      <View pointerEvents="box-none" style={styles.homeTodayTabRow}>
        <Pressable
          accessibilityLabel={open ? '오늘 일정 접기' : `오늘 일정 펼치기. ${peekTexts.join(', ')}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          hitSlop={{ bottom: 8, left: 12, right: 12, top: 4 }}
          onPress={toggle}
          style={({ pressed }) => [styles.homeTodayTab, pressed && styles.pressedFeedback]}
        >
          {!open && !!peekText && (
            <Reanimated.Text entering={fadeIn} exiting={fadeOut} key={`${peekIndex}-${peekText}`} numberOfLines={1} style={styles.homeTodayHandleText}>
              {peekText}
            </Reanimated.Text>
          )}
          <Reanimated.View style={handleIconStyle}>
            <DoodleIcon name="chevron-down" size={14} />
          </Reanimated.View>
        </Pressable>
      </View>
    </View>
  );
}

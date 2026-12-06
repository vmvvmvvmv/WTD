import { Ionicons } from '@expo/vector-icons';
import { DoodleIcon } from '../shared/DoodleIcon';
import type { StyleProp, ViewStyle } from 'react-native';
import { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Reanimated, { FadeIn, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { styles } from '../../styles/appStyles';
import { WeatherIcon } from '../shared/WeatherIcon';
import { bauhausColors } from '../../theme/bauhaus';
import type { CalendarEvent } from '../../types/calendar';
import type { CalendarDailyWeather, CalendarWeatherRiskIndicator } from './calendarWeatherRisk';
import { accentSoftTone, accentTone } from '../../theme/appTheme';

type CalendarRange = { endDate: string; startDate: string };

// 칸에 들어가게 공휴일 이름을 줄입니다. "대체공휴일(개천절)" → "대체휴일". 전체 이름은 날짜 창에서 보여 줍니다.
const SHORT_HOLIDAY_NAMES: Record<string, string> = { 기독탄신일: '성탄절', 대체공휴일: '대체휴일', 임시공휴일: '임시휴일' };
function shortHolidayName(name: string) {
  const base = name.replace(/\(.*\)$/, '').trim();
  return SHORT_HOLIDAY_NAMES[base] ?? (base.endsWith('선거') ? '선거일' : base);
}

type Props = {
  cellIndex: number;
  // 일정 줄 자리를 미리 잡지 않습니다(주 보기 위쪽 날짜 줄).
  compact?: boolean;
  dailyWeather?: CalendarDailyWeather;
  date: string;
  day: number;
  eventCount: number;
  eventItems: Array<CalendarEvent | null>;
  fillsParent?: boolean;
  // 칸이 낮아(날짜 창을 열었을 때 등) 공휴일 이름이 잘리면 숨깁니다. 빨간 날짜는 그대로 둡니다.
  hideHolidayName?: boolean;
  getEventTone: (event: CalendarEvent) => string;
  // 공휴일이면 날짜를 빨갛게 칠하고, 일정이 없는 칸에는 이름도 적습니다.
  holidayName?: string;
  isRangeAnchor: boolean;
  isSelected: boolean;
  isToday: boolean;
  onLayout?: () => void;
  onLongPress: () => void;
  onPress: () => void;
  onRef?: (ref: View | null) => void;
  rainyEventKeys?: ReadonlySet<string>;
  range?: CalendarRange | null;
  style?: StyleProp<ViewStyle>;
  weatherRisk?: CalendarWeatherRiskIndicator;
};

export function CalendarDayCell({
  cellIndex,
  compact,
  dailyWeather,
  date,
  day,
  eventCount,
  eventItems,
  fillsParent,
  getEventTone,
  hideHolidayName,
  holidayName,
  isRangeAnchor,
  isSelected,
  isToday,
  onLayout,
  onLongPress,
  onPress,
  onRef,
  rainyEventKeys,
  range,
  style,
  weatherRisk,
}: Props) {
  const inActiveRange = !!range && date >= range.startDate && date <= range.endDate;
  // 날짜를 고르면 숫자가 한 번 톡 커졌다 돌아옵니다(애니메이션 줄이기 설정이면 생략).
  const reduceMotion = useReducedMotion();
  const dayScale = useSharedValue(1);
  const hasMountedRef = useRef(false);
  useEffect(() => {
    const isFirstRun = !hasMountedRef.current;
    hasMountedRef.current = true;
    if (isFirstRun || !isSelected || reduceMotion) return;
    dayScale.value = withSequence(withTiming(1.22, { duration: 110 }), withSpring(1, { damping: 9, stiffness: 260 }));
  }, [dayScale, isSelected, reduceMotion]);
  const dayScaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: dayScale.value }] }));
  // 일요일 빨강, 토요일 파랑(공휴일이면 빨강이 우선, 오늘·고른 날은 강조색이 우선).
  const weekday = new Date(`${date}T00:00:00`).getDay();
  const visibleEventItems = eventItems.slice(0, 3);
  const visibleEventCount = visibleEventItems.filter(Boolean).length;
  const hiddenEventCount = Math.max(0, eventCount - visibleEventCount);

  return (
    <Pressable
      ref={(ref) => onRef?.(ref as View | null)}
      delayLongPress={320}
      onLongPress={onLongPress}
      onLayout={onLayout}
      onPress={onPress}
      style={[
        styles.calendarDayCell,
        fillsParent && styles.calendarLibraryDayCell,
        weatherRisk && { backgroundColor: `${weatherRisk.tone}0d` },
        isSelected && { backgroundColor: accentSoftTone },
        inActiveRange && styles.calendarDraftRangeCell,
        style,
      ]}
    >
      {isRangeAnchor && <View style={[styles.calendarRangeAnchorMark, { backgroundColor: accentTone }]} />}
      {!!weatherRisk && (
        <View style={[styles.calendarDayWeatherRiskBadge, { backgroundColor: `${weatherRisk.tone}18`, borderColor: `${weatherRisk.tone}55` }]}>
          {weatherRisk.imageKind ? <WeatherIcon kind={weatherRisk.imageKind} size={13} /> : <DoodleIcon name={weatherRisk.icon} size={12} />}
        </View>
      )}
      {/* 일정이 없어도 예보가 있는 날은 그날 날씨를 구석에 작게 보여 준다(일정 날씨 배지가 있으면 그쪽이 우선). */}
      {!weatherRisk && !!dailyWeather && (
        <View style={styles.calendarDayWeatherIcon}>
          <WeatherIcon kind={dailyWeather.kind} size={14} />
        </View>
      )}
      <Reanimated.Text style={[
        dayScaleStyle,
        styles.calendarDayText,
        weekday === 0 && styles.calendarWeekTextSunday,
        weekday === 6 && styles.calendarWeekTextSaturday,
        !!holidayName && styles.calendarHolidayText,
        isToday && { color: accentTone },
        isSelected && { color: accentTone },
      ]}>{day}</Reanimated.Text>
      {/* 공휴일 이름은 일정이 없는 칸에만, 날짜 바로 아래 가운데에 적습니다. 일정이 있으면 빨간 날짜만 남깁니다.
          긴 이름은 줄여 적습니다(shortHolidayName). */}
      {!!holidayName && !compact && !hideHolidayName && visibleEventCount === 0 && (
        <View pointerEvents="none" style={styles.calendarDayHolidayBox}>
          <Text adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={1} style={styles.calendarDayHolidayName}>{shortHolidayName(holidayName)}</Text>
        </View>
      )}
      <View style={[styles.calendarEventLineStack, compact && styles.calendarEventLineStackCompact]}>
        {visibleEventItems.map((event, laneIndex) => {
          if (!event) {
            return <View key={`${date}-empty-lane-${laneIndex}`} style={styles.calendarEventLineSpacer} />;
          }

          const endDate = event.endDate ?? event.date;
          const isRangeEvent = event.date !== endDate;
          const isStart = date === event.date;
          const isEnd = date === endDate;
          const startsWeek = cellIndex % 7 === 0;
          const endsWeek = cellIndex % 7 === 6;
          const segmentStart = !isRangeEvent || isStart || startsWeek;
          const segmentEnd = !isRangeEvent || isEnd || endsWeek;
          const tone = event.sensitive ? bauhausColors.amber : getEventTone(event);

          return (
            // 새로 저장한 일정의 선이 칸에 스르륵 나타납니다.
            <Reanimated.View
              entering={FadeIn.duration(260).reduceMotion(ReduceMotion.System)}
              key={`${date}-${event.id}`}
              style={[
                styles.calendarEventLine,
                {
                  backgroundColor: tone,
                  borderBottomLeftRadius: segmentStart ? 4 : 0,
                  borderTopLeftRadius: segmentStart ? 4 : 0,
                  borderBottomRightRadius: segmentEnd ? 4 : 0,
                  borderTopRightRadius: segmentEnd ? 4 : 0,
                  marginLeft: isRangeEvent && !segmentStart ? -5 : 1,
                  marginRight: isRangeEvent && !segmentEnd ? -5 : 1,
                },
              ]}
            >
              <Text numberOfLines={1} style={styles.calendarEventLineText}>
                {/* 비·눈·천둥이 예보된 일정은 제목 앞에 작은 우산(예보가 있는 날만). */}
                {(!isRangeEvent || isStart || startsWeek) && rainyEventKeys?.has(`${event.id}:${date}`) && (
                  <>
                    <Ionicons accessibilityLabel="비 예보" color="#FFFFFF" name="umbrella" size={8} />
                    {' '}
                  </>
                )}
                {(!isRangeEvent || isStart || startsWeek) ? event.title : ''}
              </Text>
            </Reanimated.View>
          );
        })}
        {hiddenEventCount > 0 && (
          <Text style={styles.calendarEventMoreText}>+{hiddenEventCount}</Text>
        )}
      </View>
    </Pressable>
  );
}

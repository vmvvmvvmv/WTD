import { DoodleIcon } from '../shared/DoodleIcon';
import { useMemo, useRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Reanimated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';

import { useHolidayNames } from '../../features/calendar/useHolidayNames';
import { styles } from '../../styles/appStyles';
import { bauhausColors } from '../../theme/bauhaus';
import type { CalendarEvent } from '../../types/calendar';
import { isMultiDayEvent } from './calendarTimelineLayout';
import { addDays, parseDateParts, weekdayLabels } from './calendarUtils';
import { COPY } from '../../constants/copy';
import type { ScrollViewInstance } from 'react-native';
import { tabBarOnContentSize, tabBarOnLayout, tabBarOnScroll } from '../../navigation/tabBarAutoHide';
import { WeatherIcon } from '../shared/WeatherIcon';
import { type CalendarDailyWeather, type CalendarWeatherRiskIndicator, weatherTextIconKind } from './calendarWeatherRisk';

type Props = {
  events: CalendarEvent[];
  getEventTone: (event: CalendarEvent) => string;
  // 날짜 묶음 제목의 '+'를 누르면 그 날짜로 일정 추가 메뉴를 엽니다.
  onAddForDate?: (date: string) => void;
  onSelectDate: (date: string) => void;
  // 실외 일정의 비·눈·천둥 경고(일정 id별)
  rainByEvent?: Record<string, CalendarWeatherRiskIndicator>;
  todayDateLabel: string;
  // 날짜 줄 옆 날씨(예보가 있는 날만): 아이콘 종류와 '맑음 5°'
  dailyWeatherByDate?: Record<string, CalendarDailyWeather | undefined>;
  weatherTextOn?: (date: string) => string | undefined;
};

function sectionTitle(date: string, todayDateLabel: string) {
  const { day, month, year } = parseDateParts(date);
  const weekday = weekdayLabels[new Date(year, month, day).getDay()];
  return `${month + 1}월 ${day}일 (${weekday})${year !== parseDateParts(todayDateLabel).year ? ` · ${year}년` : ''}`;
}

function timeText(event: CalendarEvent) {
  if (isMultiDayEvent(event)) {
    const start = parseDateParts(event.date);
    const end = parseDateParts(event.endDate ?? event.date);
    return `${start.month + 1}월 ${start.day}일 ~ ${end.month + 1}월 ${end.day}일`;
  }
  return event.endTime ? `${event.time} ~ ${event.endTime}` : event.time;
}

// 삼성 캘린더 '일정' 보기처럼 모든 일정을 날짜별로 나열하고, 오늘 위치에서 엽니다(위로 올리면 지난 일정).
export function CalendarAgendaList({ dailyWeatherByDate, events, getEventTone, onAddForDate, onSelectDate, rainByEvent, todayDateLabel, weatherTextOn }: Props) {
  const holidays = useHolidayNames(Number(todayDateLabel.slice(0, 4)));
  // 연말이면 내년 1월 공휴일도(같은 저장소에 함께 담김)
  useHolidayNames(Number(todayDateLabel.slice(0, 4)) + 1);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const hasScrolledRef = useRef(false);

  const sections = useMemo(() => {
    const byDate = new Map<string, CalendarEvent[]>([[todayDateLabel, []]]);
    // 삼성 캘린더처럼 일정이 없어도 앞으로 두 달 안 공휴일은 날짜 줄로 보임
    const until = addDays(todayDateLabel, 60);
    Object.keys(holidays).filter((date) => date > todayDateLabel && date <= until).forEach((date) => byDate.set(date, []));
    events.forEach((event) => {
      // 오늘 진행 중인 여러 날 일정은 오늘 칸에 둡니다.
      const isOngoing = event.date < todayDateLabel && (event.endDate ?? event.date) >= todayDateLabel;
      const date = isOngoing ? todayDateLabel : event.date;
      byDate.set(date, [...(byDate.get(date) ?? []), event]);
    });
    return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [events, holidays, todayDateLabel]);

  const todayIndex = sections.findIndex(([date]) => date === todayDateLabel);

  return (
    <ScrollView contentContainerStyle={styles.calendarAgendaContent} onContentSizeChange={tabBarOnContentSize} onLayout={tabBarOnLayout} onScroll={tabBarOnScroll} ref={scrollRef} scrollEventThrottle={16}>
      {sections.map(([date, dayEvents], sectionIndex) => {
        const isToday = date === todayDateLabel;
        // 오늘 근처 몇 묶음만 차례로 살짝 올라오며 나타납니다(너무 길게 기다리지 않게).
        const delay = Math.max(0, Math.min(6, sectionIndex - todayIndex + 2)) * 40;
        return (
          <Reanimated.View
            entering={FadeInDown.duration(260).delay(delay).reduceMotion(ReduceMotion.System)}
            key={date}
            onLayout={isToday ? (layoutEvent) => {
              if (hasScrolledRef.current) return;
              hasScrolledRef.current = true;
              scrollRef.current?.scrollTo({ animated: false, y: layoutEvent.nativeEvent.layout.y });
            } : undefined}
          >
            <View style={styles.calendarAgendaHeader}>
              <Text style={[styles.calendarAgendaHeaderText, isToday && styles.calendarAgendaHeaderToday]}>{sectionTitle(date, todayDateLabel)}</Text>
              {!!holidays[date] && <Text style={[styles.calendarAgendaHeaderText, styles.calendarHolidayText]}>{holidays[date]}</Text>}
              {isToday && <Text style={styles.calendarAgendaTodayTag}>오늘</Text>}
              {!!weatherTextOn?.(date) && (
                <View style={styles.calendarAgendaWeather}>
                  <WeatherIcon kind={weatherTextIconKind(weatherTextOn(date)!, dailyWeatherByDate?.[date])} size={14} />
                  <Text style={styles.calendarAgendaWeatherText}>{weatherTextOn(date)}</Text>
                </View>
              )}
              {/* 날마다 같은 '+'(목록이 복잡해지지 않게, 오늘은 '오늘' 표시로 구별). */}
              {!!onAddForDate && (
                <Pressable
                  accessibilityLabel={`${sectionTitle(date, todayDateLabel)} 일정 추가`}
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={() => onAddForDate(date)}
                  style={({ pressed }) => [styles.calendarAgendaAddButton, pressed && styles.pressedFeedback]}
                >
                  <DoodleIcon name="add" size={20} />
                </Pressable>
              )}
            </View>
            {isToday && !dayEvents.length && <Text style={styles.calendarAgendaEmptyText}>{COPY.noEventsToday}</Text>}
            {dayEvents.map((event) => {
              const tone = event.sensitive ? bauhausColors.amber : getEventTone(event);
              const rain = rainByEvent?.[event.id];
              return (
                <Pressable
                  accessibilityLabel={`${event.title} 일정`}
                  key={event.id}
                  onPress={() => onSelectDate(date)}
                  style={({ pressed }) => [styles.calendarAgendaItem, { borderLeftColor: tone }, pressed && styles.pressedFeedback]}
                >
                  <DoodleIcon name="calendar-clear" size={18} style={styles.calendarAgendaIcon} />
                  <View style={styles.calendarAgendaBody}>
                    <Text numberOfLines={1} style={styles.calendarAgendaTitle}>{event.title}</Text>
                    <Text numberOfLines={1} style={styles.calendarAgendaMeta}>{timeText(event)}{event.location ? ` · ${event.location}` : ''}</Text>
                    {!!rain && (
                      <View style={styles.calendarAgendaWeather}>
                        {!!rain.imageKind && <WeatherIcon kind={rain.imageKind} size={14} />}
                        <Text numberOfLines={1} style={[styles.calendarAgendaMeta, { color: rain.tone }]}>{`${rain.label} · 실외 일정`}</Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </Reanimated.View>
        );
      })}
    </ScrollView>
  );
}

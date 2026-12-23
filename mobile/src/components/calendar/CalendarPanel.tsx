import { useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Animated, BackHandler, Dimensions, Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { ViewInstance } from 'react-native';
import { useKeyboardHeight } from '../shared/BottomToast';
import Reanimated, { FadeInDown, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { styles } from '../../styles/appStyles';
import type { CalendarEvent } from '../../types/calendar';
import { confirmCalendarEventMove } from './confirmCalendarEventMove';
import type { HourlyDustItem, PredictionResponse } from '../../types/dust';
import type { WeatherHourlyItem, WeatherMidTermItem, WeatherState } from '../../types/weather';
import { CalendarAgendaList } from './CalendarAgendaList';
import { CalendarDaySheet } from './CalendarDaySheet';
import { CalendarEventEditor } from './CalendarEventEditor';
import { CalendarMemoSheet, errorMessage as memoErrorMessage } from './CalendarMemoSheet';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarTimeline } from './CalendarTimeline';
import { CalendarViewTabs } from './CalendarViewTabs';
import { CalendarYearGrid } from './CalendarYearGrid';
import { buildCalendarRiskByEvent, buildSelectedCalendarForecast, type CalendarLocationForecast } from './calendarForecast';
import { buildCalendarEventCounts, buildCalendarEventLanes } from './calendarLayout';
import type { CalendarLocationCandidate } from './calendarLocation';
import { addDays, buildMonthCells, buildWeekCells, dayLabel, eventTone, isDateInEventRange, monthLabel, parseDateParts, weekLabel } from './calendarUtils';
import { dailyPrecipitationIndicator, dailyWeatherByDate as buildDailyWeatherByDate, topWeatherRiskForDate, weatherRiskIndicators, type CalendarWeatherRiskIndicator } from './calendarWeatherRisk';
import { recentLocationCandidates } from './calendarLocation';
import { confirmCalendarEventRemoval } from './confirmCalendarEventRemoval';
import { isRepeatMemo, memoEventToCalendarEvent, memoWithDate } from './calendarMemo';
import { postMemoEvents } from '../../api/dustEndpoints';
import { loadDeviceId } from '../../storage/appStorage';
import { calendarDefaultLead } from '../../features/calendar/calendarDefaultLead';
import { useCalendarDaySheet } from './useCalendarDaySheet';
import { useCalendarEventDraft } from './useCalendarEventDraft';
import { useCalendarNavigation, VIEW_MODES } from './useCalendarNavigation';
import { askConfirm } from '../shared/ConfirmSheet';
import { CalendarTip } from '../shared/TutorialTour';

export function CalendarPanel({
  currentPm10,
  defaultLocation,
  events,
  eventLocationForecasts,
  hourlyItems,
  mapPickerUrl,
  onAddEvent,
  onAddEvents,
  onOpenedAddDate,
  onOpenedDraftEvent,
  openAddDate,
  openDraftEvent,
  onDraftCancelled,
  onEventSaved,
  onTipDone,
  onEditorClosed,
  openDate,
  onOpenedDate,
  onRemoveEvent,
  onRemoveFollowingEvents,
  onUpdateEvent,
  onUpdateEventSeries,
  themeColor,
  prediction,
  sensitiveMode = false,
  whoDust = false,
  todayDateLabel,
  weather,
  weatherHourlyItems,
  weatherMidTermItems,
}: {
  currentPm10?: number;
  defaultLocation?: CalendarLocationCandidate | null;
  events: CalendarEvent[];
  eventLocationForecasts?: Record<string, CalendarLocationForecast>;
  hourlyItems?: HourlyDustItem[];
  mapPickerUrl?: string;
  // 날짜가 오면 그 날짜 창과 일정 입력 창을 펼친 채로 시작하고 onOpenedAddDate를 부릅니다.
  onOpenedAddDate?: () => void;
  // 홈 추천 장소처럼 미리 채운 새 일정: 그 날짜 창을 열고 값이 채워진 입력 창을 띄운 뒤 onOpenedDraftEvent를 부릅니다(저장은 사용자가).
  openDraftEvent?: CalendarEvent | null;
  onOpenedDraftEvent?: () => void;
  // 그 입력 창을 저장하지 않고 닫았을 때(누른 화면으로 돌아감).
  onDraftCancelled?: () => void;
  openAddDate?: string | null;
  // 일정 입력 창에서 저장했을 때 / 저장하지 않고 닫았을 때(첫 시작 화면의 "일정 추가"가 씀).
  onEventSaved?: () => void;
  // 있으면 아직 안내 말풍선을 안 본 사람. 닫거나 일정을 넣으면 부릅니다.
  onTipDone?: () => void;
  onEditorClosed?: () => void;
  // 달력 위젯에서 누른 날짜. 열고 나면 onOpenedDate로 비운다.
  openDate?: string | null;
  onOpenedDate?: () => void;
  onAddEvent: (event: CalendarEvent) => void;
  onAddEvents?: (events: CalendarEvent[]) => void;
  onRemoveEvent: (eventId: string) => void;
  onRemoveFollowingEvents: (event: CalendarEvent) => void;
  onUpdateEvent?: (event: CalendarEvent) => void;
  onUpdateEventSeries?: (event: CalendarEvent) => void;
  // 맨 위 탭 줄 색(지금 날씨 색).
  themeColor?: string;
  prediction?: PredictionResponse | null;
  sensitiveMode?: boolean;
  // 설정에서 WHO 미세먼지 기준을 골랐을 때.
  whoDust?: boolean;
  todayDateLabel: string;
  weather?: WeatherState | null;
  weatherHourlyItems?: WeatherHourlyItem[];
  weatherMidTermItems?: WeatherMidTermItem[];
}) {
  const windowSize = useWindowDimensions();
  const draft = useCalendarEventDraft(todayDateLabel, defaultLocation);
  const [panelHeight, setPanelHeight] = useState(windowSize.height);
  // 화면을 끝까지 쓰는 설정(edge-to-edge)이라 키보드가 올라와도 화면이 줄지 않습니다.
  // 키보드가 있으면 날짜 카드를 패널 위끝~키보드 윗선 사이에 맞춰 줄여, 맨 아래 빠른 추가 줄이 가려지지 않게 합니다.
  const panelRef = useRef<ViewInstance>(null);
  const [panelTop, setPanelTop] = useState(0);
  const keyboardHeight = useKeyboardHeight();
  const visiblePanelHeight = keyboardHeight > 0
    ? Math.min(panelHeight, Dimensions.get('screen').height - keyboardHeight - panelTop - 8)
    : panelHeight;
  const sheet = useCalendarDaySheet(visiblePanelHeight);
  const [isMemoOpen, setIsMemoOpen] = useState(false);
  // 안내 말풍선은 캘린더를 그냥 열었을 때만. 날짜 창이나 입력 창을 열러 왔으면 그 창을 가리므로 다음에 띄웁니다.
  const [openedPlain] = useState(!openDate && !openAddDate && !openDraftEvent);
  // Android 뒤로가기: 날짜 시트가 열려 있으면 닫고, 닫혀 있으면 앱 쪽 처리(홈으로)로 넘깁니다.
  const { isOpen: isSheetOpen, setIsOpen: setSheetOpen } = sheet;
  useEffect(() => {
    if (!isSheetOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSheetOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [isSheetOpen, setSheetOpen]);

  // AI 일정 등록으로 추가한 뒤 잠깐 띄우는 알림. '되돌리기'를 누르면 방금 넣은 일정을 모두 뺍니다.
  const [addedNotice, setAddedNotice] = useState<{ ids: string[]; key: number } | null>(null);
  useEffect(() => {
    if (!addedNotice) return;
    const timer = setTimeout(() => setAddedNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [addedNotice]);
  // 메모 미리보기에서 고치려고 연 일정이 저장되면, 미리보기에서 그 일정을 빼려고 부릅니다.
  const memoEditSavedRef = useRef<(() => void) | null>(null);
  // 홈 추천 장소·일정 추천에서 온 입력 창이 열려 있는 동안 true.
  const draftFromElsewhereRef = useRef(false);
  const {
    changeViewMode,
    goToday,
    movePeriod,
    selectedDate,
    selectYearMonth,
    setSelectedDate,
    showDate,
    transitionDirection,
    viewAnimatedStyle,
    viewMode,
    visibleMonth,
    weekStart,
  } = useCalendarNavigation(todayDateLabel, sheet.close);
  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    [events],
  );
  const selectedEvents = useMemo(
    () => sortedEvents.filter((event) => isDateInEventRange(selectedDate, event)),
    [selectedDate, sortedEvents],
  );
  const monthCells = useMemo(() => {
    if (viewMode === 'week') return buildWeekCells(weekStart);
    if (viewMode === 'day') return [{ date: selectedDate, day: parseDateParts(selectedDate).day, inMonth: true }];
    return buildMonthCells(visibleMonth.year, visibleMonth.month);
  }, [selectedDate, viewMode, visibleMonth.month, visibleMonth.year, weekStart]);
  const timelineDates = useMemo(() => monthCells.flatMap((cell) => (cell ? [cell.date] : [])), [monthCells]);
  const yearEventDates = useMemo(() => {
    const dates = new Set<string>();
    if (viewMode !== 'year') return dates;
    const yearPrefix = `${visibleMonth.year}-`;
    sortedEvents.forEach((event) => {
      const end = event.endDate ?? event.date;
      for (let date = event.date, guard = 0; date <= end && guard < 366; date = addDays(date, 1), guard += 1) {
        if (date.startsWith(yearPrefix)) dates.add(date);
      }
    });
    return dates;
  }, [sortedEvents, viewMode, visibleMonth.year]);
  const eventCountByDate = useMemo(() => buildCalendarEventCounts(monthCells, sortedEvents), [monthCells, sortedEvents]);
  const eventItemsByDate = useMemo(() => buildCalendarEventLanes(monthCells, sortedEvents), [monthCells, sortedEvents]);

  // Calendar forecasts are merged once here so the grid, bottom sheet, and risk labels use the same data source order.
  const forecastContext = useMemo(() => ({
    currentPm10,
    dustItems: hourlyItems,
    eventLocationForecasts,
    prediction,
    sensitiveMode,
    todayDateLabel,
    weather,
    weatherHourlyItems,
    weatherMidTermItems,
    whoDust,
  }), [currentPm10, eventLocationForecasts, hourlyItems, prediction, sensitiveMode, todayDateLabel, weather, weatherHourlyItems, weatherMidTermItems, whoDust]);
  const selectedForecast = useMemo(
    () => buildSelectedCalendarForecast(selectedDate, forecastContext),
    [forecastContext, selectedDate],
  );
  const selectedRiskByEvent = useMemo(
    () => buildCalendarRiskByEvent(selectedEvents, forecastContext),
    [forecastContext, selectedEvents],
  );
  // 달 전체 날씨 배지 계산은 무거워서, 화면 전환 애니메이션이 끝난 뒤에 합니다(처음 열 때 덜컹거림 방지).
  const [isTransitionDone, setIsTransitionDone] = useState(false);
  useEffect(() => {
    // RN 0.88에서 InteractionManager가 없어져 JS가 한가할 때(전환 애니메이션 뒤)로 미룹니다.
    const task = requestIdleCallback(() => setIsTransitionDone(true));
    return () => cancelIdleCallback(task);
  }, []);
  // 달력 칸 구석 날씨 배지와, 비·눈·천둥이 예보된 일정('일정id:날짜') 목록. 일정 선 앞에 우산을 그립니다.
  const { rainyEventKeys, weatherRiskByDate } = useMemo(() => {
    const next: Record<string, CalendarWeatherRiskIndicator> = {};
    const rainy = new Set<string>();
    if (!isTransitionDone) return { rainyEventKeys: rainy, weatherRiskByDate: next };
    monthCells.forEach((cell) => {
      if (!cell) return;
      const dayEvents = sortedEvents
        .filter((event) => isDateInEventRange(cell.date, event))
        .map((event) => ({
          ...event,
          date: cell.date,
          endDate: cell.date,
          endTime: cell.date === (event.endDate ?? event.date) ? event.endTime : '23:59',
          id: `${event.id}:${cell.date}`,
          time: cell.date === event.date ? event.time : '00:00',
        }));
      const dayRiskByEvent = buildCalendarRiskByEvent(dayEvents, forecastContext);
      const risk = topWeatherRiskForDate(cell.date, dayEvents, dayRiskByEvent);
      if (risk) next[cell.date] = risk;
      dayEvents.forEach((event) => {
        if (weatherRiskIndicators(dayRiskByEvent[event.id]).some((indicator) => indicator.imageKind === 'rain' || indicator.imageKind === 'snow' || indicator.imageKind === 'thunder')) {
          rainy.add(event.id);
        }
      });
    });
    return { rainyEventKeys: rainy, weatherRiskByDate: next };
  }, [forecastContext, isTransitionDone, monthCells, sortedEvents]);
  // 목록 보기: 앞으로 열흘 안 실외 일정에 비·눈·천둥 예보가 있으면 일정 아래 경고 한 줄('14~16시 비 예상').
  const agendaRainByEvent = useMemo(() => {
    if (viewMode !== 'list') return {};
    const until = addDays(todayDateLabel, 10);
    const outdoorEvents = sortedEvents.filter((event) => event.activityType === 'outdoor' && (event.endDate ?? event.date) >= todayDateLabel && event.date <= until);
    const riskByEvent = buildCalendarRiskByEvent(outdoorEvents, forecastContext);
    return Object.fromEntries(outdoorEvents.flatMap((event) => {
      const rain = weatherRiskIndicators(riskByEvent[event.id]).find((indicator) => indicator.imageKind === 'rain' || indicator.imageKind === 'snow' || indicator.imageKind === 'thunder');
      return rain ? [[event.id, rain]] : [];
    }));
  }, [forecastContext, sortedEvents, todayDateLabel, viewMode]);
  const dailyWeatherByDate = useMemo(
    () => buildDailyWeatherByDate({ todayDateLabel, weatherHourlyItems, weatherMidTermItems }),
    [todayDateLabel, weatherHourlyItems, weatherMidTermItems],
  );
  // 목록 날짜 줄·일 화면 맨 위의 '맑음 5°'(오늘부터 예보가 있는 10일 안만)
  const dayWeatherText = (date: string) => {
    if (date < todayDateLabel || date > addDays(todayDateLabel, 9)) return undefined;
    const { temperature, weatherLabel } = buildSelectedCalendarForecast(date, forecastContext);
    return weatherLabel ? `${weatherLabel}${typeof temperature === 'number' ? ` ${Math.round(temperature)}°` : ''}` : undefined;
  };
  const selectedWeatherRisks = useMemo(
    () => [
      ...selectedEvents.flatMap((event) => weatherRiskIndicators(selectedRiskByEvent[event.id])),
      dailyPrecipitationIndicator(dailyWeatherByDate[selectedDate]),
    ]
      .filter((indicator): indicator is CalendarWeatherRiskIndicator => !!indicator)
      .filter((indicator, index, items) => items.findIndex((item) => item.key === indicator.key) === index)
      .sort((a, b) => b.priority - a.priority)
      .slice(0, 3),
    [dailyWeatherByDate, selectedDate, selectedEvents, selectedRiskByEvent],
  );

  const selectDate = (nextDate: string, options?: { openSheet?: boolean }) => {
    setSelectedDate(nextDate);
    sheet.setIsOpen(options?.openSheet !== false);
  };
  // 목록의 '+', 날짜 창의 '+ 일정 추가', 달력 날짜 길게 누르기: 그 날짜로 일정 입력 창을 바로 엽니다.
  // AI로 넣고 싶으면 입력 창 맨 위 'AI로 입력'을 누릅니다(입력 창을 닫고 AI 입력창을 엶).
  // 머리 제목(년·월, 주, 날)을 길게 누르면 년 보기로 올라갑니다.
  const openYearView = () => {
    Haptics.selectionAsync().catch(() => {});
    sheet.setIsOpen(false);
    changeViewMode('year');
  };
  const openAddForDate = (date: string) => {
    setSelectedDate(date);
    draft.openEditor(date);
  };
  // 날짜 카드 맨 아래 한 줄: 서버가 읽은 일정으로 일정 창을 채워 엽니다(저장은 사람이). 실패하면 카드에 보일 문구를 돌려줍니다.
  // shortcut: 한 줄에 일정이 여럿이면 첫 일정만 엽니다, 여럿을 원하면 'AI로 입력'을 쓰게 안내할 때 바꾸기.
  const quickAddOnDate = async (text: string) => {
    if (isRepeatMemo(text)) return '반복 일정은 + 일정 추가에서 반복을 골라 주세요.';
    const date = selectedDate;
    const memo = memoWithDate(text, date);
    try {
      const response = await postMemoEvents({ deviceId: await loadDeviceId(), text: memo.text });
      const first = Array.isArray(response.events) ? response.events[0] : undefined;
      if (!first) return '일정을 찾지 못했어요. 시간과 할 일을 함께 적어 주세요.';
      const event = memoEventToCalendarEvent(first, calendarDefaultLead());
      const hasPlace = !!event.location;
      draft.openEditorWithValues(memo.datePinned ? { ...event, date, endDate: event.endDate === event.date ? date : event.endDate } : event);
      // 장소를 안 적었으면 '+ 일정 추가'처럼 내 지역으로 채운다.
      if (!hasPlace && defaultLocation) {
        draft.setLocation(defaultLocation.label);
        draft.setSelectedLocation(defaultLocation);
      }
      return undefined;
    } catch (error) {
      return memoErrorMessage(error).replace('\n', ' ');
    }
  };
  const openAiFromEditor = () => {
    draftFromElsewhereRef.current = false;
    draft.closeEditor();
    // 두 창(Modal)이 동시에 바뀌면 안드로이드에서 새 창이 안 뜰 수 있어 닫힌 뒤에 엽니다.
    setTimeout(() => setIsMemoOpen(true), 300);
  };

  // 달력 위젯의 날짜를 눌러 왔으면 이번 달로 돌아가 그 날짜 창을 연다. 캘린더 탭이 이미 열려 있어도 동작하게 날짜가 바뀔 때마다 본다.
  useEffect(() => {
    if (!openDate) return;
    goToday?.();
    // 다 연 뒤에 비운다. 먼저 비우면 이 효과가 다시 돌며 예약이 취소된다.
    const openSheet = setTimeout(() => {
      selectDate(openDate);
      onOpenedDate?.();
    }, 450);
    return () => clearTimeout(openSheet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDate]);
  // 홈 '오늘 일정'이나 달력 위젯의 +로 왔으면 화면이 자리 잡은 뒤 오늘 창을 열고, 이어서 오늘 날짜로 일정 입력 창을 엽니다.
  // 캘린더 탭이 이미 열려 있어도 동작하게 값이 켜질 때마다 본다. 다 연 뒤에 끈다(먼저 끄면 예약이 취소된다).
  useEffect(() => {
    if (!openAddDate) return;
    const openSheet = setTimeout(() => selectDate(openAddDate), 450);
    const openMenu = setTimeout(() => {
      draft.openEditor(openAddDate);
      onOpenedAddDate?.();
    }, 750);
    return () => {
      clearTimeout(openSheet);
      clearTimeout(openMenu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddDate]);
  useEffect(() => {
    if (!openDraftEvent) return;
    const openSheet = setTimeout(() => selectDate(openDraftEvent.date), 450);
    const openMenu = setTimeout(() => {
      draftFromElsewhereRef.current = true;
      draft.openEditorWithValues(openDraftEvent);
      onOpenedDraftEvent?.();
    }, 750);
    return () => {
      clearTimeout(openSheet);
      clearTimeout(openMenu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDraftEvent]);

  const saveEvent = () => {
    draft.saveEvent({
      onAddEvent,
      onAddEvents,
      onSaved: (date) => {
        memoEditSavedRef.current?.();
        memoEditSavedRef.current = null;
        draftFromElsewhereRef.current = false;
        setSelectedDate(date);
        sheet.setIsOpen(true);
        onEventSaved?.();
      },
      onUpdateEvent,
      onUpdateEventSeries,
      selectedDate,
    });
  };

  const addMemoEvents = (added: CalendarEvent[]) => {
    if (added.length === 0) return;
    onTipDone?.();
    if (onAddEvents) onAddEvents(added);
    else added.forEach(onAddEvent);
    selectDate(added.map((event) => event.date).sort()[0]);
    setAddedNotice({ ids: added.map((event) => event.id), key: Date.now() });
  };

  const editMemoEvent = (event: CalendarEvent, onSaved: () => void) => {
    memoEditSavedRef.current = onSaved;
    draft.openEditorWithValues(event);
  };

  const closeEditor = () => {
    memoEditSavedRef.current = null;
    draft.closeEditor();
    onEditorClosed?.();
    if (draftFromElsewhereRef.current) {
      draftFromElsewhereRef.current = false;
      onDraftCancelled?.();
    }
  };

  const memoRiskByEvent = (previewEvents: CalendarEvent[], previewForecasts: Record<string, CalendarLocationForecast>) => buildCalendarRiskByEvent(previewEvents, {
    currentPm10,
    eventLocationForecasts: { ...eventLocationForecasts, ...previewForecasts },
    hourlyItems,
    prediction,
    sensitiveMode,
    todayDateLabel,
    weather,
    weatherHourlyItems,
    weatherMidTermItems,
    whoDust,
  });

  // 지우기 전에 확인 시트로 묻습니다(반복 일정은 '이 일정만 / 이후 모두'). 지운 뒤 '되돌리기'는 두지 않습니다(사용자 결정).
  const recentLocations = useMemo(() => recentLocationCandidates(events), [events]);

  const removeEvent = (event: CalendarEvent) => {
    const removeOne = () => {
      onRemoveEvent(event.id);
      setAddedNotice(null);
    };
    confirmCalendarEventRemoval(event, {
      removeFollowing: () => {
        onRemoveFollowingEvents(event);
        setAddedNotice(null);
      },
      removeOne,
    });
  };

  const editEvent = (event: CalendarEvent) => {
    if (!event.repeatGroupId) {
      draft.openEditorForEvent(event);
      return;
    }
    askConfirm('\uBC18\uBCF5 \uC77C\uC815 \uD3B8\uC9D1', '\uC5B4\uB290 \uBC94\uC704\uB97C \uBC14\uAFC0\uAE4C\uC694?', [
      { style: 'cancel', text: '\uCDE8\uC18C' },
      { description: '고른 날 하나만 바꿔요', text: '이 일정만', onPress: () => draft.openEditorForEvent(event, 'single') },
      { description: '같이 반복되는 일정을 모두 바꿔요', text: '반복 전체', onPress: () => draft.openEditorForEvent(event, 'series') },
    ], 'edit');
  };

  return (
    <View
      onLayout={(event) => {
        setPanelHeight(event.nativeEvent.layout.height);
        panelRef.current?.measureInWindow((_x, y) => setPanelTop(y));
      }}
      ref={panelRef}
      style={styles.calendarPanel}
    >
      <View style={styles.calendarFullStage}>
        <CalendarViewTabs onChange={changeViewMode} tabs={VIEW_MODES} themeColor={themeColor} value={viewMode} />
        <Animated.View style={[styles.calendarViewStage, viewAnimatedStyle]}>
        {viewMode === 'list' && (
          <CalendarAgendaList
            dailyWeatherByDate={dailyWeatherByDate}
            events={sortedEvents}
            getEventTone={eventTone}
            onAddForDate={openAddForDate}
            onSelectDate={selectDate}
            rainByEvent={agendaRainByEvent}
            todayDateLabel={todayDateLabel}
            weatherTextOn={dayWeatherText}
          />
        )}
        {(viewMode === 'day' || viewMode === 'week') && (
          <CalendarTimeline
            dates={timelineDates}
            events={sortedEvents}
            getEventTone={eventTone}
            onGoToday={goToday}
            onOpenYear={openYearView}
            onAddForDate={(date) => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              openAddForDate(date);
            }}
            onMove={movePeriod}
            onSelectDate={selectDate}
            selectedDate={selectedDate}
            title={viewMode === 'week' ? weekLabel(weekStart) : dayLabel(selectedDate)}
            todayDateLabel={todayDateLabel}
            transitionDirection={transitionDirection}
            dailyWeatherByDate={dailyWeatherByDate}
            weatherRiskByDate={weatherRiskByDate}
            weatherTextOn={dayWeatherText}
          />
        )}
        {viewMode === 'year' && (
          <CalendarYearGrid
            eventDates={yearEventDates}
            onGoToday={goToday}
            onMoveYear={movePeriod}
            onSelectMonth={selectYearMonth}
            todayDateLabel={todayDateLabel}
            transitionDirection={transitionDirection}
            year={visibleMonth.year}
          />
        )}
        {viewMode === 'month' && (
          <CalendarMonthGrid
            eventCountByDate={eventCountByDate}
            eventItemsByDate={eventItemsByDate}
            getEventTone={eventTone}
            monthCells={monthCells}
            monthTitle={monthLabel(visibleMonth.year, visibleMonth.month)}
            onAddForDate={(date) => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              openAddForDate(date);
            }}
            onGoToday={goToday}
            onOpenYear={openYearView}
            onMoveMonth={movePeriod}
            onSelectDate={selectDate}
            selectedDate={selectedDate}
            todayDateLabel={todayDateLabel}
            transitionDirection={transitionDirection}
            dailyWeatherByDate={dailyWeatherByDate}
            rainyEventKeys={rainyEventKeys}
            weatherRiskByDate={weatherRiskByDate}
          />
        )}
        </Animated.View>
      </View>

      {/* 날짜 창 뒤를 어둡게, 누르면 닫힘 */}
      {sheet.shouldRender && (
        <Reanimated.View style={[styles.calendarDayBackdrop, sheet.backdropStyle]}>
          <Pressable accessibilityLabel="날짜 창 닫기" accessibilityRole="button" onPress={() => sheet.setIsOpen(false)} style={{ flex: 1 }} />
        </Reanimated.View>
      )}
      {sheet.shouldRender && (
        <CalendarDaySheet
          events={selectedEvents}
          onAddEvent={() => openAddForDate(selectedDate)}
          onQuickAdd={quickAddOnDate}
          onDismiss={() => sheet.setIsOpen(false)}
          onEditEvent={editEvent}
          onSwipeDate={(direction) => showDate(addDays(selectedDate, direction))}
          onMoveEvent={onUpdateEvent ? (event, suggestion) => confirmCalendarEventMove(event, suggestion, onUpdateEvent) : undefined}
          onRemoveEvent={removeEvent}
          pm10={selectedForecast.pm10}
          riskByEvent={selectedRiskByEvent}
          selectedDate={selectedDate}
          style={sheet.sheetStyle}
          temperature={selectedForecast.temperature}
          todayDateLabel={todayDateLabel}
          weatherRisks={selectedWeatherRisks}
          weatherLabel={selectedForecast.weatherLabel}
        />
      )}

      {onTipDone && openedPlain && !isSheetOpen && !draft.isEditorOpen && !isMemoOpen && <CalendarTip onDone={onTipDone} />}

      <CalendarMemoSheet
        calendarEvents={events}
        isOpen={isMemoOpen}
        onAdd={addMemoEvents}
        onClose={() => setIsMemoOpen(false)}
        onEditEvent={editMemoEvent}
        riskByEvent={memoRiskByEvent}
        todayDateLabel={todayDateLabel}
      />
      {addedNotice && (
        <Reanimated.View
          entering={FadeInDown.duration(180).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(150).reduceMotion(ReduceMotion.System)}
          key={addedNotice.key}
          style={styles.calendarUndoToast}
        >
          <Text style={styles.calendarUndoText}>{`${addedNotice.ids.length}개 추가했어요`}</Text>
          <Pressable
            accessibilityLabel="방금 추가한 일정 되돌리기"
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => {
              addedNotice.ids.forEach(onRemoveEvent);
              setAddedNotice(null);
            }}
          >
            <Text style={styles.calendarUndoAction}>되돌리기</Text>
          </Pressable>
        </Reanimated.View>
      )}

      <CalendarEventEditor
        activityInput={draft.activityInput}
        dailyWeatherByDate={dailyWeatherByDate}
        endDate={draft.endDate}
        endTime={draft.endTime}
        isRepeatLocked={draft.isRepeatLocked}
        isOpen={draft.isEditorOpen}
        location={draft.location}
        mapPickerUrl={mapPickerUrl}
        memo={draft.memo}
        onChangeActivityInput={draft.setActivityInput}
        onChangeEndDate={draft.setEndDate}
        onChangeEndTime={draft.setEndTime}
        onChangeLocation={draft.setLocation}
        onChangeMemo={draft.setMemo}
        onChangeNotificationHoursBefore={draft.setNotificationHoursBefore}
        onChangeSelectedLocation={draft.setSelectedLocation}
        onChangeRepeatEndDate={draft.setRepeatEndDate}
        onChangeRepeatMode={draft.setRepeatMode}
        onChangeRepeatWeekdays={draft.setRepeatWeekdays}
        onChangeStartDate={draft.setStartDate}
        onChangeStartTime={draft.setStartTime}
        onChangeTitle={draft.setTitle}
        onClose={closeEditor}
        onOpenAi={draft.editingEventId ? undefined : openAiFromEditor}
        onSave={saveEvent}
        recentLocations={recentLocations}
        repeatEndDate={draft.repeatEndDate}
        repeatMode={draft.repeatMode}
        repeatWeekdays={draft.repeatWeekdays}
        notificationHoursBefore={draft.notificationHoursBefore}
        startDate={draft.startDate}
        startTime={draft.startTime}
        title={draft.title}
      />
    </View>
  );
}

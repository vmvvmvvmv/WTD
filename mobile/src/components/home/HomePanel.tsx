import { Text, View } from 'react-native';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Reanimated, { Easing as ReanimatedEasing, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { styles } from '../../styles/appStyles';
import type { CalendarEvent } from '../../types/calendar';
import type { HourlyDustItem, PastDustItem, PredictionResponse } from '../../types/dust';
import type { OutfitFigure, OutfitRecommendation, OutfitSensitivity } from '../../types/outfit';
import type { WeatherHourlyItem, WeatherMidTermItem, WeatherState } from '../../types/weather';
import { findBestOutingWindow, firstOpenHour, outingHours, withoutNowRainChance } from '../../features/dashboard/bestOutingWindow';
import { badTimeText } from '../../features/dashboard/dayCapsules';
import { buildDefaultActivityGuides } from '../../features/dashboard/defaultActivityGuides';
import { buildHomeActivityGuideItems, type HomeActivityGuideItem } from '../../features/dashboard/homeActivityGuidePresenter';
import { getAirQualityGrade } from '../../features/airQuality/airQualityGrade';
import type { ToduPlan } from '../../features/todu/toduBrief';
import { addDays, toIsoDate } from '../../utils/date';
import { buildCalendarRiskByEvent, type CalendarLocationForecast } from '../calendar/calendarForecast';
import type { CalendarRiskResult } from '../calendar/calendarRiskEvaluator';
import { isDateInEventRange, makeCalendarId, nextWholeHourDateTime } from '../calendar/calendarUtils';
import type { AppActionIconName } from '../shared/AppActionIcon';
import { OutfitCardContainer, type OutfitFallbackLocation } from '../outfit/OutfitCard';
import { HomeActivityGuideList } from './HomeActivityGuideList';
import { HomeHeroBanner } from './HomeHeroBanner';
import { type HomeMapData, HomeMapPreview } from './HomeMapPreview';
import { HomeSectionTabBar, type HomeSectionKey } from './HomeSectionTabBar';
import { HomeNewsList } from './HomeNewsList';
import { spokenTime } from '../../features/todu/toduBrief';
import { setToduHome, setToduPlans } from '../../features/todu/toduSay';
import { hotPlaceEvent, openSlot } from '../../features/dashboard/hotPlaces';
import { forecastHour } from '../../features/dashboard/forecastHour';
import { rainOutlookText } from '../../features/dashboard/homeMetricPresenter';
import { getWeatherVisualKind } from '../../utils/weather';
import { useHotThemes } from './useHotPlaces';

const hourText = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

const HOME_SECTION_TABS: { icon: AppActionIconName; key: HomeSectionKey; label: string }[] = [
  { icon: 'schedule', key: 'guide', label: '일정 가이드' },
  { icon: 'news', key: 'news', label: '날씨 뉴스' },
  { icon: 'outfit', key: 'outfit', label: '추천 옷차림' },
  { icon: 'map', key: 'map', label: '날씨 지도' },
];

// 홈 탭: 위쪽 배너(HomeHeroBanner)와, 활동 가이드·추천 옷차림·날씨 지도를 탭으로 바꿔 보는 섹션을 묶습니다.
// 오늘 일정의 날씨 판단과 산책하기 좋은 시간은 여기서 한 번 계산해 가이드에 넘깁니다.
// 큰 지도에 갔다 오면 홈이 다시 그려져 고른 탭이 '일정 가이드'로 돌아가던 것. 큰 지도에 갔다 올 때만 기억하고,
// 다른 탭(캘린더·설정)으로 가면 resetHomeSection으로 처음 상태로 돌린다.
let lastHomeSection: HomeSectionKey = 'guide';
export function resetHomeSection() {
  lastHomeSection = 'guide';
}
// 토두 대화의 '자세히 볼래': 홈이 떠 있으면 바로 그 탭으로, 아니면 홈을 열 때 그 탭으로
let showHomeSection: ((key: HomeSectionKey) => void) | null = null;
export function openHomeSection(key: HomeSectionKey) {
  lastHomeSection = key;
  showHomeSection?.(key);
}
// 토두가 말할 오늘 옷차림 한 줄
const tellToduOutfit = (result: OutfitRecommendation | null) => {
  const clothes = result ? [result.outfit.outer[0], result.outfit.top[0], result.outfit.bottom[0]].filter(Boolean) : [];
  setToduHome({ outfit: clothes.length ? `${clothes.join(', ')} 어때요?` : undefined });
};

export function HomePanel({
  newsCity,
  currentPm10,
  currentPm25,
  currentO3,
  calendarEvents,
  eventLocationForecasts,
  onMoveCalendarEvent,
  onAddForDate,
  onAddToday,
  onOpenCalendarDraft,
  onOpenCalendar,
  onOpenMap,
  onOpenPlaces,
  outfitEnabled,
  placesStart,
  outfitFallbackLocation,
  hotPlaceCenter,
  hotPlaceIsHome,
  outfitFigure,
  outfitSensitivity,
  sensitiveMode = false,
  whoDust = false,
  map,
  hourlyItems,
  todayDustItems,
  pastItems,
  loadFailed = false,
  loading = false,
  dataResolved,
  weatherHourlyItems,
  weatherMidTermItems,
  weatherTodayPastItems,
  prediction,
  todayDateLabel,
  weather,
  yesterdayWeather,
}: {
  // 날씨 뉴스에서 먼저 보여 줄 지역(시·도).
  newsCity?: string;
  currentPm10?: number;
  currentPm25?: number;
  currentO3?: number;
  calendarEvents?: CalendarEvent[];
  eventLocationForecasts?: Record<string, CalendarLocationForecast>;
  onMoveCalendarEvent?: (event: CalendarEvent) => void;
  // 캘린더로 가서 그 날짜 창을 엶(날짜별 예보 아래·일정 가이드 아래 '+ 일정 추가', 입력 창은 안 엶).
  onAddForDate?: (date: string) => void;
  onAddToday?: () => void;
  // 추천 가이드의 동네 핫플을 눌러 바로 일정으로 넣음
  // 추천 장소를 누르면 시간·장소를 채운 일정 입력 창을 캘린더에서 엶(바로 저장하지 않음)
  onOpenCalendarDraft?: (event: CalendarEvent) => void;
  onOpenCalendar?: () => void;
  onOpenMap: () => void;
  // '방문해볼만한 곳'의 '더 보기'. x는 넘기던 가로 자리
  onOpenPlaces: (x: number) => void;
  // 더 보기에서 돌아왔을 때 이어서 보여 줄 가로 자리
  placesStart?: number;
  outfitEnabled: boolean;
  outfitFallbackLocation?: OutfitFallbackLocation;
  // 기준 지역 측정소 좌표: 추천 장소의 거리와 너무 먼 곳 빼기에 씀
  hotPlaceCenter?: { lat: number; lng: number } | null;
  // 내 위치 지역을 보는 중이면 가까운 곳, 아니면(검색한 지역) 방문 순위 높은 곳을 먼저 추천
  hotPlaceIsHome?: boolean;
  outfitFigure: OutfitFigure;
  outfitSensitivity: OutfitSensitivity;
  sensitiveMode?: boolean;
  // 설정에서 WHO 미세먼지 기준을 골랐을 때.
  whoDust?: boolean;
  map: HomeMapData;
  hourlyItems: HourlyDustItem[];
  // 오늘 지난 측정 + 남은 예측 미세먼지(배너의 오늘 최저·최고용).
  todayDustItems?: HourlyDustItem[];
  pastItems: PastDustItem[];
  // 서버에 연결하지 못해 보여줄 데이터가 없는 상태입니다. 단순히 아직 불러오는 중인 것과 구분합니다.
  loadFailed?: boolean;
  // 첫 불러오기(날씨까지)가 끝났는지. 배너의 '불러오는 중'/'자료 없음'을 가릅니다.
  dataResolved?: boolean;
  // 지역을 바꿔 새 데이터를 불러오는 중이면 배너 자리에 뼈대를 보여줍니다.
  loading?: boolean;
  weatherHourlyItems: WeatherHourlyItem[];
  weatherTodayPastItems?: WeatherHourlyItem[];
  weatherMidTermItems?: WeatherMidTermItem[];
  prediction: PredictionResponse | null;
  todayDateLabel: string;
  weather?: WeatherState | null;
  yesterdayWeather?: WeatherState | null;
}) {
  const reduceMotion = useReducedMotion();
  const [homeSectionTab, setHomeSectionTab] = useState<HomeSectionKey>(() => lastHomeSection);
  useEffect(() => { showHomeSection = setHomeSectionTab; return () => { showHomeSection = null; }; }, []);
  const homeSectionTabs = HOME_SECTION_TABS.filter((tab) => outfitEnabled || tab.key !== 'outfit');
  const activeHomeSection = homeSectionTabs.some((tab) => tab.key === homeSectionTab) ? homeSectionTab : 'guide';
  const activeHomeSectionIndex = Math.max(0, homeSectionTabs.findIndex((tab) => tab.key === activeHomeSection));
  const now = new Date();
  const nowHour = firstOpenHour(now);
  const clockHour = now.getHours();
  const rainTextItems = useMemo(() => withoutNowRainChance(weatherHourlyItems, todayDateLabel, clockHour), [clockHour, todayDateLabel, weatherHourlyItems]);
  const dayHours = useMemo(() => outingHours({
    dustItems: [...(todayDustItems ?? []), ...hourlyItems],
    fallbackPm10: currentPm10,
    sensitive: sensitiveMode,
    todayDateLabel,
    weatherItems: [...(weatherTodayPastItems ?? []), ...weatherHourlyItems],
    whoDust,
  }), [currentPm10, hourlyItems, sensitiveMode, todayDateLabel, todayDustItems, weatherHourlyItems, weatherTodayPastItems, whoDust]);
  const badTime = useMemo(() => badTimeText(outingHours({
    dustItems: [...(todayDustItems ?? []), ...hourlyItems],
    fallbackPm10: currentPm10,
    todayDateLabel,
    weatherItems: rainTextItems,
    whoDust,
  }), nowHour), [currentPm10, hourlyItems, nowHour, rainTextItems, todayDateLabel, todayDustItems, whoDust]);
  const bestOutingWindow = useMemo(() => findBestOutingWindow({ hours: dayHours, nowHour }), [dayHours, nowHour]);
  const todayCalendarEvents = useMemo(() => (calendarEvents ?? [])
    .filter((event) => isDateInEventRange(todayDateLabel, event))
    .sort((a, b) => a.time.localeCompare(b.time)), [calendarEvents, todayDateLabel]);
  const riskContext = useMemo(() => ({
    currentPm10,
    eventLocationForecasts,
    hourlyItems,
    prediction,
    sensitiveMode,
    todayDateLabel,
    weather,
    weatherHourlyItems,
    weatherMidTermItems,
    whoDust,
  }), [currentPm10, eventLocationForecasts, hourlyItems, prediction, sensitiveMode, todayDateLabel, weather, weatherHourlyItems, weatherMidTermItems, whoDust]);
  const activityGuideRiskByEvent = useMemo(() => buildCalendarRiskByEvent(todayCalendarEvents, riskContext), [riskContext, todayCalendarEvents]);
  const currentTimeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const activityGuideRows = useMemo(
    () => buildHomeActivityGuideItems(todayCalendarEvents, activityGuideRiskByEvent, todayDateLabel, currentTimeLabel, sensitiveMode, whoDust),
    [activityGuideRiskByEvent, currentTimeLabel, sensitiveMode, todayCalendarEvents, todayDateLabel, whoDust],
  );
  // 토두 저녁 예고용 내일 일정(내일 시작하는 것만)과 그때 날씨
  const tomorrowDateLabel = toIsoDate(addDays(new Date(`${todayDateLabel}T00:00:00`), 1));
  const tomorrowHours = useMemo(() => outingHours({ dustItems: hourlyItems, todayDateLabel: tomorrowDateLabel, weatherItems: weatherHourlyItems }), [hourlyItems, tomorrowDateLabel, weatherHourlyItems]);
  // 기상·수면 줄에 적을 오늘 날씨. 미세먼지는 그 시각 자료가 있을 때만(dayHours는 없으면 지금 값으로 채움)
  const frameHours = useMemo(() => outingHours({
    dustItems: [...(todayDustItems ?? []), ...hourlyItems],
    todayDateLabel,
    weatherItems: [...(weatherTodayPastItems ?? []), ...weatherHourlyItems],
  }), [hourlyItems, todayDateLabel, todayDustItems, weatherHourlyItems, weatherTodayPastItems]);
  const tomorrowCalendarEvents = useMemo(() => (calendarEvents ?? []).filter((event) => event.date === tomorrowDateLabel), [calendarEvents, tomorrowDateLabel]);
  const tomorrowRiskByEvent = useMemo(() => buildCalendarRiskByEvent(tomorrowCalendarEvents, riskContext), [riskContext, tomorrowCalendarEvents]);
  // 토두가 일정 전에 부르고 하루 요약·내일 예고를 말하도록 오늘·내일 일정(그날 시작하는 것만)과 그때 날씨를 넘김
  useEffect(() => {
    const toPlans = (events: CalendarEvent[], dateLabel: string, rows: HomeActivityGuideItem[], risks: Record<string, CalendarRiskResult>): ToduPlan[] => {
      const day = events.filter((event) => event.date === dateLabel);
      const startById = new Map(day.map((event) => [event.id, event.time]));
      // 하루 일정만 끝 시각을 넘김(여러 날 일정은 홈이 정한 완료 여부를 씀)
      const endById = new Map(day.filter((event) => !event.endDate || event.endDate === event.date).map((event) => [event.id, (event.endTime ?? event.time).slice(0, 5)]));
      return rows.flatMap((row) => {
        const start = startById.get(row.id);
        if (!start) return [];
        const risk = risks[row.id];
        const dust = getAirQualityGrade('pm10', risk?.pm10, whoDust);
        return [{
          canMove: !!row.moveSuggestion,
          done: row.isCompleted,
          dust: dust === 'bad' || dust === 'veryBad' || (sensitiveMode && dust === 'moderate'),
          end: endById.get(row.id),
          id: row.id,
          kind: row.activityType,
          move: row.moveSuggestion,
          moveTo: row.moveSuggestion && !row.moveSuggestion.date ? row.moveSuggestion.time : undefined,
          start,
          temp: risk?.temperature,
          title: row.title,
          weather: row.weatherKind,
        }];
      });
    };
    const tomorrowRows = buildHomeActivityGuideItems(tomorrowCalendarEvents, tomorrowRiskByEvent, tomorrowDateLabel, '00:00', sensitiveMode, whoDust);
    setToduPlans(
      toPlans(todayCalendarEvents, todayDateLabel, activityGuideRows, activityGuideRiskByEvent),
      toPlans(tomorrowCalendarEvents, tomorrowDateLabel, tomorrowRows, tomorrowRiskByEvent),
    );
  }, [activityGuideRiskByEvent, activityGuideRows, sensitiveMode, todayCalendarEvents, todayDateLabel, tomorrowCalendarEvents, tomorrowDateLabel, tomorrowRiskByEvent, whoDust]);
  // 토두가 '어디 가면 좋아?'에 답할 나가기 좋은 때
  useEffect(() => {
    setToduHome({ outing: bestOutingWindow ? `${spokenTime(hourText(bestOutingWindow.startHour))}부터 ${bestOutingWindow.endHour >= 24 ? '자정' : spokenTime(hourText(bestOutingWindow.endHour)).replace(bestOutingWindow.startHour >= 12 ? '오후 ' : '', '')}까지 나가기 좋아요` : undefined });
  }, [bestOutingWindow]);
  // 오늘 일정이 없을 때만 오늘 날씨로 실외·실내·이동 기본 가이드를 만듭니다.
  const defaultActivityGuides = useMemo(
    () => (activityGuideRows.length > 0 ? [] : buildDefaultActivityGuides({
      bestWindow: bestOutingWindow,
      currentPm10,
      nowHour,
      sensitive: sensitiveMode,
      todayDateLabel,
      weatherItems: rainTextItems,
      whoDust,
    })),
    [activityGuideRows.length, bestOutingWindow, currentPm10, nowHour, rainTextItems, sensitiveMode, todayDateLabel, whoDust],
  );
  // 추천 가이드: 일정이 있든 없든 테마마다 한 곳. 산책 좋은 시간이 있으면 바깥 명소, 없으면 실내.
  // 지금 비·눈이 오면 갈 곳 위에 '비는 아침 8시쯤 그쳐요' 한 줄을 두고 실내를 먼저 보여 줌(배너 비 효과와 같은 기준)
  const nowKind = getWeatherVisualKind(weather?.label);
  const rainNote = nowKind === 'rain' || nowKind === 'snow' || (weather?.rainMm ?? 0) >= 0.1
    ? rainOutlookText(weatherHourlyItems.map((item, index) => forecastHour(item, index, todayDateLabel, now)), now, weather ?? undefined)
    : undefined;
  // 지금 비가 오면 산책 좋은 시간이 있어도 실내 종류로 찾음('야경 명소'에 카페만 실내로 걸리던 문제)
  const walkWithPlace = rainNote ? null : bestOutingWindow;
  // 추천 장소 일정은 산책하기 좋은 시간에(이미 시작됐으면 다음 정시)
  const walkFrom = walkWithPlace && hourText(Math.max(walkWithPlace.startHour, Math.min(23, now.getHours() + 1)));
  const placeTime = walkFrom ?? hourText(now.getHours() + 1);
  const { loadMore: loadMoreHot, loading: hotLoading, themes: hotRows } = useHotThemes({
    center: hotPlaceCenter, day: todayDateLabel, home: !!hotPlaceIsHome, outdoor: !!walkWithPlace, raining: !!rainNote,
    // 산책 시간에 붙일 곳은 그 시간에 여는 곳만. 아니면 지금 나서서 닿을 다음 정시(밤 11시 넘으면 24:00)부터 여는 곳
    time: placeTime,
    until: walkWithPlace ? hourText(walkWithPlace.endHour) : undefined,
  });
  // 오늘 옷차림은 일정과 관계없이 지금부터 저녁까지를 하나의 외출로 보고 하루 날씨로 추천합니다.
  // 일정별 날씨는 위의 활동 가이드가 보여줍니다.
  const currentHour = now.getHours();
  const dayOutfitEvents = useMemo<CalendarEvent[]>(() => [{
    activityType: 'outdoor',
    date: todayDateLabel,
    endTime: currentHour < 21 ? '22:00' : '23:59',
    id: `day-outfit-${todayDateLabel}`,
    sensitive: false,
    time: `${String(currentHour).padStart(2, '0')}:00`,
    title: '외출',
  }], [currentHour, todayDateLabel]);
  // 홈 섹션 탭 전환: 밑줄은 고른 탭으로 미끄러지고, 새 내용은 이동한 방향에서 살짝 밀려 들어옵니다.
  // 내용 전환과 카드 높이 변화는 Reanimated로 화면 스레드에서 돌려, 탭을 바꿀 때 홈을 다시 그리는 JS 작업과 겹쳐도 끊기지 않게 합니다.
  const [sectionTabTouched, setSectionTabTouched] = useState(false);
  const sectionPaneDirection = useRef(1);
  const sectionPaneProgress = useSharedValue(1);
  const sectionPaneShift = useSharedValue(0);
  // 새 탭 내용이 화면에 그려지기 직전에 전환을 시작합니다(누른 순간에 시작하면 예전 내용이 먼저 움직임).
  const shownHomeSection = useRef(activeHomeSection);
  useLayoutEffect(() => {
    if (shownHomeSection.current === activeHomeSection) return;
    shownHomeSection.current = activeHomeSection;
    if (reduceMotion) return;
    sectionPaneShift.value = sectionPaneDirection.current * 16;
    sectionPaneProgress.value = 0;
    sectionPaneProgress.value = withTiming(1, { duration: 250, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) });
    sectionPaneShift.value = withTiming(0, { duration: 250, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) });
  }, [activeHomeSection, reduceMotion, sectionPaneProgress, sectionPaneShift]);
  const sectionPaneStyle = useAnimatedStyle(() => ({
    opacity: sectionPaneProgress.value,
    transform: [{ translateX: sectionPaneShift.value }],
  }));
  const selectHomeSection = (key: HomeSectionKey, index: number) => {
    if (key === activeHomeSection) return;
    sectionPaneDirection.current = index > activeHomeSectionIndex ? 1 : -1;
    setSectionTabTouched(true);
    lastHomeSection = key;
    setHomeSectionTab(key);
  };
  return (
    <View>
      <HomeHeroBanner
        coords={hotPlaceCenter}
        dustHourlyItems={todayDustItems}
        currentO3={currentO3}
        currentPm10={currentPm10}
        currentPm25={currentPm25}
        whoDust={whoDust}
        dataResolved={dataResolved}
        loadFailed={loadFailed}
        loading={loading}
        onAddForDate={onAddForDate}
        pastItems={pastItems}
        todayDateLabel={todayDateLabel}
        weather={weather}
        weatherHourlyItems={weatherHourlyItems}
        weatherTodayPastItems={weatherTodayPastItems}
        yesterdayWeather={yesterdayWeather}
      />

      {/* 활동 가이드·옷차림·날씨 지도를 한 섹션의 탭으로 봅니다. 탭을 바꿔도 내용은 숨기기만 해서 다시 불러오지 않습니다. */}
      <Reanimated.View
        layout={reduceMotion ? undefined : LinearTransition.duration(250).easing(ReanimatedEasing.out(ReanimatedEasing.cubic))}
        style={styles.homeSectionCard}
      >
        <HomeSectionTabBar
          activeIndex={activeHomeSectionIndex}
          activeKey={activeHomeSection}
          animateIcon={sectionTabTouched && !reduceMotion}
          onSelect={selectHomeSection}
          reduceMotion={reduceMotion}
          tabs={homeSectionTabs}
        />

        <Reanimated.View style={sectionPaneStyle}>
        <HomeActivityGuideList
          activityGuideRows={activityGuideRows}
          dayHours={frameHours}
          tomorrow={{ date: tomorrowDateLabel, hours: tomorrowHours }}
          whoDust={whoDust}
          badTime={rainNote ? undefined : badTime}
          bestOutingWindow={bestOutingWindow}
          placeTime={placeTime}
          todayDateLabel={todayDateLabel}
          defaultActivityGuides={defaultActivityGuides}
          hidden={activeHomeSection !== 'guide'}
          onMoveCalendarEvent={onMoveCalendarEvent}
          onAddToday={onAddToday}
          hotGroups={hotRows}
          hotLoading={hotLoading}
          onMoreHotPlaces={loadMoreHot}
          onOpenPlaces={onOpenPlaces}
          placesStart={placesStart}
          hotRegion={outfitFallbackLocation}
          rainNote={rainNote}
          onAddHotPlace={onOpenCalendarDraft ? (place) => onOpenCalendarDraft(hotPlaceEvent(place, openSlot(place.info, walkFrom ? { date: todayDateLabel, time: walkFrom } : nextWholeHourDateTime(todayDateLabel)), !place.indoor, makeCalendarId(), outfitFallbackLocation)) : undefined}
          onOpenCalendar={onOpenCalendar}
          todayCalendarEvents={todayCalendarEvents}
          suggestWalk={!!calendarEvents && calendarEvents.length === 0}
        />


        {outfitEnabled && (
          <View style={activeHomeSection !== 'outfit' && styles.homeSectionHidden}>
            <Text numberOfLines={1} style={styles.homeSectionMeta}>
              {`지금부터 ${dayOutfitEvents[0].endTime === '23:59' ? '자정' : '밤 10시'}까지 날씨를 반영했어요`}
            </Text>
            <OutfitCardContainer enabled={outfitEnabled} events={dayOutfitEvents} fallbackLocation={outfitFallbackLocation} figure={outfitFigure} onResult={tellToduOutfit} sensitivity={outfitSensitivity} showBothFigures />
          </View>
        )}

        <HomeMapPreview active={activeHomeSection === 'map'} map={map} onOpenMap={onOpenMap} weather={weather} />
        <HomeNewsList active={activeHomeSection === 'news'} city={newsCity} />
        </Reanimated.View>
      </Reanimated.View>
    </View>
  );
}

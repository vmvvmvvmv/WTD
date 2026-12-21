import { Text, View } from 'react-native';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Reanimated, { Easing as ReanimatedEasing, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { styles } from '../../styles/appStyles';
import type { CalendarEvent } from '../../types/calendar';
import type { HourlyDustItem, PastDustItem, PredictionResponse } from '../../types/dust';
import type { OutfitFigure, OutfitSensitivity } from '../../types/outfit';
import type { WeatherHourlyItem, WeatherMidTermItem, WeatherState } from '../../types/weather';
import { findBestOutingWindow, firstOpenHour } from '../../features/dashboard/bestOutingWindow';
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
import { HomeMapPreview } from './HomeMapPreview';
import { HomeSectionTabBar, type HomeSectionKey } from './HomeSectionTabBar';
import { HomeNewsList } from './HomeNewsList';
import { setToduPlans } from '../../features/todu/toduSay';
import { hotPlaceEvent } from '../../features/dashboard/hotPlaces';
import { rainOutlookText } from '../../features/dashboard/homeMetricPresenter';
import { toNumber } from '../../utils/format';
import { getWeatherVisualKind } from '../../utils/weather';
import { useHotThemes } from './useHotPlaces';

const HOME_SECTION_TABS: { icon: AppActionIconName; key: HomeSectionKey; label: string }[] = [
  { icon: 'schedule', key: 'guide', label: '일정 가이드' },
  { icon: 'news', key: 'news', label: '날씨 뉴스' },
  { icon: 'outfit', key: 'outfit', label: '추천 옷차림' },
  { icon: 'map', key: 'map', label: '날씨 지도' },
];

// 홈 탭: 위쪽 배너(HomeHeroBanner)와, 활동 가이드·추천 옷차림·날씨 지도를 탭으로 바꿔 보는 섹션을 묶습니다.
// 오늘 일정의 날씨 판단과 산책하기 좋은 시간은 여기서 한 번 계산해 배너와 가이드가 같이 씁니다.
// 큰 지도에 갔다 오면 홈이 다시 그려져 고른 탭이 '일정 가이드'로 돌아가던 것. 큰 지도에 갔다 올 때만 기억하고,
// 다른 탭(캘린더·설정)으로 가면 resetHomeSection으로 처음 상태로 돌린다.
let lastHomeSection: HomeSectionKey = 'guide';
export function resetHomeSection() {
  lastHomeSection = 'guide';
}

export function HomePanel({
  newsCity,
  tabBarTop,
  currentPm10,
  currentPm25,
  currentO3,
  calendarEvents,
  eventLocationForecasts,
  onDeleteCalendarEvent,
  onMoveCalendarEvent,
  onAddForDate,
  onAddToday,
  onOpenCalendarDraft,
  onDeleteFollowingCalendarEvents,
  onOpenCalendar,
  onOpenMap,
  outfitEnabled,
  outfitFallbackLocation,
  hotPlaceCenter,
  hotPlaceIsHome,
  outfitFigure,
  outfitSensitivity,
  sensitiveMode = false,
  whoDust = false,
  mapPreviewUrl,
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
  tabBarTop?: number;
  currentPm10?: number;
  currentPm25?: number;
  currentO3?: number;
  calendarEvents?: CalendarEvent[];
  eventLocationForecasts?: Record<string, CalendarLocationForecast>;
  onDeleteCalendarEvent?: (eventId: string) => void;
  onMoveCalendarEvent?: (event: CalendarEvent) => void;
  onDeleteFollowingCalendarEvents?: (event: CalendarEvent) => void;
  // 캘린더로 가서 그 날짜 창을 엶(날짜별 예보 아래·일정 가이드 아래 '+ 일정 추가', 입력 창은 안 엶).
  onAddForDate?: (date: string) => void;
  onAddToday?: () => void;
  // 추천 가이드의 동네 핫플을 눌러 바로 일정으로 넣음
  // 추천 장소를 누르면 시간·장소를 채운 일정 입력 창을 캘린더에서 엶(바로 저장하지 않음)
  onOpenCalendarDraft?: (event: CalendarEvent) => void;
  onOpenCalendar?: () => void;
  onOpenMap: () => void;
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
  mapPreviewUrl: string;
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
  const homeSectionTabs = HOME_SECTION_TABS.filter((tab) => outfitEnabled || tab.key !== 'outfit');
  const activeHomeSection = homeSectionTabs.some((tab) => tab.key === homeSectionTab) ? homeSectionTab : 'guide';
  const activeHomeSectionIndex = Math.max(0, homeSectionTabs.findIndex((tab) => tab.key === activeHomeSection));
  const now = new Date();
  const nowHour = firstOpenHour(now);
  const bestOutingWindow = useMemo(() => findBestOutingWindow({
    dustItems: hourlyItems,
    fallbackPm10: currentPm10,
    nowHour,
    sensitive: sensitiveMode,
    todayDateLabel,
    weatherItems: weatherHourlyItems,
    whoDust,
  }), [currentPm10, hourlyItems, nowHour, sensitiveMode, todayDateLabel, weatherHourlyItems, whoDust]);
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
  // 오늘 일정이 없을 때만 오늘 날씨로 실외·실내·이동 기본 가이드를 만듭니다.
  const defaultActivityGuides = useMemo(
    () => (activityGuideRows.length > 0 ? [] : buildDefaultActivityGuides({
      bestWindow: bestOutingWindow,
      currentPm10,
      nowHour,
      sensitive: sensitiveMode,
      todayDateLabel,
      weatherItems: weatherHourlyItems,
      whoDust,
    })),
    [activityGuideRows.length, bestOutingWindow, currentPm10, nowHour, sensitiveMode, todayDateLabel, weatherHourlyItems, whoDust],
  );
  // 일정이 없으면 추천 가이드: 동네 핫플(리뷰 많은 순). 산책 좋은 시간이 있으면 바깥 명소, 없으면 실내.
  // 오늘 일정이 있으면 추천 가이드는 접힌 한 줄로, 펼쳤을 때만 검색함
  const [hotExpanded, setHotExpanded] = useState(false);
  // 지금 비·눈이 오면 추천 가이드 위에 '비는 아침 8시쯤 그쳐요' 한 줄을 두고 실내를 먼저 보여 줌(배너 비 효과와 같은 기준)
  const nowKind = getWeatherVisualKind(weather?.label);
  const rainNote = nowKind === 'rain' || nowKind === 'snow' || (weather?.rainMm ?? 0) >= 0.1
    ? rainOutlookText(weatherHourlyItems.map((item) => {
      const kind = getWeatherVisualKind(item.label);
      return {
        date: item.date || item.measuredAt?.slice(0, 10) || '',
        hour: item.hour?.slice(0, 5) || item.measuredAt?.slice(11, 16) || '--:--',
        isRainy: kind === 'rain' || kind === 'snow' || (toNumber(item.rain_probability) ?? 0) >= 60 || (toNumber(item.rain_mm) ?? 0) > 0,
        label: item.label,
      };
    }), now, weather ?? undefined)
    : undefined;
  // 지금 비가 오면 산책 좋은 시간이 있어도 실내 종류로 찾음('야경 명소'에 카페만 실내로 걸리던 문제)
  // 테마 칩. 칩을 누르거나 목록을 옆으로 넘기면 바뀜
  const [themePage, setThemePage] = useState({ key: '', page: 0 });
  const { loading: hotLoading, themes: hotRows } = useHotThemes({
    center: hotPlaceCenter, day: todayDateLabel, enabled: activityGuideRows.length === 0 || hotExpanded, home: !!hotPlaceIsHome, outdoor: !!bestOutingWindow && !rainNote, raining: !!rainNote,
  });
  // 지역이나 테마가 바뀌면 칩과 목록이 함께 첫 테마로(칩만 전에 고른 자리에 남아 목록과 어긋났음)
  const hotKey = `${hotPlaceCenter?.lat},${hotPlaceCenter?.lng}|${hotRows.map((theme) => theme.kind).join()}`;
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
        dustHourlyItems={todayDustItems}
        bestOutingWindow={bestOutingWindow}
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
          defaultActivityGuides={defaultActivityGuides}
          hidden={activeHomeSection !== 'guide'}
          onDeleteCalendarEvent={onDeleteCalendarEvent}
          onMoveCalendarEvent={onMoveCalendarEvent}
          onDeleteFollowingCalendarEvents={onDeleteFollowingCalendarEvents}
          onAddToday={onAddToday}
          hotGroups={hotRows}
          hotLoading={hotLoading}
          hotRegion={outfitFallbackLocation}
          hotKey={hotKey}
          hotPage={themePage.key === hotKey ? themePage.page : 0}
          onChangeHotPage={(page) => setThemePage({ key: hotKey, page })}
          rainNote={rainNote}
          hotExpanded={hotExpanded}
          onToggleHot={() => {
            // 접으면 목록이 사라져 다시 펼 때 첫 장부터라 칩도 처음으로
            setThemePage({ key: '', page: 0 });
            setHotExpanded((value) => !value);
          }}
          onAddHotPlace={onOpenCalendarDraft ? (place) => onOpenCalendarDraft(hotPlaceEvent(place, defaultPlaceSlot(todayDateLabel), !place.indoor, makeCalendarId(), outfitFallbackLocation)) : undefined}
          onOpenCalendar={onOpenCalendar}
          todayCalendarEvents={todayCalendarEvents}
        />


        {outfitEnabled && (
          <View style={activeHomeSection !== 'outfit' && styles.homeSectionHidden}>
            <Text numberOfLines={1} style={styles.homeSectionMeta}>
              {`지금부터 ${dayOutfitEvents[0].endTime === '23:59' ? '자정' : '밤 10시'}까지 날씨를 반영했어요`}
            </Text>
            <OutfitCardContainer enabled={outfitEnabled} events={dayOutfitEvents} fallbackLocation={outfitFallbackLocation} figure={outfitFigure} sensitivity={outfitSensitivity} showBothFigures />
          </View>
        )}

        <HomeMapPreview active={activeHomeSection === 'map'} mapPreviewUrl={mapPreviewUrl} onOpenMap={onOpenMap} tabBarTop={tabBarTop} />
        <HomeNewsList active={activeHomeSection === 'news'} city={newsCity} />
        </Reanimated.View>
      </Reanimated.View>
    </View>
  );
}

// 추천 가이드에서 만드는 일정: 시간을 정해 주지 않고 보통 새 일정처럼 다음 정시부터 1시간(입력 창에서 고침)
const defaultPlaceSlot = (today: string) => {
  const { date, time } = nextWholeHourDateTime(today);
  const hour = Number(time.slice(0, 2));
  return { date, endTime: hour >= 23 ? '23:59' : `${String(hour + 1).padStart(2, '0')}:00`, time };
};

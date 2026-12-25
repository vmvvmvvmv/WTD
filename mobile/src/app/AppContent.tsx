import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarPanel } from '../components/calendar/CalendarPanel';
import { HomeHeader } from '../components/home/HomeHeader';
import { HomePanel, openHomeSection, resetHomeSection } from '../components/home/HomePanel';
import { HomeRegionSearchPanel } from '../components/home/HomeRegionSearchPanel';
import { useRegionTransition } from '../components/home/useRegionTransition';
import { FullMapScreen } from '../components/map/FullMapScreen';
import { useMapSearch } from '../components/map/useMapSearch';
import { useWalkLog } from '../features/walk/useWalkLog';
import { askWalkPermissionSettings } from '../components/health/askWalk';
import { HealthPanel } from '../components/health/HealthPanel';
import { WalkDialog, type WalkDialogMode } from '../components/health/WalkDialog';
import { outingHours } from '../features/dashboard/bestOutingWindow';
import { type WalkTip, walkTip } from '../features/walk/walkTip';
import { walkRows } from '../features/walk/walkViews';
import { addDays as addCalendarDays, makeCalendarId } from '../components/calendar/calendarUtils';
import { normalizeLatLng } from '../utils/geo';
import { stationRegionName, type RegionSearchResult } from '../features/region/regionPlaceSearch';
import { useRegionPlaceSearch } from '../features/region/useRegionPlaceSearch';
import { useMapTabLifecycle } from '../components/map/useMapTabLifecycle';
import { RegionPanel } from '../components/settings/RegionPanel';
import { RecommendScreen } from '../components/recommend/RecommendScreen';
import { DoodleIcon } from '../components/shared/DoodleIcon';
import { WidgetSettingsScreen } from '../components/settings/WidgetSettingsScreen';
import { refreshStatusBarWeather, refreshWidget } from '../widget/refreshWidget';
import { setWidgetPreviewScene } from '../widget/widgetPreviewScene';
import { BottomToast } from '../components/shared/BottomToast';
import { askConfirm, ConfirmHost } from '../components/shared/ConfirmSheet';
import { NotificationChoiceSheet } from '../components/shared/NotificationChoiceSheet';
import { LocationGate } from '../components/shared/LocationGate';
import { tutorialTarget, UsageGuide, WelcomeBanner } from '../components/shared/TutorialTour';
import { ScreenTransition, WeatherBackdrop } from '../components/shared/ScreenChrome';
import { IS_EXPO_GO } from '../config/runtime';
import { DEFAULT_OUTFIT_SETTINGS, DEFAULT_REGION_STATE } from '../constants/dust';
import { useCalendarEvents } from '../features/calendar/useCalendarEvents';
import { useCalendarLocationForecasts } from '../features/calendar/useCalendarLocationForecasts';
import { useCalendarReminderSync } from '../features/calendar/useCalendarReminderSync';
import { useDashboardData } from '../features/dashboard/useDashboardData';
import { useRegions } from '../features/region/useRegions';
import { useStations } from '../features/stations/useStations';
import { AppTabBar } from '../navigation/AppTabBar';
import { TAB_BAR_CORNER, tabBarOnContentSize, tabBarOnLayout, tabBarOnScroll } from '../navigation/tabBarAutoHide';
import { useNotificationSettings } from '../notifications/useNotificationSettings';
import { loadStoredAppState, saveOutfitSettings, saveTutorialSeen } from '../storage/appStorage';
import { loadCalendarDefaultLead } from '../features/calendar/calendarDefaultLead';
import { styles } from '../styles/appStyles';
import type { CalendarEvent } from '../types/calendar';
import type { StationDustItem } from '../types/dust';
import type { TabKey } from '../types/navigation';
import type { OutfitSettings } from '../types/outfit';
import type { RegionState } from '../types/region';
import { isSameRegion, regionName } from '../features/region/regionUtils';
import { toNumber } from '../utils/format';
import { useTodayLabel } from '../utils/useTodayLabel';
import { toIsoDate } from '../utils/date';
import { useAppMapUrls } from './useAppMapUrls';
import { useAppNavigationEvents } from './useAppNavigationEvents';
import { getHomeWeatherMotionKind } from '../components/home/HomeWeatherScene';
import { useAppTutorial } from './useAppTutorial';
import { useToast } from './useToast';
import { accentTone, applyAccentPalette } from '../theme/appTheme';
import { SCENE_ACCENT, SceneInkContext, sceneInk, WEATHER_SCENE_COLORS, weatherScene } from '../theme/weatherTheme';
import { weatherIconKind } from '../components/shared/WeatherIcon';
import type { GestureResponderEvent, ScrollViewInstance } from 'react-native';
import { emitTodu } from '../features/todu/toduEvents';
import { TODU_ROOM } from '../features/todu/toduWalk';
import { useToduStore } from '../features/todu/toduSay';

const REGION_NOTICE_MS = 4000;
const FIRST_LOCATION_WAIT_MS = 5000;

// 화면 어디를 누르든 토두가 쳐다봄(누른 걸 가로채지 않고 위치만 알림)
const noteTouch = (event: GestureResponderEvent) => emitTodu({ kind: 'touch', x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });

// 탭 이동, 화면 사이 연결(지역 전환·검색 패널·토스트), 저장된 설정 복원을 맡는 최상위 화면입니다.
// 데이터와 상태는 기능별 훅이 관리합니다: 지역(useRegions), 측정소(useStations), 홈 데이터(useDashboardData),
// 일정(useCalendarEvents), 알림(useNotificationSettings), 지도 검색(useMapSearch).

export function AppContent() {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [draftFromTab, setDraftFromTab] = useState<TabKey>('home');
  // 홈 '더 보기'로 일정 추천을 열었을 때 보던 자리(세로 y, 장소 줄 가로 x). 뒤로 오면 그 자리로.
  const [homeReturn, setHomeReturn] = useState<{ x: number; y: number } | null>(null);
  const homeScrollY = useRef(0);
  const { height: windowHeight } = useWindowDimensions();
  // 설정을 연 탭(홈·건강). 설정에서 뒤로 가면 여기로 돌아간다.
  const [settingsFromTab, setSettingsFromTab] = useState<TabKey>('home');
  // 홈 '오늘 일정' 카드의 추가 버튼으로 캘린더를 열면, 오늘 창과 일정 추가 메뉴를 펼친 채로 엽니다.
  // 캘린더 탭에서 일정 입력 창을 열 날짜(홈 '오늘 일정 추가'·날씨 줄의 날짜, 달력 위젯 +).
  const [calendarAddDate, setCalendarAddDate] = useState<string | null>(null);
  const [calendarDraftEvent, setCalendarDraftEvent] = useState<CalendarEvent | null>(null);
  const [calendarOpenDate, setCalendarOpenDate] = useState<string | null>(null);
  // 달력 위젯의 ⚙로 열리는 '위젯 설정' 화면.
  const [widgetSettingsOpen, setWidgetSettingsOpen] = useState(false);
  const toduShown = useToduStore().prefs.show;
  const [showFavoritePicker, setShowFavoritePicker] = useState(false);
  const [showHomeRegionSearch, setShowHomeRegionSearch] = useState(false);
  const [homeRegionSearchText, setHomeRegionSearchText] = useState('');
  const [outfitSettings, setOutfitSettings] = useState<OutfitSettings>(DEFAULT_OUTFIT_SETTINGS);
  const { showToast: setNotificationMessage, toast } = useToast();
  const [hasLoadedRegionStore, setHasLoadedRegionStore] = useState(false);
  // 일정은 불러오기가 통째로 실패해도 저장되게 따로 둔다(저장 때 파일을 다시 읽어 기존 일정을 되찾는다).
  const [hasLoadedCalendarStore, setHasLoadedCalendarStore] = useState(false);
  const hasTriedInitialLocationRef = useRef(false);
  // 첫 실행이라 위치 확인을 시작 화면의 버튼 뒤로 미뤘으면 true.
  const locationDeferredRef = useRef(false);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const {
    calendarTipSeen, closeTutorialForNow, dismissCalendarTip, finishTutorial, finishTutorialWithHint, firstEventPending, hydrate: hydrateTutorial,
    onEditorClosed, onEventSaved, setTutorialMode, startFirstEvent, tutorialMode,
  } = useAppTutorial({ askNotifications: () => askNotificationChoice(), notify: setNotificationMessage, openCalendarAdd: () => setCalendarAddDate(toIsoDate(new Date())), switchTab: (tab) => switchTab(tab) });
  useAppNavigationEvents(activeTab, setActiveTab, setNotificationMessage, {
    openCalendarAdd: () => setCalendarAddDate(toIsoDate(new Date())),
    openCalendarDate: setCalendarOpenDate,
    openWidgetSettings: () => setWidgetSettingsOpen(true),
  });

  const todayDateLabel = useTodayLabel();
  const regionTransition = useRegionTransition();

  const {
    events: calendarEvents,
    eventsUnreadable: calendarEventsUnreadable,
    hydrateEvents: hydrateCalendarEvents,
    addEvent: addCalendarEvent,
    addEvents: addCalendarEvents,
    removeEvent: removeCalendarEvent,
    removeFollowingEvents: removeFollowingCalendarEvents,
    updateEvent: updateCalendarEvent,
    updateEventSeries: updateCalendarEventSeries,
  } = useCalendarEvents(hasLoadedCalendarStore, setNotificationMessage);
  const { ensureMapStations, isLoadingStations, loadStations, mapStations, refreshStations, setStationItems, stationItems } = useStations();
  const {
    favoriteRegions,
    gpsRegion,
    hydrate: hydrateRegions,
    isLocating,
    locateNearestRegion,
    locationMessage,
    removeFavorite: removeFavoriteRegion,
    selectedRegion,
    setLocationMessage,
    setSelectedRegion,
    toggleFavorite: toggleFavoriteRegion,
  } = useRegions(hasLoadedRegionStore, setNotificationMessage);
  const {
    clear: clearDashboard,
    currentItem,
    error,
    hourlyItems,
    todayDustItems,
    isRefreshingCurrent,
    loadCurrentDust,
    loadDashboard,
    pastItems,
    prediction,
    weather,
    weatherHourlyItems,
    weatherForecastResolved,
    weatherMidTermItems,
    weatherTodayPastItems,
    yesterdayWeather,
  } = useDashboardData({
    autoRefresh: activeTab === 'home',
    onSettled: () => regionTransition.finish(),
    selectedRegion,
    setStationItems,
    stationItems,
    todayDateLabel,
  });

  // 현재 선택 지역과 불러온 데이터에서 UI 색상과 표시값을 계산합니다.
  const latestPastItem = pastItems[pastItems.length - 1];
  const currentPm10 = toNumber(currentItem?.pm10Value) ?? toNumber(latestPastItem?.pm10Value);
  const currentPm25 = toNumber(currentItem?.pm25Value) ?? toNumber(latestPastItem?.pm25Value);
  const currentO3 = toNumber(currentItem?.o3Value) ?? toNumber(latestPastItem?.o3Value);
  // 홈·캘린더·설정 맨 위(상태 표시줄 자리와 머리)는 지금 날씨 색을 따른다. 아래 카드는 흰색 그대로.
  const topScene = weatherScene(weatherIconKind(weather?.label, weather?.windSpeed), new Date().getHours());
  const topThemeColor = WEATHER_SCENE_COLORS[topScene];
  const topInk = sceneInk(topScene);
  // 강조색(아이콘·탭 바·버튼·링크)을 지금 장면 색으로 맞춘다. 아래 화면들은 이 렌더에서 바뀐 값을 읽는다.
  applyAccentPalette(SCENE_ACCENT[topScene]);
  // 위젯 목록 미리보기 그림도 지금 날씨로(날씨를 받은 뒤에만).
  useEffect(() => { if (weather?.label) setWidgetPreviewScene(topScene); }, [topScene, weather?.label]);
  // 앱에서 지역을 바꾸거나 날씨를 새로 받으면 위젯도 같게 맞춘다(30분 갱신만 기다리면 앱과 위젯 온도·동네가 달라 보였다).
  const widgetKey = weather?.label ? `${selectedRegion?.label ?? gpsRegion?.label}|${weather.temperature}|${weather.label}` : '';
  useEffect(() => { if (widgetKey) void refreshWidget(); }, [widgetKey]);
  const safeAreaInsets = useSafeAreaInsets();
  const themedStatusArea = <View style={{ backgroundColor: topThemeColor, height: safeAreaInsets.top }} />;
  const calendarLocationForecasts = useCalendarLocationForecasts(calendarEvents, hasLoadedRegionStore, todayDateLabel);
  const {
    askChoice: askNotificationChoice,
    choiceSheet: notificationChoiceSheet,
    permissionAllowed: notificationsAllowed,
    askAfterSave: askNotificationsAfterSave,
    settings: notificationSettings,
    hydrate: hydrateNotificationSettings,
    isSaving: isSavingNotificationSettings,
    setFixedRegion: setNotificationFixedRegion,
    updateSetting: updateNotificationSetting,
  } = useNotificationSettings(hasLoadedRegionStore, gpsRegion ?? selectedRegion, calendarEvents, todayDateLabel, setNotificationMessage);

  // 알림(특보·미세먼지·아침 날씨)은 현재 위치 기준이다. 시작할 때는 아래 첫 위치 찾기가 하고,
  // 백그라운드에 있다가 돌아오면 권한이 이미 있을 때만 조용히 갱신한다. 화면의 선택 지역은 바꾸지 않는다.
  // 10분 안에 알던 위치는 그대로 쓰고 같은 지역이면 다시 등록하지 않아서, 자주 돌아와도 비용이 거의 없다.
  useEffect(() => {
    if (!hasLoadedRegionStore) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void locateNearestRegion({ ensureMapStations, silent: true });
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoadedRegionStore]);
  // 알림창 날씨를 켜고 끄면 바로 띄우거나 지운다. 그 뒤로는 위젯을 새로 그릴 때와 백그라운드 작업 때 같이 바뀐다.
  const statusBarWeatherOn = notificationSettings.enabled && notificationSettings.statusBarWeather;
  useEffect(() => {
    if (!hasLoadedRegionStore) return;
    void refreshStatusBarWeather(statusBarWeatherOn).catch((error: unknown) => {
      if (error instanceof Error) setNotificationMessage(error.message);
    });
  }, [hasLoadedRegionStore, setNotificationMessage, statusBarWeatherOn]);
  useCalendarReminderSync(calendarEvents, hasLoadedRegionStore, notificationSettings.enabled && notificationSettings.calendarReminders && tutorialMode !== 'notify', {
    currentPm10,
    eventLocationForecasts: calendarLocationForecasts,
    hourlyItems,
    prediction,
    sensitiveMode: outfitSettings.sensitiveMode,
    todayDateLabel,
    whoDust: outfitSettings.whoDustStandard,
    weather,
    weatherHourlyItems,
    weatherMidTermItems,
  }, statusBarWeatherOn, notificationsAllowed);
  // 스크롤 제어와 탭 이동 감지를 위한 ref입니다.
  const mainScrollRef = useRef<ScrollViewInstance>(null);
  const previousTabRef = useRef<TabKey>(activeTab);

  // 홈의 즐겨찾기/지역 검색 패널 등장 애니메이션 값입니다.
  const homePanelOpacity = useState(() => new Animated.Value(0))[0];
  const homePanelTranslateY = useState(() => new Animated.Value(-8))[0];
  const homePanelAnimation = { opacity: homePanelOpacity, translateY: homePanelTranslateY };

  const mapSearch = useMapSearch(mapStations, gpsRegion, hasLoadedRegionStore, activeTab === 'map');
  const { findStationForRegion, mapMarkerMode, setMapRecentSearches, setMapViewKey } = mapSearch;
  const { handleMapMessage } = useMapTabLifecycle(mapSearch, activeTab, () => switchTab('home'));

  // 홈 화면 지역 검색어에 맞는 측정소 후보를 계산합니다.
  // 내 GPS 지역(없으면 지금 기준 지역) 측정소에서 가까운 결과부터 보여 줍니다.
  const homeSearchRegion = gpsRegion ?? selectedRegion;
  const homeSearchOriginStation = findStationForRegion(homeSearchRegion);
  const homeSearchCoords = normalizeLatLng(homeSearchOriginStation?.lat, homeSearchOriginStation?.lng);
  const walkLog = useWalkLog({ events: calendarEvents, home: homeSearchCoords, loaded: hasLoadedCalendarStore, unreadable: calendarEventsUnreadable });
  const [walkDialog, setWalkDialog] = useState<WalkDialogMode | null>(null);
  // 권한을 받아 켜지면 같은 창이 몸무게로 이어진다. 건너뛰어도 켜진 채로 걸음만 센다.
  const enableWalk = async (retry = true) => {
    const answer = await walkLog.enable(walkLog.kg);
    setWalkDialog(answer === 'on' ? 'weight' : null);
    if (answer === 'blocked' && retry) askWalkPermissionSettings(() => void enableWalk(false));
  };
  const toggleWalk = () => {
    if (!walkLog.enabled) setWalkDialog('on');
    else if (walkLog.blocked) askWalkPermissionSettings(walkLog.refresh, () => void walkLog.disable());
    else setWalkDialog('off');
  };
  const healthRows = useMemo(() => walkRows(walkLog.records, calendarEvents, walkLog.kg), [calendarEvents, walkLog.kg, walkLog.records]);
  // 건강 탭의 '걷기 좋은 시간'. 내일 미세먼지는 시간별 예보가 없으면 하루 예보값
  const healthTip = () => {
    const tomorrow = addCalendarDays(todayDateLabel, 1);
    const tomorrowPm10 = prediction?.predictions?.[prediction.future_dates?.indexOf(tomorrow) ?? -1];
    const hoursOf = (date: string, fallbackPm10?: number) => ({
      date,
      hours: outingHours({ dustItems: hourlyItems, fallbackPm10, sensitive: outfitSettings.sensitiveMode, todayDateLabel: date, weatherItems: weatherHourlyItems, whoDust: outfitSettings.whoDustStandard }),
    });
    return walkTip({ clockHour: new Date().getHours(), today: hoursOf(todayDateLabel, currentPm10), tomorrow: hoursOf(tomorrow, tomorrowPm10) });
  };
  const addWalk = (tip: WalkTip) => openCalendarDraft({
    activityType: 'outdoor',
    date: tip.date,
    endDate: tip.date,
    endTime: `${String(tip.endHour).padStart(2, '0')}:00`,
    id: makeCalendarId(),
    sensitive: false,
    time: `${String(tip.startHour).padStart(2, '0')}:00`,
    title: '산책',
  });
  const homeRegionSearch = useRegionPlaceSearch(
    homeRegionSearchText,
    mapStations,
    homeSearchCoords && { ...homeSearchCoords, areaName: homeSearchRegion ? `${homeSearchRegion.city} ${homeSearchRegion.region}` : undefined },
  );

  // 설정 > 알림 지역 검색: 홈 지역 검색과 같은 방식, 고르면 그 지역으로 알림 지역을 고정한다.
  const [notificationRegionSearchText, setNotificationRegionSearchText] = useState('');
  const notificationRegionSearch = useRegionPlaceSearch(
    notificationRegionSearchText,
    mapStations,
    homeSearchCoords && { ...homeSearchCoords, areaName: homeSearchRegion ? `${homeSearchRegion.city} ${homeSearchRegion.region}` : undefined },
  );

  const { calendarDefaultLocation, calendarMapPickerUrl, homeMapPreviewCoords } = useAppMapUrls({
    findStationForRegion, gpsRegion, selectedRegion,
  });
  const homeMapData = {
    center: homeMapPreviewCoords,
    isHomeRegion: !!homeSearchRegion && !!selectedRegion && isSameRegion(homeSearchRegion, selectedRegion),
    onRefreshStations: () => void refreshStations(),
    stations: mapStations,
  };

  const refreshWidgetAfterOutfitSaveRef = useRef(false);
  const updateOutfitSetting = <K extends keyof OutfitSettings>(key: K, value: OutfitSettings[K]) => {
    setOutfitSettings((current) => ({ ...current, [key]: value }));
    // WHO 기준·민감군 모드는 위젯 판단에도 쓰여서, 저장이 끝나면 위젯을 바로 다시 그린다(30분 갱신을 기다리지 않게).
    if (key === 'whoDustStandard' || key === 'sensitiveMode') refreshWidgetAfterOutfitSaveRef.current = true;
  };

  const closeHomeRegionPanels = () => {
    setShowFavoritePicker(false);
    setShowHomeRegionSearch(false);
    setHomeRegionSearchText('');
  };

  // 홈 기준 지역을 바꾸고 관련 화면 데이터를 새로 불러올 준비를 합니다.
  // '○○ 기준으로 바꿨어요'는 바꾼 직후에만 필요한 안내라 잠깐 보이고 사라진다(설정 맨 위에 계속 남아 있었음). 위치 오류 안내는 그대로 남김.
  const regionNoticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(regionNoticeTimer.current), []);
  const regionChanges = useRef(0);
  const applyRegion = (region: RegionState, message?: string) => {
    regionChanges.current += 1;
    closeHomeRegionPanels();
    if (message) {
      setLocationMessage(message);
      clearTimeout(regionNoticeTimer.current);
      regionNoticeTimer.current = setTimeout(() => setLocationMessage((current) => (current === message ? '' : current)), REGION_NOTICE_MS);
    }
    if (selectedRegion && isSameRegion(region, selectedRegion)) {
      // 같은 측정소를 다른 이름으로 고름('상리' → '고성군'): 자료는 그대로, 보이는 이름만 바꾼다.
      if (region.name !== selectedRegion.name) setSelectedRegion(region);
      if (!currentItem || !prediction || pastItems.length === 0) {
        regionTransition.start();
        void loadDashboard();
      } else {
        regionTransition.finish();
      }
      return;
    }
    regionTransition.start();
    setSelectedRegion(region);
    clearDashboard();
  };

  // 현재 GPS 좌표와 가장 가까운 측정소를 찾아 앱의 기준 지역으로 설정합니다.
  // GPS 좌표는 기기 안에서 측정소를 고르는 데만 쓰고 서버로 보내지 않습니다. 날씨는 지역이 바뀌면 측정소 좌표로 불러옵니다.
  // fresh: 홈 지역 검색의 현재 위치 버튼처럼 직접 누른 경우. 그새 움직였으면 새 위치의 지역으로 바뀐다.
  const applyNearestGpsRegion = async (fresh = false, onGranted?: () => void, onBlocked?: () => void) => {
    const changes = regionChanges.current;
    const region = await locateNearestRegion({ ensureMapStations, fresh, onBlocked, onGranted });
    // 위치를 찾는 사이 다른 지역을 골랐으면 늦게 온 위치로 덮어쓰지 않는다.
    if (region && changes === regionChanges.current) applyRegion(region, `${region.city} ${regionName(region)} 기준으로 바꿨어요.`);
  };
  // 현재 위치 버튼. 권한이 막혀 있으면 휴대폰 설정으로 보내고, 켜고 돌아오면 바로 현재 위치를 찾는다.
  const pressCurrentLocation = (fresh: boolean) => applyNearestGpsRegion(fresh, undefined, () => askConfirm('위치 권한이 꺼져 있어요', '휴대폰 설정의 권한에서 위치를 켜 주세요.', [
    { style: 'cancel', text: '나중에' },
    {
      description: '휴대폰 설정 화면이 열려요',
      onPress: () => {
        const subscription = AppState.addEventListener('change', (state) => {
          if (state !== 'active') return;
          subscription.remove();
          void applyNearestGpsRegion(true);
        });
        void Linking.openSettings();
      },
      text: '위치 켜기',
    },
  ], 'location'));
  // 시작 화면의 버튼: 첫 실행이면 미뤄 둔 위치 확인을 먼저 끝내고(권한 창이 다음 화면과 겹치지 않게) 다음으로 넘어간다.
  // 권한을 받은 뒤 5초까지만 기다리고, 위치를 그 뒤에 찾으면 그때 지역을 바꾼다.
  const afterDeferredLocation = async (next: () => void) => {
    if (locationDeferredRef.current) {
      locationDeferredRef.current = false;
      setOnboardingBusy(true);
      await new Promise<void>((resolve) => {
        void applyNearestGpsRegion(false, () => { setTimeout(resolve, FIRST_LOCATION_WAIT_MS); }).catch(() => {}).finally(resolve);
      });
      setOnboardingBusy(false);
    }
    next();
  };
  // 다시 안 띄우는 버튼은 누르는 즉시 저장한다. 위치를 찾는 사이 앱을 꺼도 배너가 또 뜨지 않게.
  const finishAfterLocation = (next: () => void) => {
    void saveTutorialSeen();
    void afterDeferredLocation(next);
  };

  // 홈 상단 지역명을 눌렀을 때 즐겨찾기 선택 패널을 여닫습니다.
  const toggleFavoritePicker = () => {
    if (favoriteRegions.length === 0) return;
    const willOpen = !showFavoritePicker;
    setShowFavoritePicker(willOpen);
    setShowHomeRegionSearch(false);
    if (willOpen) {
      requestAnimationFrame(() => mainScrollRef.current?.scrollTo({ animated: true, y: 0 }));
    }
  };

  // 홈에서 지역 검색 패널을 열고, 필요하면 측정소 목록을 먼저 불러옵니다.
  // 열려 있을 때 다시 누르면 취소: 닫고 입력한 글자도 지운다.
  const openHomeRegionSearch = () => {
    if (showHomeRegionSearch) {
      Keyboard.dismiss();
      closeHomeRegionPanels();
      return;
    }
    mainScrollRef.current?.scrollTo({ animated: false, y: 0 });
    setShowHomeRegionSearch(true);
    setShowFavoritePicker(false);
    if (stationItems.length === 0) loadStations();
  };

  const regionFromStation = (station: StationDustItem, name = stationRegionName(station)): RegionState | null => {
    const city = station.sido;
    const region = station.city || station.name;
    return city && region ? { city, region, label: station.name, name } : null;
  };

  // 홈 지역 검색 결과를 눌렀을 때: 그 장소 근처 측정소의 지역을 홈 기준 지역으로 적용합니다.
  const selectHomeRegionSuggestion = (result: RegionSearchResult) => {
    const region = regionFromStation(result.station, result.regionName);
    if (!region) return;
    applyRegion(region, result.distanceKm === null
      ? `${region.city} ${regionName(region)} 기준으로 바꿨어요.`
      : `${result.title} 근처 ${region.city} ${regionName(region)} 기준으로 바꿨어요.`);
  };

  // 지도·홈 검색 결과의 별표로 즐겨찾기를 추가하거나 해제합니다.
  const toggleStationFavorite = (station: StationDustItem, name?: string) => {
    const region = regionFromStation(station, name);
    if (region) toggleFavoriteRegion(region);
  };

  // 저장해 둔 지역·설정·일정을 불러옵니다.
  useEffect(() => {
    let cancelled = false;
    void loadCalendarDefaultLead();
    loadStoredAppState()
      .then((storedState) => {
        if (cancelled) return;
        hydrateRegions(storedState);
        setMapRecentSearches(storedState.mapRecentSearches);
        hydrateNotificationSettings(storedState.notificationSettings, storedState.notificationToken);
        setOutfitSettings(storedState.outfitSettings);
        hydrateCalendarEvents(storedState.calendarEvents, storedState.calendarEventsUnreadable);
        hydrateTutorial(storedState);
        setHasLoadedRegionStore(true);
        setHasLoadedCalendarStore(true);
      })
      .catch(() => {
        if (cancelled) return;
        setHasLoadedRegionStore(false);
        hydrateCalendarEvents([], true);
        setHasLoadedCalendarStore(true);
      });
    return () => {
      cancelled = true;
    };
    // 저장값은 앱을 켤 때 한 번만 불러옵니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasLoadedRegionStore) return;
    const refreshAfterSave = refreshWidgetAfterOutfitSaveRef.current;
    refreshWidgetAfterOutfitSaveRef.current = false;
    void saveOutfitSettings(outfitSettings).then(() => { if (refreshAfterSave) void refreshWidget(); });
  }, [hasLoadedRegionStore, outfitSettings]);

  // 저장값을 불러온 뒤 한 번, 현재 위치 기준 지역을 찾습니다.
  useEffect(() => {
    if (!hasLoadedRegionStore || hasTriedInitialLocationRef.current) return;
    hasTriedInitialLocationRef.current = true;
    // 첫 실행이면 시작 화면에서 버튼을 누른 뒤에 위치를 묻는다.
    if (tutorialMode === 'start') {
      locationDeferredRef.current = true;
      return;
    }
    applyNearestGpsRegion();
    // 저장값을 불러온 뒤 한 번만 찾으므로 applyNearestGpsRegion이 바뀌어도 다시 돌리지 않습니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoadedRegionStore]);

  // 현재 탭과 선택 지역에 맞는 데이터를 불러옵니다.
  // 추천 장소는 지역의 좌표가 있어야 찾는데, 내 위치를 못 찾으면 측정소 목록을 받을 일이 없어 끝까지 안 나왔음.
  // 홈 날씨를 받은 뒤 목록이 없으면 받아 둠(실패하면 다음에 날씨를 새로 받을 때 다시)
  useEffect(() => {
    if (activeTab === 'home' && currentItem && stationItems.length === 0) void ensureMapStations().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, currentItem]);

  // 홈은 지역이 바뀌었거나 아직 데이터가 없을 때만 다시 불러옵니다. 다른 탭에서 돌아올 때마다 다시 불러오면
  // 같은 값을 새로 그리느라 화면이 떨려서(오래됐으면 useDashboardData가 10분 기준으로 알아서 새로 불러옴).
  const homeLoadedRegionRef = useRef<typeof selectedRegion | null>(null);
  useEffect(() => {
    if (!selectedRegion) return;
    if (activeTab === 'home') {
      if (!currentItem || homeLoadedRegionRef.current !== selectedRegion) loadDashboard();
      homeLoadedRegionRef.current = selectedRegion;
    }
    if (activeTab === 'map') {
      void refreshStations().then((ok) => { if (!ok) setNotificationMessage('측정소 정보를 불러오지 못했어요. 잠시 뒤 지도 탭을 다시 열어 주세요.'); });
    }
    if (activeTab === 'calendar' && (!currentItem || !prediction || pastItems.length === 0)) loadDashboard();
    // 탭과 지역이 바뀔 때만 불러옵니다(데이터가 바뀔 때마다 다시 부르지 않게).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedRegion]);

  // 홈 탭을 떠날 때 검색·즐겨찾기 패널을 닫습니다(지도 탭 정리는 useMapTabLifecycle).
  useEffect(() => {
    if (previousTabRef.current === 'home' && activeTab !== 'home') {
      Keyboard.dismiss();
      closeHomeRegionPanels();
    }
    previousTabRef.current = activeTab;
  }, [activeTab]);

  // 홈의 즐겨찾기/지역 검색 패널 등장 애니메이션입니다.
  useEffect(() => {
    homePanelOpacity.setValue(0);
    homePanelTranslateY.setValue(-8);
    if (activeTab !== 'home' || (!showFavoritePicker && !showHomeRegionSearch)) return;
    Animated.parallel([
      Animated.timing(homePanelOpacity, {
        toValue: 1,
        duration: 170,
        useNativeDriver: true,
      }),
      Animated.spring(homePanelTranslateY, {
        toValue: 0,
        damping: 18,
        stiffness: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeTab, homePanelOpacity, homePanelTranslateY, showFavoritePicker, showHomeRegionSearch]);

  // Android 뒤로가기: 홈 검색/즐겨찾기 패널이 열려 있으면 패널만 닫습니다.
  useEffect(() => {
    if (activeTab !== 'home' || (!showHomeRegionSearch && !showFavoritePicker)) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      if (showHomeRegionSearch) {
        setShowHomeRegionSearch(false);
        setHomeRegionSearchText('');
        return true;
      }
      setShowFavoritePicker(false);
      return true;
    });
    return () => subscription.remove();
  }, [activeTab, showFavoritePicker, showHomeRegionSearch]);

  // Android 뒤로가기: 건강 탭에서 연 설정은 건강 탭으로(그 밖엔 useAppNavigationEvents가 홈으로 보냄).
  useEffect(() => {
    if (activeTab !== 'account' || settingsFromTab !== 'health') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      setActiveTab('health');
      return true;
    });
    return () => subscription.remove();
  }, [activeTab, settingsFromTab]);

  function switchTab(nextTab: TabKey) {
    if (nextTab === activeTab) return;
    Keyboard.dismiss();
    // 홈에서 캘린더·설정으로 가면 돌아왔을 때 홈을 처음 상태로(큰 지도는 홈 안의 화면이라 유지)
    if (nextTab !== 'home' && nextTab !== 'map') resetHomeSection();
    // 보던 자리로 돌아가는 것은 일정 추천에서 바로 홈으로 올 때만
    if (nextTab !== 'recommend' && activeTab !== 'recommend') setHomeReturn(null);
    if (nextTab === 'health') walkLog.refresh();
    setActiveTab(nextTab);
  }

  function openSettings() {
    setSettingsFromTab(activeTab);
    switchTab('account');
  }

  // 홈 추천 장소·일정 추천에서 '넣기': 채워진 입력 창을 연다. 저장하지 않고 닫으면 누른 탭으로 돌아온다.
  function openCalendarDraft(event: CalendarEvent) {
    setDraftFromTab(activeTab);
    setCalendarDraftEvent(event);
    setActiveTab('calendar');
  }

  const tabBar = (
    <AppTabBar
      activeTab={activeTab}
      onNavigate={switchTab}
      todu={{
        events: calendarEvents.filter((event) => event.date === todayDateLabel),
        onOpen: (place) => {
          if (place === 'addPlan') { setCalendarOpenDate(todayDateLabel); setActiveTab('calendar'); return; }
          if (place === 'openPlaces') { switchTab('recommend'); return; }
          openHomeSection('outfit');
          setActiveTab('home');
          // 탭 내용이 바뀐 뒤 옷차림이 보이게 내림
          setTimeout(() => mainScrollRef.current?.scrollToEnd({ animated: true }), 400);
        },
        onUpdateEvent: updateCalendarEvent,
      }}
    />
  );

  if (!selectedRegion) {
    return <LocationGate isLocating={isLocating} message={locationMessage} onRetry={() => applyNearestGpsRegion()} />;
  }

  // 토스트와 튜토리얼은 어느 탭 화면에서든 맨 위에 겹쳐 그립니다. 투어는 홈에서만, 캘린더 말풍선은 캘린더를 처음 열 때만.
  const bottomToast = (
    <>
      <BottomToast message={toast?.message ?? ''} showId={toast?.id ?? 0} />
      <ConfirmHost />
      {notificationChoiceSheet && <NotificationChoiceSheet {...notificationChoiceSheet} />}
      {walkDialog && (
        <WalkDialog
          initialKg={walkLog.kg}
          mode={walkDialog}
          onClose={() => setWalkDialog(null)}
          onSaveKg={(kg) => { setWalkDialog(null); walkLog.setKg(kg); }}
          scene={topScene}
          onTurnOff={() => { setWalkDialog(null); void walkLog.disable(); }}
          onTurnOn={() => void enableWalk()}
        />
      )}
      {/* 위젯 ⚙로 들어와도 닫으면(✕·뒤로·확인) 앱 화면에 남는다. 폰 홈 화면으로 바로 나가면 당황스러웠다. */}
      <WidgetSettingsScreen onClose={() => setWidgetSettingsOpen(false)} open={widgetSettingsOpen} />
      {tutorialMode === 'start' && (
        <WelcomeBanner
          busy={onboardingBusy}
          // 날씨를 받기 전에는 흐린 배경이라 햇살 대신 구름만 띄운다.
          motion={weather?.label ? getHomeWeatherMotionKind(weather.label, weather.windSpeed) : 'cloudy'}
          scene={topScene}
          onAdd={() => finishAfterLocation(startFirstEvent)}
          onClose={() => void afterDeferredLocation(closeTutorialForNow)}
          onGuide={() => setTutorialMode('guide')}
          onNeverShow={() => finishAfterLocation(finishTutorialWithHint)}
        />
      )}
      {tutorialMode === 'guide' && (
        <UsageGuide
          busy={onboardingBusy}
          headerColor={topThemeColor}
          // 설정에서 연 사람에게는 '설정에서 볼 수 있어요'라고 알려 주지 않는다.
          onBack={() => finishAfterLocation(activeTab === 'account' ? finishTutorial : finishTutorialWithHint)}
          onStart={() => finishAfterLocation(startFirstEvent)}
        />
      )}
    </>
  );

  if (activeTab === 'map') {
    return (
      <SafeAreaView ref={tutorialTarget('appRoot')} style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />
        <WeatherBackdrop label={weather?.label} />
        <ScreenTransition transitionKey="map">
        <FullMapScreen
          bottomToast={bottomToast}
          dismissMapSearchKeyboard={mapSearch.dismissMapSearchKeyboard}
          favoriteRegions={favoriteRegions}
          focusGpsMapRegion={mapSearch.focusGpsMapRegion}
          focusMapStation={mapSearch.focusMapStation}
          handleMapMessage={handleMapMessage}
          isLoadingStations={isLoadingStations}
          isMapSearchFocused={mapSearch.isMapSearchFocused}
          mapMarkerMode={mapMarkerMode}
          mapRecentSearches={mapSearch.mapRecentSearches}
          mapSearchInputRef={mapSearch.mapSearchInputRef}
          mapSearchMessage={mapSearch.mapSearchMessage}
          mapSearchOverlayInputRef={mapSearch.mapSearchOverlayInputRef}
          mapSearchOverlayOpacity={mapSearch.mapSearchOverlayOpacity}
          mapSearchOverlayTranslateY={mapSearch.mapSearchOverlayTranslateY}
          mapSearchText={mapSearch.mapSearchText}
          map={homeMapData}
          mapViewKey={mapSearch.mapViewKey}
          mapWebViewRef={mapSearch.mapWebViewRef}
          onBackHome={() => switchTab('home')}
          onClearRecentSearches={() => setMapRecentSearches([])}
          onRemoveRecentSearch={mapSearch.removeMapRecentSearch}
          onToggleFavorite={toggleStationFavorite}
          isMapSearching={mapSearch.isMapSearching}
          searchKeywords={mapSearch.searchKeywords}
          searchSuggestions={mapSearch.searchSuggestions}
          selectedStation={mapSearch.selectedStation}
          setIsMapSearchFocused={mapSearch.setIsMapSearchFocused}
          setMapSearchMessage={mapSearch.setMapSearchMessage}
          setMapSearchText={mapSearch.setMapSearchText}
          setSelectedStation={mapSearch.setSelectedStation}
          setShowSearchSuggestions={mapSearch.setShowSearchSuggestions}
          showSearchSuggestions={mapSearch.showSearchSuggestions}
          switchMapMarkerMode={mapSearch.switchMapMarkerMode}
          weather={weather}
        />
        </ScreenTransition>
        {tabBar}
      </SafeAreaView>
    );
  }

  if (activeTab === 'calendar') {
    return (
      <SceneInkContext.Provider value={topInk}>
      <SafeAreaView onTouchStart={noteTouch} ref={tutorialTarget('appRoot')} style={styles.safeArea} edges={[]}>
        <StatusBar style={topInk.light ? 'dark' : 'light'} />
        {themedStatusArea}
        <ScreenTransition topColor={topThemeColor} transitionKey="calendar">
        <View style={[styles.screen, styles.calendarOnlyScreen]}>
          <View style={styles.tabPageContent}>
            <CalendarPanel
              openAddDate={calendarAddDate}
              onEventSaved={() => { setHomeReturn(null); onEventSaved(); }}
              onTipDone={tutorialMode === 'none' && !calendarTipSeen && !firstEventPending ? dismissCalendarTip : undefined}
              onEditorClosed={onEditorClosed}
              onOpenedAddDate={() => setCalendarAddDate(null)}
              openDraftEvent={calendarDraftEvent}
              onOpenedDraftEvent={() => setCalendarDraftEvent(null)}
              onDraftCancelled={() => setActiveTab(draftFromTab)}
              openDate={calendarOpenDate}
              onOpenedDate={() => setCalendarOpenDate(null)}
              events={calendarEvents}
              defaultLocation={calendarDefaultLocation}
              eventLocationForecasts={calendarLocationForecasts}
              currentPm10={currentPm10}
              hourlyItems={hourlyItems}
              mapPickerUrl={calendarMapPickerUrl}
              onAddEvent={(event) => { addCalendarEvent(event); void askNotificationsAfterSave([event]); }}
              onAddEvents={(events) => { addCalendarEvents(events); void askNotificationsAfterSave(events); }}
              onRemoveEvent={removeCalendarEvent}
              onRemoveFollowingEvents={removeFollowingCalendarEvents}
              onUpdateEvent={(event) => { updateCalendarEvent(event); void askNotificationsAfterSave([event]); }}
              onUpdateEventSeries={(event) => { updateCalendarEventSeries(event); void askNotificationsAfterSave([event]); }}
              themeColor={topThemeColor}
              sensitiveMode={outfitSettings.sensitiveMode}
              whoDust={outfitSettings.whoDustStandard}
              prediction={prediction}
              todayDateLabel={todayDateLabel}
              weather={weather}
              weatherHourlyItems={weatherHourlyItems}
              weatherMidTermItems={weatherMidTermItems}
            />
          </View>
        </View>
        </ScreenTransition>
        {tabBar}
        {bottomToast}
      </SafeAreaView>
      </SceneInkContext.Provider>
    );
  }

  // 홈과 설정 탭
  return (
    // appRoot: 튜토리얼이 강조할 자리를 재는 기준(화면 꼭대기). 탭마다 화면 뿌리가 달라 셋 다 붙인다. TutorialTour의 measureTarget 참고.
    <SceneInkContext.Provider value={topInk}>
    <SafeAreaView onTouchStart={noteTouch} ref={tutorialTarget('appRoot')} style={styles.safeArea} edges={['left', 'right']}>
      <StatusBar style={topInk.light ? 'dark' : 'light'} />
      {themedStatusArea}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
        style={styles.keyboardAvoidingRoot}
      >
      <ScreenTransition topColor={topThemeColor} transitionKey={activeTab}>
      <ScrollView
        key={activeTab}
        ref={mainScrollRef}
        onContentSizeChange={(contentWidth, contentHeight) => {
          tabBarOnContentSize(contentWidth, contentHeight);
          if (activeTab !== 'home' || !homeReturn) return;
          mainScrollRef.current?.scrollTo({ animated: false, y: homeReturn.y });
          if (contentHeight >= homeReturn.y + windowHeight) setHomeReturn(null);
        }}
        onLayout={tabBarOnLayout}
        onScroll={(event) => { homeScrollY.current = event.nativeEvent.contentOffset.y; tabBarOnScroll(event); }}
        onScrollBeginDrag={() => { if (activeTab === 'home' && homeReturn) setHomeReturn(null); }}
        scrollEventThrottle={16}
        style={styles.screenTransitionScroll}
        contentContainerStyle={[styles.screen, styles.edgeToEdgeScreen, { paddingBottom: 30 + TAB_BAR_CORNER + (toduShown && activeTab !== 'recommend' && activeTab !== 'health' ? TODU_ROOM : 0) }]}
        keyboardShouldPersistTaps="handled"
       refreshControl={<RefreshControl colors={[accentTone]} refreshing={isRefreshingCurrent} tintColor={accentTone} onRefresh={() => { emitTodu({ kind: 'refresh' }); void loadCurrentDust().then((ok) => { if (ok === false && currentItem) setNotificationMessage('새로 불러오지 못했어요. 이전 값을 보여 주고 있어요.'); }); }} />}
      >
        {activeTab === 'home' ? (
          <View>
            <HomeHeader
              currentItem={currentItem}
              error={error}
              favoriteRegions={favoriteRegions}
              gpsRegion={gpsRegion}
              isDefaultRegion={!gpsRegion && !!locationMessage && isSameRegion(selectedRegion, DEFAULT_REGION_STATE)}
              isSearchOpen={showHomeRegionSearch}
              onApplyRegion={applyRegion}
              onOpenSearch={openHomeRegionSearch}
              onOpenSettings={openSettings}
              onRemoveFavorite={removeFavoriteRegion}
              onRetry={() => void loadDashboard(true)}
              onToggleFavoritePicker={toggleFavoritePicker}
              panelAnimation={homePanelAnimation}
              selectedRegion={selectedRegion}
              showFavoritePicker={showFavoritePicker}
              themeColor={topThemeColor}
              weather={weather}
            />
            {showHomeRegionSearch && (
              <HomeRegionSearchPanel
                themeColor={topThemeColor}
                favoriteRegions={favoriteRegions}
                gpsRegion={gpsRegion}
                isLoadingStations={isLoadingStations}
                isLocating={isLocating}
                isSearching={homeRegionSearch.isSearching}
                keywords={homeRegionSearch.keywords}
                locationMessage={locationMessage}
                onUseCurrentLocation={() => pressCurrentLocation(true)}
                onChangeText={setHomeRegionSearchText}
                onSelectResult={selectHomeRegionSuggestion}
                onToggleFavorite={toggleStationFavorite}
                panelAnimation={homePanelAnimation}
                searchText={homeRegionSearchText}
                selectedRegion={selectedRegion}
                suggestions={homeRegionSearch.results}
              />
            )}
          </View>
        ) : (
          <View style={[styles.tabPageHeader, { backgroundColor: topThemeColor, borderBottomColor: topThemeColor }, activeTab === 'health' && { marginBottom: 0 }]}>
            <View style={styles.tabPageTitleRow}>
              {/* 설정은 톱니바퀴를 누른 화면(홈·건강)으로, 일정 추천은 홈으로 돌아가기 */}
              {activeTab !== 'health' && (
                <Pressable accessibilityLabel={activeTab === 'account' && settingsFromTab === 'health' ? '건강으로 돌아가기' : '홈으로 돌아가기'} accessibilityRole="button" hitSlop={10} onPress={() => switchTab(activeTab === 'account' ? settingsFromTab : 'home')} style={({ pressed }) => pressed && styles.pressedFeedback}>
                  <DoodleIcon color={topInk.main} name="chevron-back" noSpark size={24} />
                </Pressable>
              )}
              <Text style={[styles.tabPageTitle, { color: topInk.main }]}>{activeTab === 'health' ? '건강' : activeTab === 'recommend' ? '일정 추천' : '설정'}</Text>
            </View>
            {activeTab === 'health' && (
              <Pressable accessibilityLabel="설정 열기" accessibilityRole="button" hitSlop={8} onPress={openSettings} style={({ pressed }) => [styles.homeSettingsButton, pressed && styles.pressedFeedback]}>
                <DoodleIcon color={topInk.main} name="settings" noSpark size={23} />
              </Pressable>
            )}
          </View>
        )}
        {activeTab === 'home' && (
          <HomePanel
            newsCity={homeSearchRegion?.city}
            currentPm10={currentPm10}
            currentPm25={currentPm25}
            currentO3={currentO3}
            calendarEvents={calendarEvents}
            eventLocationForecasts={calendarLocationForecasts}
            onOpenCalendarDraft={openCalendarDraft}
            onMoveCalendarEvent={updateCalendarEvent}
            // 홈 날짜별 예보 아래·일정 가이드 아래 '+ 일정 추가'는 입력 창까지 열지 않고 캘린더의 그 날짜 창까지만 연다(12-19 사용자 결정).
            onAddForDate={(date) => {
              setCalendarOpenDate(date);
              setActiveTab('calendar');
            }}
            onAddToday={() => {
              setCalendarOpenDate(todayDateLabel);
              setActiveTab('calendar');
            }}
            onOpenCalendar={() => setActiveTab('calendar')}
            onOpenMap={() => {
              setMapViewKey((key) => key + 1);
              setActiveTab('map');
            }}
            onOpenPlaces={(x) => {
              setHomeReturn({ x, y: homeScrollY.current });
              switchTab('recommend');
            }}
            placesStart={homeReturn?.x}
            outfitEnabled={outfitSettings.enabled}
            outfitFallbackLocation={selectedRegion}
            hotPlaceCenter={normalizeLatLng(findStationForRegion(selectedRegion)?.lat, findStationForRegion(selectedRegion)?.lng)}
            hotPlaceIsHome={!!gpsRegion && isSameRegion(gpsRegion, selectedRegion)}
            outfitFigure={outfitSettings.figure}
            outfitSensitivity={outfitSettings.sensitivity}
            sensitiveMode={outfitSettings.sensitiveMode}
            whoDust={outfitSettings.whoDustStandard}
            map={homeMapData}
            hourlyItems={hourlyItems}
            todayDustItems={todayDustItems}
            weatherHourlyItems={weatherHourlyItems}
            weatherMidTermItems={weatherMidTermItems}
            weatherTodayPastItems={weatherTodayPastItems}
            prediction={prediction}
            todayDateLabel={todayDateLabel}
            weather={weather}
            yesterdayWeather={yesterdayWeather}
            pastItems={pastItems}
            dataResolved={weatherForecastResolved}
            loadFailed={!!error && !currentItem}
            loading={regionTransition.isTransitioning}
          />
        )}

        {activeTab === 'health' && (
          <HealthPanel
            available={walkLog.available}
            blocked={walkLog.blocked}
            enabled={walkLog.enabled}
            headColor={topThemeColor}
            onAddWalk={addWalk}
            onTurnOn={toggleWalk}
            rows={healthRows}
            tip={healthTip()}
            today={todayDateLabel}
            whoDust={outfitSettings.whoDustStandard}
          />
        )}

        {activeTab === 'recommend' && (
          <RecommendScreen
            center={normalizeLatLng(findStationForRegion(selectedRegion)?.lat, findStationForRegion(selectedRegion)?.lng)}
            city={selectedRegion?.city}
            onOpenCalendarDraft={openCalendarDraft}
            todayDateLabel={todayDateLabel}
            weather={weather}
            weatherHourlyItems={weatherHourlyItems}
            weatherMidTermItems={weatherMidTermItems}
          />
        )}

        {activeTab === 'account' && (
          <RegionPanel
            favoriteRegions={favoriteRegions}
            gpsRegion={gpsRegion}
            isLocating={isLocating}
            isSavingNotificationSettings={isSavingNotificationSettings}
            locationMessage={locationMessage}
            notificationsUnavailable={IS_EXPO_GO}
            // 휴대폰에서 알림이 막혀 있으면 앱에서 켜 두었어도 꺼짐으로 보여 준다(누르면 켜는 길을 안내).
            notificationSettings={{ ...notificationSettings, enabled: notificationSettings.enabled && notificationsAllowed }}
            notificationsBlocked={!notificationsAllowed}
            outfitSettings={outfitSettings}
            onRemoveFavorite={removeFavoriteRegion}
            onToggleNotificationSetting={updateNotificationSetting}
            onSetNotificationRegion={setNotificationFixedRegion}
            notificationRegionSearch={{
              ...notificationRegionSearch,
              onChangeText: (text) => {
                setNotificationRegionSearchText(text);
                if (stationItems.length === 0) loadStations();
              },
              regionOf: regionFromStation,
              text: notificationRegionSearchText,
            }}
            onUpdateOutfitSetting={updateOutfitSetting}
            onOpenTutorial={() => setTutorialMode('guide')}
            onUseCurrentLocation={() => pressCurrentLocation(false)}
            selectedRegion={selectedRegion}
            walk={{ available: walkLog.available, blocked: walkLog.blocked, enabled: walkLog.enabled, kg: walkLog.kg, onEditKg: () => setWalkDialog('kg'), onToggle: toggleWalk }}
          />
        )}
      </ScrollView>
      </ScreenTransition>
      </KeyboardAvoidingView>
      {bottomToast}
      {tabBar}
    </SafeAreaView>
    </SceneInkContext.Provider>
  );
}

import { StatusBar } from 'expo-status-bar';
import { DoodleIcon } from '../shared/DoodleIcon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from '../shared/WebView';
import type { WebView as WebViewType } from 'react-native-webview';

import type { SearchNear } from '../../features/places/naverPlaces';
import { searchPlacesHere } from '../../features/places/placeSearch';
import { correctPlaceQuery } from '../../features/places/typoCorrect';
import { formatDistanceKm, isLandmarkPlace, regionKeywordSuggestions } from '../../features/region/regionPlaceSearch';
import { searchRegionPlaces } from '../../features/region/searchRegionPlaces';
import { useCachedStations } from '../../features/stations/useCachedStations';
import { RegionKeywordRows } from '../shared/RegionSearchRows';
import { haversineKm, normalizeLatLng } from '../../utils/geo';
import { AppActionIcon, type AppActionIconName } from '../shared/AppActionIcon';
import { askConfirm } from '../shared/ConfirmSheet';
import { styles } from '../../styles/appStyles';
import { textColors } from '../../theme/bauhaus';
import { clearDays, compareDateTime, dayLabel, endAfterMove, formatDate, MAX_EVENT_TITLE_LENGTH, parseDateParts, shortDayLabel, weekdaysAfterMove, eventPrecipitationText } from './calendarUtils';
import { dailyPrecipitationIndicator, type CalendarDailyWeather } from './calendarWeatherRisk';
import type { CalendarLocationCandidate } from './calendarLocation';
import type { CalendarRepeatMode } from './calendarRepeat';
import { ActivityTypeSelector, type CalendarActivityInput } from './editor/ActivityTypeSelector';
import { DateTimePicker } from './editor/DateTimePicker';
import { NotificationLeadSelector } from './editor/NotificationLeadSelector';
import { RepeatSelector } from './editor/RepeatSelector';
import { accentTone } from '../../theme/appTheme';
import { COPY } from '../../constants/copy';

const defaultActivityGuides: Record<CalendarActivityInput, { desc: string; icon: AppActionIconName; title: string }> = {
  indoor: {
    desc: COPY.indoorAir,
    icon: 'activityIndoor',
    title: '실내 활동 가이드',
  },
  outdoor: {
    desc: '나가기 전에 비, 기온, 미세먼지를 확인해 보세요.',
    icon: 'activityOutdoor',
    title: '실외 활동 가이드',
  },
  transit: {
    desc: '출발할 때 날씨와 공기 상태를 확인해 보세요.',
    icon: 'activityTransit',
    title: '이동 활동 가이드',
  },
};

type Props = {
  activityInput: CalendarActivityInput;
  // 홈 지역 날짜별 날씨. 야외 일정에서 맑은 날 후보와 시작일 비 예보를 보여 줄 때 쓴다.
  // shortcut: 다른 지역 장소를 골라도 홈 지역 예보 기준, 장소별로 하려면 초안 장소로 예보를 받아 넘기기.
  dailyWeatherByDate?: Record<string, CalendarDailyWeather | undefined>;
  endDate: string;
  endTime: string;
  isRepeatLocked?: boolean;
  isOpen: boolean;
  location?: string;
  mapPickerUrl?: string;
  memo: string;
  onChangeEndDate: (value: string) => void;
  onChangeEndTime: (value: string) => void;
  onChangeLocation: (value: string) => void;
  onChangeNotificationLeads: (leads: number[]) => void;
  onChangeSelectedLocation?: (value: CalendarLocationCandidate | null) => void;
  onChangeMemo: (value: string) => void;
  onChangeActivityInput: (value: CalendarActivityInput) => void;
  onChangeRepeatEndDate: (value: string) => void;
  onChangeRepeatMode: (value: CalendarRepeatMode) => void;
  onChangeRepeatWeekdays: (value: number[]) => void;
  onChangeStartDate: (value: string) => void;
  onChangeStartTime: (value: string) => void;
  onChangeTitle: (value: string) => void;
  onClose: () => void;
  // 새 일정일 때만: 제목 옆 'AI로 입력'을 누르면 메모로 한 번에 넣는 AI 입력창으로 넘어갑니다.
  onOpenAi?: () => void;
  onSave: () => void;
  // 최근 일정에 쓴 장소. 장소 줄 아래에 칩으로 보여 주고 누르면 바로 고릅니다.
  recentLocations?: CalendarLocationCandidate[];
  repeatEndDate: string;
  repeatMode: CalendarRepeatMode;
  repeatWeekdays: number[];
  notificationLeads: number[];
  startDate: string;
  startTime: string;
  title: string;
};

// 장소 이름이 친 글자와 같거나 '서울역 (고속철도)'·'서울역 4호선'처럼 친 글자 뒤에 한글이 바로 이어지지 않으면(띄어쓰기·대소문자 무시) 같은 곳으로 봅니다.
// '서우' → '서우부동산중개'처럼 글자가 더 이어지면 아직 치는 중일 수 있어 같은 곳으로 보지 않습니다.
// '부산녁'처럼 자음·모음 한두 개만 틀려도(오타 고치기로 찾은 '부산역 1호선') 같은 곳으로 봅니다.
function isCloseNameMatch(label: string, query: string) {
  const name = label.replace(/\s/g, '').toLowerCase();
  const typed = query.replace(/\s/g, '').toLowerCase();
  if (typed.length < 2) return false;
  const head = name.slice(0, typed.length);
  if (head !== typed && correctPlaceQuery(typed, [head]) !== head) return false;
  return !/^[가-힣]/.test(name.slice(typed.length));
}

export function CalendarEventEditor({
  activityInput,
  dailyWeatherByDate,
  endDate,
  endTime,
  isRepeatLocked = false,
  isOpen,
  location,
  mapPickerUrl,
  memo,
  onChangeEndDate,
  onChangeEndTime,
  onChangeLocation,
  onChangeNotificationLeads,
  onChangeSelectedLocation,
  onChangeMemo,
  onChangeActivityInput,
  onChangeRepeatEndDate,
  onChangeRepeatMode,
  onChangeRepeatWeekdays,
  onChangeStartDate,
  onChangeStartTime,
  onChangeTitle,
  onClose,
  onOpenAi,
  onSave,
  recentLocations = [],
  repeatEndDate,
  repeatMode,
  repeatWeekdays,
  notificationLeads,
  startDate,
  startTime,
  title,
}: Props) {
  const insets = useSafeAreaInsets();
  const [modalVisible, setModalVisible] = useState(false);
  if (!isOpen && modalVisible) setModalVisible(false);
  // 열 때 내용을 기억해 두고, 바뀐 채로 닫으려 하면 한 번 묻는다(쓴 내용이 말없이 사라지지 않게)
  const snapshot = JSON.stringify([title, startDate, startTime, endDate, endTime, location, memo, repeatMode, repeatWeekdays, repeatEndDate, activityInput, notificationLeads]);
  const openedAs = useRef('');
  useEffect(() => {
    if (!isOpen) return;
    openedAs.current = snapshot;
    const timer = setTimeout(() => setModalVisible(true), 30);
    return () => clearTimeout(timer);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번만 기억
  const closeAsking = () => {
    if (snapshot === openedAs.current) { onClose(); return; }
    askConfirm('저장하지 않고 닫을까요?', '적은 내용은 사라져요.', [{ style: 'cancel', text: '계속 쓰기' }, { description: '적은 내용은 저장되지 않아요', onPress: onClose, style: 'destructive', text: '닫기' }], 'edit');
  };
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [isMapPickerOpen, setIsMapPickerOpen] = useState(false);
  const [isMapPickerSearchOpen, setIsMapPickerSearchOpen] = useState(false);
  const [mapPickerSearchMessage, setMapPickerSearchMessage] = useState('');
  const [mapPickerSearchResults, setMapPickerSearchResults] = useState<CalendarLocationCandidate[]>([]);
  // 검색한 때의 지도 가운데(목록에 거리를 보여 줄 기준). 장소를 고르면 지도가 움직여도 이 값은 그대로.
  const [mapPickerSearchNear, setMapPickerSearchNear] = useState<SearchNear | null>(null);
  // 정렬: 정확도순(검색이 준 순서 = 이름이 맞는 곳 먼저, 그다음 가까운 곳) / 가까운 순(거리만). 지도 번호도 이 순서.
  const [mapPickerSort, setMapPickerSort] = useState<'accuracy' | 'distance'>('accuracy');
  // '현 지도에서 검색'에 쓸 마지막 검색어와 그 버튼 상태
  const [mapPickerLastQuery, setMapPickerLastQuery] = useState('');
  const [mapPickerHereStatus, setMapPickerHereStatus] = useState<'idle' | 'loading' | 'empty'>('idle');
  const mapPickerShownResults = useMemo(() => {
    const near = mapPickerSearchNear;
    if (mapPickerSort !== 'distance' || !near) return mapPickerSearchResults;
    const km = (place: CalendarLocationCandidate) => haversineKm(near.lat, near.lng, place.lat, place.lng);
    return [...mapPickerSearchResults].sort((a, b) => km(a) - km(b));
  }, [mapPickerSearchNear, mapPickerSearchResults, mapPickerSort]);
  const [mapPickerSearchText, setMapPickerSearchText] = useState('');
  const mapPickerStations = useCachedStations(isMapPickerOpen);
  const mapPickerKeywords = useMemo(() => regionKeywordSuggestions(mapPickerStations, mapPickerSearchText), [mapPickerSearchText, mapPickerStations]);
  // 찾는 중에 검색 버튼을 누르면 결과가 오자마자 맨 위 결과로 갑니다.
  const mapPickerSubmitPendingRef = useRef(false);
  const [pendingLocation, setPendingLocation] = useState<CalendarLocationCandidate | null>(null);
  // 지도를 움직이는 동안 가운데 핀을 살짝 띄웁니다. 멈추면 내려앉고 그 자리 주소가 아래 카드에 뜹니다.
  const [isMapMoving, setIsMapMoving] = useState(false);
  // 지도 웹페이지가 처음 뜨는 1~2초 동안 빈 회색 화면 대신 '불러오는 중'을 보임. 페이지가 첫 신호를 보내면 걷음.
  const [isMapReady, setIsMapReady] = useState(false);
  // 지도 페이지가 12초 넘게 아무 신호도 없으면 '다시 불러오기'를 보여 줌(로딩 표시에 갇히지 않게)
  const [isMapLoadSlow, setIsMapLoadSlow] = useState(false);
  // isMapLoadSlow도 보는 까닭: '다시 불러오기' 뒤 onLoadStart가 이 값을 끄면 12초를 새로 잼(안 그러면 다시 갇힘)
  useEffect(() => {
    if (!isMapPickerOpen || isMapReady || isMapLoadSlow) return undefined;
    const timer = setTimeout(() => setIsMapLoadSlow(true), 12000);
    return () => clearTimeout(timer);
  }, [isMapPickerOpen, isMapReady, isMapLoadSlow]);
  const pinLift = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.spring(pinLift, { friction: 6, tension: 120, toValue: isMapMoving ? 1 : 0, useNativeDriver: true }).start();
  }, [isMapMoving, pinLift]);
  const mapPickerWebViewRef = useRef<WebViewType>(null);
  // 지금 지도 가운데 좌표(지도가 멈출 때마다 갱신). 검색 결과를 여기서 가까운 순으로 보여 줍니다.
  // 가운데 주소의 시·도와 동 이름도 두어, 흔한 이름이라 먼 결과만 나오면 이 지역 이름을 붙여 다시 찾습니다.
  const mapPickerCenterRef = useRef<SearchNear | null>(null);
  // 방금 검색 목록에서 고른 곳. 측정소와 같은 자리면 지도 페이지가 측정소 이름·주소로 답해서, 고른 이름을 되살리는 데 쓴다.
  const mapPickerFocusedRef = useRef<CalendarLocationCandidate | null>(null);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => setIsKeyboardOpen(true));
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => {
      setIsKeyboardOpen(false);
      // 찾는 중에 검색 버튼을 눌렀으면(키보드가 닫혀도) 검색을 끊지 않고 결과가 오면 맨 위로 갑니다.
      if (!mapPickerSubmitPendingRef.current) setIsMapPickerSearchOpen(false);
    });
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (compareDateTime(startDate, '00:00', repeatEndDate, '00:00') > 0) {
      onChangeRepeatEndDate(formatDate(parseDateParts(startDate).year, parseDateParts(startDate).month, parseDateParts(startDate).day));
    }
  }, [onChangeRepeatEndDate, repeatEndDate, startDate]);

  // 야외 일정이면 예보가 있는 날 중 맑은 날을 4개까지 보여 주고, 시작일에 비·눈이 오면 그 시간을 알려 줍니다.
  const isOutdoor = activityInput === 'outdoor';
  // 큰 글자에서는 네 번째 날짜만 다음 줄로 내려가서 3개만 보여 줍니다.
  const { fontScale } = useWindowDimensions();
  const clearDates = isOutdoor ? clearDays(dailyWeatherByDate, fontScale > 1.1 ? 3 : 4) : [];
  const startDayWeather = isOutdoor ? dailyWeatherByDate?.[startDate] : undefined;
  const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const rainOverlapText = eventPrecipitationText(startDayWeather, toMinutes(startTime), endDate === startDate ? toMinutes(endTime) : 24 * 60);
  const dayRainLabel = dailyPrecipitationIndicator(startDayWeather)?.label;
  const startDateRain = rainOverlapText || (dayRainLabel && `${shortDayLabel(startDate)} ${dayRainLabel}`);
  // 맑은 날을 누르면 시각과 일정 길이는 그대로 두고 날짜만 옮깁니다. 매주 반복 요일이 하나면 그 요일도 옮깁니다(잠긴 반복은 그대로).
  const moveToDate = (date: string) => {
    const end = endAfterMove(date, startDate, startTime, endDate, endTime);
    onChangeStartDate(date);
    onChangeEndDate(end.date);
    onChangeEndTime(end.time);
    if (repeatMode === 'weekly' && !isRepeatLocked) onChangeRepeatWeekdays(weekdaysAfterMove(date, repeatWeekdays));
  };

  // accent: 지도 안 검색 번호 표시를 지금 장면 강조색으로.
  const mapPickerSource = mapPickerUrl ? `${mapPickerUrl}${mapPickerUrl.includes('?') ? '&' : '?'}picker=1&accent=${encodeURIComponent(accentTone)}` : '';

  useEffect(() => {
    if (!isMapPickerOpen || !isMapPickerSearchOpen) return;
    const query = mapPickerSearchText.trim();
    if (query.length < 1) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 검색어가 바뀔 때 이전 결과를 비우고 늦춘 검색을 거는 효과(검색 취소와 묶여 있음)
      setMapPickerSearchResults([]);
      setMapPickerSearchMessage('');
      return;
    }
    // 홈·지도 지역 검색과 같은 방식: 친 검색어 그대로 찾고, 결과가 모두 지도 가운데서 멀면 그 지역 이름을 붙여 다시 찾은 뒤 가까운 순으로.
    let cancelled = false;
    setMapPickerSearchResults([]);
    setMapPickerSearchMessage('찾고 있어요.');
    let autoTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      const { areas, failed, places } = await searchRegionPlaces(query, mapPickerStations, mapPickerCenterRef.current);
      if (cancelled) return;
      // 지역 이름('서울 강남구')은 그 지역 측정소 자리로. source가 naver_local이어야 지도에서 돌아올 때 이름이 그대로 남는다.
      const results: CalendarLocationCandidate[] = [
        ...areas.flatMap(({ station, title }) => {
          const coords = normalizeLatLng(station.lat, station.lng);
          return coords ? [{ address: station.addr, city: station.sido, label: title, ...coords, region: station.city || station.name, source: 'naver_local' }] : [];
        }),
        ...places.map((place) => ({ ...place, source: 'naver_local' })),
      ];
      if (failed) {
        setMapPickerSearchResults(results);
        setMapPickerSearchMessage(results.length === 0 ? '검색 연결을 확인해 주세요.' : '');
      } else {
        setMapPickerSearchNear(mapPickerCenterRef.current);
        setMapPickerLastQuery(query);
        setMapPickerSearchResults(results);
        setMapPickerSearchMessage(results.length === 0 ? COPY.searchEmpty : '');
        // 맨 위 결과가 친 이름과 같거나 그 이름으로 시작하면('서울역' → '서울역 (고속철도)') 목록에서 고르지 않아도
        // 바로 그 장소로 지도를 옮기고 아래에 정보를 띄웁니다('이 위치로 설정'은 그대로 눌러서 확정).
        // 치는 도중 키보드가 닫히지 않게 손을 멈추고 잠깐 뒤에 옮깁니다.
        const top = results[0];
        if (top && mapPickerSubmitPendingRef.current) focusMapPickerPlace(top);
        else if (top && isCloseNameMatch(top.label, query)) autoTimer = setTimeout(() => focusMapPickerPlace(top), 700);
        mapPickerSubmitPendingRef.current = false;
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(autoTimer);
    };
  }, [isMapPickerOpen, isMapPickerSearchOpen, mapPickerSearchText, mapPickerStations]);

  useEffect(() => {
    if (!isMapPickerOpen) return;
    mapPickerWebViewRef.current?.injectJavaScript(`
      if (typeof window.setPickerSearchResults === 'function') {
        window.setPickerSearchResults(${JSON.stringify(mapPickerShownResults)});
      }
      true;
    `);
  }, [isMapPickerOpen, mapPickerShownResults]);

  const searchMapHere = async () => {
    const near = mapPickerCenterRef.current;
    if (!near || !mapPickerLastQuery) return;
    setMapPickerHereStatus('loading');
    try {
      const results = (await searchPlacesHere(mapPickerLastQuery, near))
        .filter(isLandmarkPlace)
        .map((place) => ({ ...place, source: 'naver_local' } satisfies CalendarLocationCandidate));
      if (results.length === 0) {
        setMapPickerHereStatus('empty');
        return;
      }
      setMapPickerSearchNear(near);
      setMapPickerSearchResults(results);
      // 검색창에는 고른 장소 이름 대신 실제로 찾은 검색어를 보여 줌
      setMapPickerSearchText(mapPickerLastQuery);
      setMapPickerHereStatus('idle');
    } catch {
      setMapPickerHereStatus('empty');
    }
  };
  // 검색한 뒤 지도를 0.5km 넘게 옮겨 핀으로 고르는 중이면 '현 지도에서 검색'을 보임
  const showSearchHere = !!mapPickerLastQuery && !isMapMoving && !isMapPickerSearchOpen && pendingLocation?.source === 'naver_map'
    && !!mapPickerSearchNear && haversineKm(mapPickerSearchNear.lat, mapPickerSearchNear.lng, pendingLocation.lat, pendingLocation.lng) > 0.5;

  const applyPickedLocation = (candidate: CalendarLocationCandidate) => {
    onChangeLocation(candidate.label);
    onChangeSelectedLocation?.(candidate);
    setPendingLocation(null);
    setIsMapPickerOpen(false);
    Keyboard.dismiss();
  };

  function focusMapPickerPlace(place: CalendarLocationCandidate) {
    mapPickerFocusedRef.current = place;
    Keyboard.dismiss();
    setIsMapPickerSearchOpen(false);
    setMapPickerSearchText(place.label);
    mapPickerWebViewRef.current?.injectJavaScript(`
      if (typeof window.focusStation === 'function') {
        window.focusStation(${JSON.stringify({ ...place, name: place.label })});
      }
      true;
    `);
  }

  const handleMapPickerMessage = (event: { nativeEvent: { data: string } }) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        location?: Partial<CalendarLocationCandidate>;
        station?: Record<string, unknown>;
        type?: string;
      };
      setIsMapReady(true);
      if (payload.type === 'map-moving') {
        setMapPickerHereStatus('idle');
        setIsMapMoving(true);
        return;
      }
      if ((payload.type === 'map-picked' || payload.type === 'map-place-selected') && payload.location) {
        setIsMapMoving(false);
        // 지도가 멈출 때마다 오는 가운데 주소(naver_map)로는 검색창·키보드를 닫지 않습니다. 키보드가 열리며 지도 크기가 바뀌어도 닫히지 않게.
        if (payload.location.source !== 'naver_map') {
          setIsMapPickerSearchOpen(false);
          Keyboard.dismiss();
        }
        const lat = typeof payload.location.lat === 'number' ? payload.location.lat : undefined;
        const lng = typeof payload.location.lng === 'number' ? payload.location.lng : undefined;
        if (typeof lat !== 'number' || typeof lng !== 'number') return;
        const address = typeof payload.location.address === 'string' ? payload.location.address : undefined;
        const city = typeof payload.location.city === 'string' ? payload.location.city : undefined;
        const region = typeof payload.location.region === 'string' ? payload.location.region : undefined;
        const link = typeof payload.location.link === 'string' ? payload.location.link : undefined;
        const fallbackLabel = typeof payload.location.label === 'string' ? payload.location.label : '';
        const label = payload.location.source === 'naver_local' && fallbackLabel
          ? fallbackLabel
          : address || region || fallbackLabel || '지도 선택 위치';
        const candidate: CalendarLocationCandidate = {
          address,
          city,
          label,
          lat,
          lng,
          link,
          region,
          source: payload.location.source || 'naver_map',
        };
        if (candidate.source === 'naver_map') mapPickerCenterRef.current = { areaName: [city, region].filter(Boolean).join(' ') || undefined, lat, lng };
        // 검색 결과에서 고른 장소는 업종을 되살려 간략 정보에 보여 줍니다(지도에서 오는 값엔 업종이 없음).
        const focused = mapPickerFocusedRef.current;
        const restored = candidate.source === 'station' && focused && Math.abs(focused.lat - lat) < 0.0003 && Math.abs(focused.lng - lng) < 0.0003
          ? focused
          : undefined;
        const match = candidate.source === 'naver_local'
          ? mapPickerSearchResults.find((place) => place.label === candidate.label && Math.abs(place.lat - lat) < 0.0003 && Math.abs(place.lng - lng) < 0.0003)
          : undefined;
        const picked = restored ?? (match ? { ...candidate, category: match.category } : candidate);
        // 지도 위 검색 마커를 누르면 바로 정하지 않고, 그 장소로 지도를 옮겨 아래에 간략 정보만 띄웁니다.
        if (payload.type === 'map-place-selected') focusMapPickerPlace(match ?? picked);
        else setPendingLocation(picked);
      }
      if (payload.type === 'station-selected' && payload.station) {
        const station = payload.station;
        const lat = typeof station.lat === 'number' ? station.lat : undefined;
        const lng = typeof station.lng === 'number' ? station.lng : undefined;
        if (typeof lat !== 'number' || typeof lng !== 'number') return;
        const name = typeof station.name === 'string' ? station.name : '';
        const city = typeof station.city === 'string' ? station.city : '';
        const sido = typeof station.sido === 'string' ? station.sido : '';
        setPendingLocation({
          address: typeof station.addr === 'string' ? station.addr : undefined,
          city: sido || undefined,
          label: name || city || '지도 선택 위치',
          lat,
          lng,
          region: city || name || undefined,
          source: 'station',
        });
      }
    } catch {
      // Ignore messages that are not picker payloads.
    }
  };

  const handleRequestClose = () => {
    if (isKeyboardOpen) {
      Keyboard.dismiss();
      return;
    }
    closeAsking();
  };

  return (
    <>
    {/* 편집 화면은 흰 바탕이라 상태 표시줄 글자를 짙게. 안드로이드 모달은 뜨는 순간의 앱 상태 표시줄 색을 베껴 가서,
        짙게 바꾼 뒤(아래 modalVisible) 모달을 띄운다. 밤 장면에서 흰 글자가 흰 바탕에 묻혔다. */}
    {isOpen && <StatusBar style="dark" />}
    <Modal animationType="slide" visible={modalVisible} onRequestClose={handleRequestClose}>
      <View style={styles.calendarSheetBackdrop}>
        <View style={[styles.calendarEditorHeader, { minHeight: 64 + insets.top, paddingTop: Math.max(12, insets.top) }]}>
          <Pressable accessibilityLabel="일정 입력 닫기" onPress={closeAsking} style={({ pressed }) => [styles.calendarEditorHeaderButton, pressed && styles.pressedFeedback]}>
            <DoodleIcon name="close" size={32} />
          </Pressable>
          <Text style={styles.calendarEditorHeaderTitle}>일정</Text>
          <View style={styles.calendarEditorHeaderButton} />
        </View>

        {/* 안드로이드는 키보드가 닫힌 뒤에도 줄어든 높이가 남아 하단 바 아래가 비므로, 키보드가 열려 있을 때만 맞춥니다. */}
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS === 'ios' || isKeyboardOpen} style={styles.calendarSheetKeyboardArea}>
          <ScrollView contentContainerStyle={styles.calendarSheetScrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={styles.calendarSheetScroll}>
            <View style={styles.calendarSheet}>
            <View style={styles.calendarSheetTitleRow}>
              <View style={[styles.calendarColorDot, { backgroundColor: accentTone }]} />
              <TextInput
                // 이미 더 긴 제목은 열었다고 잘리지 않게 지금 길이까지 둔다.
                maxLength={Math.max(MAX_EVENT_TITLE_LENGTH, title.length)}
                multiline
                onChangeText={onChangeTitle}
                placeholder="일정을 입력해 주세요."
                placeholderTextColor="#8E9096"
                style={styles.calendarSheetTitleInput}
                value={title}
              />
              {!!onOpenAi && (
                <Pressable
                  accessibilityHint="메모로 날짜·시간·장소를 한 번에 넣어요"
                  accessibilityLabel="AI로 입력"
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={onOpenAi}
                  style={({ pressed }) => [styles.calendarEditorAiButton, { borderColor: accentTone }, pressed && styles.pressedFeedback]}
                >
                  <DoodleIcon name="sparkles" size={14} />
                  <Text style={[styles.calendarEditorAiText, { color: accentTone }]}>AI로 입력</Text>
                </Pressable>
              )}
            </View>
            <View style={styles.calendarSheetDivider} />
            <View style={styles.calendarSheetDateTimeBlock}>
              <DateTimePicker
                endDate={endDate}
                endTime={endTime}
                onChangeEndDate={onChangeEndDate}
                onChangeEndTime={onChangeEndTime}
                onChangeStartDate={onChangeStartDate}
                onChangeStartTime={onChangeStartTime}
                startDate={startDate}
                startTime={startTime}
              />
            </View>
            <View style={styles.calendarSheetDivider} />
            <View pointerEvents={isRepeatLocked ? 'none' : 'auto'} style={[styles.calendarSheetRow, isRepeatLocked && styles.calendarSheetRowLocked]}>
              <DoodleIcon name="repeat-outline" size={24} />
              <RepeatSelector
                onChangeRepeatEndDate={onChangeRepeatEndDate}
                onChangeRepeatMode={onChangeRepeatMode}
                onChangeRepeatWeekdays={onChangeRepeatWeekdays}
                repeatEndDate={repeatEndDate}
                repeatMode={repeatMode}
                repeatWeekdays={repeatWeekdays}
                startDate={startDate}
              />
            </View>
            <View style={styles.calendarSheetDivider} />
            <View style={styles.calendarSheetRow}>
              <DoodleIcon name="compass-outline" size={24} />
              <ActivityTypeSelector
                activityInput={activityInput}
                onChangeActivityInput={onChangeActivityInput}
              />
            </View>
            <View style={styles.calendarDefaultGuide}>
              <View style={styles.calendarDefaultGuideIcon}>
                <AppActionIcon name={defaultActivityGuides[activityInput].icon} size={31} />
              </View>
              <View style={styles.calendarDefaultGuideTextGroup}>
                <Text style={styles.calendarDefaultGuideTitle}>{defaultActivityGuides[activityInput].title}</Text>
                <Text style={styles.calendarDefaultGuideDesc}>
                  {startDateRain || defaultActivityGuides[activityInput].desc}
                </Text>
                {clearDates.length > 0 && (
                  <View style={styles.calendarClearDays}>
                    <Text style={styles.calendarClearDaysLabel}>맑은 날</Text>
                    {clearDates.map((date) => (
                      <Pressable
                        accessibilityLabel={`${dayLabel(date)} 날짜로 옮기기`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: date === startDate }}
                        hitSlop={10}
                        key={date}
                        onPress={() => moveToDate(date)}
                      >
                        <Text style={[styles.calendarClearDay, { color: accentTone }, date === startDate && styles.calendarClearDaySelected]}>
                          {shortDayLabel(date)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            </View>
            <View style={styles.calendarSheetDivider} />
            <View style={styles.calendarSheetRow}>
              <AppActionIcon name="notification" size={24} />
              <NotificationLeadSelector
                leads={notificationLeads}
                startAt={new Date(`${startDate}T${startTime}:00`).getTime()}
                onChangeLeads={onChangeNotificationLeads}
              />
            </View>
            <View style={styles.calendarSheetDivider} />
            <View style={styles.calendarSheetRow}>
              <AppActionIcon name="location" size={24} />
              {!!mapPickerSource && (
                <Pressable
                  accessibilityLabel={location ? `장소 ${location}, 지도에서 바꾸기` : '지도에서 장소 선택'}
                  onPress={() => {
                    Keyboard.dismiss();
                    setPendingLocation(null);
                    setIsMapMoving(false);
                    setMapPickerSearchText('');
                    setMapPickerSearchResults([]);
                    setIsMapPickerSearchOpen(false);
                    setIsMapPickerOpen(true);
                  }}
                  style={({ pressed }) => [styles.calendarSheetRowAction, pressed && styles.pressedFeedback]}
                >
                  {/* 고른 장소가 있으면 그 이름을 보여 줍니다. 없으면 고르라는 안내. */}
                  <Text numberOfLines={2} style={styles.calendarSheetRowText}>{location || '지도에서 장소 선택'}</Text>
                  <AppActionIcon name="map" size={25} />
                </Pressable>
              )}
            </View>
            {recentLocations.some((place) => place.label !== location) && (
              <ScrollView contentContainerStyle={styles.calendarRecentPlaces} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
                <Text style={styles.calendarRecentPlacesLabel}>최근</Text>
                {recentLocations.filter((place) => place.label !== location).map((place) => (
                  <Pressable
                    accessibilityLabel={`최근 장소 ${place.label} 고르기`}
                    accessibilityRole="button"
                    key={`${place.label}-${place.lat}-${place.lng}`}
                    onPress={() => applyPickedLocation(place)}
                    style={({ pressed }) => [styles.calendarDurationChip, pressed && styles.pressedFeedback]}
                  >
                    <Text numberOfLines={1} style={styles.calendarDurationChipText}>{place.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <View style={styles.calendarSheetDivider} />
            <View style={[styles.calendarSheetRow, styles.calendarMemoRow]}>
              <DoodleIcon name="document-text-outline" size={24} />
              <TextInput
                multiline
                onChangeText={onChangeMemo}
                placeholder="메모"
                placeholderTextColor="#8E9096"
                style={[styles.calendarSheetTextInput, styles.calendarMemoInput]}
                textAlignVertical="top"
                value={memo}
              />
            </View>
            </View>
          </ScrollView>
          {/* 하단 바: 왼쪽엔 일정 요약(첫 줄 시간, 둘째 줄 날짜·장소), 오른쪽엔 알약 버튼 '저장'. 지도 선택의 아래 칸과 같은 모양입니다. 제목이 비어 있으면 저장을 막습니다. */}
          <View style={[styles.calendarMapPickerConfirmBar, styles.calendarEditorBottomBar, { paddingBottom: isKeyboardOpen ? 10 : Math.max(12, insets.bottom + 8) }]}>
            <View style={styles.calendarMapPickerConfirmTextGroup}>
              <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={styles.calendarMapPickerConfirmTitle}>
                {startTime} ~ {endDate !== startDate ? `${dayLabel(endDate)} ` : ''}{endTime}
              </Text>
              <Text numberOfLines={1} style={styles.calendarMapPickerConfirmMeta}>
                {[dayLabel(startDate), location].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable
              disabled={!title.trim()}
              onPress={onSave}
              style={({ pressed }) => [
                styles.calendarMapPickerConfirmButton,
                { backgroundColor: title.trim() ? accentTone : textColors.disabled },
                pressed && title.trim() && styles.pressedFeedback,
              ]}
            >
              <Text style={[styles.calendarMapPickerConfirmButtonText, styles.calendarEditorSaveText]}>저장</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
        <Modal
          animationType="slide"
          visible={isMapPickerOpen}
          // 검색 키보드가 열려 있으면 뒤로 가기는 키보드만 닫습니다.
          onRequestClose={() => (Keyboard.isVisible() ? Keyboard.dismiss() : setIsMapPickerOpen(false))}
        >
          <View style={styles.calendarMapPickerBackdrop}>
            <View style={[styles.calendarMapPickerHeader, { paddingTop: Math.max(12, insets.top) }]}>
              <Pressable accessibilityLabel="지도 선택 닫기" onPress={() => setIsMapPickerOpen(false)} style={({ pressed }) => [styles.calendarEditorHeaderButton, pressed && styles.pressedFeedback]}>
                <DoodleIcon name="close" size={30} />
              </Pressable>
              <View style={styles.calendarMapPickerTitleGroup}>
                <Text style={styles.calendarEditorHeaderTitle}>지도에서 선택</Text>
              </View>
              <View style={styles.calendarEditorHeaderButton} />
            </View>
            <View style={styles.calendarMapPickerSearchWrap}>
              <View style={styles.calendarMapPickerSearchBar}>
                <AppActionIcon name="search" size={23} />
                <TextInput
                  onChangeText={(text) => {
                    mapPickerSubmitPendingRef.current = false;
                    setMapPickerSearchText(text);
                    setIsMapPickerSearchOpen(!!text.trim());
                  }}
                  onBlur={() => setTimeout(() => { if (!mapPickerSubmitPendingRef.current) setIsMapPickerSearchOpen(false); }, 120)}
                  onSubmitEditing={() => {
                    // 검색 버튼을 누르면 맨 위 결과로 바로 갑니다. 아직 찾는 중이면 결과가 오자마자 갑니다.
                    if (mapPickerSearchResults[0]) {
                      focusMapPickerPlace(mapPickerSearchResults[0]);
                      return;
                    }
                    if (mapPickerSearchMessage === '찾고 있어요.') {
                      mapPickerSubmitPendingRef.current = true;
                      return;
                    }
                    setIsMapPickerSearchOpen(false);
                    Keyboard.dismiss();
                  }}
                  placeholder={COPY.searchPlaceholder}
                  placeholderTextColor="#8E9096"
                  returnKeyType="search"
                  style={styles.calendarMapPickerSearchInput}
                  value={mapPickerSearchText}
                />
                {!!mapPickerSearchText && (
                  <Pressable
                    accessibilityLabel="검색어 지우기"
                    accessibilityRole="button"
                    hitSlop={10}
                    onPress={() => {
                      mapPickerSubmitPendingRef.current = false;
                      setMapPickerSearchText('');
                      setMapPickerSearchResults([]);
                      setIsMapPickerSearchOpen(false);
                    }}
                    style={({ pressed }) => pressed && styles.pressedFeedback}
                  >
                    <DoodleIcon name="close" size={20} />
                  </Pressable>
                )}
              </View>
              {isMapPickerSearchOpen && mapPickerSearchResults.length > 0 && (
                <View style={styles.calendarMapPickerSearchResults}>
                  <RegionKeywordRows keywords={mapPickerKeywords} onPick={setMapPickerSearchText} query={mapPickerSearchText} rowStyle={{ paddingHorizontal: 14 }} />
                  {mapPickerSearchResults.map((place, index) => (
                    <View key={`${place.label}-${place.lat}-${place.lng}-${index}`} style={styles.calendarMapPickerSearchResultItem}>
                      <Pressable onPress={() => focusMapPickerPlace(place)} style={styles.calendarMapPickerSearchResultMain}>
                        <Text style={styles.calendarMapPickerSearchResultTitle}>{place.label}</Text>
                        <Text numberOfLines={1} style={styles.calendarMapPickerSearchResultMeta}>{[place.category, place.address].filter(Boolean).join(' / ')}</Text>
                      </Pressable>
                    </View>
                  ))}
                  <Text style={styles.calendarMapPickerSearchAttribution}>네이버 지역 검색 결과</Text>
                </View>
              )}
              {isMapPickerSearchOpen && !!mapPickerSearchMessage && mapPickerSearchResults.length === 0 && (
                <Text style={styles.calendarMapPickerSearchMessage}>{mapPickerSearchMessage}</Text>
              )}
            </View>
            {!!mapPickerSource && (
              <View style={styles.calendarMapPickerWebView}>
                <WebView
                  ref={mapPickerWebViewRef}
                  source={{ uri: mapPickerSource }}
                  javaScriptEnabled
                  domStorageEnabled
                  androidLayerType="hardware"
                  mixedContentMode="always"
                  originWhitelist={['*']}
                  setSupportMultipleWindows={false}
                  thirdPartyCookiesEnabled
                  onLoadStart={() => { setIsMapReady(false); setIsMapLoadSlow(false); }}
                  onMessage={handleMapPickerMessage}
                  style={styles.calendarMapPickerWebView}
                />
                {/* 가운데 고정 핀: 핀 끝이 지도 정가운데에 닿습니다. 지도를 만지는 데 방해되지 않게 터치는 통과시킵니다. */}
                {showSearchHere && (
                  <View pointerEvents="box-none" style={styles.calendarMapPickerHereWrap}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={mapPickerHereStatus === 'loading'}
                      onPress={searchMapHere}
                      style={({ pressed }) => [styles.calendarMapPickerHereButton, pressed && styles.pressedFeedback]}
                    >
                      <AppActionIcon name="search" size={16} />
                      <Text style={styles.calendarMapPickerHereText}>
                        {mapPickerHereStatus === 'loading' ? '찾고 있어요' : mapPickerHereStatus === 'empty' ? '이 근처엔 결과가 없어요' : '현 지도에서 검색'}
                      </Text>
                    </Pressable>
                  </View>
                )}
                {!isMapReady && (
                  <View pointerEvents={isMapLoadSlow ? 'box-none' : 'none'} style={styles.calendarMapPickerLoading}>
                    <ActivityIndicator color={accentTone} />
                    <Text style={styles.calendarMapPickerLoadingText}>{isMapLoadSlow ? '지도가 늦게 열리고 있어요' : '지도를 불러오고 있어요'}</Text>
                    {isMapLoadSlow && (
                      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => mapPickerWebViewRef.current?.reload()}>
                        <Text style={[styles.calendarMapPickerLoadingRetry, { color: accentTone }]}>다시 불러오기</Text>
                      </Pressable>
                    )}
                  </View>
                )}
                {/* 검색 장소를 고르면 그 자리 번호 핀이 위치를 보여 주니 가운데 핀은 숨김(겹침 방지). 지도를 움직이면 다시 보임 */}
                <View pointerEvents="none" style={[styles.calendarMapPickerCenterPin, (!isMapReady || (pendingLocation?.source === 'naver_local' && !isMapMoving && mapPickerSearchResults.length > 0)) && { opacity: 0 }]}>
                  <Animated.View style={{ transform: [{ translateY: pinLift.interpolate({ inputRange: [0, 1], outputRange: [0, -12] }) }] }}>
                    <DoodleIcon name="location-sharp" size={46} />
                  </Animated.View>
                  <Animated.View style={[styles.calendarMapPickerPinShadow, { opacity: pinLift.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.15] }) }]} />
                </View>
              </View>
            )}
            {/* 아래 칸: 검색 결과 목록(지도 번호와 같은 순서) + 고른 위치·'이 위치로 설정'. 검색창 목록이 닫혀 있을 때만 보임 */}
            <View style={styles.calendarMapPickerBottom}>
            {!isMapPickerSearchOpen && !isKeyboardOpen && mapPickerSearchResults.length > 0 && (
              <>
              <View style={styles.calendarMapPickerResultHeadRow}>
                <Text style={styles.calendarMapPickerResultHead}>{mapPickerSearchResults.length}곳</Text>
                {([['accuracy', '정확도순'], ['distance', '가까운 순']] as const).filter(([key]) => key === 'accuracy' || !!mapPickerSearchNear).map(([key, label]) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: mapPickerSort === key }}
                    hitSlop={6}
                    key={key}
                    onPress={() => setMapPickerSort(key)}
                    style={[styles.calendarMapPickerSortChip, mapPickerSort === key && { borderColor: accentTone }]}
                  >
                    <Text style={[styles.calendarMapPickerSortChipText, mapPickerSort === key && { color: accentTone }]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" style={styles.calendarMapPickerResultList}>
                {mapPickerShownResults.map((place, index) => {
                  const selected = pendingLocation?.label === place.label && Math.abs(pendingLocation.lat - place.lat) < 0.0003 && Math.abs(pendingLocation.lng - place.lng) < 0.0003;
                  return (
                    <Pressable
                      accessibilityLabel={`${index + 1}번 ${place.label}${selected ? ', 고름' : ''}`}
                      accessibilityRole="button"
                      key={`list-${place.label}-${place.lat}-${place.lng}-${index}`}
                      onPress={() => focusMapPickerPlace(place)}
                      style={({ pressed }) => [styles.calendarMapPickerResultRow, pressed && styles.pressedFeedback]}
                    >
                      {/* 번호는 지도 위 동그라미와 같은 모양: 고른 곳은 채우고 나머지는 테두리만 */}
                      <View style={[styles.calendarMapPickerResultNumber, { borderColor: accentTone }, selected && { backgroundColor: accentTone }]}>
                        <Text style={[styles.calendarMapPickerResultNumberText, { color: selected ? '#FFFFFF' : accentTone }]}>{index + 1}</Text>
                      </View>
                      {/* 네이버 지도처럼: 이름(강조색) / 업종 / 거리 · 동네 */}
                      <View style={styles.calendarMapPickerSearchResultMain}>
                        <Text numberOfLines={1} style={[styles.calendarMapPickerResultName, { color: accentTone }]}>{place.label}</Text>
                        {!!place.category && <Text numberOfLines={1} style={styles.calendarMapPickerSearchResultMeta}>{place.category.split('>').pop()}</Text>}
                        <Text numberOfLines={1} style={styles.calendarMapPickerResultPlaceLine}>
                          {!!mapPickerSearchNear && <Text style={styles.calendarMapPickerResultDistance}>{formatDistanceKm(haversineKm(mapPickerSearchNear.lat, mapPickerSearchNear.lng, place.lat, place.lng))}  </Text>}
                          {place.address?.split(/\s+/).slice(1, 3).join(' ')}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
              </>
            )}
            <View style={[styles.calendarMapPickerConfirmBar, styles.calendarMapPickerConfirmBarInFlow, { paddingBottom: Math.max(14, insets.bottom + 10) }]}>
              <View style={styles.calendarMapPickerConfirmTextGroup}>
                <Text numberOfLines={2} style={styles.calendarMapPickerConfirmTitle}>
                  {isMapMoving ? '위치 찾는 중…' : pendingLocation ? pendingLocation.label : '지도를 움직여 핀을 맞춰 주세요'}
                </Text>
                <Text numberOfLines={2} style={styles.calendarMapPickerConfirmMeta}>
                  {isMapMoving
                    ? ''
                    : pendingLocation?.source === 'naver_local'
                      // 업종은 '생활,편의>편의점'에서 끝 단계('편의점')만 보여 줍니다.
                      ? [pendingLocation.category?.split('>').pop(), pendingLocation.address].filter(Boolean).join(' · ') || '네이버 지역 검색 결과'
                      : pendingLocation ? '핀이 가리키는 위치' : ''}
                </Text>
              </View>
              <Pressable
                disabled={!pendingLocation || isMapMoving}
                onPress={() => pendingLocation && applyPickedLocation(pendingLocation)}
                style={({ pressed }) => [
                  styles.calendarMapPickerConfirmButton,
                  { backgroundColor: pendingLocation && !isMapMoving ? accentTone : textColors.disabled },
                  pressed && pendingLocation && styles.pressedFeedback,
                ]}
              >
                <Text style={styles.calendarMapPickerConfirmButtonText}>이 위치로 설정</Text>
              </Pressable>
            </View>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
    </>
  );
}

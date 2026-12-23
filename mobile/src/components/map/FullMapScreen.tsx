import { DoodleIcon } from '../shared/DoodleIcon';
import type { ReactNode, RefObject } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, Text, TextInput, View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import { WebView } from '../shared/WebView';
import type { WebView as WebViewType } from 'react-native-webview';

import { getMapForecast } from '../../api/dustEndpoints';
import { mapForecastAt, mapForecastHours, mapHourText, type MapForecast } from '../../features/regionMap/mapForecast';
import { styles } from '../../styles/appStyles';
import { textColors } from '../../theme/bauhaus';
import { AppActionIcon } from '../shared/AppActionIcon';
import type { StationDustItem } from '../../types/dust';
import type { RegionState } from '../../types/region';
import type { WeatherState } from '../../types/weather';
import { formatDistanceKm, stationLabel, stationResults, type RegionSearchResult } from '../../features/region/regionPlaceSearch';
import { isSameRegion } from '../../features/region/regionUtils';
import { uniqueStations } from '../../features/stations/stationUtils';
import type { HomeMapData } from '../home/HomeMapPreview';
import { MAP_RULER_TOP, MapTimeRuler } from './MapTimeRuler';
import { StationBottomSheet } from './StationBottomSheet';
import { useRegionMapPage } from './useRegionMapPage';
import { accentBorderTone, accentTone } from '../../theme/appTheme';
import { useSubmitTopResult } from '../../features/region/useSubmitTopResult';
import { COPY } from '../../constants/copy';
import { RegionKeywordRows, RegionPlaceTitle } from '../shared/RegionSearchRows';

type FullMapScreenProps = {
  bottomToast: ReactNode;
  dismissMapSearchKeyboard: () => void;
  favoriteRegions: RegionState[];
  focusGpsMapRegion: () => void;
  focusMapStation: (station?: StationDustItem, label?: string) => void;
  handleMapMessage: (event: { nativeEvent: { data: string } }) => void;
  isLoadingStations: boolean;
  isMapSearching: boolean;
  isMapSearchFocused: boolean;
  mapMarkerMode: 'dust' | 'weather';
  mapRecentSearches: StationDustItem[];
  mapSearchInputRef: RefObject<TextInputInstance | null>;
  mapSearchMessage: string;
  mapSearchOverlayInputRef: RefObject<TextInputInstance | null>;
  mapSearchOverlayOpacity: Animated.Value;
  mapSearchOverlayTranslateY: Animated.Value;
  mapSearchText: string;
  // 구별 지도에 넣을 측정소와 가운데 지역(홈의 작은 지도와 같음)
  map: HomeMapData;
  mapViewKey: number;
  mapWebViewRef: RefObject<WebViewType | null>;
  onBackHome: () => void;
  onClearRecentSearches: () => void;
  onRemoveRecentSearch: (station: StationDustItem) => void;
  onToggleFavorite: (station: StationDustItem) => void;
  searchKeywords: string[];
  searchSuggestions: RegionSearchResult[];
  selectedStation: StationDustItem | null;
  setIsMapSearchFocused: (value: boolean) => void;
  setMapSearchMessage: (value: string) => void;
  setMapSearchText: (value: string) => void;
  setSelectedStation: (station: StationDustItem | null) => void;
  setShowSearchSuggestions: (value: boolean) => void;
  showSearchSuggestions: boolean;
  switchMapMarkerMode: (mode: 'dust' | 'weather') => void;
  // 홈 맨 위에 보이는 지금 날씨
  weather?: WeatherState | null;
};

// The full map surface stays separate from App so search, marker mode, and bottom sheet UI evolve together.
export function FullMapScreen({
  bottomToast,
  dismissMapSearchKeyboard,
  favoriteRegions,
  focusGpsMapRegion,
  focusMapStation,
  handleMapMessage,
  isLoadingStations,
  isMapSearching,
  isMapSearchFocused,
  mapMarkerMode,
  mapRecentSearches,
  mapSearchInputRef,
  mapSearchMessage,
  mapSearchOverlayInputRef,
  mapSearchOverlayOpacity,
  mapSearchOverlayTranslateY,
  mapSearchText,
  map,
  mapViewKey,
  mapWebViewRef,
  onBackHome,
  onClearRecentSearches,
  onRemoveRecentSearch,
  onToggleFavorite,
  searchKeywords,
  searchSuggestions,
  selectedStation,
  setIsMapSearchFocused,
  setMapSearchMessage,
  setMapSearchText,
  setSelectedStation,
  setShowSearchSuggestions,
  showSearchSuggestions,
  switchMapMarkerMode,
  weather,
}: FullMapScreenProps) {
  // 검색어가 있으면 장소 검색 결과(근처 측정소 포함), 없으면 최근에 본 측정소.
  const overlayItems = mapSearchText.trim() ? searchSuggestions : stationResults(uniqueStations(mapRecentSearches));
  // 장소로 찾은 결과면 그 장소 이름을, 측정소 이름으로 찾은 결과면 측정소를 그대로 씁니다.
  const focusResult = (result?: RegionSearchResult) => {
    if (result) focusMapStation(result.station, result.distanceKm === null ? undefined : result.title);
  };
  // 지도에 보이는 시각: 0은 현재, n은 n번째 예보 시각. 측정소 값이 새로 오면 예보도 다시 받음.
  const [forecast, setForecast] = useState<MapForecast | null>(null);
  const [pickedStep, setStep] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getMapForecast().then((next) => { if (!cancelled && next?.times?.length) setForecast(next); }).catch(() => {});
    return () => { cancelled = true; };
  }, [map.stations]);
  const hours = useMemo(() => mapForecastHours(forecast, new Date()), [forecast]);
  const dates = useMemo(() => hours.map(({ date }) => date), [hours]);
  const showRuler = mapMarkerMode === 'weather' && hours.length > 0;
  const step = showRuler ? Math.min(pickedStep, hours.length) : 0;
  const picked = step ? hours[step - 1] : null;
  const { forecastValues, html, values } = useRegionMapPage(map, mapMarkerMode, weather, forecast, picked?.index ?? null);
  const sendForecast = () => mapWebViewRef.current?.injectJavaScript(`window.__forecast = ${JSON.stringify(forecastValues)}; if (window.setForecast) window.setForecast(window.__forecast); true;`);
  useEffect(() => {
    sendForecast();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forecastValues]);
  const pickedWeather = selectedStation && forecast && picked ? mapForecastAt(forecast, selectedStation, picked.index) : null;
  // 페이지가 다 뜬 뒤, 그리고 값이 바뀔 때마다 넣어 줍니다.
  const sendValues = () => {
    const json = JSON.stringify(values);
    mapWebViewRef.current?.injectJavaScript(`window.__regionValues = ${json}; if (window.setRegionValues) window.setRegionValues(window.__regionValues); true;`);
  };
  useEffect(() => {
    sendValues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values]);
  // 범례는 상세 창이나 시간 자 위로 올라감
  const rulerTop = showRuler ? MAP_RULER_TOP : 0;
  const setSheetHeight = (height: number) => mapWebViewRef.current?.injectJavaScript(`if (window.setSheetHeight) window.setSheetHeight(${Math.max(height, rulerTop)}); true;`);
  // 상세 창을 닫으면 지도의 고른 표시도 지웁니다.
  useEffect(() => {
    if (!selectedStation) mapWebViewRef.current?.injectJavaScript('if (window.clearRegionSelection) { window.clearRegionSelection(); } true;');
  }, [mapWebViewRef, selectedStation]);
  useEffect(() => {
    if (!selectedStation) setSheetHeight(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulerTop, selectedStation]);
  // 바다처럼 구가 아닌 곳을 누르면 상세 창이 내려감
  const [closingStation, setClosingStation] = useState<StationDustItem | null>(null);
  const onMapMessage = (event: { nativeEvent: { data: string } }) => {
    if (event.nativeEvent.data.includes('"map-tapped"')) setClosingStation(selectedStation);
    else handleMapMessage(event);
  };
  const submitSearch = useSubmitTopResult(searchSuggestions, isMapSearching, mapSearchText, focusResult);

  return (
    <View style={styles.fullMapContainer}>
      <WebView
        key={mapViewKey}
        ref={mapWebViewRef}
        source={{ html }}
        javaScriptEnabled
        androidLayerType="hardware"
        originWhitelist={['*']}
        onLoadEnd={() => {
          sendValues();
          sendForecast();
          if (!selectedStation) setSheetHeight(0);
        }}
        onMessage={onMapMessage}
        overScrollMode="never"
        style={styles.fullMapWebView}
      />
      <View style={[styles.mapSearchBar, { borderColor: accentBorderTone, shadowColor: accentTone }]}>
        <Pressable accessibilityLabel={"\uD648\uC73C\uB85C \uB3CC\uC544\uAC00\uAE30"} onPress={onBackHome} style={({ pressed }) => [styles.mapSearchBackInlineButton, pressed && styles.pressedFeedback]}>
          <DoodleIcon name="chevron-back" size={21} />
        </Pressable>
        <TextInput
          ref={mapSearchInputRef}
          value={mapSearchText}
          onBlur={() => setTimeout(() => setShowSearchSuggestions(false), 120)}
          onChangeText={(text) => {
            setMapSearchText(text);
            setMapSearchMessage('');
            setShowSearchSuggestions(true);
          }}
          onFocus={() => {
            setIsMapSearchFocused(true);
            setShowSearchSuggestions(false);
          }}
          onSubmitEditing={submitSearch}
          placeholder={COPY.searchPlaceholder}
          placeholderTextColor={textColors.muted}
          returnKeyType="search"
          style={styles.mapSearchInput}
        />
        <Pressable accessibilityLabel={"GPS \uAE30\uC900 \uC9C0\uC5ED\uC73C\uB85C \uC774\uB3D9"} onPress={focusGpsMapRegion} style={({ pressed }) => [styles.mapSearchGpsButton, pressed && styles.pressedFeedback]}>
          <AppActionIcon name="location" size={25} />
        </Pressable>
      </View>
      {!showSearchSuggestions && !isMapSearchFocused && (
        <View style={[styles.mapMarkerModeControl, { borderColor: accentBorderTone, shadowColor: accentTone }]}>
          {(['weather', 'dust'] as const).map((mode) => {
            const active = mapMarkerMode === mode;
            return (
              <Pressable
                accessibilityLabel={`${mode === 'weather' ? '기온' : '미세먼지'} 지도 보기`}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                key={mode}
                onPress={() => switchMapMarkerMode(mode)}
                style={({ pressed }) => [
                  styles.mapMarkerModeButton,
                  active && { backgroundColor: accentTone },
                  pressed && styles.pressedFeedback,
                ]}
              >
                <DoodleIcon color={active ? '#FFFFFF' : undefined} name={mode === 'weather' ? 'thermometer-outline' : 'leaf-outline'} size={18} />
                <Text style={[styles.mapMarkerModeButtonText, active && styles.mapMarkerModeButtonTextActive]}>{mode === 'weather' ? '기온' : '미세먼지'}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {showSearchSuggestions && !isMapSearchFocused && searchSuggestions.length > 0 && (
        <View style={[styles.searchSuggestions, { borderColor: accentBorderTone, shadowColor: accentTone }]}>
          {searchSuggestions.map((result) => (
            <Pressable
              key={`${result.key}-inline`}
              onPressIn={dismissMapSearchKeyboard}
              onPress={() => focusResult(result)}
              style={({ pressed }) => [styles.searchSuggestionItem, pressed && styles.pressedFeedback]}
            >
              <Text style={styles.searchSuggestionTitle}>{result.title}</Text>
              <Text style={styles.searchSuggestionMeta}>{result.meta}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {isMapSearchFocused && (
        <Animated.View style={[styles.mapSearchOverlay, { opacity: mapSearchOverlayOpacity, transform: [{ translateY: mapSearchOverlayTranslateY }] }]}>
          <View style={[styles.mapSearchOverlayHeader, { borderColor: accentBorderTone, shadowColor: accentTone }]}>
            <Pressable onPress={() => setIsMapSearchFocused(false)} style={({ pressed }) => [styles.mapSearchBackButton, pressed && styles.pressedFeedback]}>
              <DoodleIcon name="chevron-back" size={21} />
            </Pressable>
            <TextInput
              ref={mapSearchOverlayInputRef}
              autoFocus
              value={mapSearchText}
              onChangeText={(text) => {
                setMapSearchText(text);
                setMapSearchMessage('');
              }}
              onSubmitEditing={submitSearch}
              placeholder={COPY.searchPlaceholder}
              placeholderTextColor={textColors.muted}
              returnKeyType="search"
              style={styles.mapSearchOverlayInput}
            />
            <Pressable accessibilityLabel={"GPS \uAE30\uC900 \uC9C0\uC5ED\uC73C\uB85C \uC774\uB3D9"} onPress={focusGpsMapRegion} style={({ pressed }) => [styles.mapSearchOverlayGpsButton, pressed && styles.pressedFeedback]}>
              <AppActionIcon name="location" size={25} />
            </Pressable>
          </View>
          {(mapSearchText.trim() || mapRecentSearches.length > 0) && (
            <View style={styles.mapSearchModeRow}>
              <Text style={[styles.mapSearchModePill, mapSearchText.trim() && styles.mapSearchModePillMuted]}>
                {mapSearchText.trim() ? "\uAC80\uC0C9 \uACB0\uACFC" : "\uCD5C\uADFC \uAC80\uC0C9"}
              </Text>
              {!mapSearchText.trim() && (
                <Pressable onPress={onClearRecentSearches} style={({ pressed }) => [styles.mapSearchClearButton, pressed && styles.pressedFeedback]}>
                  <Text style={styles.mapSearchClearText}>{"\uC804\uCCB4 \uC0AD\uC81C"}</Text>
                </Pressable>
              )}
            </View>
          )}
          {(mapSearchText.trim() || mapRecentSearches.length > 0) && (
            <View style={[styles.mapSearchOverlayList, { borderColor: accentBorderTone, shadowColor: accentTone }]}>
              {!!mapSearchText.trim() && (
                <RegionKeywordRows
                  keywords={searchKeywords}
                  onPick={(keyword) => {
                    setMapSearchText(keyword);
                    setMapSearchMessage('');
                  }}
                  query={mapSearchText}
                  rowStyle={styles.mapSearchKeywordRow}
                />
              )}
              {overlayItems.length === 0 ? (
                // 추천 검색어가 있으면 '결과 없음' 대신 그 줄만 보여 준다.
                (isMapSearching || !mapSearchText.trim() || searchKeywords.length === 0) && (
                  <Text style={styles.mapSearchEmptyText}>{isMapSearching ? '찾고 있어요.' : COPY.searchEmpty}</Text>
                )
              ) : (
                overlayItems.map((result) => (
                  <View key={`${result.key}-overlay`} style={styles.mapSearchOverlayItem}>
                    <Pressable onPressIn={dismissMapSearchKeyboard} onPress={() => focusResult(result)} style={({ pressed }) => [styles.mapSearchOverlaySelect, pressed && styles.pressedFeedback]}>
                      <AppActionIcon name="location" size={25} />
                      <View style={styles.mapSearchOverlayTextGroup}>
                        <RegionPlaceTitle category={result.category} query={mapSearchText} style={styles.mapSearchOverlayTitle} title={result.title} />
                        {!!result.meta && <Text numberOfLines={1} style={styles.mapSearchOverlayMeta}>{result.meta}</Text>}
                        {result.distanceKm !== null && (
                          <Text numberOfLines={1} style={[styles.mapSearchOverlayMeta, { color: accentTone }]}>
                            {`근처 측정소 ${result.station.sido ?? ''} ${stationLabel(result.station)} · ${formatDistanceKm(result.distanceKm)}`}
                          </Text>
                        )}
                      </View>
                    </Pressable>
                    {!mapSearchText.trim() && (
                      <Pressable accessibilityLabel="최근 검색 삭제" onPress={() => onRemoveRecentSearch(result.station)} style={({ pressed }) => [styles.mapSearchRemoveButton, pressed && styles.pressedFeedback]}>
                        <DoodleIcon name="close" size={19} />
                      </Pressable>
                    )}
                  </View>
                ))
              )}
            </View>
          )}
        </Animated.View>
      )}
      {!!mapSearchMessage && <Text style={[styles.mapSearchMessage, { borderColor: accentBorderTone }]}>{mapSearchMessage}</Text>}
      {isLoadingStations && (
        <View style={[styles.mapLoadingBadge, { borderColor: accentBorderTone, shadowColor: accentTone }]}>
          <ActivityIndicator color={accentTone} />
          <Text style={styles.mapLoadingText}>{"\uC9C0\uB3C4 \uAC31\uC2E0 \uC911"}</Text>
        </View>
      )}
      {showRuler && <MapTimeRuler covered={!!selectedStation} hours={dates} onChange={setStep} step={step} />}
      {selectedStation && (
        <StationBottomSheet
          closing={closingStation === selectedStation}
          isFavorite={favoriteRegions.some((region) => isSameRegion(region, { city: selectedStation.sido ?? '', region: selectedStation.city || selectedStation.name || '' }))}
          onClose={() => setSelectedStation(null)}
          onHeightChange={setSheetHeight}
          onToggleFavorite={onToggleFavorite}
          picked={picked && pickedWeather ? { ...pickedWeather, time: mapHourText(picked.date, new Date()) } : null}
          station={selectedStation}
        />
      )}
      {bottomToast}
    </View>
  );
}

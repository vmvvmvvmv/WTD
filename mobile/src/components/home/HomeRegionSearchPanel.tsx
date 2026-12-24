import { DoodleIcon } from '../shared/DoodleIcon';
import { ActivityIndicator, Animated, Pressable, Text, TextInput, View } from 'react-native';

import { styles } from '../../styles/appStyles';
import { textColors } from '../../theme/bauhaus';
import type { StationDustItem } from '../../types/dust';
import type { RegionState } from '../../types/region';
import { formatDistanceKm, stationLabel, type RegionSearchResult } from '../../features/region/regionPlaceSearch';
import { isSameRegion } from '../../features/region/regionUtils';
import { useSubmitTopResult } from '../../features/region/useSubmitTopResult';
import { accentTone } from '../../theme/appTheme';
import { useSceneInk } from '../../theme/weatherTheme';
import { COPY } from '../../constants/copy';
import { RegionKeywordRows, RegionPlaceTitle } from '../shared/RegionSearchRows';

type Props = {
  favoriteRegions: RegionState[];
  gpsRegion: RegionState | null;
  isLoadingStations: boolean;
  isLocating: boolean;
  isSearching: boolean;
  // 검색어로 시작하는 지역 이름(추천 검색어). 누르면 그 이름으로 다시 찾는다.
  keywords: string[];
  // 현재 위치 찾기의 진행·실패 문구. 설정 화면과 같은 값.
  locationMessage: string;
  // 지금 위치를 새로 읽어 가장 가까운 지역으로 바꾼다. 이미 현재 위치 기준이어도 누를 수 있다(그새 움직였을 수 있어서).
  onUseCurrentLocation: () => void;
  onChangeText: (value: string) => void;
  onSelectResult: (result: RegionSearchResult) => void;
  onToggleFavorite: (station: StationDustItem, name?: string) => void;
  panelAnimation: { opacity: Animated.Value; translateY: Animated.Value };
  searchText: string;
  selectedRegion: RegionState;
  suggestions: RegionSearchResult[];
  // 맨 위 날씨 색. 입력 줄 바탕을 이 색으로 칠해 헤더와 끊김 없이 잇는다.
  themeColor: string;
};

// 홈 '지역 검색' 패널: 아무 장소·주소·지역이나 찾고, 고르면 그 근처 측정소를 기준 지역으로 씁니다. 별표는 그 측정소 지역을 즐겨찾기에 넣습니다.
export function HomeRegionSearchPanel({
  favoriteRegions,
  gpsRegion,
  isLoadingStations,
  isLocating,
  isSearching,
  keywords,
  locationMessage,
  onUseCurrentLocation,
  onChangeText,
  onSelectResult,
  onToggleFavorite,
  panelAnimation,
  searchText,
  selectedRegion,
  suggestions,
  themeColor,
}: Props) {
  const ink = useSceneInk();
  const isGpsSelected = !!gpsRegion && isSameRegion(gpsRegion, selectedRegion);
  // 검색 키로 기준 지역을 바로 바꾸는 건 동네·측정소 이름이나 주소일 때만. 'CGV' 같은 가게면 목록에서 고르게(엉뚱한 동네로 바뀌지 않게).
  const submitSearch = useSubmitTopResult(suggestions, isSearching, searchText, onSelectResult, (result) => !result.source || result.source === 'naver_geocode');
  return (
    // 바깥 줄은 날씨 색으로 고정하고 안쪽만 페이드한다. 안쪽이 투명할 때 뒤의 밝은 바탕이 비쳐 흰색이 번쩍였다.
    <View style={{ backgroundColor: themeColor }}>
    <Animated.View style={[styles.homeRegionSearchPanel, { opacity: panelAnimation.opacity, transform: [{ translateY: panelAnimation.translateY }] }]}>
      <View style={[styles.homeRegionSearchTop, { backgroundColor: themeColor }]}>
        <Text style={[styles.favoritePickerTitle, { color: ink.sub, marginTop: 8 }]}>지역 검색</Text>
        <View style={styles.homeRegionSearchTopRow}>
          <View style={styles.homeRegionSearchInputRow}>
            <TextInput
              autoFocus
              value={searchText}
              onChangeText={onChangeText}
              placeholder={COPY.searchPlaceholder}
              placeholderTextColor="#8E9096"
              onSubmitEditing={submitSearch}
              returnKeyType="search"
              style={styles.homeRegionSearchInput}
            />
            <Pressable
              accessibilityLabel={isGpsSelected ? '현재 위치 다시 찾기' : '현재 위치 기준으로 설정'}
              disabled={isLocating}
              onPress={onUseCurrentLocation}
              style={({ pressed }) => [styles.homeRegionSearchGpsButton, pressed && styles.pressedFeedback]}
            >
              {/* 현재 위치를 보고 있으면 채운 아이콘, 위치를 찾는 동안은 도는 표시. */}
              {isLocating ? <ActivityIndicator color={accentTone} /> : <DoodleIcon name={isGpsSelected ? 'locate' : 'locate-outline'} size={23} />}
            </Pressable>
          </View>
        </View>
      </View>
      <View style={styles.homeRegionSearchBody}>
      {!!locationMessage && <Text accessibilityLiveRegion="polite" style={styles.homeRegionSearchEmpty}>{locationMessage}</Text>}
      {isLoadingStations && (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={accentTone} />
          <Text style={styles.mutedText}>지역 목록을 불러오고 있어요.</Text>
        </View>
      )}
      {!!searchText.trim() && isSearching && suggestions.length === 0 && (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={accentTone} />
          <Text style={styles.mutedText}>찾고 있어요.</Text>
        </View>
      )}
      {!!searchText.trim() && !isSearching && suggestions.length === 0 && keywords.length === 0 && !isLoadingStations && (
        <Text style={styles.homeRegionSearchEmpty}>{COPY.searchEmpty}</Text>
      )}
      {!!searchText.trim() && keywords.length > 0 && (
        <View style={styles.homeRegionKeywordList}>
          <RegionKeywordRows keywords={keywords} onPick={onChangeText} query={searchText} />
        </View>
      )}
      {suggestions.length > 0 && (
        // 결과는 많아야 6개라 따로 스크롤하지 않습니다. 목록 안 스크롤이 끝에 닿으면 홈 화면 전체가 같이 움직였습니다.
        <View style={styles.homeRegionSuggestionList}>
          {suggestions.map((result) => {
            const { station } = result;
            const regionName = stationLabel(station);
            const alreadyFavorite = favoriteRegions.some((region) => isSameRegion(region, { city: station.sido ?? '', region: regionName }));
            return (
              <View key={result.key} style={styles.homeRegionSuggestionItem}>
                <Pressable
                  onPress={() => onSelectResult(result)}
                  style={({ pressed }) => [styles.homeRegionSuggestionSelect, pressed && styles.pressedFeedback]}
                >
                  <DoodleIcon color={textColors.secondary} name="location-outline" size={18} style={styles.homeRegionSuggestionPin} />
                  <View style={styles.homeRegionSuggestionTextGroup}>
                    <RegionPlaceTitle category={result.category} query={searchText} style={styles.homeRegionSuggestionTitle} title={result.title} />
                    {!!result.meta && <Text numberOfLines={1} style={styles.homeRegionSuggestionMeta}>{result.meta}</Text>}
                    {result.distanceKm !== null && (
                      <Text numberOfLines={1} style={[styles.homeRegionSuggestionMeta, { color: accentTone }]}>
                        {`근처 측정소 ${station.sido ?? ''} ${regionName} · ${formatDistanceKm(result.distanceKm)}`}
                      </Text>
                    )}
                  </View>
                </Pressable>
                <Pressable
                  accessibilityLabel={alreadyFavorite ? `${regionName} 즐겨찾기 삭제` : `${regionName} 즐겨찾기 추가`}
                  onPress={() => onToggleFavorite(station, result.regionName)}
                  style={({ pressed }) => [styles.homeRegionSuggestionStarButton, pressed && styles.pressedFeedback]}
                >
                  <DoodleIcon color={alreadyFavorite ? undefined : textColors.disabled} name={alreadyFavorite ? 'star' : 'star-outline'} size={22} />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
      </View>
    </Animated.View>
    </View>
  );
}

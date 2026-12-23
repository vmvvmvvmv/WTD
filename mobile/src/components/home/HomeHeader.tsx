import { DoodleIcon } from '../shared/DoodleIcon';
import * as Haptics from 'expo-haptics';
import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import { styles } from '../../styles/appStyles';
import { textColors } from '../../theme/bauhaus';
import type { CurrentDustItem } from '../../types/dust';
import type { RegionState } from '../../types/region';
import type { WeatherState } from '../../types/weather';
import { formatCurrentBasis } from '../../features/dashboard/currentBasis';
import { isSameRegion, regionName } from '../../features/region/regionUtils';
import { openTodayForecast } from './HomeHeroBanner';
import { AppActionIcon } from '../shared/AppActionIcon';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';
import { accentTone } from '../../theme/appTheme';
import { useReducedMotion } from 'react-native-reanimated';
import { HomeHeaderMotion } from './HomeWeatherScene';
import { nightIconKind } from './hourGraph';
import { toIsoDate } from '../../utils/date';
import { useSceneInk } from '../../theme/weatherTheme';

// 즐겨찾기 고르기는 흰 카드로 띄워 원래 글자색을 그대로 쓴다. 머리 글자색은 날씨 장면(useSceneInk)을 따른다.
const THEME_CARD = { backgroundColor: '#FFFFFF', borderRadius: 16, borderTopWidth: 0, paddingHorizontal: 12 } as const;

type PanelAnimation = { opacity: Animated.Value; translateY: Animated.Value };

type Props = {
  currentItem: CurrentDustItem | null;
  error: string;
  favoriteRegions: RegionState[];
  gpsRegion: RegionState | null;
  // 내 위치를 못 찾아 기본 지역을 보여 주는 중
  isDefaultRegion: boolean;
  isSearchOpen: boolean;
  onApplyRegion: (region: RegionState, message: string) => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onRemoveFavorite: (region: RegionState) => void;
  onRetry: () => void;
  onToggleFavoritePicker: () => void;
  panelAnimation: PanelAnimation;
  selectedRegion: RegionState;
  showFavoritePicker: boolean;
  // 지금 날씨 색(theme/weatherTheme). 머리 바탕이 이 색이고 글자는 흰색.
  themeColor: string;
  weather: WeatherState | null;
};

// 홈 맨 위: 지역 이름·지역 검색·날씨 칩, 기준 시각(또는 오류), 즐겨찾기 지역 바꾸기.
export function HomeHeader({
  currentItem,
  error,
  favoriteRegions,
  gpsRegion,
  isDefaultRegion,
  isSearchOpen,
  onApplyRegion,
  onOpenSearch,
  onOpenSettings,
  onRemoveFavorite,
  onRetry,
  onToggleFavoritePicker,
  panelAnimation,
  selectedRegion,
  showFavoritePicker,
  themeColor,
  weather,
}: Props) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const ink = useSceneInk();
  const now = new Date();
  const ON_THEME = { card: THEME_CARD, sub: { color: ink.sub }, text: { color: ink.main } };
  // 밝은 바탕(맑음·흐림·눈)에서는 연분홍 오류 글자가 안 보여 짙은 빨강으로 쓴다.
  const errorTone = ink.light ? '#B42318' : '#FFC9CF';
  const isCompactHeader = width < 340;
  // 지역 이름을 옆으로 밀면 현재 위치·즐겨찾기 지역을 차례로 바꿉니다(왼쪽으로 밀면 다음, 오른쪽이면 이전).
  const swipeRegions = [gpsRegion, ...favoriteRegions].filter((region, index, list): region is RegionState => (
    !!region && list.findIndex((other) => !!other && isSameRegion(other, region)) === index
  ));
  const swipeRef = useRef({ apply: onApplyRegion, regions: swipeRegions, selected: selectedRegion });
  useLayoutEffect(() => { swipeRef.current = { apply: onApplyRegion, regions: swipeRegions, selected: selectedRegion }; });
  // eslint-disable-next-line react-hooks/refs -- PanResponder 핸들러는 터치할 때만 ref를 읽는데, 컴파일러는 렌더 중에 읽는다고 봄
  const regionSwipe = useState(() => PanResponder.create({
    // 버튼이 터치를 먼저 잡으므로, 옆으로 미는 게 분명하면 그 터치를 가로챕니다(그냥 누르면 원래대로 버튼).
    onMoveShouldSetPanResponderCapture: (_event, gesture) => Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_event, gesture) => {
      const { apply, regions, selected } = swipeRef.current;
      if (regions.length < 2 || Math.abs(gesture.dx) < 40) return;
      const index = regions.findIndex((region) => isSameRegion(region, selected));
      const step = gesture.dx < 0 ? 1 : -1;
      const next = regions[((index < 0 ? 0 : index + step) + regions.length) % regions.length];
      Haptics.selectionAsync().catch(() => {});
      apply(next, `${next.city} ${regionName(next)} 기준으로 바꿨어요.`);
    },
  }))[0];
  return (
    <View style={[styles.homeHeader, { backgroundColor: themeColor, borderBottomColor: themeColor, overflow: 'hidden' }]}>
      {!reduceMotion && <HomeHeaderMotion label={weather?.label} rainMm={weather?.rainMm} windSpeed={weather?.windSpeed} />}
      <View style={[styles.homeTitleRow, isCompactHeader && styles.homeTitleRowCompact]}>
        {/* 바깥 View가 옆으로 미는 손짓을 먼저 가로챕니다(버튼 위에 직접 걸면 버튼이 터치를 가져감). */}
        <View {...regionSwipe.panHandlers} style={styles.homeTitleSwipeArea}>
        <Pressable
          accessibilityHint={swipeRegions.length > 1 ? '옆으로 밀면 즐겨찾기 지역으로 바뀌어요' : undefined}
          accessibilityLabel={isSearchOpen ? '지역 검색 닫기' : favoriteRegions.length === 0 ? '지역 검색 열기' : '지역 바꾸기 열기'}
          // 지역 검색 버튼은 따로 없음: 즐겨찾기가 없으면 바로 검색, 있으면 '지역 바꾸기' 목록(맨 아래 '다른 지역 검색'). 검색 중이면 닫기.
          onPress={isSearchOpen || favoriteRegions.length === 0 ? onOpenSearch : onToggleFavoritePicker}
          style={({ pressed }) => [styles.homeTitleButton, pressed && styles.pressedFeedback]}
        >
          <View style={styles.homeTitleInline}>
            <Text numberOfLines={1} style={[styles.title, styles.homeRegionTitle, isCompactHeader && styles.homeRegionTitleCompact, ON_THEME.text]}>{selectedRegion.city} {regionName(selectedRegion)}</Text>
            {/* 누르면 지역 검색·지역 바꾸기라서 + */}
            <DoodleIcon color={ink.main} name="add" noSpark size={22} style={styles.homeTitleChevron} />
          </View>
        </Pressable>
        </View>
        {/* 기온을 아직 모르면 "--° 날씨" 같은 빈 칩 대신 아예 숨깁니다. */}
        {typeof weather?.temperature === 'number' && (
          <Pressable
            accessibilityHint="오늘 시간별 예보를 펼쳐요"
            accessibilityLabel={`현재 ${Math.round(weather.temperature)}도${weather.label ? `, ${weather.label}` : ''}`}
            accessibilityRole="button"
            hitSlop={8}
            onPress={openTodayForecast}
            style={({ pressed }) => [styles.homeWeatherChip, pressed && styles.pressedFeedback]}
          >
            <WeatherIcon kind={nightIconKind(weatherIconKind(weather.label, weather.windSpeed), toIsoDate(now), now.getHours())} size={24} />
            <View>
              <Text style={[styles.homeWeatherValue, ON_THEME.text]}>{Math.round(weather.temperature)}°</Text>
              {!!weather.label && !isCompactHeader && <Text style={[styles.homeWeatherLabel, ON_THEME.sub]}>{weather.label}</Text>}
            </View>
          </Pressable>
        )}
        {/* 설정은 아래 탭 대신 맨 오른쪽 톱니바퀴로 엶 */}
        <Pressable
          accessibilityLabel="설정 열기"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onOpenSettings}
          style={({ pressed }) => [styles.homeSettingsButton, pressed && styles.pressedFeedback]}
        >
          <DoodleIcon color={ink.main} name="settings" noSpark size={23} />
        </Pressable>
      </View>
      {error && !currentItem ? (
        <Pressable
          accessibilityLabel={`${error} 다시 시도`}
          accessibilityRole="button"
          hitSlop={8}
          onPress={onRetry}
          style={({ pressed }) => [styles.homeErrorRow, pressed && styles.pressedFeedback]}
        >
          <DoodleIcon color={errorTone} name="cloud-offline-outline" size={14} />
          <Text style={[styles.homeErrorText, { color: errorTone }]}>{error}</Text>
          <Text style={[styles.homeErrorRetry, ON_THEME.text]}>다시 시도</Text>
        </Pressable>
      ) : (
        <Text style={[styles.homeBasisText, ON_THEME.sub, currentItem?.source === 'stored_daily_latest' && { color: ink.light ? '#9A5B00' : '#FFE08A' }]}>
          {isDefaultRegion && '내 위치 아님 · '}{formatCurrentBasis(currentItem)}
        </Text>
      )}
      {/* 즐겨찾기 지역 바꾸기: 머리 안에 있어서 화면을 내려도 머리와 함께 위에 붙어 있습니다. */}
      {showFavoritePicker && (
        <Animated.View style={[styles.favoritePicker, ON_THEME.card, { opacity: panelAnimation.opacity, transform: [{ translateY: panelAnimation.translateY }] }]}>
          <View style={styles.favoritePickerHeader}>
            <Text style={styles.favoritePickerTitle}>지역 바꾸기</Text>
            <Text style={styles.favoritePickerCount}>즐겨찾기 {favoriteRegions.length}곳</Text>
          </View>
          <ScrollView nestedScrollEnabled style={styles.favoritePickerScroll}>
            {gpsRegion && (() => {
              const selected = isSameRegion(gpsRegion, selectedRegion);
              return (
                <Pressable
                  accessibilityLabel={`현재 지역 ${gpsRegion.city} ${regionName(gpsRegion)}${selected ? ', 보는 중' : ''}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={selected}
                  onPress={() => onApplyRegion(gpsRegion, `${gpsRegion.city} ${regionName(gpsRegion)} 기준으로 돌아왔어요.`)}
                  style={({ pressed }) => [styles.favoritePickerRow, pressed && styles.pressedFeedback]}
                >
                  <View style={styles.favoritePickerIconBox}><AppActionIcon name="location" size={22} /></View>
                  <Text numberOfLines={1} style={styles.favoritePickerName}>
                    <Text style={selected && { color: accentTone }}>{regionName(gpsRegion)}</Text>
                    <Text style={styles.favoritePickerCity}>{`  ${gpsRegion.city}`}</Text>
                  </Text>
                  {selected ? (
                    <Text style={[styles.favoritePickerStatus, { color: accentTone }]}>✓ 보는 중</Text>
                  ) : (
                    <Text style={styles.favoritePickerStatus}>현재 지역</Text>
                  )}
                </Pressable>
              );
            })()}
            {favoriteRegions.map((region) => {
              const selected = isSameRegion(region, selectedRegion);
              return (
                <View key={`${region.city}-${region.region}`} style={styles.favoritePickerRow}>
                  <Pressable
                    accessibilityLabel={`${region.city} ${regionName(region)}${selected ? ', 보는 중' : ''}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => onApplyRegion(region, `${region.city} ${regionName(region)} 기준으로 바꿨어요.`)}
                    style={({ pressed }) => [styles.favoritePickerSelectArea, pressed && styles.pressedFeedback]}
                  >
                    <DoodleIcon name="star" size={17} style={styles.favoritePickerIcon} />
                    <Text numberOfLines={1} style={styles.favoritePickerName}>
                      <Text style={selected && { color: accentTone }}>{regionName(region)}</Text>
                      <Text style={styles.favoritePickerCity}>{`  ${region.city}`}</Text>
                    </Text>
                    {selected && <Text style={[styles.favoritePickerStatus, { color: accentTone }]}>✓ 보는 중</Text>}
                  </Pressable>
                  <Pressable
                    accessibilityLabel={`${region.city} ${regionName(region)} 즐겨찾기 삭제`}
                    hitSlop={8}
                    onPress={() => onRemoveFavorite(region)}
                    style={({ pressed }) => [styles.favoritePickerRemoveButton, pressed && styles.pressedFeedback]}
                  >
                    <DoodleIcon color={textColors.disabled} name="close" size={17} />
                  </Pressable>
                </View>
              );
            })}
            {favoriteRegions.length === 0 && (
              <Text style={styles.homeRegionSearchEmpty}>지역 검색 결과의 별을 눌러 즐겨찾기를 추가해 보세요.</Text>
            )}
          </ScrollView>
          <Pressable
            accessibilityLabel="다른 지역 검색"
            accessibilityRole="button"
            onPress={onOpenSearch}
            style={({ pressed }) => [styles.favoritePickerRow, styles.favoritePickerSearchRow, pressed && styles.pressedFeedback]}
          >
            <View style={styles.favoritePickerIconBox}><DoodleIcon name="search" size={20} /></View>
            <Text style={[styles.favoritePickerName, { color: accentTone }]}>다른 지역 검색</Text>
            <DoodleIcon name="chevron-forward" size={16} />
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

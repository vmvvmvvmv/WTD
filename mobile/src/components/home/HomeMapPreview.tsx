import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { DoodleIcon } from '../shared/DoodleIcon';
import { useEffect } from 'react';

import { regionAt } from '../../features/regionMap/regionMap';
import { sggRegions } from '../../features/regionMap/sggRegions';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { StationDustItem } from '../../types/dust';
import type { WeatherState } from '../../types/weather';
import { AppActionIcon } from '../shared/AppActionIcon';
import { RegionWeatherMap } from './RegionWeatherMap';

export type HomeMapData = {
  // 가운데 둘 지역(내 위치, 없으면 고른 지역) 측정소의 좌표
  center: { lat: number; lng: number } | null;
  // 가운데 지역이 홈에서 보는 지역과 같은지
  isHomeRegion: boolean;
  // 측정소 값이 지금 시각 것이 아니면 새로 받음
  onRefreshStations: () => void;
  stations: StationDustItem[];
};

// 스크롤한 정도나 위쪽 내용에 따라 크기가 바뀌지 않게 고정
const MAP_PREVIEW_HEIGHT = 280;

// 홈 '날씨 지도' 탭: 내 시·군·구 주변의 기온 지도. 누르면 전체 지도로 갑니다.
export function HomeMapPreview({ active, map, onOpenMap, weather }: { active: boolean; map: HomeMapData; onOpenMap: () => void; weather?: WeatherState | null }) {
  const { width } = useWindowDimensions();
  useEffect(() => {
    if (active) map.onRefreshStations();
    // 탭을 열 때 한 번만 확인합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const regions = active ? sggRegions() : null;
  const me = regions && map.center ? regionAt(regions, map.center.lat, map.center.lng) : undefined;
  return (
    <Pressable
      accessibilityLabel={"전국 지도 날씨 보러 가기"}
      onPress={onOpenMap}
      style={({ pressed }) => [!active && styles.homeSectionHidden, pressed && styles.pressedFeedback]}
    >
      <View style={[styles.homeMapPreviewFrame, { height: MAP_PREVIEW_HEIGHT }]} pointerEvents="none">
        {regions && me ? (
          <RegionWeatherMap at={map.center} height={MAP_PREVIEW_HEIGHT} me={me} myWeather={map.isHomeRegion ? weather : null} regions={regions} stations={map.stations} width={width} />
        ) : (
          <View style={styles.homeMapPreviewFallback}>
            <AppActionIcon name="map" size={37} />
            <Text style={styles.homeMapPreviewFallbackText}>{map.stations.length > 0 ? '지도를 불러올 수 없어요' : '지도를 불러오는 중이에요'}</Text>
          </View>
        )}
      </View>
      <View style={styles.homeMapPreviewFooter}>
        <Text style={[styles.homeMapPreviewLink, { color: accentTone }]}>{"전국 지도 날씨 보러 가기"}</Text>
        <DoodleIcon name="chevron-forward" size={17} />
      </View>
    </Pressable>
  );
}

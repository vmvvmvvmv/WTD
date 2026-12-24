import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { DEFAULT_CITY, DEFAULT_REGION, DEFAULT_REGION_STATE } from '../../constants/dust';
import { saveFavoriteRegions, saveGpsRegion, saveSelectedRegion } from '../../storage/appStorage';
import type { StationDustItem } from '../../types/dust';
import type { RegionState } from '../../types/region';
import { isSameRegion, regionName } from './regionUtils';
import { normalizeLatLng } from '../../utils/geo';
import { stationRegionName } from './regionPlaceSearch';
import { nearestStation } from '../stations/stationUtils';

const MAX_FAVORITES = 15;

// 앱 기준 지역(선택 지역), GPS로 찾은 지역, 즐겨찾기를 관리하고 저장합니다.
export function useRegions(hasLoadedStore: boolean, notify: (message: string) => void) {
  const [selectedRegion, setSelectedRegion] = useState<RegionState | null>(null);
  const [gpsRegion, setGpsRegion] = useState<RegionState | null>(null);
  const [favoriteRegions, setFavoriteRegions] = useState<RegionState[]>([]);
  const [isLocating, setIsLocating] = useState(false);
  const [locationMessage, setLocationMessageState] = useState('');

  // 저장된 지역을 불러옵니다. 저장된 선택 지역이 기본값뿐이면 GPS 지역을, 그것도 없으면 기본 지역을 씁니다.
  const hydrate = (stored: { favoriteRegions: RegionState[]; gpsRegion: RegionState | null; selectedRegion: RegionState | null }) => {
    const canUseStoredRegion = stored.selectedRegion
      && (!isSameRegion(stored.selectedRegion, DEFAULT_REGION_STATE) || stored.favoriteRegions.length > 0);
    if (stored.gpsRegion) setGpsRegion(stored.gpsRegion);
    setSelectedRegion(canUseStoredRegion ? stored.selectedRegion : stored.gpsRegion ?? DEFAULT_REGION_STATE);
    setFavoriteRegions(stored.favoriteRegions);
  };

  useEffect(() => {
    if (hasLoadedStore && selectedRegion) saveSelectedRegion(selectedRegion);
  }, [hasLoadedStore, selectedRegion]);
  useEffect(() => {
    if (hasLoadedStore && gpsRegion) saveGpsRegion(gpsRegion);
  }, [gpsRegion, hasLoadedStore]);
  useEffect(() => {
    if (hasLoadedStore) saveFavoriteRegions(favoriteRegions);
  }, [favoriteRegions, hasLoadedStore]);

  const removeFavorite = (region: RegionState) => {
    if (!favoriteRegions.some((item) => isSameRegion(item, region))) return;
    setFavoriteRegions(favoriteRegions.filter((item) => !isSameRegion(item, region)));
    notify(`${region.city} ${regionName(region)} 즐겨찾기에서 삭제했어요.`);
  };

  const toggleFavorite = (region: RegionState) => {
    if (favoriteRegions.some((item) => isSameRegion(item, region))) {
      removeFavorite(region);
      return;
    }
    setFavoriteRegions([region, ...favoriteRegions].slice(0, MAX_FAVORITES));
    notify(`${region.city} ${regionName(region)} 즐겨찾기에 추가했어요.`);
  };

  // 현재 GPS 좌표와 가장 가까운 측정소의 지역을 찾습니다. 찾으면 GPS 지역으로 저장하고 돌려줍니다.
  // GPS 좌표는 이 함수 안에서만 쓰고 밖으로(서버로) 내보내지 않습니다. 위치정보법상 기기 안에서만 쓰는 위치는 신고 대상이 아닙니다.
  // silent: 앱을 열 때 조용히 갱신한다. 권한을 묻지 않고, 화면 문구·로딩 표시도 바꾸지 않는다.
  // fresh: 사용자가 직접 현재 위치를 눌렀을 때. 10분 안의 마지막 위치를 재쓰지 않고 지금 위치를 새로 읽는다.
  // onGranted: 위치 권한이 있는 게 확인된 때(권한 창에 답한 시간을 빼고 기다린 시간을 잴 때 씀).
  // onBlocked: OS가 권한 창을 더 안 띄워 줘서 휴대폰 설정에서만 켤 수 있을 때. 방금 권한 창에서 거절한 때는 부르지 않는다.
  const locateNearestRegion = async ({ ensureMapStations, fresh = false, onBlocked, onGranted, silent = false }: {
    ensureMapStations: () => Promise<StationDustItem[]>;
    fresh?: boolean;
    onBlocked?: () => void;
    onGranted?: () => void;
    silent?: boolean;
  }): Promise<RegionState | null> => {
    const setLocationMessage = silent ? () => undefined : setLocationMessageState;
    if (!silent) setIsLocating(true);
    setLocationMessage('위치 권한을 확인하고 있어요.');
    try {
      const currentPermission = await Location.getForegroundPermissionsAsync();
      if (silent && !currentPermission.granted) return null;
      const permission = currentPermission.granted ? currentPermission : await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationMessage('위치 권한이 꺼져 있어요.\n휴대폰 설정에서 켜 주세요.');
        if (!currentPermission.canAskAgain) onBlocked?.();
        return null;
      }
      onGranted?.();

      setLocationMessage('현재 위치를 찾고 있어요.');
      if (!(await Location.hasServicesEnabledAsync())) {
        setLocationMessage('위치 서비스가 꺼져 있어요.\n휴대폰 위치를 켜 주세요.');
        return null;
      }

      // 직접 누른 경우(fresh)도 1분 안의 위치면 바로 쓴다. 새 신호는 5초만 기다리고, 안 오면 10분 안의 위치로 대신한다.
      // 측정소만 고르면 돼서 정밀한 좌표까지 기다릴 필요가 없다. 둘 다 없을 때만 새 신호를 끝까지 기다린다.
      const recent = await Location.getLastKnownPositionAsync({ maxAge: fresh ? 1000 * 60 : 1000 * 60 * 10 });
      // 실패해도 null(늦게 실패해 처리 안 된 오류로 남지 않게). 그때는 아래 안내 문구로.
      const current = recent ? null : Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      const position = recent
        ?? (await Promise.race([current, new Promise<null>((resolve) => { setTimeout(() => resolve(null), 5000); })]))
        ?? (await Location.getLastKnownPositionAsync({ maxAge: 1000 * 60 * 10 }))
        ?? (await current);
      if (!position) throw new Error('현재 위치를 못 찾았어요.\n위치 권한과 위치 서비스를 확인해 주세요.');
      const gpsCoords = normalizeLatLng(position.coords.latitude, position.coords.longitude);
      if (!gpsCoords) {
        // 에뮬레이터 설정 안내는 개발할 때만. 실제 폰에선 할 수 있는 일을 알려 준다.
        setLocationMessage(__DEV__
          ? '현재 위치 좌표가 이상해요.\n에뮬레이터 Location에서 Latitude와 Longitude 입력값을 확인해 주세요.'
          : '현재 위치를 읽지 못했어요.\n잠시 뒤 다시 시도하거나 지역 검색으로 골라 주세요.');
        return null;
      }

      setLocationMessage('가까운 측정소를 찾고 있어요.');
      const stations = await ensureMapStations().catch(() => null);
      if (!stations) {
        setLocationMessage('측정소 목록을 불러오지 못했어요.\n인터넷 연결을 확인하거나 지역 검색으로 골라 주세요.');
        return null;
      }
      const nearest = nearestStation(stations, gpsCoords.lat, gpsCoords.lng);
      if (!nearest) {
        setLocationMessage('가까운 측정소를 못 찾았어요.\n지역 검색으로 골라 주세요.');
        return null;
      }

      const region = {
        city: nearest.station.sido || DEFAULT_CITY,
        label: nearest.station.name,
        name: stationRegionName(nearest.station),
        region: nearest.station.city || nearest.station.name || DEFAULT_REGION,
      };
      // 같은 지역이면 그대로 둬서 알림 기기 등록이 다시 돌지 않게 한다.
      setGpsRegion((previous) => (previous && isSameRegion(previous, region) && previous.name === region.name ? previous : region));
      return region;
    } catch (caught) {
      setLocationMessage(caught instanceof Error ? caught.message : '현재 위치를 못 찾았어요.\n위치 권한과 위치 서비스를 확인해 주세요.');
      return null;
    } finally {
      if (!silent) setIsLocating(false);
    }
  };

  return {
    favoriteRegions,
    gpsRegion,
    hydrate,
    isLocating,
    locateNearestRegion,
    locationMessage,
    removeFavorite,
    selectedRegion,
    setLocationMessage: setLocationMessageState,
    setSelectedRegion,
    toggleFavorite,
  };
}

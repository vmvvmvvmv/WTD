import { useMemo, useRef, useState } from 'react';

import { getKoreaStations } from '../../api/dustEndpoints';
import type { StationDustItem } from '../../types/dust';
import { normalizeLatLng } from '../../utils/geo';
import { loadStationCache, saveStationCache } from './stationCache';

// 전국 측정소 목록(지도·지역 검색·가까운 측정소 찾기에 공통으로 씀)을 불러오고 캐시합니다.
export function useStations() {
  const [stationItems, setStationItems] = useState<StationDustItem[]>([]);
  const loadedAt = useRef(0); // 서버에서 마지막으로 받은 때
  const [isLoadingStations, setIsLoadingStations] = useState(false);
  const mapStations = useMemo(
    () => stationItems.filter((station) => normalizeLatLng(station.lat, station.lng)),
    [stationItems],
  );

  // 보여 줄 측정소가 있으면 true. 서버 실패여도 캐시를 보여 주고 있으면 true(오류를 밖으로 던지지 않음).
  const loadStations = async () => {
    setIsLoadingStations(true);
    let hasCache = false;
    try {
      const cachedStations = await loadStationCache();
      hasCache = !!cachedStations?.length;
      if (cachedStations?.length) setStationItems(cachedStations);
      const stationData = await getKoreaStations();
      const nextStations = (stationData.items as StationDustItem[] | undefined) ?? [];
      setStationItems(nextStations);
      loadedAt.current = Date.now();
      saveStationCache(nextStations);
      return true;
    } catch {
      return hasCache;
    } finally {
      setIsLoadingStations(false);
    }
  };

  // 지도를 열 때: 받은 지 10분이 지났거나 시각이 바뀌었으면 새로 받습니다(같은 시각 값도 서버에서 바뀌기 때문).
  const refreshStations = async () => {
    const now = Date.now();
    const sameHour = new Date(loadedAt.current).getHours() === new Date(now).getHours();
    if (stationItems.length > 0 && sameHour && now - loadedAt.current < 10 * 60 * 1000) return true;
    return loadStations();
  };

  // 좌표가 있는 측정소가 하나라도 필요할 때: 화면에 있는 목록 → 캐시 → 서버 순서로 찾습니다.
  // 위치 찾기와 홈이 같이 불러도 한 번만 받습니다.
  const pending = useRef<Promise<StationDustItem[]> | null>(null);
  const ensureMapStations = () => {
    pending.current ??= findMapStations().finally(() => { pending.current = null; });
    return pending.current;
  };
  const findMapStations = async () => {
    if (mapStations.length > 0) return mapStations;
    const cachedStations = await loadStationCache();
    if (cachedStations?.length) {
      setStationItems(cachedStations);
      const cachedMapStations = cachedStations.filter((station) => normalizeLatLng(station.lat, station.lng));
      if (cachedMapStations.length > 0) return cachedMapStations;
    }
    const stationData = await getKoreaStations();
    const nextStations = (stationData.items ?? []) as StationDustItem[];
    setStationItems(nextStations);
    saveStationCache(nextStations);
    return nextStations.filter((station) => normalizeLatLng(station.lat, station.lng));
  };

  return { ensureMapStations, isLoadingStations, loadStations, mapStations, refreshStations, setStationItems, stationItems };
}

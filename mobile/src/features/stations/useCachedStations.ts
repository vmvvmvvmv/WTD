import { useEffect, useState } from 'react';

import type { StationDustItem } from '../../types/dust';
import { loadStationCache, STATION_NAMES_MAX_AGE_MS } from './stationCache';

// 지역 이름 찾기용 측정소 목록(폰에 저장된 것). 이름·주소·좌표만 쓰므로 오래된 것도 괜찮다.
export function useCachedStations(active = true) {
  const [stations, setStations] = useState<StationDustItem[]>([]);
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    void loadStationCache(STATION_NAMES_MAX_AGE_MS).then((items) => { if (alive && items) setStations(items); });
    return () => { alive = false; };
  }, [active]);
  return stations;
}

import { useEffect, useState } from 'react';

import { getPlaceImage, searchNaverPlaces } from '../../api/dustEndpoints';
import { hotPlaceKinds, pickHotPlaces } from '../../features/dashboard/hotPlaces';
import { parseNaverPlaceItems, type NaverPlace } from '../../features/places/naverPlaces';

export type HotPlace = NaverPlace & { image?: string };

// 설정 지역이 있는 시 전체에서 놀 만한 곳(리뷰 많은 순)을 날씨에 맞는 종류로 찾고 사진을 붙임.
// 꺼져 있거나 지역을 모르면 빈 목록. 검색이 실패하면 빈 목록(날씨 안내로 대신), 사진만 실패하면 사진 없이.
export function useHotPlaces(area: { city?: string; lat?: number; lng?: number; region?: string } | undefined, outdoor: boolean, enabled: boolean, today: string) {
  const [places, setPlaces] = useState<HotPlace[]>([]);
  const areaName = area?.city || area?.region || '';
  const { lat, lng } = area ?? {};
  useEffect(() => {
    if (!enabled || !areaName) return undefined;
    let alive = true;
    const near = typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null;
    Promise.all(hotPlaceKinds(outdoor, today).map((kind) => (
      searchNaverPlaces({ query: `${areaName} ${kind}`, size: 5, sort: 'comment' })
        .then((data) => parseNaverPlaceItems(data?.items))
        .catch(() => [] as NaverPlace[])
    ))).then(async (lists) => {
      const picked = pickHotPlaces(lists, near, 3, today);
      if (!alive) return;
      setPlaces(picked);
      const images = await Promise.all(picked.map((place) => getPlaceImage(`${areaName} ${place.label}`, place.label).then((data) => data?.url || undefined).catch(() => undefined)));
      if (alive) setPlaces(picked.map((place, index) => ({ ...place, image: images[index] })));
    });
    return () => { alive = false; };
  }, [areaName, enabled, lat, lng, outdoor, today]);
  return enabled && areaName ? places : [];
}

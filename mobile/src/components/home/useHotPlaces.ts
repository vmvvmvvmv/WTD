import { useEffect, useState } from 'react';

import { getPlaceImage, searchNaverPlaces } from '../../api/dustEndpoints';
import { hotPlaceKinds, hotPlaceLists } from '../../features/dashboard/hotPlaces';
import { parseNaverPlaceItems, type NaverPlace } from '../../features/places/naverPlaces';
import { haversineKm } from '../../utils/geo';

export type HotPlace = NaverPlace & { distanceKm?: number; image?: string; review?: string };
export type HotPlaceGroup = { kind: string; places: HotPlace[] };
type Details = { image?: string; review?: string };

// 설정 지역이 있는 시 전체에서 놀 만한 곳을 오늘의 종류(칩)마다 리뷰 많은 순으로 찾음.
// 사진·리뷰 한 줄은 지금 고른 종류(openKind)만 불러옴(네이버 하루 한도를 아끼려고). 실패하면 사진·리뷰 없이.
export function useHotPlaces(area: { city?: string; lat?: number; lng?: number; region?: string } | undefined, outdoor: boolean, enabled: boolean, today: string, openKind?: string) {
  const [groups, setGroups] = useState<HotPlaceGroup[]>([]);
  const [details, setDetails] = useState<Record<string, Details>>({});
  const areaName = area?.city || area?.region || '';
  const { lat, lng } = area ?? {};
  useEffect(() => {
    if (!enabled || !areaName) return undefined;
    let alive = true;
    const near = typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null;
    const kinds = hotPlaceKinds(outdoor, today);
    Promise.all(kinds.map((kind) => (
      searchNaverPlaces({ query: `${areaName} ${kind}`, size: 5, sort: 'comment' })
        .then((data) => parseNaverPlaceItems(data?.items))
        .catch(() => [] as NaverPlace[])
    ))).then((lists) => {
      if (!alive) return;
      const withDistance = hotPlaceLists(lists, near).map((list) => list.map((place) => ({
        ...place,
        distanceKm: near ? haversineKm(near.lat, near.lng, place.lat, place.lng) : undefined,
      })));
      setGroups(kinds.map((kind, index) => ({ kind, places: withDistance[index] })).filter((group) => group.places.length > 0));
    });
    return () => { alive = false; };
  }, [areaName, enabled, lat, lng, outdoor, today]);

  const open = groups.find((group) => group.kind === openKind) ?? groups[0];
  useEffect(() => {
    const missing = open?.places.filter((place) => !(place.label in details)) ?? [];
    if (missing.length === 0) return undefined;
    let alive = true;
    Promise.all(missing.map((place) => (
      getPlaceImage(`${areaName} ${place.label}`, place.label)
        .then((data) => [place.label, { image: data?.url || undefined, review: data?.review || undefined }] as const)
        .catch(() => [place.label, {}] as const)
    ))).then((pairs) => {
      if (alive) setDetails((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    });
    return () => { alive = false; };
  }, [areaName, details, open]);

  if (!enabled || !areaName) return [];
  return groups.map((group) => ({ ...group, places: group.places.map((place) => ({ ...place, ...details[place.label] })) }));
}

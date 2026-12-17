import { useEffect, useState } from 'react';

import { getPlaceImage, searchNaverPlaces } from '../../api/dustEndpoints';
import { firstOpenHour, type BestOutingWindow } from '../../features/dashboard/bestOutingWindow';
import { hotPlaceKinds, hotPlaceLists, hotPlaceSlot, type HotPlaceSlot } from '../../features/dashboard/hotPlaces';
import { parseNaverPlaceItems, type NaverPlace } from '../../features/places/naverPlaces';
import { haversineKm } from '../../utils/geo';

export type HotPlace = NaverPlace & { distanceKm?: number; image?: string; review?: string };
export type HotPlaceGroup = { kind: string; places: HotPlace[] };
type Details = { image?: string; review?: string };
export type HotPlaceRow = HotPlace & { slot: HotPlaceSlot; slotText: string };
// 홈과 추천 탭이 같은 검색·사진을 두 번 부르지 않게 앱이 켜져 있는 동안 기억함(실패는 기억하지 않음)
const searchCache = new Map<string, Promise<NaverPlace[]>>();
const detailCache = new Map<string, Promise<Details>>();
const remember = <T,>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) => {
  if (!cache.has(key)) cache.set(key, load().catch((error) => { cache.delete(key); throw error; }));
  return cache.get(key)!;
};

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
      remember(searchCache, `${areaName} ${kind}`, () => searchNaverPlaces({ query: `${areaName} ${kind}`, size: 5, sort: 'comment' })
        .then((data) => parseNaverPlaceItems(data?.items)))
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
      remember(detailCache, `${areaName} ${place.label}`, () => getPlaceImage(`${areaName} ${place.label}`, place.label)
        .then((data): Details => ({ image: data?.url || undefined, review: data?.review || undefined })))
        .then((detail) => [place.label, detail] as const)
        .catch(() => [place.label, {}] as const)
    ))).then((pairs) => {
      if (alive) setDetails((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    });
    return () => { alive = false; };
  }, [areaName, details, open]);

  if (!enabled || !areaName) return [];
  return groups.map((group) => ({ ...group, places: group.places.map((place) => ({ ...place, ...details[place.label] })) }));
}

// 장소마다 종류(음식점·바깥·실내)에 맞는 시간을 붙임(예: '오늘 19~21시'). 산책 좋은 시간이 있으면 바깥 명소 묶음.
export function useHotPlaceRows(area: Parameters<typeof useHotPlaces>[0], best: BestOutingWindow | null, enabled: boolean, today: string, openKind?: string) {
  const nowHour = firstOpenHour(new Date());
  return useHotPlaces(area, !!best, enabled, today, openKind).map((group) => ({ ...group, places: group.places.map((place): HotPlaceRow => {
    const slot = hotPlaceSlot(place, best, nowHour, today);
    return { ...place, slot, slotText: `${slot.date === today ? '오늘' : '내일'} ${Number(slot.time.slice(0, 2))}~${Number(slot.endTime.slice(0, 2))}시` };
  }) }));
}

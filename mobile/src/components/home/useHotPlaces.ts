import { useEffect, useMemo, useState } from 'react';

import { getPlaceImage, searchNaverPlaces } from '../../api/dustEndpoints';
import { cleanReview, hotPlaceBackupKind, hotPlaceKinds, hotPlaceLists, placeArea } from '../../features/dashboard/hotPlaces';
import { parseNaverPlaceItems, type NaverPlace } from '../../features/places/naverPlaces';
import { haversineKm } from '../../utils/geo';

export type HotPlace = NaverPlace & { distanceKm?: number; image?: string; review?: string };
export type HotPlaceGroup = { kind: string; places: HotPlace[] };
type Details = { image?: string; review?: string };
// 홈과 추천 탭이 같은 검색·사진을 두 번 부르지 않게 앱이 켜져 있는 동안 기억함(실패는 기억하지 않음)
const searchCache = new Map<string, Promise<NaverPlace[]>>();
const detailCache = new Map<string, Promise<Details>>();
const remember = <T,>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) => {
  if (!cache.has(key)) cache.set(key, load().catch((error) => { cache.delete(key); throw error; }));
  return cache.get(key)!;
};

const search = (areaName: string, kind: string) => remember(searchCache, `${areaName} ${kind}`, () => searchNaverPlaces({ query: `${areaName} ${kind}`, size: 5, sort: 'comment' })
  .then((data) => parseNaverPlaceItems(data?.items)))
  .catch(() => [] as NaverPlace[]);

// 설정 지역이 있는 시 전체에서 놀 만한 곳을 오늘의 종류(칩)마다 리뷰 많은 순으로 찾음.
// 사진·리뷰 한 줄은 지금 고른 종류(openKind)만 불러옴(네이버 하루 한도를 아끼려고). 사진을 못 찾은 곳은 목록에서 뺌.
export function useHotPlaces(area: { city?: string; lat?: number; lng?: number; region?: string } | undefined, outdoor: boolean, enabled: boolean, today: string, openKind?: string) {
  const [raw, setRaw] = useState<{ kinds: string[]; lists: NaverPlace[][] } | null>(null);
  // 사진 있는 곳이 적은 칩에 더한 두 번째 검색 결과(칩 이름별)
  const [extra, setExtra] = useState<Record<string, NaverPlace[]>>({});
  const [details, setDetails] = useState<Record<string, Details>>({});
  // 앱을 켤 때 요청이 몰려 서버가 429로 막으면 사진 요청이 실패함: 3초 뒤 다시(3번까지)
  const [retry, setRetry] = useState(0);
  const areaName = area?.city || area?.region || '';
  const { lat, lng } = area ?? {};
  useEffect(() => {
    if (!enabled || !areaName) return undefined;
    let alive = true;
    const kinds = hotPlaceKinds(outdoor, today);
    Promise.all(kinds.map((kind) => search(areaName, kind))).then((lists) => {
      if (alive) setRaw({ kinds, lists });
    });
    return () => { alive = false; };
  }, [areaName, enabled, outdoor, today]);

  const groups = useMemo<HotPlaceGroup[]>(() => {
    if (!raw) return [];
    const near = typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null;
    const lists = raw.lists.map((list, index) => [...list, ...(extra[raw.kinds[index]] ?? [])]);
    return hotPlaceLists(lists, near, raw.kinds)
      .map((list, index) => ({
        kind: raw.kinds[index],
        places: list.map((place) => ({ ...place, distanceKm: near ? haversineKm(near.lat, near.lng, place.lat, place.lng) : undefined })),
      }))
      .filter((group) => group.places.length > 0);
  }, [extra, lat, lng, raw]);

  const open = groups.find((group) => group.kind === openKind) ?? groups[0];
  useEffect(() => {
    const missing = open?.places.filter((place) => !(place.label in details)) ?? [];
    if (missing.length === 0) return undefined;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.all(missing.map((place) => (
      remember(detailCache, `${areaName} ${place.label}`, () => getPlaceImage(`${areaName} ${place.label}`, place.label)
        .then(async (data): Promise<Details> => {
          // '부산 티티'처럼 흔한 이름은 사진을 못 찾아서, 사진이 없을 때만 구 이름으로 한 번 더(검색은 그곳만 1번 늘어남)
          const region = placeArea(place.address)?.region;
          const retry = !data?.url && region ? await getPlaceImage(`${region} ${place.label}`, place.label).catch(() => null) : null;
          return { image: data?.url || retry?.url || undefined, review: cleanReview(data?.review) ?? cleanReview(retry?.review) };
        }))
        .then((detail) => [place.label, detail] as const)
        // 요청 실패(서버 429 등)는 '사진 없음'으로 적지 않음: 그곳은 잠깐 안 보이고 다음에 다시 찾음
        .catch(() => null)
    ))).then((pairs) => {
      const found = pairs.filter((pair) => pair !== null);
      if (!alive) return;
      if (found.length > 0) setDetails((prev) => ({ ...prev, ...Object.fromEntries(found) }));
      if (found.length < pairs.length && retry < 3) timer = setTimeout(() => setRetry((count) => count + 1), 3000);
    });
    return () => { alive = false; clearTimeout(timer); };
  }, [areaName, details, open, retry]);

  // 지금 칩의 사진을 다 찾았는데 사진 있는 곳이 3곳이 안 되면, 같은 묶음 다음 검색어로 후보를 더함(칩마다 1번)
  useEffect(() => {
    if (!raw || !open || open.kind in extra || open.places.some((place) => !(place.label in details))) return undefined;
    if (open.places.filter((place) => details[place.label]?.image).length >= 3) return undefined;
    const backup = hotPlaceBackupKind(outdoor, today, raw.kinds.indexOf(open.kind));
    if (!backup) return undefined;
    let alive = true;
    search(areaName, backup).then((list) => {
      if (alive) setExtra((prev) => ({ ...prev, [open.kind]: list }));
    });
    return () => { alive = false; };
  }, [areaName, details, extra, open, outdoor, raw, today]);

  if (!enabled || !areaName) return [];
  // 사진을 못 찾은 곳은 빼고, 사진을 찾는 동안에도 안 보여 줌(떴다가 사라지지 않게)
  return groups.map((group) => ({ ...group, places: group.places.filter((place) => details[place.label]?.image).map((place) => ({ ...place, ...details[place.label] })) }));
}


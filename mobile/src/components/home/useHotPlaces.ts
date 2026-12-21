import { useEffect, useMemo, useState } from 'react';

import { getPlaceImage, searchNaverPlaces } from '../../api/dustEndpoints';
import { type PlaceInfo, cleanReview, closesEarly, dailyThree, hasSea, hotAreaName, hotPlaceLists, hotThemes, interleave, nextThemeQuery, placeArea } from '../../features/dashboard/hotPlaces';
import { parseNaverPlaceItems, type NaverPlace } from '../../features/places/naverPlaces';
import { haversineKm } from '../../utils/geo';

export type HotPlace = NaverPlace & { distanceKm?: number; image?: string; info?: PlaceInfo; review?: string };
export type HotPlaceGroup = { kind: string; places: HotPlace[] };
export type HotTheme = HotPlaceGroup & { loaded: boolean };
type Details = { image?: string; info?: PlaceInfo; review?: string };
// 같은 검색·사진을 두 번 부르지 않게 앱이 켜져 있는 동안 기억함(실패는 기억하지 않음)
const searchCache = new Map<string, Promise<NaverPlace[]>>();
const detailCache = new Map<string, Promise<Details>>();
const remember = <T,>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) => {
  if (!cache.has(key)) cache.set(key, load().catch((error) => { cache.delete(key); throw error; }));
  return cache.get(key)!;
};

const search = (areaName: string, kind: string) => remember(searchCache, `${areaName} ${kind}`, () => searchNaverPlaces({ query: `${areaName} ${kind}`, size: 5, sort: 'comment' })
  .then((data) => parseNaverPlaceItems(data?.items)))
  .catch(() => [] as NaverPlace[]);

type Area = { city?: string; district?: string; lat?: number; lng?: number; region?: string } | undefined;
const nearOf = (lat?: number, lng?: number) => (typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null);
const withDistance = (places: NaverPlace[], near: { lat: number; lng: number } | null): HotPlace[] => (
  places.map((place) => ({ ...place, distanceKm: near ? haversineKm(near.lat, near.lng, place.lat, place.lng) : undefined }))
);
// 사진을 못 찾은 곳(야경 테마는 일찍 닫는 곳도)은 빼고, 사진을 찾는 동안에도 안 보여 줌(떴다가 사라지지 않게)
const withPhotos = (places: HotPlace[], details: Record<string, Details>, night?: boolean) => (
  places.filter((place) => details[place.label]?.image && !(night && closesEarly(details[place.label].info))).map((place) => ({ ...place, ...details[place.label] }))
);

// 보이는 장소들의 사진·리뷰 한 줄을 불러옴
function usePlaceDetails(areaName: string, places: NaverPlace[] | undefined) {
  const [details, setDetails] = useState<Record<string, Details>>({});
  // 앱을 켤 때 요청이 몰려 서버가 429로 막으면 사진 요청이 실패함: 3초 뒤 다시(3번까지)
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    // 한 번에 6곳까지만(앞쪽 = 지금 보는 테마부터). 한꺼번에 몰아 보내면 서버가 429로 막음
    const missing = places?.filter((place) => !(place.label in details)).slice(0, 6) ?? [];
    if (missing.length === 0) return undefined;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.all(missing.map((place) => (
      remember(detailCache, `${areaName} ${place.label}`, () => getPlaceImage(`${areaName} ${place.label}`, place.label)
        .then(async (data): Promise<Details> => {
          // '부산 티티'처럼 흔한 이름은 사진을 못 찾아서, 사진이 없을 때만 구 이름으로 한 번 더(검색은 그곳만 1번 늘어남)
          const region = placeArea(place.address)?.region;
          const again = !data?.url && region ? await getPlaceImage(`${region} ${place.label}`, place.label).catch(() => null) : null;
          const info = data?.info && Object.keys(data.info).length > 0 ? data.info : again?.info && Object.keys(again.info).length > 0 ? again.info : undefined;
          return { image: data?.url || again?.url || undefined, info, review: cleanReview(data?.review, place.category) ?? cleanReview(again?.review, place.category) };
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
  }, [areaName, details, places, retry]);
  return details;
}

// 추천 가이드의 테마 칩: 설정 지역이 있는 시 전체에서 테마마다 리뷰 많은 순으로 찾음.
// 지금 보는 테마(page)부터 검색하고 사진·리뷰를 불러온 뒤, 넘길 때 바로 뜨게 나머지 테마도 하나씩 미리 찾아 둠. 사진을 못 찾은 곳은 목록에서 뺌.
// 사진 있는 곳이 모자라면 그 테마의 다음 검색어로 더 찾아 뒤에 붙임(nextThemeQuery).
// 칩마다 3곳만 보여 주고, 찾은 곳이 더 있으면 날마다 다른 3곳(dailyThree).
export function useHotThemes(area: Area, outdoor: boolean, enabled: boolean, page: number, today?: string): HotTheme[] {
  const [lists, setLists] = useState<Record<string, NaverPlace[]>>({});
  const areaName = hotAreaName(area?.city, area?.district) || area?.region || '';
  const { lat, lng } = area ?? {};
  const themes = hotThemes(outdoor, hasSea(area?.city, area?.district), today);
  const current = themes[Math.min(page, themes.length - 1)];
  const key = (query: string) => `${areaName} ${query}`;
  const placesOf = (theme: (typeof themes)[number]) => {
    const found = theme.queries.map((query) => lists[key(query)] ?? []);
    const near = nearOf(lat, lng);
    return key(theme.queries[0]) in lists ? withDistance(hotPlaceLists([theme.mix ? [...interleave(found[0], found[1]), ...found.slice(2).flat()] : found.flat()], near, theme.only)[0], near) : undefined;
  };
  // 지금 보는 테마부터, 그다음 테마들 순서
  const order = themes.map((_, index) => themes[(themes.indexOf(current) + index) % themes.length]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- placesOf는 lists·위치로만 바뀜
  const allPlaces = useMemo(() => order.flatMap((theme) => placesOf(theme) ?? []), [current.title, outdoor, today, lists, lat, lng, areaName]);
  const details = usePlaceDetails(areaName, allPlaces);
  const checked = (places?: HotPlace[]) => !!places && places.every((place) => place.label in details);
  const nextQuery = (theme: (typeof themes)[number], places = placesOf(theme)) => (
    nextThemeQuery(theme, (query) => key(query) in lists, places && checked(places) ? withPhotos(places, details, theme.night).length : undefined)
  );
  useEffect(() => {
    if (!enabled || !areaName) return undefined;
    // 아직 찾을 검색어가 남은 첫 테마의 것 하나
    const query = order.map((theme) => nextQuery(theme)).find(Boolean);
    if (!query) return undefined;
    let alive = true;
    const found = query;
    search(areaName, found).then((list) => {
      if (alive) setLists((prev) => ({ ...prev, [key(found)]: list }));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key·nextQuery는 이 값들로만 바뀜
  }, [areaName, allPlaces, details, enabled, lists]);
  if (!enabled || !areaName) return [];
  // 다 찾아도 없는 테마(작은 군의 실내 놀거리 등)는 칩을 뺌
  return themes.map((theme) => {
    const places = placesOf(theme);
    // 사진을 다 확인하고 다음 검색어까지 찾을지 정해져야 '다 찾음'. 그 전엔 3곳을 고르지 않음(고르는 도중 목록이 바뀌어 튀지 않게)
    const loaded = checked(places) && !nextQuery(theme, places);
    return { kind: theme.title, loaded, places: loaded ? dailyThree(withPhotos(places ?? [], details, theme.night), today) : [] };
  }).filter((theme) => !theme.loaded || theme.places.length > 0);
}

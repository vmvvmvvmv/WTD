import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from 'react';

import { getPlaceImage, searchNaverPlaces } from '../../api/dustEndpoints';
import { type PlaceInfo, cleanReview, closesEarly, dailyThree, hasSea, hotAreaName, hotThemes, placeArea, themeCandidates } from '../../features/dashboard/hotPlaces';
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

const search = (query: string) => remember(searchCache, query, () => searchNaverPlaces({ query, size: 5, sort: 'comment' })
  .then((data) => parseNaverPlaceItems(data?.items)));
// 요청이 실패하면(서버 429 등) '없음'으로 적지 않고 3초, 6초 … 48초 뒤 다시
const retryDelay = (attempt: number) => 3000 * 2 ** Math.min(attempt, 4);

type Area = { city?: string; district?: string; lat?: number; lng?: number; region?: string } | undefined;
const nearOf = (lat?: number, lng?: number) => (typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null);
const withDistance = (places: NaverPlace[], near: { lat: number; lng: number } | null): HotPlace[] => (
  places.map((place) => ({ ...place, distanceKm: near ? haversineKm(near.lat, near.lng, place.lat, place.lng) : undefined }))
);
// 사진이 있는 곳만 보여 줌(야경 테마는 일찍 닫는 곳도 뺌). 사진 확인 중이면 undefined
const photoOf = (details: Record<string, Details>, night?: boolean) => (place: NaverPlace) => {
  const detail = details[place.label];
  return detail && !!detail.image && !(night && closesEarly(detail.info));
};

// 보이는 장소들의 사진·리뷰 한 줄을 불러옴
function usePlaceDetails(areaName: string, places: NaverPlace[], details: Record<string, Details>, setDetails: Dispatch<SetStateAction<Record<string, Details>>>) {
  // 앱을 켤 때 요청이 몰려 서버가 429로 막으면 사진 요청이 실패함: 잠시 뒤 다시
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    // 한 번에 6곳까지만(앞쪽 = 지금 보는 테마부터). 한꺼번에 몰아 보내면 서버가 429로 막음
    const missing = places.filter((place) => !(place.label in details)).slice(0, 6);
    if (missing.length === 0) return undefined;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.all(missing.map((place) => (
      remember(detailCache, `${areaName} ${place.label}`, () => getPlaceImage(`${areaName} ${place.label}`, place.label)
        .then(async (data): Promise<Details> => {
          // '부산 티티'처럼 흔한 이름은 사진을 못 찾아서, 사진이 없을 때만 구 이름으로 한 번 더(검색은 그곳만 1번 늘어남)
          const region = placeArea(place.address)?.region;
          const again = !data?.url && region ? await getPlaceImage(`${region} ${place.label}`, place.label) : null;
          const info = data?.info && Object.keys(data.info).length > 0 ? data.info : again?.info && Object.keys(again.info).length > 0 ? again.info : undefined;
          return { image: data?.url || again?.url || undefined, info, review: cleanReview(data?.review, place.category, place.label) ?? cleanReview(again?.review, place.category, place.label) };
        }))
        .then((detail) => [place.label, detail] as const)
        // 요청 실패(서버 429 등)는 '사진 없음'으로 적지 않음: 그곳은 잠깐 안 보이고 다음에 다시 찾음
        .catch(() => null)
    ))).then((pairs) => {
      const found = pairs.filter((pair) => pair !== null);
      if (!alive) return;
      if (found.length > 0) setDetails((prev) => ({ ...prev, ...Object.fromEntries(found) }));
      if (found.length < pairs.length) timer = setTimeout(() => setRetry((count) => count + 1), retryDelay(retry));
    });
    return () => { alive = false; clearTimeout(timer); };
  }, [areaName, details, places, retry, setDetails]);
}

// 추천 가이드의 테마 칩: 설정 지역이 있는 시 전체에서 테마마다 리뷰 많은 순으로 찾음.
// 지금 보는 테마(page)부터 검색하고 사진·리뷰를 불러온 뒤, 넘길 때 바로 뜨게 나머지 테마도 하나씩 미리 찾아 둠. 사진을 못 찾은 곳은 목록에서 뺌.
// 사진 있는 곳이 모자라면 그 테마의 다음 검색어로 더 찾고, 그래도 3곳이 안 되면 거리를 넓힘(themeCandidates).
// 칩마다 3곳만 보여 주고, 찾은 곳이 더 있으면 날마다 다른 3곳(dailyThree).
export function useHotThemes(area: Area, outdoor: boolean, enabled: boolean, page: number, today?: string): HotTheme[] {
  const [lists, setLists] = useState<Record<string, NaverPlace[]>>({});
  const areaName = hotAreaName(area?.city, area?.district) || area?.region || '';
  const { city, district, lat, lng } = area ?? {};
  const [details, setDetails] = useState<Record<string, Details>>({});
  const themes = hotThemes(outdoor, hasSea(city, district), today).map((theme) => ({
    ...theme,
    queries: theme.queries.map((query) => `${areaName} ${query}`),
    // 시·군 이름으로 찾는 곳은 모자랄 때 도 이름으로도('강원 고성군' → '강원')
    wide: city && city !== areaName ? theme.queries.slice(0, 3).map((query) => `${city} ${query}`) : [],
  }));
  const near = nearOf(lat, lng);
  const candidatesOf = (theme: (typeof themes)[number]) => themeCandidates(theme, (query) => lists[query], near, photoOf(details, theme.night));
  // 지금 보는 테마부터, 그다음 테마들 순서
  const first = Math.min(page, themes.length - 1);
  const order = themes.map((_, index) => themes[(first + index) % themes.length]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- candidatesOf는 이 값들로만 바뀜
  const allPlaces = useMemo(() => order.flatMap((theme) => candidatesOf(theme).places), [first, outdoor, today, lists, details, lat, lng, areaName]);
  usePlaceDetails(areaName, allPlaces, details, setDetails);
  // 아직 찾을 검색어가 남은 첫 테마의 것 하나
  const query = enabled && areaName ? order.map((theme) => candidatesOf(theme).next).find(Boolean) : undefined;
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!query) return undefined;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    search(query).then((list) => {
      if (!alive) return;
      setLists((prev) => ({ ...prev, [query]: list }));
      setAttempt(0);
    }, () => {
      if (alive) timer = setTimeout(() => setAttempt((count) => count + 1), retryDelay(attempt));
    });
    return () => { alive = false; clearTimeout(timer); };
  }, [attempt, query]);
  if (!enabled || !areaName) return [];
  // 칩마다 꼭 3곳: 넓혀 찾아도 3곳이 안 되는 테마(울릉도의 레트로 감성 등)는 칩을 뺌
  return themes.map((theme) => {
    // 사진까지 다 확인해야 3곳을 고름(고르는 도중 목록이 바뀌어 튀지 않게)
    const { places, ready, widened } = candidatesOf(theme);
    const withPhoto = withDistance(places.filter(photoOf(details, theme.night)), near).map((place) => ({ ...place, ...details[place.label] }));
    // 거리를 넓힌 테마는 날마다 돌리지 않고 가까운 3곳
    return { kind: theme.title, loaded: ready, places: !ready ? [] : widened ? withPhoto.slice(0, 3) : dailyThree(withPhoto, today) };
  }).filter((theme) => !theme.loaded || theme.places.length === 3);
}

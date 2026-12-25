import { haversineKm } from '../../utils/geo';
import type { GuidePlace } from '../dashboard/hotPlaces';

// 일정 추천의 관광지·맛집(서버 /dust/places/guide/list/). 순서는 서버가 정한 방문 순위·함께 간 횟수 순
export type PlaceGroup = 'spot' | 'food';
export type ListPlace = GuidePlace & { district_name: string };
export type StarredPlace = ListPlace & { group: PlaceGroup };
export type PlaceFilter = { gu: string; kind: string; query: string; theme: string | null };
export const ALL = '전체';
export const STAR_THEME = '찜';
const INDOOR_THEME = '비 와도 OK';
const NEAR_THEME = '가까운 곳';

// 맛집은 모두 실내라 '비 와도 OK'가 없음
export const placeThemes = (group: PlaceGroup, hasStars: boolean, hasCenter: boolean) => [
  ...(hasStars ? [STAR_THEME] : []),
  ...(group === 'spot' ? [INDOOR_THEME] : []),
  ...(hasCenter ? [NEAR_THEME] : []),
];

export const placeKinds = (places: ListPlace[]) => [ALL, ...new Set(places.map((place) => place.theme))];

const compact = (text: string) => text.replace(/\s+/g, '').toLowerCase();

export function filterPlaces(places: ListPlace[], { gu, kind, query, theme }: PlaceFilter, center: { lat: number; lng: number } | null) {
  const words = compact(query);
  const found = places.filter((place) => !!place.image && (gu === ALL || place.district_name === gu) && (kind === ALL || place.theme === kind)
    && (theme !== INDOOR_THEME || place.indoor) && (!words || compact(`${place.title}${place.address}`).includes(words)));
  if (theme !== NEAR_THEME || !center) return found;
  const km = (place: ListPlace) => haversineKm(center.lat, center.lng, place.lat, place.lng);
  return found.sort((a, b) => km(a) - km(b));
}

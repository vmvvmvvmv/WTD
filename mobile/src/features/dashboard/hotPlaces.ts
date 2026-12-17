import type { CalendarEvent } from '../../types/calendar';
import { haversineKm } from '../../utils/geo';
import { addDays } from '../../components/calendar/calendarUtils';
import type { NaverPlace } from '../places/naverPlaces';
import type { BestOutingWindow } from './bestOutingWindow';

// 일정이 없는 날 홈 '추천 가이드': 설정 동네만이 아니라 그 시 전체에서 놀 만한 곳(네이버 리뷰 많은 순)을 날씨에 맞게 골라 추천합니다.
// 바깥이 좋은 시간이 있으면 바깥 묶음, 없으면(비·미세먼지) 실내 묶음. 묶음은 '놀 곳·먹을 곳·둘러볼 곳' 셋이고,
// 날마다 묶음마다 검색어 하나씩을 돌아가며 써서 검색은 하루 3번 그대로, 종류만 다양해짐.
const HOT_KIND_GROUPS = {
  indoor: [['실내 놀거리', '방탈출', '보드게임카페', '아쿠아리움', '전시'], ['맛집', '브런치', '현지인 맛집', '오션뷰 맛집'], ['카페', '디저트 카페', '복합문화공간', '서점']],
  outdoor: [['핫플', '놀거리', '테마파크', '야경 명소', '산책 명소'], ['맛집', '브런치', '현지인 맛집', '오션뷰 맛집'], ['공원', '관광지', '전망대', '명소']],
};
export const dayNumber = (day?: string) => (day ? Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000) || 0 : 0);
export const hotPlaceKinds = (outdoor: boolean, day?: string) => HOT_KIND_GROUPS[outdoor ? 'outdoor' : 'indoor'].map((group) => group[dayNumber(day) % group.length]);
// 시 전체를 보되 이름이 같은 다른 지역(서울 대신동 등)은 빼려고 이만큼 안만
export const HOT_PLACE_NEAR_KM = 25;
// '대신공원' 검색에 걸려 나오는 아파트·부동산 같은 곳은 놀러 갈 데가 아니라서 뺌
const NOT_HOT = /아파트|주거|부동산|오피스텔|빌라|주택|마트|생활용품|미용|편의점|부속건물/;

// 네이버 지역 검색은 한 번에 5곳까지라, 검색어 묶음(hotPlaceKinds)도 날마다 바꿔 다양하게 함.
// 종류마다 받은 목록(리뷰 많은 순)을 순위 그대로 두고, 놀 곳이 아닌 곳·너무 먼 곳·앞 종류와 겹치는 곳만 뺌.
// 먹을 곳 묶음(두 번째)이 아니면 식당은 뺌('공원' 검색에 횟집이 섞여 나와서). 카페·디저트는 둠. 기준 위치가 없으면 거리는 안 봄.
const FOOD_GROUP = 1;
const isMeal = (place: NaverPlace) => isFoodPlace(place) && !/카페|디저트|베이커리|제과/.test(place.category ?? '');
export function hotPlaceLists<T extends NaverPlace>(rawLists: T[][], near: { lat: number; lng: number } | null) {
  const seen = new Set<string>();
  return rawLists.map((list, listIndex) => list.filter((place) => {
    if (seen.has(place.label) || NOT_HOT.test(place.category ?? '')) return false;
    if (listIndex !== FOOD_GROUP && isMeal(place)) return false;
    if (near && haversineKm(near.lat, near.lng, place.lat, place.lng) > HOT_PLACE_NEAR_KM) return false;
    seen.add(place.label);
    return true;
  }));
}

export type HotPlaceSlot = { date: string; endTime: string; time: string };
const hh = (hour: number) => (hour >= 24 ? '23:59' : `${String(hour).padStart(2, '0')}:00`);

const FOOD = /음식|식당|한식|양식|중식|일식|요리|고기|구이|분식|레스토랑|뷔페|주점|술집|국밥|횟집|초밥|국수|냉면|생선회|장어|피자|김밥|닭갈비|밀면|백반|가정식/;
const OUTSIDE = /공원|해수욕장|해변|등산|테마파크|놀이공원|유원지|수목원|둘레길|해안|전망대/;
export const isFoodPlace = (place: NaverPlace) => FOOD.test(place.category ?? '');
export const isOutsidePlace = (place: NaverPlace) => !isFoodPlace(place) && OUTSIDE.test(place.category ?? '');
const slotAt = (date: string, start: number): HotPlaceSlot => ({ date, endTime: hh(start + 2), time: hh(start) });

// 일정으로 넣을 때 시간은 장소 종류에 맞춤.
// 음식점: 다음 끼니(점심 12~14시, 저녁 18~20시, 지나면 내일 점심). 공원·해변: 산책 좋은 시간(9시 전이면 9시부터).
// 나머지(카페·실내·산책 시간 없는 바깥): 오후 2시부터, 지났으면 지금부터 2시간, 저녁 9시 넘으면 내일 오후 2~4시.
export function hotPlaceSlot(place: NaverPlace, best: BestOutingWindow | null, nowHour: number, today: string): HotPlaceSlot {
  if (isFoodPlace(place)) {
    if (nowHour <= 12) return slotAt(today, 12);
    return nowHour <= 18 ? slotAt(today, 18) : slotAt(addDays(today, 1), 12);
  }
  if (isOutsidePlace(place) && best) {
    const start = Math.max(best.startHour, 9);
    if (start < best.endHour) return { date: today, endTime: hh(best.endHour), time: hh(start) };
  }
  const start = Math.max(nowHour, 14);
  return start <= 20 ? slotAt(today, start) : slotAt(addDays(today, 1), 14);
}

// 주소 '부산광역시 중구 민주공원길 19' → { city: '부산', region: '중구' } (일정의 'OO 기준' 지역). 주소가 없으면 undefined.
export function placeArea(address?: string) {
  const [city, region] = (address ?? '').split(/\s+/);
  if (!city || !region) return undefined;
  return { city: city.replace(/(특별자치시|특별자치도|광역시|특별시|도)$/, ''), region };
}

export function hotPlaceEvent(place: NaverPlace, slot: HotPlaceSlot, outdoor: boolean, id: string, fallbackArea?: { city?: string; region?: string }): CalendarEvent {
  // 일정 기준 지역은 고른 동네가 아니라 장소가 있는 곳
  const area = placeArea(place.address) ?? fallbackArea;
  return {
    activityType: outdoor ? 'outdoor' : 'indoor',
    date: slot.date,
    endDate: slot.date,
    endTime: slot.endTime,
    id,
    location: place.label,
    locationAddress: place.address,
    locationCity: area?.city,
    locationLat: place.lat,
    locationLng: place.lng,
    locationRegion: area?.region,
    locationSource: 'naver_map',
    sensitive: false,
    time: slot.time,
    title: place.label,
  };
}

// 행사 일정: 열리는 첫날(이미 시작했으면 오늘, 오늘 저녁이 지났으면 내일) 18~20시 바깥 일정. 시간은 입력 창에서 고치면 됨.
// shortcut: 행사 시간표는 API 목록에 없어서 저녁 2시간으로 둠, 상세 API(detailIntro2)를 붙이면 실제 시간으로.
type FestivalLike = { address: string; end: string; kind?: string; lat: number | null; lng: number | null; place?: string; start: string; title: string };
// hours: 상세의 운영 시간('17:00~23:00')이 있으면 그 시간으로
// 일정 추천 자동 테마: 날짜·종류·제목 낱말로 묶음(사람이 고르지 않음). 순서대로 칩에 보임
export const FESTIVAL_THEMES = ['이번 주말', '비 와도 OK', '연말·크리스마스', '빛축제'] as const;
export function inFestivalTheme(theme: string, item: FestivalLike, today: string) {
  if (theme === '이번 주말') {
    const dow = new Date(`${today}T00:00:00`).getDay();
    const sat = dow === 0 ? today : addDays(today, 6 - dow);
    const sun = dow === 0 ? today : addDays(sat, 1);
    return item.start <= sun && item.end >= sat;
  }
  if (theme === '비 와도 OK') return item.kind === '공연' || item.kind === '전시';
  if (theme === '연말·크리스마스') return /크리스마스|성탄|연말|송년|카운트다운|새해|해넘이|해맞이|산타|캐롤/i.test(item.title);
  if (theme === '빛축제') return /빛|루미나|일루미|트리|야경|불꽃/.test(item.title);
  return true;
}

// 가기 좋은 날: 비·눈 없는 날 중 가장 따뜻한 날(같으면 이른 날). 모두 비면 null
export function bestOutingDay(days: { day: string; rainy: boolean; temperature?: number }[]) {
  let best: (typeof days)[number] | null = null;
  for (const entry of days) if (!entry.rainy && (!best || (entry.temperature ?? -99) > (best.temperature ?? -99))) best = entry;
  return best?.day ?? null;
}

// day: 상세에서 고른 날(가기 좋은 날). 없으면 첫 열리는 날
export function festivalEvent(item: FestivalLike, today: string, nowHour: number, hours?: string, day?: string): Omit<CalendarEvent, 'id'> {
  const match = /(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})/.exec(hours ?? '');
  const pad = (value: string) => value.padStart(2, '0');
  // 운영 시간을 모르면 행사는 저녁, 스키장·눈썰매장(날짜 없는 장소)은 낮
  const fallback = item.start ? ['18:00', '20:00'] : ['10:00', '16:00'];
  const [time, endTime] = match && `${pad(match[3])}:${match[4]}` > `${pad(match[1])}:${match[2]}` ? [`${pad(match[1])}:${match[2]}`, `${pad(match[3])}:${match[4]}`] : fallback;
  let date = item.start > today ? item.start : today;
  if (date === today && nowHour >= Number(endTime.slice(0, 2)) && (!item.end || addDays(today, 1) <= item.end)) date = addDays(today, 1);
  if (day) date = day;
  const area = placeArea(item.address);
  return {
    // 공연·전시는 실내
    activityType: item.kind === '공연' || item.kind === '전시' ? 'indoor' : 'outdoor',
    date,
    endDate: date,
    endTime,
    location: item.place || item.title,
    locationAddress: item.address,
    locationCity: area?.city,
    locationLat: item.lat ?? undefined,
    locationLng: item.lng ?? undefined,
    locationRegion: area?.region,
    locationSource: 'naver_map',
    sensitive: false,
    time,
    title: item.title,
  };
}

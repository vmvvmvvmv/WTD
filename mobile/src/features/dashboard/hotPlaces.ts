import type { CalendarEvent } from '../../types/calendar';
import { haversineKm } from '../../utils/geo';
import { addDays } from '../../components/calendar/calendarUtils';
import type { NaverPlace } from '../places/naverPlaces';
import type { BestOutingWindow } from './bestOutingWindow';

// 일정이 없는 날 홈 '추천 가이드': 설정 동네만이 아니라 그 시 전체에서 놀 만한 곳(네이버 리뷰 많은 순)을 날씨에 맞게 골라 추천합니다.
// 바깥이 좋은 시간이 있으면 핫플·놀거리(놀이공원 등)·맛집, 없으면(비·미세먼지) 카페·실내 놀거리·맛집.
export const hotPlaceKinds = (outdoor: boolean) => (outdoor ? ['핫플', '놀거리', '맛집'] : ['카페', '실내 놀거리', '맛집']);
// 시 전체를 보되 이름이 같은 다른 지역(서울 대신동 등)은 빼려고 이만큼 안만
export const HOT_PLACE_NEAR_KM = 25;
// '대신공원' 검색에 걸려 나오는 아파트·부동산 같은 곳은 놀러 갈 데가 아니라서 뺌
const NOT_HOT = /아파트|주거|부동산|오피스텔|빌라|주택/;

// 종류별 결과를 번갈아 섞어(카페만 셋 나오지 않게) 가까운 서로 다른 곳을 max개. 기준 위치가 없으면 거리는 안 봄.
export function pickHotPlaces(lists: NaverPlace[][], near: { lat: number; lng: number } | null, max = 3) {
  const seen = new Set<string>();
  const picked: NaverPlace[] = [];
  for (let i = 0; picked.length < max && lists.some((list) => i < list.length); i++) {
    for (const list of lists) {
      const place = list[i];
      if (!place || picked.length >= max || seen.has(place.label) || NOT_HOT.test(place.category ?? '')) continue;
      if (near && haversineKm(near.lat, near.lng, place.lat, place.lng) > HOT_PLACE_NEAR_KM) continue;
      seen.add(place.label);
      picked.push(place);
    }
  }
  return picked;
}

export type HotPlaceSlot = { date: string; endTime: string; time: string };
const hh = (hour: number) => (hour >= 24 ? '23:59' : `${String(hour).padStart(2, '0')}:00`);

// 일정으로 넣을 때 시간: 산책 좋은 시간이 있으면 그때, 없으면 지금부터 2시간(10시 전이면 10시부터), 저녁 9시 넘으면 내일 오후 2~4시.
export function hotPlaceSlot(best: BestOutingWindow | null, nowHour: number, today: string): HotPlaceSlot {
  if (best) return { date: today, endTime: hh(best.endHour), time: hh(best.startHour) };
  const start = Math.max(nowHour, 10);
  return start <= 20 ? { date: today, endTime: hh(start + 2), time: hh(start) } : { date: addDays(today, 1), endTime: '16:00', time: '14:00' };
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

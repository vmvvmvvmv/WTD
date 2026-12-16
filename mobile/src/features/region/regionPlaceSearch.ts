import type { NaverPlace } from '../places/naverPlaces';
import { nearestStation, stationForRegion, stationIdentity } from '../stations/stationUtils';
import type { StationDustItem } from '../../types/dust';

// 홈 지역 검색 결과 한 줄: 검색한 장소(또는 측정소 이름으로 찾은 지역)와 그 근처 측정소.
export type RegionSearchResult = {
  // 네이버 업종의 마지막 칸(예: '교통,수송>지하철,전철' → '지하철,전철'). 이름 줄 오른쪽에 작게 보여 줌.
  category?: string;
  distanceKm: number | null;
  key: string;
  // 검색한 장소의 좌표·출처(가까운 순 정렬에 씀). 측정소 이름으로 찾은 결과에는 없음.
  lat?: number;
  lng?: number;
  source?: string;
  meta: string;
  station: StationDustItem;
  title: string;
};

export function stationLabel(station: StationDustItem) {
  return station.city || station.name || '';
}

// 지역 검색은 '어느 동네 날씨를 볼까'를 고르는 곳이라, 가게·ATM 같은 자잘한 곳은 빼고 랜드마크만 남깁니다.
// 네이버 업종은 '대분류>소분류'(예: '생활,편의>편의점'). 랜드마크 낱말이 들어 있으면 남기고, 아니면 아래 대분류는 뺍니다.
// '산'은 '부동산'에도 들어 있어서 낱말 목록에서 빼고 업종 칸이 딱 '산'일 때만 남깁니다(예: '여행,명소>산').
const LANDMARK_WORDS = ['역', '터미널', '공항', '항구', '여객', '공원', '해수욕장', '관광', '명소', '랜드마크', '전망대', '타워', '다리', '계곡', '호수',
  '시장', '백화점', '복합쇼핑몰', '아울렛', '종합병원', '대학병원', '대학교', '시청', '구청', '군청', '주민센터', '행정복지센터', '도서관', '박물관', '미술관',
  '경기장', '야구장', '축구장', '체육관', '놀이공원', '테마파크', '동물원', '수목원', '궁', '성당', '사찰', '해변', '지명', '읍,면,동'];
// 네이버는 음식점을 '음식점>한식'이 아니라 '한식>국밥'·'분식>종합분식'처럼 음식 종류를 대분류로 줄 때가 많아서 그 이름들도 넣습니다.
const MINOR_CATEGORIES = ['음식점', '한식', '중식', '일식', '양식', '분식', '아시아음식', '퓨전음식', '이탈리아음식', '프랑스음식', '멕시코', '패스트푸드',
  '치킨', '뷔페', '패밀리레스토랑', '도시락', '간식', '베이커리', '디저트', '육류', '고기요리', '해물', '생선요리', '기사식당', '요리주점', '카페', '술집', '생활,편의', '금융,보험', '미용', '쇼핑,유통', '숙박', '기업', '부동산', '자동차', '가구', '의료', '건강', '반려동물', '인테리어', '패션', '스포츠,오락'];

export function isLandmarkPlace(place: { category?: string; source?: string }) {
  if (place.source === 'naver_geocode') return true; // 주소 검색 결과는 그대로
  const category = place.category ?? '';
  if (!category) return true;
  if (LANDMARK_WORDS.some((word) => category.includes(word)) || category.split(/[>,]/).includes('산')) return true;
  const major = category.split('>')[0];
  return !MINOR_CATEGORIES.some((word) => major.includes(word));
}

// 장소마다 가장 가까운 측정소를 붙입니다. 같은 측정소로 모이는 장소도 각각 남겨 둡니다(사용자가 고른 이름이 다르니까).
export function placesWithNearestStation(places: NaverPlace[], stations: StationDustItem[]): RegionSearchResult[] {
  return places.filter(isLandmarkPlace).flatMap((place, index) => {
    const nearest = nearestStation(stations, place.lat, place.lng);
    if (!nearest) return [];
    return [{
      category: place.category?.split('>').pop() || undefined,
      distanceKm: nearest.distanceKm,
      key: `${place.label}-${place.lat}-${place.lng}-${index}`,
      lat: place.lat,
      lng: place.lng,
      source: place.source,
      meta: place.address || place.category || '',
      station: nearest.station,
      title: place.label,
    }];
  });
}

// 장소 검색이 안 되거나 결과가 없을 때: 예전처럼 측정소 이름·지역으로 찾은 결과.
export function stationResults(stations: StationDustItem[]): RegionSearchResult[] {
  return stations.map((station) => ({
    distanceKm: null,
    key: stationIdentity(station),
    meta: [station.name, station.addr].filter(Boolean).join(' / '),
    station,
    title: `${station.sido ?? ''} ${stationLabel(station)}`.trim(),
  }));
}

// 측정소 주소의 시·군·구 이름('부산광역시 해운대구 우동 …' → ['해운대구'], '경기도 수원시 장안구 …' → ['수원시', '장안구']).
// 서버의 측정소 city는 측정소 이름 그대로라(서울만 '강남구'처럼 구 이름) 구 이름은 주소에서 읽는다.
export function addrDistricts(addr?: string) {
  const words = (addr ?? '').trim().split(/\s+/).slice(1, 3);
  const districts: string[] = [];
  for (const word of words) {
    if (!/^[가-힣]+(시|군|구)$/.test(word)) break;
    districts.push(word);
  }
  return districts;
}

// 검색창 위쪽 '추천 검색어': 앱이 가진 지역 이름('서울 중구', '부산 대신동') 가운데 검색어로 시작하는 것.
// 네이버 추천 검색어는 공식 API가 없어서 측정소 목록으로 만든다. 고르면 그 이름으로 다시 찾는다.
export function regionKeywordSuggestions(stations: StationDustItem[], query: string, limit = 3) {
  const compact = (value: string) => value.replace(/\s/g, '').toLowerCase();
  const keyword = compact(query);
  if (!keyword) return [];
  // 이름 → 시·군·구인지. 같은 이름이 둘 다면 시·군·구로 친다.
  const phrases = new Map<string, boolean>();
  for (const station of stations) {
    if (!station.sido) continue;
    for (const district of addrDistricts(station.addr)) phrases.set(`${station.sido} ${district}`, true);
    for (const part of [station.city, station.name]) {
      const phrase = part && `${station.sido} ${part}`;
      if (phrase && !phrases.has(phrase)) phrases.set(phrase, false);
    }
  }
  // 앞에서부터 맞는 것('서울' → '서울 중구')을 먼저, 그다음 뒷말이 맞는 것('강남' → '서울 강남구').
  // 같은 묶음에서는 시·군·구를 동네보다 먼저, 그다음 가나다순.
  const rank = (phrase: string) => {
    const district = phrases.get(phrase) ? 0 : 1;
    if (compact(phrase).startsWith(keyword)) return district;
    return phrase.split(' ').some((word) => compact(word).startsWith(keyword)) ? 2 + district : -1;
  };
  return [...phrases.keys()]
    .filter((phrase) => rank(phrase) >= 0 && compact(phrase) !== keyword)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ko'))
    .slice(0, limit);
}

// 검색어가 추천 검색어 모양('서울 강남구')과 똑같으면 그 지역 측정소. 장소 검색으로는 먼 지역 이름에 가게가 섞여 나와서 맨 앞에 둔다.
export function regionPhraseStation(stations: StationDustItem[], query: string) {
  const words = query.trim().split(/\s+/);
  if (words.length !== 2) return undefined;
  return stationForRegion(stations, { city: words[0], region: words[1] });
}

export function formatDistanceKm(distanceKm: number) {
  return distanceKm < 1 ? `${Math.round(distanceKm * 1000)}m` : `${distanceKm.toFixed(1)}km`;
}

import type { NaverPlace } from '../places/naverPlaces';
import { nearestStation, stationForRegion, stationIdentity } from '../stations/stationUtils';
import { haversineKm, normalizeLatLng } from '../../utils/geo';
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
  // 고르면 위쪽에 보일 이름(예: 고성군 상리). 없으면 측정소로 정한다(stationRegionName).
  regionName?: string;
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
    const regionName = stationRegionName(nearest.station, place.address, stations);
    return [{
      category: place.category?.split('>').pop() || undefined,
      distanceKm: nearest.distanceKm,
      key: `${place.label}-${place.lat}-${place.lng}-${index}`,
      lat: place.lat,
      lng: place.lng,
      source: place.source,
      meta: place.address || place.category || '',
      regionName,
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

// '강원특별자치도'·'강원도' → '강원', '경상남도' → '경남'
const shortSido = (word: string) => word.replace(/(특별자치시|특별자치도|광역시|특별시|도)$/, '').replace(/^([충전경])[청라상]([남북])$/, '$1$2');

// 측정소가 그 시·군·구에 있는지. 시·도 칸이 주소와 다른 측정소(경남으로 적힌 부산 강서구 등)는 뺀다.
function inDistrict(station: StationDustItem, district: string) {
  if (!addrDistricts(station.addr).includes(district)) return false;
  const sido = shortSido((station.addr ?? '').trim().split(/\s+/)[0]);
  // '전남광주통합특별시' 주소는 광주·전남 양쪽에 들어 있어서 구는 광주, 시·군은 전남으로 본다.
  return station.sido === (sido.startsWith('전남광주') ? (district.endsWith('구') ? '광주' : '전남') : sido);
}

// 주소에서 가장 작은 행정구역: 읍·면이면 그 아래 리(없으면 읍·면), 아니면 동. '의회동' 같은 건물 이름은 뺀다.
function addrDong(addr = '') {
  const town = addr.match(/\s([가-힣]+[읍면])(?:\s+([가-힣]+리)(?=[\s(\d]|$))?(?=\s|$)/);
  if (town) return town[2] ?? town[1];
  const words = addr.match(/(?<![가-힣\d])[가-힣]+(?:\d가)?\d*동(?:\d가)?(?=주민|행정복지|[\s),]|$)/g) ?? [];
  return words.find((word) => !/(실험|의회|관리|온실)동$/.test(word));
}

// 이름에도 주소에도 동이 없는 측정소의 동(2026-12-21 네이버 주소 검색으로 확인).
// shortcut: 측정소가 새로 생기거나 옮기면 여기엔 없어서 시·군·구까지만 보임. 그때 한 줄 추가.
const KNOWN_DONG: Record<string, string> = {
  '서울 중구': '서소문동', '서울 종로구': '효제동', '경남 반송로': '중앙동', '서울 한강대로': '동자동', '서울 청계천로': '주교동', '서울 종로': '종로4가', '서울 광진구': '구의동',
  '서울 강변북로': '성수동1가', '서울 중랑구': '면목동', '서울 동대문구': '용두동', '서울 홍릉로': '청량리동', '서울 도봉구': '쌍문동',
  '서울 은평구': '불광동', '서울 구로구': '구로동', '서울 영등포로': '영등포동4가', '서울 도산대로': '논현동', '서울 천호대로': '길동',
  '서울 화랑로': '공릉동', '부산 태종대': '동삼동', '인천 숭의': '숭의동', '인천 고잔': '논현동', '인천 송현': '송현동', '인천 청라': '청라동',
  '인천 송도': '송도동', '울산 신정로': '신정2동', '울산 울산항': '매암동', '경기 운정': '와동동', '경기 기흥': '구갈동',
  '경기 성남대로(모란역)': '수진동', '경기 시화산단': '정왕동', '강원 중앙로': '중앙로3가', '강원 묵호항': '발한동', '충남 공주': '봉황동',
  '충남 당진시청사': '수청동', '전북 군산항': '소룡동', '전남 광양항': '황길동', '전남 여수항': '교동', '경북 영천시': '문외동', '경북 포항항': '청림동',
};

// 측정소가 있는 동·읍·면·리. 이름이 '중앙로'·'동해항'처럼 동이 아니면 주소에서 찾는다.
function stationDong(station: StationDustItem) {
  const name = (station.name ?? '').replace(/\(.*\)$/, '').replace(/(동)\d$/, '$1');
  return /^[가-힣]+\d*([동읍면리]|동\d가)$/.test(name) ? name : KNOWN_DONG[`${station.sido} ${station.name}`] ?? addrDong(station.addr) ?? station.name?.match(/\(([가-힣]+\d*동)\)/)?.[1];
}

// 화면에 보여 줄 '시·군·구 + 동·읍·면·리'(예: '고성군 상리', '중구 정동'). 특별시·광역시에서 측정소 이름이 이미 동이면
// '부산 대신동'으로 충분해서 undefined. placeAddr를 주면 측정소보다 그 장소의 주소를 먼저 쓴다.
export function stationRegionName(station: StationDustItem, placeAddr?: string, stations: StationDustItem[] = [station]) {
  const placeDistrict = addrDistricts(placeAddr)[0];
  // 측정소가 다른 시·도에 있으면 '경남 청도군'처럼 틀리므로 그때는 측정소 주소를 쓴다.
  const usePlace = !!placeDistrict && stations.some((item) => item.sido === station.sido && inDistrict(item, placeDistrict));
  const district = usePlace ? placeDistrict : addrDistricts(station.addr).find((name) => inDistrict(station, name));
  const dong = stationDong(station);
  if (!district || (district.endsWith('구') && dong && dong === (station.city || station.name))) return undefined;
  // 도로명주소라 장소의 동을 모르면, 같은 시·군·구에 있는 측정소의 동으로 대신한다.
  return [district, (usePlace && addrDong(placeAddr)) || (inDistrict(station, district) ? dong : undefined)].filter(Boolean).join(' ');
}

// 검색어가 시·군·구 이름이면('고성군', '고성', '강원 고성군') 그 지역 자체. 같은 이름이 여러 시·도에 있으면 모두(강원·경남 고성군), 가까운 순.
// 측정소는 시·군·구청에서 가까운 곳, 청사를 못 찾으면 지역 가운데 있는 곳(휴전선·항구 측정소와 동을 모르는 측정소는 되도록 피함).
export function districtResults(stations: StationDustItem[], query: string, places: NaverPlace[] = [], near?: { lat: number; lng: number } | null): RegionSearchResult[] {
  const words = query.trim().split(/\s+/);
  const word = words[words.length - 1];
  if (!word || words.length > 2) return [];
  const sido = words.length === 2 ? shortSido(words[0]) : undefined;
  const isSido = !sido && stations.some((station) => station.sido === word); // '광주'는 경기 광주시가 아니라 광주광역시
  const groups = new Map<string, { district: string; stations: StationDustItem[] }>();
  for (const station of stations) {
    if (sido && station.sido !== sido) continue;
    const district = addrDistricts(station.addr).find((name) => name === word || (!isSido && word.length >= 2 && /[시군]$/.test(name) && name.slice(0, -1) === word));
    if (!district || !inDistrict(station, district)) continue;
    const key = `${station.sido} ${district}`;
    const group = groups.get(key);
    if (group) group.stations.push(station);
    else groups.set(key, { district, stations: [station] });
  }
  const distance = (station: StationDustItem, to?: { lat?: number; lng?: number } | null) => {
    const a = normalizeLatLng(station.lat, station.lng);
    const b = normalizeLatLng(to?.lat, to?.lng);
    return a && b ? haversineKm(a.lat, a.lng, b.lat, b.lng) : Infinity;
  };
  return [...groups].map(([title, group]) => {
    const office = places.find((place) => place.label === `${group.district}청` && shortSido((place.address ?? '').split(/\s+/)[0]).includes(group.stations[0].sido ?? ''));
    const usual = group.stations.filter((station) => !/DMZ|항$/.test(station.name ?? ''));
    const pool = [usual.filter(stationDong), usual, group.stations].find((list) => list.length > 0) ?? [];
    const middle = [...pool].sort((a, b) => pool.reduce((sum, other) => sum + distance(a, other) - distance(b, other), 0))[0];
    const station = (office && nearestStation(pool, office.lat, office.lng)?.station) ?? middle;
    return { ...stationResults([station])[0], key: `district-${title}`, regionName: [group.district, stationDong(station)].filter(Boolean).join(' '), title };
  }).sort((a, b) => (near ? distance(a.station, near) - distance(b.station, near) : 0)).slice(0, 6);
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

// 일정 추천의 지역 줄: 검색어에 맞는 지역 이름과, 고르면 좁힐 시·도와 시·군·구. '강남구' → 서울·강남구, '대신동' → 부산·서구.
export function regionPicks(stations: StationDustItem[], query: string, sidos: string[]): { gu?: string; label: string; sido: string }[] {
  const typed = query.trim();
  if (!typed) return [];
  const sido = sidos.find((name) => name === typed || name === shortSido(typed) || `${name}시` === typed);
  const phrases = new Set([...districtResults(stations, typed).map((item) => item.title), ...regionKeywordSuggestions(stations, typed)]);
  const picks = [...phrases].flatMap((label) => {
    const station = districtResults(stations, label)[0]?.station ?? regionPhraseStation(stations, label);
    const gu = addrDistricts(station?.addr)[0];
    return station?.sido && gu && sidos.includes(station.sido) ? [{ gu, label, sido: station.sido }] : [];
  });
  return [...(sido ? [{ label: sido, sido }] : []), ...picks].slice(0, 4);
}

export function formatDistanceKm(distanceKm: number) {
  return distanceKm < 1 ? `${Math.round(distanceKm * 1000)}m` : `${distanceKm.toFixed(1)}km`;
}

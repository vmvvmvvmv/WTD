import type { CalendarEvent } from '../../types/calendar';
import { haversineKm } from '../../utils/geo';
import { addDays } from '../../components/calendar/calendarUtils';
import type { NaverPlace } from '../places/naverPlaces';

// 일정이 없는 날 홈 '추천 가이드': 설정 동네만이 아니라 그 시 전체에서 놀 만한 곳(네이버 리뷰 많은 순)을 테마(칩)마다 보여 줍니다.
// 바깥이 좋은 시간이 있으면 바깥 테마, 없으면(비·미세먼지) 실내 테마. title은 칩 이름, queries는 네이버 검색어들.
// 날마다 다른 곳이 나오게 검색어 순서를 돌려 쓰고, 사진 있는 곳이 모자라면 다음 검색어로 더 찾음.
// only가 있으면 업종 끝칸이 맞는 곳만 둠('박물관' 검색에 롯데월드·쇼핑몰이 섞여 나와서).
// '오션뷰'만 찾으면 횟집, '포토존'은 사진관·광고 업체, '역사 명소'는 '부산역사점' 가게, '고택'은 펜션이 나와서 뺌(2026-12 부산·서울·대전 기준)
// night면 저녁 6시까지만 여는 곳은 뺌(closesEarly)
// more는 앞 검색어들로 3곳이 안 될 때만(서버 검색 제한이 10분에 120번이라 적게)
type ThemeSource = { adult?: string[]; more?: string[]; night?: boolean; only?: RegExp; queries: string[]; title: string };
const INDOOR_THEMES: ThemeSource[] = [
  // 실내 놀거리는 아이와 갈 곳(queries)과 어른끼리 갈 곳(adult)을 하루에 하나씩 같이 찾아 번갈아 섞음
  { adult: ['방탈출', '실내 클라이밍', '볼링장', '공방'], queries: ['실내 테마파크', '키즈 체험', '아쿠아리움'], title: '실내 놀거리' },
  { more: ['한옥 카페', '감성 카페'], queries: ['레트로 카페', '빈티지 카페', '레트로 감성'], title: '레트로 감성' },
  { only: /미술관|박물관|전시|갤러리|화랑|과학관|기념관|관람,체험|복합문화/, more: ['갤러리', '기념관'], queries: ['미술관', '박물관', '전시회'], title: '전시·미술관' },
  // 밖에 있기 안 좋은 날이라 고궁·한강 대신 안에서 보는 곳만
  { more: ['전망 좋은 카페'], night: true, only: /전망대|카페|디저트|베이커리/, queries: ['전망대', '야경 카페', '루프탑 카페'], title: '야경' },
];
const SEA_THEMES: ThemeSource[] = [
  { more: ['바닷가 카페'], queries: ['오션뷰 카페', '바다뷰 카페', '루프탑', '해변 카페'], title: '오션뷰' },
  { more: ['해변', '등대'], queries: ['바다 산책', '해안 산책로', '해수욕장'], title: '바닷가 산책' },
];
// 바다가 없는 지역은 오션뷰·바닷가 대신
const INLAND_THEMES: ThemeSource[] = [
  { more: ['감성 카페', '카페'], only: /카페|디저트|베이커리/, queries: ['루프탑 카페', '정원 카페', '테라스 카페'], title: '분위기 좋은 카페' },
  { only: /공원|숲|수목원|휴양림|산책|도보|광장|호수|문화거리/, more: ['호수공원', '휴양림'], queries: ['공원', '수목원', '산책로'], title: '공원 산책' },
];
const OUTDOOR_THEMES: ThemeSource[] = [
  { only: /유적|사적|사찰|템플|문화|유산|보물|기념|궁궐|릉|고택|한옥|마을/, more: ['향교', '서원'], queries: ['유적지', '사찰', '문화재'], title: '전통·역사' },
  { more: ['전망 좋은 카페'], night: true, only: /^(?!.*(미술관|박물관|전시|기념관|과학관))/, queries: ['야경 명소', '전망대', '야경 카페'], title: '야경' },
];
// 바다가 있는 지역인지: 부산·인천·울산·제주는 전체, 도는 바다를 낀 시·군만
const SEA_CITY = /^(부산|인천|울산|제주)/;
const SEA_REGION = /^(안산|시흥|화성|평택|김포|고성|속초|양양|강릉|동해|삼척|당진|서산|태안|홍성|보령|서천|군산|김제|부안|고창|영광|함평|무안|목포|신안|해남|진도|완도|강진|장흥|보성|고흥|순천|여수|광양|영암|포항|경주|영덕|울진|울릉|창원|통영|사천|거제|남해|하동)(시|군|$|\s)/;
// district: 측정소 주소의 시·군·구('강릉시'). 지역 이름(region)은 '옥천동' 같은 측정소 이름이라 못 씀
export const hasSea = (city?: string, district?: string) => SEA_CITY.test(city ?? '') || SEA_REGION.test(district ?? '');
// 검색할 지역 이름: 서울·부산처럼 구로 나뉜 곳은 시 전체, 시·군은 그 이름까지('강원 강릉시'). '강원'만 쓰면 먼 곳만 나와 25km 거르기에 다 빠짐
export const hotAreaName = (city?: string, district?: string) => [city, /[시군]$/.test(district ?? '') && district].filter(Boolean).join(' ');
const rotate = (list: string[], by: number) => list.map((_, index) => list[(by + index) % list.length]);
export const hotThemes = (outdoor: boolean, sea: boolean, day?: string) => (outdoor ? [...(sea ? SEA_THEMES : INLAND_THEMES), ...OUTDOOR_THEMES] : INDOOR_THEMES)
  .map(({ adult, more = [], night, only, queries, title }) => ({
    mix: !!adult,
    night,
    only,
    queries: adult ? interleave(rotate(queries, dayNumber(day)), rotate(adult, dayNumber(day))) : [...rotate(queries, dayNumber(day)), ...more],
    title,
  }));
// 다음에 찾을 검색어. 첫 검색어(섞는 테마는 둘 다)는 꼭 찾고, 사진 있는 곳(photos)이 5곳이 안 되면 두 번째, 그래도 3곳이 안 되면(작은 군) 그다음 것들도.
// photos가 undefined면 아직 사진 확인 중
export const nextThemeQuery = (theme: { mix: boolean; queries: string[] }, isSearched: (query: string) => boolean, photos?: number) => {
  const done = theme.queries.filter(isSearched).length;
  const enough = done >= (theme.mix ? 2 : 1) && (photos === undefined || photos >= (done === 1 ? 5 : 3));
  return enough ? undefined : theme.queries.find((query) => !isSearched(query));
};
// 두 목록을 하나씩 번갈아(아이·어른·아이…)
export const interleave = <T,>(a: T[], b: T[]) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter((x): x is T => x !== undefined);
// 칩마다 3곳만. 찾은 곳이 더 있으면 날마다 시작 자리를 밀어 다른 3곳이 나오게 함
export const dailyThree = <T,>(places: T[], day?: string) => {
  const start = places.length > 3 ? dayNumber(day) % (places.length - 2) : 0;
  return places.slice(start, start + 3);
};
export const dayNumber = (day?: string) => (day ? Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000) || 0 : 0);
// 시 전체를 보되 이름이 같은 다른 지역(서울 대신동 등)은 빼려고 이만큼 안만
export const HOT_PLACE_NEAR_KM = 25;
// 가까운 곳만으로 3곳이 안 되는 작은 군은 이만큼까지 넓힘(차로 한 시간쯤)
export const HOT_PLACE_FAR_KM = 60;
// '대신공원' 검색에 걸려 나오는 아파트·부동산, '포토존' 검색의 광고·장식 업체 같은 곳은 놀러 갈 데가 아니라서 뺌
const NOT_HOT = /아파트|주거|부동산|오피스텔|빌라|주택|마트|생활용품|미용|편의점|부속건물|광고|인쇄|장식|이벤트|주차장|도로시설|펜션|민박|콘도|호텔|모텔|숙박|캠핑|야영|관리,안내|도소매|백화점|협회|공사,공단|욕실|화훼|수족관/;
// 이름에 적힌 닫힌 곳·아직 안 연 곳('낙강물길공원(임시폐쇄)', '○○미술관(2027년04월예정)')
const NOT_OPEN = /폐쇄|폐업|휴업|휴관|예정\)/;

// 받은 목록(리뷰 많은 순)을 순위 그대로 두고, 놀 곳이 아닌 곳·너무 먼 곳·앞 목록과 겹치는 곳만 뺌.
// 식당은 뺌('공원' 검색에 횟집이 섞여 나와서). 카페·디저트는 둠. 기준 위치가 없으면 거리는 안 봄.
const isMeal = (place: NaverPlace) => isFoodPlace(place) && !/카페|디저트|베이커리|제과/.test(place.category ?? '');
export function hotPlaceLists<T extends NaverPlace>(rawLists: T[][], near: { lat: number; lng: number } | null, only?: RegExp, maxKm = HOT_PLACE_NEAR_KM) {
  const kept: T[] = [];
  // '해운대'와 '해운대해수욕장'처럼 이름이 앞부분 같고 가까우면 같은 곳으로 봄
  const same = (a: T, b: T) => a.label === b.label || ((a.label.startsWith(b.label) || b.label.startsWith(a.label)) && haversineKm(a.lat, a.lng, b.lat, b.lng) < 2);
  return rawLists.map((list) => list.filter((place) => {
    if (kept.some((other) => same(other, place)) || NOT_HOT.test(place.category ?? '') || NOT_OPEN.test(place.label)) return false;
    if (isMeal(place)) return false;
    if (only && !only.test(place.category?.split('>').pop() ?? '')) return false;
    if (near && haversineKm(near.lat, near.lng, place.lat, place.lng) > maxKm) return false;
    kept.push(place);
    return true;
  }));
}

// 테마 하나의 후보와 다음에 찾을 검색어. 칩마다 3곳을 꼭 채우려고: 가까운 곳에서 검색어를 다 써도 3곳이 안 되면 HOT_PLACE_FAR_KM까지 넓히고(가까운 순),
// 그래도 모자라면 도 전체 검색어(wide)로 더 찾음. photoOf는 사진 있음/없음, 확인 중이면 undefined. ready면 다 찾은 것
export function themeCandidates<T extends NaverPlace>(
  theme: { mix: boolean; only?: RegExp; queries: string[]; wide: string[] },
  listOf: (query: string) => T[] | undefined,
  near: { lat: number; lng: number } | null,
  photoOf: (place: T) => boolean | undefined,
) {
  const isSearched = (query: string) => listOf(query) !== undefined;
  const count = (places: T[]) => {
    const photos = places.map(photoOf);
    return photos.includes(undefined) ? undefined : photos.filter(Boolean).length;
  };
  const found = theme.queries.map((query) => listOf(query) ?? []);
  const merged = theme.mix ? [...interleave(found[0], found[1]), ...found.slice(2).flat()] : found.flat();
  const nearby = hotPlaceLists([merged], near, theme.only)[0];
  const photos = count(nearby);
  const next = nextThemeQuery(theme, isSearched, photos);
  if (next || photos === undefined || photos >= 3 || !near) return { next, places: nearby, ready: !next && photos !== undefined, widened: false };
  const km = (place: T) => haversineKm(near.lat, near.lng, place.lat, place.lng);
  const places = hotPlaceLists([[...merged, ...theme.wide.flatMap((query) => listOf(query) ?? [])]], near, theme.only, HOT_PLACE_FAR_KM)[0].sort((a, b) => km(a) - km(b));
  const widePhotos = count(places);
  const wideNext = widePhotos !== undefined && widePhotos < 3 ? theme.wide.find((query) => !isSearched(query)) : undefined;
  return { next: wideNext, places, ready: widePhotos !== undefined && !wideNext, widened: true };
}

// 블로그 요약 한 줄 중 장소 소개가 아닌 것(장례식장 광고, '장소: … 일정 구분:'·'장소| … 결제|' 같은 안내문)은 안 보여 줌
// 길 안내('① 뚝섬역 1번 출구 → …')·주소·영업시간을 옮겨 적은 것도 뺌
const NOT_REVIEW = /장례|근조|부고|조문|분양|대출|협찬|광고|[가-힣]{1,6}\s*[:|]|[①-⑳→]|[시군구]\s[가-힣\d]+[로길]\s?\d|\d{1,2}:\d{2}/;
// 해시태그 나열('#부산여행 #감천문화마을 …')도 소개가 아니라서 뺌
// 관광공사 이용 정보(서버 /dust/places/naver-image/ 의 info). 관광공사에 있는 곳만 옴
export type PlaceInfo = { fee?: string; hours?: string; menu?: string; overview?: string; rest?: string; tel?: string };
// 관광공사 글의 '- 대인 32,000원- 소인 …' 같은 줄머리 기호를 ' · '로
export const tidyInfo = (value?: string) => value?.replace(/\]\s*-\s*/g, '] ').replace(/\s*-\s+/g, ' · ').replace(/^ · /, '').replace(/※/g, ' ※').trim() || undefined;
const HOURS = /(\d{1,2}):\d{2}\s*~\s*(\d{1,2}):\d{2}/;
// '매주 수요일'만 있으면 쉬는 날인지 여는 날인지 몰라서 '휴무'를 붙임
const restLabel = (rest: string) => (/없음/.test(rest) ? '연중무휴' : /휴|쉼/.test(rest) ? rest : `${rest} 휴무`);
// 저녁 6시나 그 전에 닫는 곳(목록에 보이는 첫 운영 시간 기준). 새벽에 닫거나 시간을 모르면 아님
export const closesEarly = (info?: PlaceInfo) => {
  const [, open, close] = info?.hours?.match(HOURS) ?? [];
  return !!close && Number(close) <= 18 && Number(close) > Number(open);
};
// 목록 줄에 붙일 짧은 한 줄: 운영 시간 · 휴무 · 입장료(첫 금액) 또는 대표 메뉴. 쓸 게 없으면 undefined
export const placeInfoLine = (info?: PlaceInfo) => {
  if (!info) return undefined;
  // 시각이 없으면 '상시 개방'·'24시간'만('공연별로 상이함' 같은 글은 뺌)
  const hours = info.hours?.match(HOURS)?.[0].replace(/\s/g, '') ?? info.hours?.match(/상시\s?개방|24시간/)?.[0];
  const rest = info.rest && info.rest.length <= 8 ? restLabel(info.rest) : undefined;
  const fee = info.fee?.match(/[\d,]+\s*원/)?.[0].replace(/\s/g, '') ?? (/무료/.test(info.fee ?? '') ? '무료' : undefined);
  const parts = [hours, rest, info.menu ? `대표 메뉴 ${info.menu.split(/[,/]/)[0].trim()}` : fee && (fee === '무료' ? '입장 무료' : `입장료 ${fee}~`)].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
};
// 글에 그 장소 이름이 없으면 다른 곳 이야기일 때가 많아 뺌('송지호'에 스튜 가게 글). 이름은 '카페' 같은 말을 뺀 첫 낱말로, 글 앞부분에서만 봄(끝에 여행 코스로 스치는 글도 빠지게).
// 먹는 곳이 아닌데 '맛집' 글이면 근처 가게 이야기라 뺌('해운대'에 시장 맛집 글)
const squash = (text: string) => text.replace(/\s/g, '').toLowerCase();
const nameKey = (name: string) => squash(name.split(/\s+/).find((word) => !/^(카페|커피|베이커리|식당)$/.test(word)) ?? name);
export const cleanReview = (review?: string, category = '', name = '') => (review && squash(review.slice(0, 60)).includes(nameKey(name)) && !NOT_REVIEW.test(review) && (!/맛집/.test(review) || /음식|식당|카페|디저트|베이커리/.test(category)) && (review.match(/#/g)?.length ?? 0) < 2 ? review : undefined);

// 지금 비가 오면 실내를 먼저(같은 쪽끼리는 리뷰 순위 그대로)
export const rainFirstOrder = <T extends NaverPlace>(places: T[], raining: boolean) => (
  raining ? [...places].sort((a, b) => Number(isOutsidePlace(a)) - Number(isOutsidePlace(b))) : places
);

export type HotPlaceSlot = { date: string; endTime: string; time: string };

const FOOD = /음식|식당|한식|양식|중식|일식|요리|고기|구이|분식|레스토랑|뷔페|주점|술집|국밥|횟집|초밥|국수|냉면|생선회|장어|피자|김밥|닭갈비|밀면|백반|가정식/;
// 업종 마지막 칸만 봄('여행,명소>아쿠아리움'의 '명소'에 걸리지 않게)
const OUTSIDE = /공원|해수욕장|해변|등산|테마파크|놀이공원|유원지|수목원|둘레길|해안|전망대|명소|마을|거리|관광지|광장|등대|대교|폭포|계곡|섬/;
export const isFoodPlace = (place: NaverPlace) => FOOD.test(place.category ?? '');
export const isOutsidePlace = (place: NaverPlace) => !isFoodPlace(place) && OUTSIDE.test(place.category?.split('>').pop() ?? '');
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
export const FESTIVAL_THEMES = ['이번 주말', '비 와도 OK', '봄꽃', '여름 물놀이', '가을 단풍', '겨울 눈·얼음', '연말·크리스마스', '빛축제', '먹거리', '전통·역사'] as const;
const SEASON_THEMES = ['봄꽃', '여름 물놀이', '가을 단풍', '겨울 눈·얼음'];
// 계절·축제 테마: 제목 낱말. 해당 행사가 없는 철에는 칩이 안 보임
const TITLE_THEMES: Record<string, RegExp> = {
  '봄꽃': /봄꽃|벚꽃|매화|유채|진달래|철쭉|튤립|산수유|목련/,
  '여름 물놀이': /물놀이|해수욕|워터|머드|비치|해변|피서|수국|연꽃|여름/,
  '가을 단풍': /단풍|억새|국화|코스모스|핑크뮬리|은행나무|가을/,
  // '겨울'만으로는 안 묶음('겨울밤 음악회', '겨울빛 트리축제'가 눈·얼음으로 보였음)
  '겨울 눈·얼음': /눈꽃|눈축제|눈사람|얼음|빙어|송어|썰매|스케이트|이글루/,
  '먹거리': /먹거리|음식|미식|푸드|맛축제|김장|김치|한우|대게|전어|굴축제|과메기|막걸리|와인|맥주|커피|빵/,
  '전통·역사': /전통|민속|한복|고궁|궁궐|경복궁|창덕궁|덕수궁|창경궁|경희궁|문화재(?!단)|국가유산|역사|탈춤|농악|연등|향교|서원/,
};
export function inFestivalTheme(theme: string, item: FestivalLike, today: string) {
  if (theme === '이번 주말') {
    const dow = new Date(`${today}T00:00:00`).getDay();
    const sat = dow === 0 ? today : addDays(today, 6 - dow);
    const sun = dow === 0 ? today : addDays(sat, 1);
    return item.start <= sun && item.end >= sat;
  }
  if (theme === '비 와도 OK') return item.kind === '공연' || item.kind === '전시';
  if (theme === '연말·크리스마스') return /크리스마스|성탄|연말|송년|카운트다운|새해|해넘이|해맞이|산타|캐롤/i.test(item.title);
  // 공연·전시는 빼고('빛의 화가' 전시, '피아노 트리오' 공연 등), 트리오는 트리가 아님
  if (theme === '빛축제') return item.kind !== '공연' && item.kind !== '전시' && /빛|루미나|일루미|트리(?!오)|야경|불꽃/.test(item.title);
  // 계절 테마에서는 공연을 뺌('가을 음악회'는 단풍 나들이가 아님)
  if (TITLE_THEMES[theme]) return !(SEASON_THEMES.includes(theme) && item.kind === '공연') && TITLE_THEMES[theme].test(item.title);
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

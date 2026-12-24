import type { CalendarEvent } from '../../types/calendar';
import { haversineKm } from '../../utils/geo';
import { addDays } from '../../components/calendar/calendarUtils';
import type { NaverPlace } from '../places/naverPlaces';

// 홈 '추천 가이드': 서버가 모아 둔 관광공사 장소(사진이 있고 시·군·구 방문 순위 100위 안, /dust/places/guide/)에서 그날 보여 줄 테마와 장소를 고릅니다.
export type GuidePlace = { address: string; id: string; image: string; indoor: boolean; kind: string; lat: number; lng: number; rank: number | null; theme: string; title: string; visits: number };
export type HotPlace = NaverPlace & { distanceKm: number; id: string; image: string; indoor: boolean; info?: PlaceInfo };
export type HotTheme = { kind: string; places: HotPlace[] };
const MAX_THEMES = 4;
const PER_THEME = 3;
const DAILY_POOL = 12;
const CAFE = '카페';
const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000) || 0;
// 앞순위 DAILY_POOL곳 안에서 날마다 다른 3곳(순위대로)을 앞에 두고, 나머지는 순위대로 뒤에
const dailyPlaces = <T,>(places: T[], day: string) => {
  const pool = places.slice(0, DAILY_POOL);
  if (pool.length <= PER_THEME) return places;
  const today = Array.from({ length: PER_THEME }, (_, index) => (dayNumber(day) * PER_THEME + index) % pool.length).sort((a, b) => a - b).map((index) => pool[index]);
  return [...today, ...places.filter((place) => !today.includes(place))];
};
// home: 내 위치 지역이면 가까운 곳 먼저, 검색한 지역이면 방문 순위 먼저(카페는 순위가 없어 함께 간 횟수).
// outdoor가 아니면 실내만. 실내가 없는 지역은 비가 안 올 때(밤·미세먼지)만 바깥도 보여 줌.
// 테마는 3곳 넘는 것부터 최대 4개: 방문 순위가 높은 테마 둘, 날마다 바뀌는 하나, 카페. 모자라면 2곳짜리까지. 1곳짜리는 안 보여 줌
export function guideThemes(all: GuidePlace[], { center, day, home, outdoor, raining }: { center: { lat: number; lng: number }; day: string; home: boolean; outdoor: boolean; raining: boolean }): HotTheme[] {
  const pick = (list: GuidePlace[]): HotTheme[] => {
    const byTheme = new Map<string, GuidePlace[]>();
    for (const place of [...list].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || b.visits - a.visits)) byTheme.set(place.theme, [...(byTheme.get(place.theme) ?? []), place]);
    const topRank = (places: GuidePlace[]) => places.slice(0, PER_THEME).reduce((sum, place) => sum + (place.rank ?? 0), 0);
    const themes = [...byTheme].filter(([, places]) => places.length > 1).sort(([, a], [, b]) => Number(b.length >= PER_THEME) - Number(a.length >= PER_THEME) || topRank(a) - topRank(b));
    const sights = themes.filter(([kind]) => kind !== CAFE);
    const cafe = themes.filter(([kind]) => kind === CAFE);
    const slots = MAX_THEMES - cafe.length;
    const full = sights.filter(([, places]) => places.length >= PER_THEME);
    const rest = full.slice(slots - 1);
    const chosen = rest.length > 1 ? [...full.slice(0, slots - 1), rest[dayNumber(day) % rest.length]] : sights.slice(0, slots);
    return [...chosen, ...cafe].map(([kind, places]) => {
      const withKm = places.map((place): HotPlace => ({
        address: place.address, category: place.kind, distanceKm: haversineKm(center.lat, center.lng, place.lat, place.lng), id: place.id, image: place.image, indoor: place.indoor, label: place.title, lat: place.lat, lng: place.lng,
      }));
      return { kind, places: dailyPlaces(home ? withKm.sort((a, b) => a.distanceKm - b.distanceKm) : withKm, day) };
    });
  };
  if (outdoor) return pick(all);
  const indoor = pick(all.filter((place) => place.indoor));
  return indoor.length > 0 || raining ? indoor : pick(all);
}

// 옆으로 넘겨 보는 순서: 테마마다 한 곳씩 돌아가며 끝까지(한 칸에 한 곳). 장소가 적어 늘 같은 3곳인 테마도 첫 장소가 날마다 바뀜
// 오늘 문을 닫은 곳은 빼고 같은 테마의 다음 장소로 채움
export const bannerThemes = (themes: HotTheme[], day: string, isClosed: (place: HotPlace) => boolean = () => false): HotTheme[] => {
  const open = themes.map(({ places }) => {
    const today = places.slice(0, PER_THEME);
    const first = dayNumber(day) % today.length;
    return [...today.slice(first), ...today.slice(0, first), ...places.slice(PER_THEME)].filter((place) => !isClosed(place));
  });
  return Array.from({ length: Math.max(0, ...open.map((places) => places.length)) }, (_, round) => themes.flatMap((theme, index) => (open[index][round] ? [{ ...theme, places: [open[index][round]] }] : []))).flat();
};

// '네이버에서 더 보기': 네이버 지도 검색 화면만 엶(네이버 자료를 받거나 저장하지 않음). 두 낱말짜리 테마는 검색이 잘 되는 말 하나로
const NAVER_WORDS: Record<string, string> = { '거리·마을': '가볼만한 거리', '바닷가': '해수욕장', '숲·공원': '공원', '자연 명소': '명소', '전망 명소': '전망대', '전시·박물관': '박물관', '전통·역사': '문화유적', '항구·시장': '시장', '호수·계곡': '계곡' };
// 시·군이 있으면 거기까지('강원 고성군'), 광역시·특별시는 시 전체. 카페만 동 이름까지('부산 대신동 카페')
export function naverMoreUrl(kind: string, region?: { city?: string; name?: string; region?: string }) {
  const area = (region?.name ?? region?.region ?? '').split(' ')[0];
  const query = [region?.city, (kind === CAFE || /[시군구]$/.test(area)) && area, NAVER_WORDS[kind] ?? kind].filter(Boolean).join(' ');
  return `https://map.naver.com/p/search/${encodeURIComponent(query)}`;
}

// 관광공사 이용 정보(서버 /dust/places/guide/info/)
export type PlaceInfo = { fee?: string; hours?: string; menu?: string; overview?: string; rest?: string; tel?: string };
// 관광공사 글의 '- 대인 32,000원- 소인 …' 같은 줄머리 기호를 ' · '로
export const tidyInfo = (value?: string) => value?.replace(/\]\s*-\s*/g, '] ').replace(/\s*-\s+/g, ' · ').replace(/^ · /, '').replace(/※/g, ' ※').trim() || undefined;
const HOURS = /(\d{1,2}):\d{2}\s*~\s*(\d{1,2}):\d{2}/;
// '매주 수요일'만 있으면 쉬는 날인지 여는 날인지 몰라서 '휴무'를 붙임
const restLabel = (rest: string) => (/없음/.test(rest) ? '연중무휴' : /상이|다름/.test(rest) ? '쉬는 날 다름' : /휴|쉼/.test(rest) ? rest : `${rest} 휴무`);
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
export type HotPlaceSlot = { date: string; endTime: string; time: string };

// 여는 시각~닫는 시각(분). 시간대가 여럿(여름·겨울, 요일별)이면 그중 가장 늦게 닫는 시각까지 연 것으로 봄. 자정을 넘기면 다음 날 시각에 24시간을 더함
const openSpan = (info?: PlaceInfo) => {
  const spans = [...(info?.hours ?? '').matchAll(/(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})/g)].map(([, h1, m1, h2, m2]) => {
    const open = Number(h1) * 60 + Number(m1);
    const close = Number(h2) * 60 + Number(m2);
    return { close: close <= open ? close + 1440 : close, open };
  });
  return spans.length > 0 && !/24시간|상시\s?개방/.test(info?.hours ?? '') ? { close: Math.max(...spans.map((span) => span.close)), open: spans[0].open } : undefined;
};
// 매주 쉬는 요일만 앎('첫째 주 월요일'·'격주'·'월~금' 같은 글은 쉬는 날로 단정하지 않음)
const restsOn = (rest: string | undefined, day: string) => !!rest && !/없음|무휴|째|번|격주|마지막|~/.test(rest)
  && rest.split(/[(※]/)[0].includes(`${'일월화수목금토'[new Date(`${day}T00:00:00Z`).getUTCDay()]}요일`);
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
// 장소 줄에 붙일 한마디: 갈 시각(time)에 열려 있으면 '20:00까지', 아직이면 '15:00부터'. 시각을 모르면 placeInfoLine의 첫 가지
export const placeOpenText = (info: PlaceInfo | undefined, time: string) => {
  const span = openSpan(info);
  const close = info?.hours?.match(HOURS)?.[0].split('~')[1].trim();
  if (!span || !close) return placeInfoLine(info)?.split(' · ')[0];
  return span.open > toMinutes(time) ? `${toTime(span.open)}부터` : `${close}까지`;
};
// time('18:00')부터는 오늘 갈 수 없는 곳인지. until이 있으면 그때까지 안 여는 곳도. 운영 시간을 모르면 false
export const isClosedToday = (info: PlaceInfo | undefined, day: string, time: string, until?: string) => {
  const span = openSpan(info);
  return restsOn(info?.rest, day) || (!!span && (toMinutes(time) >= span.close || (!!until && span.open >= toMinutes(until))));
};
// 추천 장소로 만드는 일정: 보통 새 일정과 같은 시각부터 1시간. 그때 문을 안 열었으면 여는 시각으로, 오늘 끝났으면 다음 여는 날로
export function openSlot(info: PlaceInfo | undefined, { date, time }: { date: string; time: string }): HotPlaceSlot {
  const span = openSpan(info);
  let day = date;
  let start = Math.max(toMinutes(time), span?.open ?? 0);
  if (isClosedToday(info, date, time)) {
    // 일주일 안에는 여는 요일이 있음
    for (let i = 0; i < 7 && (day === date || restsOn(info?.rest, day)); i += 1) day = addDays(day, 1);
    start = span?.open ?? 540;
  }
  return { date: day, endTime: toTime(Math.min(start + 60, span?.close ?? 1439, 1439)), time: toTime(start) };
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

// day: 상세에서 고른 날(날짜별 날씨). 없으면 첫 열리는 날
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

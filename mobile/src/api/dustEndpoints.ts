import { API_URL, APP_TEST_TOKEN } from '../config/runtime';
import type { GuidePlace, PlaceInfo } from '../features/dashboard/hotPlaces';
import type { ListPlace, PlaceGroup } from '../features/places/guideList';
import type { MapForecast } from '../features/regionMap/mapForecast';
import type { CalendarEvent } from '../types/calendar';
import type { OutfitRecommendation, OutfitSensitivity } from '../types/outfit';
import type { RegionState } from '../types/region';

type QueryValue = string | number | boolean | null | undefined;

const baseUrl = API_URL.replace(/\/$/, '');
const FETCH_TIMEOUT_MS = 15000;
// AI 일정 등록은 Gemini가 10초 넘게 걸릴 때가 있어 따로 넉넉히 둡니다(서버 쪽 상한은 약 19초).
const MEMO_FETCH_TIMEOUT_MS = 25000;

export class ApiHttpError extends Error {
  readonly status: number;

  constructor(path: string, status: number) {
    super(`${path} API ${status}`);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

function buildUrl(path: string, params?: Record<string, QueryValue>) {
  const query = new URLSearchParams();
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value !== null && value !== undefined) query.set(key, String(value));
  });
  const suffix = query.toString();
  return `${baseUrl}${path}${suffix ? `?${suffix}` : ''}`;
}

function withTestTokenHeaders(init?: RequestInit): RequestInit {
  if (!APP_TEST_TOKEN) return init ?? {};
  const headers = new Headers(init?.headers);
  headers.set('X-App-Test-Token', APP_TEST_TOKEN);
  return { ...init, headers };
}

async function fetchJson<T>(path: string, params?: Record<string, QueryValue>, init?: RequestInit, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const abortFromParent = () => controller.abort();
  init?.signal?.addEventListener('abort', abortFromParent);
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(buildUrl(path, params), {
      ...withTestTokenHeaders(init),
      signal: controller.signal,
    });
    if (!response.ok) throw new ApiHttpError(path, response.status);
    // 본문을 다 받을 때까지 기다려야 시간 제한이 본문에도 걸린다(헤더만 오고 멈추는 응답).
    return await response.json();
  } finally {
    clearTimeout(timeout);
    init?.signal?.removeEventListener('abort', abortFromParent);
  }
}

async function fetchOptionalJson<T>(path: string, params?: Record<string, QueryValue>): Promise<T | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(buildUrl(path, params), {
      ...withTestTokenHeaders(),
      signal: controller.signal,
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new ApiHttpError(path, response.status);
    // 본문을 다 받을 때까지 기다려야 시간 제한이 본문에도 걸린다(헤더만 오고 멈추는 응답).
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export type WeatherNewsItem = { description: string; imageUrl?: string; link: string; publishedAt: string; source: string; title: string };

// 날씨·미세먼지 뉴스(서버가 네이버 뉴스 검색을 15분마다 모아 둔 목록).
// city(시·도)를 주면 서버가 그 지역 기사를 먼저 고른다.
export function getWeatherNews(city?: string) {
  return fetchJson<{ items?: WeatherNewsItem[] }>('/dust/news/weather/', city ? { city } : undefined);
}

export function getCurrentDust(region: RegionState) {
  return fetchJson<{ item?: unknown; notice?: string }>('/dust/current/', {
    city: region.city,
    region: region.region,
  });
}

export function getOptionalCurrentDust(region: RegionState) {
  return fetchOptionalJson<{ item?: unknown; notice?: string }>('/dust/current/', {
    city: region.city,
    region: region.region,
  });
}

export function getPrediction(region: RegionState) {
  return fetchJson<unknown>('/dust/predict/', {
    city: region.city,
    region: region.region,
  });
}

export function getPastDust(params: { region: RegionState; startDate: string; endDate: string }) {
  return fetchJson<{ items?: unknown[] }>('/dust/past/', {
    city: params.region.city,
    region: params.region.region,
    startDate: params.startDate,
    endDate: params.endDate,
  });
}

export function getHourlyDust(params: { region: RegionState; date: string }) {
  return fetchOptionalJson<{ items?: unknown[]; forecastItems?: unknown[] }>('/dust/hourly/', {
    city: params.region.city,
    region: params.region.region,
    date: params.date,
  });
}

export function getHolidays(year: number) {
  return fetchJson<{ items?: unknown }>('/dust/calendar/holidays/', { year });
}

export function getKoreaStations() {
  return fetchJson<{ items?: unknown[] }>('/dust/korea-stations/');
}

// 전국 지도의 앞으로 시간별 예보. 서버에 없거나 실패하면 null(지도는 현재 값만)
export function getMapForecast() {
  return fetchOptionalJson<MapForecast>('/dust/weather/map-forecast/');
}

export function searchNaverPlaces(params: { query: string; size?: number }) {
  return fetchOptionalJson<{ items?: unknown[] }>('/dust/places/naver-search/', {
    query: params.query,
    size: params.size,
  });
}

// 홈 추천 가이드: 그 위치 20km 안의 갈 만한 곳(관광공사 사진 + 방문 순위). 측정소 위치를 보냄
export function getGuidePlaces(lat: number, lng: number) {
  return fetchOptionalJson<{ places?: GuidePlace[] }>('/dust/places/guide/', { lat, lng });
}

// 일정 추천의 관광지·맛집: 시·도 하나의 목록. 옛 서버(404)는 null
export function getGuidePlaceList(city: string, group: PlaceGroup) {
  return fetchOptionalJson<{ places?: ListPlace[] }>('/dust/places/guide/list/', { city, group });
}

// 추천 장소의 소개·운영 시간(관광공사)
export function getGuidePlaceInfo(id: string) {
  return fetchOptionalJson<{ info?: PlaceInfo }>('/dust/places/guide/info/', { id });
}

// 장소 사진(네이버 이미지 검색 첫 썸네일). 없으면 url이 빈 문자열.
export function getPlaceImage(query: string, name: string) {
  // 사진 주소와 블로그 리뷰 한 줄, 관광공사에 있는 곳이면 소개·이용 정보(info). 서버가 하루 동안 기억
  return fetchOptionalJson<{ info?: { fee?: string; hours?: string; menu?: string; overview?: string; rest?: string; tel?: string }; review?: string; reviewLink?: string; url?: string }>('/dust/places/naver-image/', { name, query });
}

// kind: 축제·공연·전시(옛 서버는 없음). place: 공연장·전시장 이름(관광공사 행사는 빈 값)
export type FestivalItem = { address: string; end: string; id: string; image: string; kind?: string; lat: number | null; lng: number | null; place?: string; start: string; summary?: string; tel: string; title: string };
// 추천 탭 '다가오는 행사'(관광공사 축제·공연·행사, 시·도별, 서버가 6시간 기억). 실패하면 null.
export type FestivalDetailInfo = { address: string; booking: string; homepage: string; overview: string; place: string; price: string; tel: string; time: string };
// 행사 상세(소개·시간·요금·전화·홈페이지·예매, 서버가 하루 기억). 모르면 detail이 null.
export function getFestivalDetail(id: string) {
  return fetchOptionalJson<{ detail?: FestivalDetailInfo | null }>('/dust/festivals/detail/', { id });
}
export function getFestivals(city: string) {
  // spots: 겨울(11~2월)에만 전국 스키장·눈썰매장(날짜 없는 장소라 start·end가 빈 글자)
  // unavailable: 바깥 API 실패로 비었음("행사 없음"과 구별)
  return fetchOptionalJson<{ items?: FestivalItem[]; spots?: FestivalItem[]; unavailable?: boolean }>('/dust/festivals/', { city });
}

export type MemoEventPlace = { address?: string; label: string; lat: number; lng: number; source: string };
export type MemoEvent = {
  activity_type: CalendarEvent['activityType'];
  date: string;
  end_date: string;
  end_time: string;
  place: MemoEventPlace | null;
  place_text: string;
  time: string;
  title: string;
};

export function postMemoEvents(params: { deviceId: string; text: string }) {
  return fetchJson<{ events?: MemoEvent[] }>('/dust/calendar/memo-events/', undefined, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': params.deviceId },
    body: JSON.stringify({ text: params.text }),
  }, MEMO_FETCH_TIMEOUT_MS);
}

export function getHourlyWeather(params: { lat: number; lng: number; date: string; forecastHours?: number; storedOnly?: boolean }) {
  return fetchOptionalJson<{ items?: unknown[]; forecastItems?: unknown[] }>('/dust/weather/hourly/', {
    lat: params.lat,
    lng: params.lng,
    date: params.date,
    forecast_hours: params.forecastHours,
    stored_only: params.storedOnly ? 1 : undefined,
  });
}

export function getMidTermWeather(params: { lat: number; lng: number; startDate: string; endDate: string }) {
  return fetchOptionalJson<{ items?: unknown[]; region?: unknown }>('/dust/weather/mid-term/', {
    lat: params.lat,
    lng: params.lng,
    startDate: params.startDate,
    endDate: params.endDate,
  });
}

export function registerNotificationDevice(params: {
  calendarEvents?: { date: string; endTime?: string; time?: string }[];
  city: string;
  dustSpikeAlerts?: boolean;
  enabled: boolean;
  expoPushToken: string;
  region: string;
  weatherMorningAlerts: boolean;
  weatherWarningAlerts?: boolean;
}) {
  return fetchJson<{ ok?: boolean; deviceId?: number }>('/dust/notifications/register/', undefined, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      calendarEvents: params.calendarEvents ?? [],
      city: params.city,
      dustSpikeAlerts: params.dustSpikeAlerts ?? false,
      enabled: params.enabled,
      expoPushToken: params.expoPushToken,
      region: params.region,
      weatherMorningAlerts: params.weatherMorningAlerts,
      weatherWarningAlerts: params.weatherWarningAlerts ?? false,
    }),
  });
}

function outfitSchedulePayload(event: CalendarEvent) {
  return {
    schedule_id: event.id,
    title: event.title,
    start: `${event.date}T${event.time || '00:00'}:00+09:00`,
    end: event.endTime ? `${event.endDate ?? event.date}T${event.endTime}:00+09:00` : undefined,
    activity_type: event.activityType,
    lat: event.locationLat,
    lng: event.locationLng,
    city: event.locationCity,
    region: event.locationRegion,
  };
}

export function postOutfitRecommendation(params: {
  event: CalendarEvent;
  sensitivity: OutfitSensitivity;
  comfortOffset?: number;
  signal?: AbortSignal;
}) {
  return fetchJson<OutfitRecommendation>('/outfit/recommend/', undefined, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      ...outfitSchedulePayload(params.event),
      sensitivity: params.sensitivity,
      comfort_offset: params.comfortOffset ?? 0,
    }),
  });
}

export function postDailyOutfitRecommendation(params: {
  events: CalendarEvent[];
  sensitivity: OutfitSensitivity;
  comfortOffset?: number;
  signal?: AbortSignal;
}) {
  return fetchJson<OutfitRecommendation>('/outfit/daily/', undefined, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      schedules: params.events.map(outfitSchedulePayload),
      sensitivity: params.sensitivity,
      comfort_offset: params.comfortOffset ?? 0,
    }),
  });
}

import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { parseBond, type ToduBond } from '../features/todu/toduBond';
import { parseWalkLog, type WalkLog } from '../features/walk/walkLog';
import type { StarredPlace } from '../features/places/guideList';
import { parseNewsCache, type NewsCache } from '../features/news/newsCache';

import { toIsoDate } from '../utils/date';
import { isStoredCalendarEvent, parseStoredCalendarEvents } from '../components/calendar/calendarStorage';
import {
  CALENDAR_EVENTS_STORAGE_KEY,
  CALENDAR_TIP_SEEN_STORAGE_KEY,
  CALENDAR_NOTIFICATION_IDS_STORAGE_KEY,
  DEFAULT_OUTFIT_SETTINGS,
  DAY_FRAME_STORAGE_KEY,
  DEVICE_ID_STORAGE_KEY,
  MEMO_HISTORY_STORAGE_KEY,
  HOME_TODAY_OPEN_STORAGE_KEY,
  TODU_BOND_STORAGE_KEY,
  TODU_MEMORY_STORAGE_KEY,
  NEWS_CACHE_STORAGE_KEY,
  TODU_PREFS_STORAGE_KEY,
  WALK_LOG_STORAGE_KEY,
  FESTIVAL_STARS_STORAGE_KEY,
  PLACE_STARS_STORAGE_KEY,
  CALENDAR_DEFAULT_LEAD_STORAGE_KEY,
  CALENDAR_RECENT_LEADS_STORAGE_KEY,
  FAVORITE_REGIONS_STORAGE_KEY,
  HOLIDAYS_STORAGE_KEY,
  GPS_REGION_STORAGE_KEY,
  MAP_RECENT_SEARCHES_STORAGE_KEY,
  NOTIFICATION_SETTINGS_STORAGE_KEY,
  NOTIFICATION_TOKEN_STORAGE_KEY,
  OUTFIT_FEEDBACK_STORAGE_KEY,
  OUTFIT_SETTINGS_STORAGE_KEY,
  SELECTED_REGION_STORAGE_KEY,
  TUTORIAL_SEEN_STORAGE_KEY,
  WIDGET_LOOKS_STORAGE_KEY,
  WIDGET_MONTH_STORAGE_KEY,
  WIDGET_SNAPSHOT_STORAGE_KEY,
} from '../constants/dust';
import type { FestivalItem } from '../api/dustEndpoints';
import type { CalendarEvent } from '../types/calendar';
import type { StationDustItem } from '../types/dust';
import type { OutfitSettings } from '../types/outfit';
import type { RegionState } from '../types/region';
import type { NotificationSettings } from '../types/settings';
import { type DayFrameTimes, parseDayFrame, parseStoredFavoriteRegions, parseStoredMapRecentSearches, parseStoredNotificationSettings, parseStoredRegion } from './parseStoredValues';

export type StoredAppState = {
  calendarEvents: CalendarEvent[];
  // 일정 파일이 있는데 못 읽음(그래서 calendarEvents가 비어 보임). 이 목록으로 알림을 정리하거나 저장하면 안 된다.
  calendarEventsUnreadable: boolean;
  favoriteRegions: RegionState[];
  gpsRegion: RegionState | null;
  mapRecentSearches: StationDustItem[];
  notificationSettings: NotificationSettings;
  notificationToken: string | null;
  outfitSettings: OutfitSettings;
  selectedRegion: RegionState | null;
  tutorialSeen: boolean;
  calendarTipSeen: boolean;
};

// 보안 저장소(SecureStore)는 토큰 같은 작은 비밀값용입니다(값 하나 2KB 제한).
// 일정·최근 검색·설정처럼 크거나 비밀이 아닌 값은 앱 전용 폴더의 파일에 저장합니다.
const SECURE_KEYS = new Set<string>([NOTIFICATION_TOKEN_STORAGE_KEY]);
const STORAGE_DIR = `${FileSystem.documentDirectory ?? ''}app-storage`;

function storageFilePath(key: string) {
  return `${STORAGE_DIR}/${key.replace(/[^a-zA-Z0-9_.-]/g, '_')}.json`;
}

async function ensureStorageDir() {
  const info = await FileSystem.getInfoAsync(STORAGE_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(STORAGE_DIR, { intermediates: true });
}

// 임시 파일에 다 쓴 뒤 바꿔 끼워서, 쓰는 도중 앱이 꺼져도 반쯤 쓴 파일이 남지 않게 합니다.
async function writeFileAtomic(path: string, value: string) {
  await ensureStorageDir();
  const temporaryPath = `${path}.tmp`;
  await FileSystem.writeAsStringAsync(temporaryPath, value);
  await FileSystem.deleteAsync(path, { idempotent: true });
  await FileSystem.moveAsync({ from: temporaryPath, to: path });
}

// 같은 키를 빠르게 여러 번 저장해도 마지막 값이 남도록 키마다 순서대로 씁니다.
const writeQueues = new Map<string, Promise<boolean>>();

// failed: 파일이 있는데 못 읽음. '없음'과 '못 읽음'을 구분해서, 못 읽은 값을 빈 값으로 덮어쓰지 않게 합니다.
// 실패는 읽은 쪽(앱·위젯·백그라운드)만 알게 돌려준다. 앱 전체 표시로 두면 위젯이 못 읽은 뒤 앱이 지운 일정이 되살아났다.
async function readStored(key: string): Promise<{ failed: boolean; value: string | null }> {
  if (SECURE_KEYS.has(key) || !FileSystem.documentDirectory) return { failed: false, value: await SecureStore.getItemAsync(key).catch(() => null) };
  const path = storageFilePath(key);
  // 이 앱에서 같은 키를 쓰는 중이면 끝난 뒤에 읽는다.
  await writeQueues.get(key);
  // 바꿔 끼우는 도중(옛 파일 삭제 → 임시 파일 이동)이면 임시 파일이 최신 값이다. 원래 파일 → 임시 파일 사이에 이동이 끝나면
  // 둘 다 안 보이므로 원래 파일을 한 번 더 보고, 읽다가 실패하면 잠깐 뒤 다시 본다
  // (앱이 일정을 다시 저장하는 순간 위젯 미리보기가 읽으면 일정이 비어 보였다).
  let failure: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 40));
    failure = null;
    for (const file of [path, `${path}.tmp`, path]) {
      try {
        if ((await FileSystem.getInfoAsync(file)).exists) return { failed: false, value: await FileSystem.readAsStringAsync(file) };
      } catch (caught) {
        failure = caught;
      }
    }
    if (!failure) break;
  }
  if (failure) {
    console.warn(`저장된 값을 읽지 못했습니다: ${key}`, failure);
    return { failed: true, value: null };
  }
  // 예전 버전은 모든 값을 SecureStore에 저장했습니다. 처음 한 번 파일로 옮기고, 옮긴 뒤에만 지웁니다.
  const legacy = await SecureStore.getItemAsync(key).catch(() => null);
  if (legacy !== null) {
    try {
      await writeFileAtomic(path, legacy);
      await SecureStore.deleteItemAsync(key).catch(() => {});
    } catch (caught) {
      console.warn(`예전 저장값을 파일로 옮기지 못했습니다: ${key}`, caught);
    }
  }
  return { failed: false, value: legacy };
}

async function safeGet(key: string) {
  return (await readStored(key)).value;
}

// 저장했으면 true. 실패(저장 공간 부족 등)는 false로 돌려준다. 일정처럼 잃으면 안 되는 값은 부른 쪽이 보고 알린다.
function saveString(key: string, value: string): Promise<boolean> {
  const failed = (caught: unknown) => { console.warn(`저장하지 못했습니다: ${key}`, caught); return false; };
  if (SECURE_KEYS.has(key) || !FileSystem.documentDirectory) {
    return SecureStore.setItemAsync(key, value).then(() => true, failed);
  }
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const next = previous
    .then(() => writeFileAtomic(storageFilePath(key), value))
    .then(() => true, failed);
  writeQueues.set(key, next);
  return next;
}

let deviceIdPromise: Promise<string> | null = null;

// 메모로 일정 추가의 하루 사용 횟수를 기기별로 세는 데만 쓰는 임의 값입니다(서버에는 해시로만 남습니다).
export function loadDeviceId() {
  deviceIdPromise ??= safeGet(DEVICE_ID_STORAGE_KEY).then(async (stored) => {
    if (stored && /^[0-9a-f]{32}$/.test(stored)) return stored;
    const id = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    await saveString(DEVICE_ID_STORAGE_KEY, id);
    return id;
  });
  return deviceIdPromise;
}

// AI 일정 등록에 전에 적은 메모들(최근 것부터). 이 휴대폰에만 저장합니다.
export async function loadMemoHistory(): Promise<string[]> {
  try {
    const parsed = JSON.parse((await safeGet(MEMO_HISTORY_STORAGE_KEY)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string' && !!item.trim()) : [];
  } catch {
    return [];
  }
}

export function saveMemoHistory(history: string[]) {
  return saveString(MEMO_HISTORY_STORAGE_KEY, JSON.stringify(history));
}

// 옷차림 피드백(추웠어요/딱 좋았어요/더웠어요). 이 휴대폰에만 저장합니다.
export async function loadOutfitFeedback(): Promise<unknown> {
  try {
    return JSON.parse((await safeGet(OUTFIT_FEEDBACK_STORAGE_KEY)) ?? '[]');
  } catch {
    return [];
  }
}

export function saveOutfitFeedback(entries: unknown) {
  return saveJson(OUTFIT_FEEDBACK_STORAGE_KEY, entries);
}

// 홈 배너 위 '오늘 일정' 띠를 열어 두었는지. 처음엔 닫힘.
export async function loadHomeTodayOpen() {
  return (await safeGet(HOME_TODAY_OPEN_STORAGE_KEY)) === '1';
}

export function saveHomeTodayOpen(open: boolean) {
  return saveString(HOME_TODAY_OPEN_STORAGE_KEY, open ? '1' : '0');
}

export async function loadDayFrame() {
  return parseDayFrame(await safeGet(DAY_FRAME_STORAGE_KEY));
}

export function saveDayFrame(frame: DayFrameTimes) {
  return saveString(DAY_FRAME_STORAGE_KEY, JSON.stringify(frame));
}

// 토두 설정: show=화면에 보이기, quiet=스스로 말 걸지 않기(눌렀을 땐 대답). 처음엔 보이고 말함.
export async function loadToduPrefs(): Promise<{ quiet: boolean; show: boolean }> {
  const raw = await safeGet(TODU_PREFS_STORAGE_KEY);
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    return { quiet: parsed.quiet === true, show: parsed.show !== false };
  } catch {
    return { quiet: false, show: true };
  }
}

export function saveToduPrefs(prefs: { quiet: boolean; show: boolean }) {
  return saveString(TODU_PREFS_STORAGE_KEY, JSON.stringify(prefs));
}

// 일정 추천 찜: 목록에서 받은 행사 자료 그대로(시·도를 바꾸거나 목록에서 빠져도 보이게). 깨진 값은 빈 목록
async function loadStars<T>(key: string): Promise<T[]> {
  try {
    const parsed: unknown = JSON.parse((await safeGet(key)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string') : [];
  } catch {
    return [];
  }
}

export const loadFestivalStars = () => loadStars<FestivalItem>(FESTIVAL_STARS_STORAGE_KEY);
export const loadPlaceStars = () => loadStars<StarredPlace>(PLACE_STARS_STORAGE_KEY);

export function savePlaceStars(items: StarredPlace[]) {
  return saveString(PLACE_STARS_STORAGE_KEY, JSON.stringify(items));
}

export function saveFestivalStars(items: FestivalItem[]) {
  return saveString(FESTIVAL_STARS_STORAGE_KEY, JSON.stringify(items));
}

// 걸음·칼로리 기록. failed면 파일은 있는데 못 읽은 것이라, 부른 쪽이 빈 값으로 덮어쓰지 않아야 한다.
export async function loadWalkLog(): Promise<{ failed: boolean; log: WalkLog }> {
  const { failed, value } = await readStored(WALK_LOG_STORAGE_KEY);
  return { failed, log: parseWalkLog(value) };
}

export function saveWalkLog(log: WalkLog) {
  return saveJson(WALK_LOG_STORAGE_KEY, log);
}

// 토두와 친한 정도(features/todu/toduBond)
export async function loadToduBond() {
  return parseBond(await safeGet(TODU_BOND_STORAGE_KEY));
}

export function saveToduBond(bond: ToduBond) {
  return saveString(TODU_BOND_STORAGE_KEY, JSON.stringify(bond));
}

// 토두가 오늘 이미 한 알림·경고(features/todu/toduBrief의 toduMemoryJson 모양)
export const loadToduMemory = () => safeGet(TODU_MEMORY_STORAGE_KEY);
export const saveToduMemory = (json: string) => saveString(TODU_MEMORY_STORAGE_KEY, json);

// 마지막으로 받은 날씨 뉴스(features/news/newsCache)
export const loadNewsCache = async () => parseNewsCache(await safeGet(NEWS_CACHE_STORAGE_KEY));
export const saveNewsCache = (cache: NewsCache) => saveString(NEWS_CACHE_STORAGE_KEY, JSON.stringify(cache));

// 새 일정 알림 기본값. 저장한 적 없으면 undefined(앱 기본값 1시간 전을 씀).
export async function loadCalendarDefaultLeadValue(): Promise<number | null | undefined> {
  const raw = await safeGet(CALENDAR_DEFAULT_LEAD_STORAGE_KEY);
  if (raw === null || raw === undefined) return undefined;
  if (raw === 'none') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && raw !== '' ? value : undefined;
}

export function saveCalendarDefaultLeadValue(value: number | null) {
  return saveString(CALENDAR_DEFAULT_LEAD_STORAGE_KEY, value === null ? 'none' : String(value));
}

// 알림에서 직접 설정한 시간(최근 3개).
export async function loadCalendarRecentLeads(): Promise<number[]> {
  return String((await safeGet(CALENDAR_RECENT_LEADS_STORAGE_KEY)) ?? '').split(',').filter(Boolean).map(Number).filter(Number.isFinite);
}

export function saveCalendarRecentLeads(leads: number[]) {
  return saveString(CALENDAR_RECENT_LEADS_STORAGE_KEY, leads.join(','));
}

// 공휴일 {날짜: 이름}. 서버가 안 될 때도 마지막으로 받은 값으로 달력을 칠합니다.
export async function loadHolidayCache(): Promise<unknown> {
  try {
    return JSON.parse((await safeGet(HOLIDAYS_STORAGE_KEY)) ?? '{}');
  } catch {
    return {};
  }
}

export function saveHolidayCache(holidays: Record<string, string>) {
  return saveString(HOLIDAYS_STORAGE_KEY, JSON.stringify(holidays));
}

// 달력 위젯 바탕: 자동(날씨 따라, 앱 화면 윗부분 색), 흰색·검은색, 날씨별 앱 테마 색(맑음·흐림·비·눈·밤) 고정.
export const WIDGET_MONTH_THEMES = ['weather', 'light', 'dark', 'clear', 'cloudy', 'rain', 'snow', 'night'] as const;
export type WidgetMonthTheme = (typeof WIDGET_MONTH_THEMES)[number];
// offsetDate: ‹ ›로 달을 넘긴 날. 날이 바뀌면 이번 달로 돌아온다(넘긴 달이 계속 남아 달력이 멈춘 것처럼 보였다).
export type WidgetMonthPrefs = { offset: number; offsetDate?: string; opacity: number; theme: WidgetMonthTheme };

// 달력 위젯 설정. 모양이 이상하면 기본값(이번 달·밝게·불투명).
export async function loadWidgetMonthPrefs(): Promise<WidgetMonthPrefs> {
  let raw: Partial<WidgetMonthPrefs> = {};
  try {
    raw = JSON.parse((await safeGet(WIDGET_MONTH_STORAGE_KEY)) ?? '{}') ?? {};
  } catch {
    // 기본값을 쓴다.
  }
  return {
    offset: Number.isInteger(raw.offset) && raw.offsetDate === toIsoDate(new Date()) ? Math.max(-24, Math.min(24, raw.offset as number)) : 0,
    offsetDate: typeof raw.offsetDate === 'string' ? raw.offsetDate : undefined,
    // 투명도는 0~100%, 5% 단위.
    opacity: validOpacity(raw.opacity),
    theme: validTheme(raw.theme, 'light'),
  };
}

const validOpacity = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100 && (value as number) % 5 === 0 ? value as number : 0);
const validTheme = (value: unknown, fallback: WidgetMonthTheme) => (WIDGET_MONTH_THEMES.includes(value as WidgetMonthTheme) ? value as WidgetMonthTheme : fallback);

// 작은 위젯(2×2·4×1·4×2·2×3)은 크기마다 색·투명도를 따로 저장한다. 기본은 자동(날씨 따라)·불투명.
export type WidgetLook = { opacity: number; theme: WidgetMonthTheme };
export const DEFAULT_WIDGET_LOOK: WidgetLook = { opacity: 0, theme: 'weather' };
export async function loadWidgetLooks(): Promise<Record<string, WidgetLook>> {
  let raw: Record<string, Partial<WidgetLook>> = {};
  try {
    raw = JSON.parse((await safeGet(WIDGET_LOOKS_STORAGE_KEY)) ?? '{}') ?? {};
  } catch {
    // 모두 기본값.
  }
  return Object.fromEntries(Object.entries(typeof raw === 'object' ? raw : {}).map(([name, look]) => [name, { opacity: validOpacity(look?.opacity), theme: validTheme(look?.theme, 'weather') }]));
}

export async function saveWidgetLook(name: string, look: WidgetLook) {
  return saveJson(WIDGET_LOOKS_STORAGE_KEY, { ...(await loadWidgetLooks()), [name]: look });
}

export function saveWidgetMonthPrefs(prefs: WidgetMonthPrefs) {
  return saveJson(WIDGET_MONTH_STORAGE_KEY, prefs);
}

export async function loadWidgetSnapshot(): Promise<unknown> {
  try {
    return JSON.parse((await safeGet(WIDGET_SNAPSHOT_STORAGE_KEY)) ?? 'null');
  } catch {
    return null;
  }
}

export function saveWidgetSnapshot(snapshot: unknown) {
  return saveJson(WIDGET_SNAPSHOT_STORAGE_KEY, snapshot);
}

function saveJson(key: string, value: unknown) {
  return saveString(key, JSON.stringify(value));
}

// One loader owns the storage keys and recovery rules for app startup.
export async function loadStoredAppState(): Promise<StoredAppState> {
  const [storedRegion, storedGpsRegion, storedFavorites, storedMapRecentSearches, storedNotificationSettings, storedCalendarEvents, notificationToken, storedOutfitSettings, storedTutorialSeen, storedCalendarTipSeen] = await Promise.all([
    safeGet(SELECTED_REGION_STORAGE_KEY),
    safeGet(GPS_REGION_STORAGE_KEY),
    safeGet(FAVORITE_REGIONS_STORAGE_KEY),
    safeGet(MAP_RECENT_SEARCHES_STORAGE_KEY),
    safeGet(NOTIFICATION_SETTINGS_STORAGE_KEY),
    readStored(CALENDAR_EVENTS_STORAGE_KEY),
    safeGet(NOTIFICATION_TOKEN_STORAGE_KEY),
    safeGet(OUTFIT_SETTINGS_STORAGE_KEY),
    safeGet(TUTORIAL_SEEN_STORAGE_KEY),
    safeGet(CALENDAR_TIP_SEEN_STORAGE_KEY),
  ]);

  let outfitSettings = DEFAULT_OUTFIT_SETTINGS;
  try {
    const parsed = JSON.parse(storedOutfitSettings ?? '{}') as Partial<OutfitSettings>;
    outfitSettings = {
      enabled: parsed.enabled !== false,
      figure: parsed.figure === 'female' ? 'female' : 'male',
      sensitiveMode: parsed.sensitiveMode === true,
      sensitivity: ['cold', 'normal', 'hot'].includes(parsed.sensitivity ?? '') ? parsed.sensitivity as OutfitSettings['sensitivity'] : 'normal',
      whoDustStandard: parsed.whoDustStandard === true,
    };
  } catch {
    outfitSettings = DEFAULT_OUTFIT_SETTINGS;
  }

  return {
    calendarEvents: parseStoredCalendarEvents(storedCalendarEvents.value),
    calendarEventsUnreadable: storedCalendarEvents.failed,
    favoriteRegions: parseStoredFavoriteRegions(storedFavorites),
    gpsRegion: parseStoredRegion(storedGpsRegion),
    mapRecentSearches: parseStoredMapRecentSearches(storedMapRecentSearches),
    notificationSettings: parseStoredNotificationSettings(storedNotificationSettings),
    notificationToken,
    outfitSettings,
    selectedRegion: parseStoredRegion(storedRegion),
    tutorialSeen: await loadTutorialSeen(storedTutorialSeen, storedRegion),
    // 캘린더 첫 방문 말풍선도 튜토리얼이 생기기 전부터 쓰던 사람에게는 띄우지 않는다.
    calendarTipSeen: storedCalendarTipSeen === 'true' || (storedTutorialSeen === null && storedRegion !== null),
  };
}

export function saveCalendarTipSeen() {
  return saveString(CALENDAR_TIP_SEEN_STORAGE_KEY, 'true');
}

// 'true'는 다 봄, 'pending'은 새로 설치했고 아직 다 보지 않음.
// 값이 없는데 저장된 지역이 있으면 튜토리얼이 생기기 전부터 쓰던 사람이라 본 것으로 친다.
// 새로 설치한 사람은 첫 실행에서 바로 'pending'을 남겨서, 튜토리얼 중간에 앱을 꺼도(지역은 이미 저장됨) 다음에 다시 뜨게 한다.
async function loadTutorialSeen(stored: string | null, storedRegion: string | null) {
  if (stored === 'true') return true;
  if (stored === 'pending') return false;
  if (storedRegion !== null) return true;
  await saveString(TUTORIAL_SEEN_STORAGE_KEY, 'pending');
  return false;
}

export function saveTutorialSeen() {
  return saveString(TUTORIAL_SEEN_STORAGE_KEY, 'true');
}

export function saveSelectedRegion(region: RegionState) {
  return saveJson(SELECTED_REGION_STORAGE_KEY, region);
}

export function saveGpsRegion(region: RegionState) {
  return saveJson(GPS_REGION_STORAGE_KEY, region);
}

export function saveFavoriteRegions(regions: RegionState[]) {
  return saveJson(FAVORITE_REGIONS_STORAGE_KEY, regions);
}

export function saveMapRecentSearches(searches: StationDustItem[]) {
  return saveJson(MAP_RECENT_SEARCHES_STORAGE_KEY, searches);
}

// 알림 설정만 읽는다(위젯을 새로 그릴 때마다 알림창 날씨를 켰는지 볼 때).
export async function loadNotificationSettings() {
  return parseStoredNotificationSettings(await safeGet(NOTIFICATION_SETTINGS_STORAGE_KEY));
}

export function saveNotificationSettings(settings: NotificationSettings) {
  return saveJson(NOTIFICATION_SETTINGS_STORAGE_KEY, settings);
}

export function saveOutfitSettings(settings: OutfitSettings) {
  return saveJson(OUTFIT_SETTINGS_STORAGE_KEY, settings);
}

export function saveNotificationToken(token: string) {
  return saveString(NOTIFICATION_TOKEN_STORAGE_KEY, token);
}

// 저장 결과. recovered: 못 읽었던 일정 파일을 다시 읽어 합친 목록(화면도 이 목록으로 바꿔야 함). blocked: 아직 못 읽어서 저장을 멈춤.
export type SaveCalendarEventsResult = { blocked?: true; failed?: true; recovered?: CalendarEvent[] };

// 파일 내용이 깨졌을 때(JSON이 아님) 덮어쓰기 전에 한 번 남겨 두는 곳. 처음 깨진 내용을 지키려고 이미 있으면 덮지 않는다.
const BROKEN_CALENDAR_EVENTS_KEY = `${CALENDAR_EVENTS_STORAGE_KEY}.broken`;

// 저장된 일정 파일을 배열로. 깨졌으면 null.
function parseStoredArray(value: string | null): unknown[] | null {
  try {
    const parsed: unknown = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// 저장 전에 파일을 읽으므로, 한 번에 하나씩 해야 늦게 끝난 읽기가 최신 목록을 옛 목록으로 덮지 않는다.
let calendarSaveQueue: Promise<unknown> = Promise.resolve();
// recover: 앱을 켤 때 일정 파일을 못 읽었음(불러온 쪽이 알려 줌).
export function saveCalendarEvents(events: CalendarEvent[], recover = false): Promise<SaveCalendarEventsResult> {
  const run = calendarSaveQueue.then(() => saveCalendarEventsNow(events, recover));
  calendarSaveQueue = run.catch(() => undefined);
  return run;
}

async function saveCalendarEventsNow(events: CalendarEvent[], recover: boolean): Promise<SaveCalendarEventsResult> {
  // 덮어쓰기 전에 지금 파일을 읽는다: 화면에 못 올린 일정은 뒤에 그대로 붙이고, 깨진 파일은 백업한다.
  const stored = await readStored(CALENDAR_EVENTS_STORAGE_KEY);
  // 앱을 켤 때 일정 파일을 못 읽었으면 화면에는 0개로 보이지만 파일에는 일정이 남아 있을 수 있습니다.
  // 그대로 저장하면 기존 일정을 덮어쓰므로, 저장 직전에 다시 읽어 합칩니다(12-19 사용자 결정 B안).
  // 그동안 화면에 기존 일정이 없었으니 사용자가 한 일은 추가뿐이라, 기존 일정 + 새 일정으로 합치면 잃는 것이 없습니다.
  // 또 못 읽으면 파일을 지키려고 저장하지 않는다.
  if (recover && stored.failed) return { blocked: true };
  const storedItems = stored.failed ? [] : parseStoredArray(stored.value);
  if (storedItems === null && stored.value && !(await readStored(BROKEN_CALENDAR_EVENTS_KEY)).value) {
    await saveString(BROKEN_CALENDAR_EVENTS_KEY, stored.value);
  }
  const unshown = (storedItems ?? []).filter((item) => !isStoredCalendarEvent(item));
  let next = events;
  if (recover) {
    const currentIds = new Set(events.map((event) => event.id));
    next = [...parseStoredCalendarEvents(stored.value).filter((event) => !currentIds.has(event.id)), ...events];
  }
  // 못 썼으면(저장 공간 부족 등) 알린다. 되찾기도 다음 저장 때 다시 한다.
  if (!await saveJson(CALENDAR_EVENTS_STORAGE_KEY, [...next, ...unshown])) return { failed: true };
  return recover ? { recovered: next } : {};
}

export async function loadCalendarNotificationIds() {
  const storedIds = await safeGet(CALENDAR_NOTIFICATION_IDS_STORAGE_KEY);
  try {
    const parsed = JSON.parse(storedIds ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

// 못 저장하면 던진다: 예약을 바꾸는 쪽이 새로 건 알림을 거두고 기존 알림을 그대로 둔다(목록과 실제 알림이 어긋나 알림이 지워지지 않게).
export async function saveCalendarNotificationIds(ids: string[]) {
  if (!await saveJson(CALENDAR_NOTIFICATION_IDS_STORAGE_KEY, ids)) throw new Error('일정 알림 목록을 저장하지 못했습니다.');
}

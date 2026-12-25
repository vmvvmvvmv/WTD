import type { OutfitSettings } from '../types/outfit';
import type { NotificationSettings } from '../types/settings';

// Default region used before GPS is available.
export const DEFAULT_CITY = '\uC11C\uC6B8';
export const DEFAULT_REGION = '\uC1A1\uD30C\uAD6C';
export const DEFAULT_REGION_STATE = { city: DEFAULT_CITY, region: DEFAULT_REGION };

export const SELECTED_REGION_STORAGE_KEY = 'dust.selected-region';
export const GPS_REGION_STORAGE_KEY = 'dust.gps-region';
export const FAVORITE_REGIONS_STORAGE_KEY = 'dust.favorite-regions';
export const MAP_RECENT_SEARCHES_STORAGE_KEY = 'dust.map-recent-searches';
export const NOTIFICATION_SETTINGS_STORAGE_KEY = 'dust.notification-settings';
export const NOTIFICATION_TOKEN_STORAGE_KEY = 'dust.notification-token';
export const OUTFIT_SETTINGS_STORAGE_KEY = 'dust.outfit-settings';
export const OUTFIT_FEEDBACK_STORAGE_KEY = 'dust.outfit-feedback';
export const CALENDAR_EVENTS_STORAGE_KEY = 'dust.calendar-events';
export const CALENDAR_NOTIFICATION_IDS_STORAGE_KEY = 'dust.calendar-notification-ids';
export const TUTORIAL_SEEN_STORAGE_KEY = 'dust.tutorial-seen';
export const CALENDAR_TIP_SEEN_STORAGE_KEY = 'dust.calendar-tip-seen';
export const DEVICE_ID_STORAGE_KEY = 'dust.device-id';
export const MEMO_HISTORY_STORAGE_KEY = 'dust.memo-history';
// 홈 배너 위 '오늘 일정' 띠를 열어 두었는지('1'/'0').
export const HOME_TODAY_OPEN_STORAGE_KEY = 'dust.home-today-open';
// 홈 일정 가이드의 기상·수면 시각 {wake, sleep}(JSON).
export const DAY_FRAME_STORAGE_KEY = 'dust.day-frame';
// AI 친구 토두 설정 {show, quiet}(JSON).
export const TODU_PREFS_STORAGE_KEY = 'dust.todu-prefs';
// 일정 추천에서 찜한 행사(목록 자료 그대로, JSON 배열).
export const FESTIVAL_STARS_STORAGE_KEY = 'dust.festival-stars';
// 일정 추천에서 찜한 관광지·맛집(목록 자료 그대로, JSON 배열).
export const PLACE_STARS_STORAGE_KEY = 'dust.place-stars';
// 걸음·칼로리 기록(features/walk/walkLog). 이 휴대폰에만 둔다.
export const WALK_LOG_STORAGE_KEY = 'dust.walk-log';
export const TODU_BOND_STORAGE_KEY = 'dust.todu-bond';
export const TODU_MEMORY_STORAGE_KEY = 'dust.todu-memory';
export const NEWS_CACHE_STORAGE_KEY = 'dust.news-cache';
// 새 일정 알림 기본값(몇 시간 전, 'none'이면 알림 없음).
export const CALENDAR_DEFAULT_LEAD_STORAGE_KEY = 'dust.calendar-default-lead';
export const CALENDAR_RECENT_LEADS_STORAGE_KEY = 'dust.calendar-recent-leads';
export const HOLIDAYS_STORAGE_KEY = 'dust.holidays';
// 4×4 달력 위젯: 보고 있는 달(이번 달에서 몇 달 떨어졌는지)·바탕색·투명도, 마지막으로 받은 날씨(달 넘길 때 다시 안 받으려고).
export const WIDGET_MONTH_STORAGE_KEY = 'dust.widget-month';
export const WIDGET_SNAPSHOT_STORAGE_KEY = 'dust.widget-snapshot';
export const WIDGET_LOOKS_STORAGE_KEY = 'dust.widget-looks';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  calendarReminders: true,
  // 서버가 보내는 알림 셋은 사용자가 직접 켤 때만(NotificationChoiceSheet·설정). 켜면 알림용 주소·지역·일정 시간이 서버에 저장된다.
  weatherMorningAlerts: false,
  dustSpikeAlerts: false,
  weatherWarningAlerts: false,
  statusBarWeather: false,
  // TODO: Favorites-included notifications are marked for possible removal.
  includeFavorites: true,
  fixedRegion: null,
};

export const DEFAULT_OUTFIT_SETTINGS: OutfitSettings = {
  enabled: true,
  figure: 'male',
  sensitiveMode: false,
  sensitivity: 'normal',
  whoDustStandard: false,
};

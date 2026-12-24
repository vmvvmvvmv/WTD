import { Platform } from 'react-native';
import type { NotificationResponse } from 'expo-notifications';

import { EAS_PROJECT_ID, IS_EXPO_GO } from '../config/runtime';
import type { CalendarEvent } from '../types/calendar';
import { calendarEventTimeKey, isAwaitingDelivery, isSnoozeOutdated } from './calendarNotificationSync';
import { COPY } from '../constants/copy';
import { badAirAbove } from '../features/airQuality/airQualityGrade';
import { eventLeads } from '../features/calendar/notificationLeads';

export type CalendarNotificationRisk = {
  pm10?: number;
  rainMm?: number;
  rainProbability?: number;
  rainTimeRange?: string;
  temperature?: number;
  temperatureMax?: number;
  temperatureMin?: number;
  weatherLabel?: string;
  windSpeed?: number;
  windTimeRange?: string;
};

// 알림창 날씨 알림의 id이자 채널 id.
const STATUS_BAR_WEATHER_ID = 'status-bar-weather';
const CALENDAR_CHANNEL_ID = 'calendar-events';
// 일정 알림 버튼(삼성 캘린더처럼 '해제'·'다시 알림', 12-19 사용자 결정).
const CALENDAR_CATEGORY_ID = 'calendar-event';
const SNOOZE_MINUTES = 10;

export async function configureDustNotifications() {
  if (IS_EXPO_GO) return;

  const Notifications = await import('expo-notifications');
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  await Notifications.setNotificationCategoryAsync(CALENDAR_CATEGORY_ID, [
    { buttonTitle: '해제', identifier: 'dismiss', options: { opensAppToForeground: false } },
    { buttonTitle: `${SNOOZE_MINUTES}분 뒤 다시`, identifier: 'snooze', options: { opensAppToForeground: false } },
  ]);

  if (Platform.OS === 'android') {
    // 서버 날씨 알림은 화면 위에 띄우지 않고 소리·알림창만(12-19 사용자 결정). 안드로이드는 사용자가 안 건드린 채널의 중요도를 낮추는 건 허락한다.
    await Notifications.setNotificationChannelAsync('dust-alerts', {
      name: 'WeatherToDo 날씨 알림',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    });
    // 캘린더에 넣은 일정 알림만 쓰던 화면 위에 잠깐 뜨게(헤드업). 채널 중요도는 올릴 수 없어서 새 채널로 둔다.
    await Notifications.setNotificationChannelAsync(CALENDAR_CHANNEL_ID, {
      name: '일정 알림',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    });
    // 알림창 날씨는 소리·진동 없이 알림창에만 둔다.
    await Notifications.setNotificationChannelAsync(STATUS_BAR_WEATHER_ID, {
      name: '알림창 날씨',
      importance: Notifications.AndroidImportance.LOW,
      showBadge: false,
    });
  }
}

// 권한 창을 띄우지 않고 지금 상태만 본다. canAsk가 false면 OS가 권한 창을 더 안 띄워 주므로 휴대폰 설정에서 켜야 한다.
export async function readNotificationPermission() {
  const Notifications = await import('expo-notifications');
  const permission = await Notifications.getPermissionsAsync();
  return { allowed: permission.granted, canAsk: permission.canAskAgain };
}

// ask가 false면 이미 받은 권한만 보고, OS 권한 창을 띄우지 않는다(앱이 스스로 도는 동기화용).
async function ensureNotificationPermission(ask = true) {
  await configureDustNotifications();
  const Notifications = await import('expo-notifications');
  const currentPermission = await Notifications.getPermissionsAsync();
  const currentStatus = currentPermission as { granted?: boolean; status?: string };
  if (currentStatus.granted || currentStatus.status === 'granted') return true;
  if (!ask) return false;
  const requestedPermission = await Notifications.requestPermissionsAsync();
  const requestedStatus = requestedPermission as { granted?: boolean; status?: string };
  return !!requestedStatus.granted || requestedStatus.status === 'granted';
}

// 사용자가 알림을 켜겠다고 한 순간(사용법에서 이어진 첫 일정 저장, 설정에서 알림 켜기)에만 부른다.
export async function requestNotificationPermission() {
  if (IS_EXPO_GO) return false;
  return ensureNotificationPermission();
}

export async function requestDustPushToken({ ask }: { ask: boolean }) {
  if (IS_EXPO_GO || !EAS_PROJECT_ID) return null;
  const hasPermission = await ensureNotificationPermission(ask);
  if (!hasPermission) return null;
  const Notifications = await import('expo-notifications');
  const token = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
  return token.data;
}

// 저장된 목록에 없는 일정 알림을 지운다(예약 도중 앱이 꺼져 남은 것 등). 서버 푸시는 예약 알림이 아니라 영향이 없다.
// 지운 일정(liveEventIds에 없는 일정)은 다시 울릴 알림과 이미 알림창에 뜬 알림도 함께 지운다(12-19 사용자 결정). null이면 이 정리는 건너뛴다.
// 날짜·시간을 바꾼 일정의 다시 알림도 지운다(바꾸기 전 시간으로 울리지 않게).
export async function cancelCalendarNotificationsExcept(keepIds: string[], liveEvents: CalendarEvent[] | null, remindersEnabled = true) {
  if (IS_EXPO_GO) return;
  const Notifications = await import('expo-notifications');
  const keep = new Set(keepIds);
  const live = liveEvents ? new Set(liveEvents.map((event) => event.id)) : null;
  const liveById = new Map((liveEvents ?? []).map((event) => [event.id, event]));
  const isDeleted = (data?: Record<string, unknown> | null) => !!live && typeof data?.calendarEventId === 'string' && !live.has(data.calendarEventId);
  // 늦어지는 중인 알림은 일정이 그대로이고 알림이 켜져 있을 때만 남긴다.
  const isStillWanted = (data?: Record<string, unknown> | null) => remindersEnabled && isAwaitingDelivery(data) && !isDeleted(data) && !isSnoozeOutdated(data, liveById)
    && !(typeof data?.calendarEventId === 'string' && liveById.has(data.calendarEventId) && typeof liveById.get(data.calendarEventId)?.notificationHoursBefore !== 'number');
  const [scheduled, presented] = await Promise.all([
    Notifications.getAllScheduledNotificationsAsync(),
    live ? Notifications.getPresentedNotificationsAsync().catch(() => []) : [],
  ]);
  await Promise.all([
    ...scheduled
      .filter((item) => item.content.data?.calendarEventId && (item.content.data?.snoozed ? isDeleted(item.content.data) || isSnoozeOutdated(item.content.data, liveById) : !keep.has(item.identifier) && !isStillWanted(item.content.data)))
      .map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)),
    ...presented
      .filter((item) => isDeleted(item.request.content.data))
      .map((item) => Notifications.dismissNotificationAsync(item.request.identifier)),
  ]);
}

export async function cancelCalendarEventNotifications(notificationIds: string[]) {
  if (IS_EXPO_GO) return;
  const Notifications = await import('expo-notifications');
  // 늦어지는 중인 것은 여기서 남기고, 지울지는 cancelCalendarNotificationsExcept가 일정을 보고 정한다.
  const waiting = new Set((await Notifications.getAllScheduledNotificationsAsync()).filter((item) => isAwaitingDelivery(item.content.data)).map((item) => item.identifier));
  await Promise.all(notificationIds.filter((id) => !waiting.has(id)).map((id) => Notifications.cancelScheduledNotificationAsync(id)));
}

// 알림창 날씨(안드로이드만): 같은 id로 다시 보내면 떠 있는 알림 하나만 바뀐다.
// 눌러도 안 사라지고, 안드로이드 13 이하에서는 밀어도 안 지워진다.
export async function showStatusBarWeatherNotification(content: { body: string; subtitle: string; title: string }) {
  if (IS_EXPO_GO || Platform.OS !== 'android') return;
  if (!(await ensureNotificationPermission())) throw new Error('알림 권한이 꺼져 있어요.\n휴대폰 설정에서 알림을 켜 주세요.');
  const Notifications = await import('expo-notifications');
  // 위젯을 새로 그릴 때마다 불려서, 내용이 같아도 다시 쓰면 알림이 또 온 것처럼 보였다. 떠 있는 것과 같으면 그대로 둔다.
  const shown = (await Notifications.getPresentedNotificationsAsync().catch(() => []))
    .find((item) => item.request.identifier === STATUS_BAR_WEATHER_ID)?.request.content;
  if (shown && shown.title === content.title && shown.body === content.body && (shown.subtitle ?? content.subtitle) === content.subtitle) return;
  await Notifications.scheduleNotificationAsync({
    content: { ...content, autoDismiss: false, priority: Notifications.AndroidNotificationPriority.LOW, sound: false, sticky: true },
    identifier: STATUS_BAR_WEATHER_ID,
    trigger: { channelId: STATUS_BAR_WEATHER_ID },
  });
}

export async function dismissStatusBarWeatherNotification() {
  if (IS_EXPO_GO || Platform.OS !== 'android') return;
  const Notifications = await import('expo-notifications');
  await Notifications.dismissNotificationAsync(STATUS_BAR_WEATHER_ID);
}

function isThunderExpectedForNotification(risk?: CalendarNotificationRisk) {
  const label = risk?.weatherLabel ?? '';
  const lowerLabel = label.toLowerCase();
  return label.includes('\uCC9C\uB465')
    || label.includes('\uBC88\uAC1C')
    || label.includes('\uB099\uB8B0')
    || label.includes('\uB1CC\uC6B0')
    || lowerLabel.includes('thunder')
    || lowerLabel.includes('lightning')
    || lowerLabel.includes('storm');
}

function isHeatExpectedForNotification(risk?: CalendarNotificationRisk) {
  const temperature = risk?.temperatureMax ?? risk?.temperature;
  return typeof temperature === 'number' && temperature >= 30;
}

function isRainExpectedForNotification(risk?: CalendarNotificationRisk) {
  return (typeof risk?.rainProbability === 'number' && risk.rainProbability >= 60)
    || (typeof risk?.rainMm === 'number' && risk.rainMm > 0)
    || !!risk?.rainTimeRange
    || (risk?.weatherLabel ?? '').includes('\uBE44');
}

function isSnowExpectedForNotification(risk?: CalendarNotificationRisk) {
  const label = risk?.weatherLabel ?? '';
  return label.includes('\uB208') || label.toLowerCase().includes('snow');
}

function isColdExpectedForNotification(risk?: CalendarNotificationRisk) {
  const temperature = risk?.temperatureMin ?? risk?.temperature;
  return typeof temperature === 'number' && temperature <= 0;
}

function isWindyExpectedForNotification(risk?: CalendarNotificationRisk) {
  return typeof risk?.windSpeed === 'number' && risk.windSpeed >= 8;
}

function notificationRiskKinds(risk?: CalendarNotificationRisk) {
  const kinds: ('thunder' | 'coldSnow' | 'heat' | 'rain' | 'wind')[] = [];
  // One notification leads with one risk. Keep the product priority stable across screens.
  if (isSnowExpectedForNotification(risk) || isColdExpectedForNotification(risk)) kinds.push('coldSnow');
  if (isThunderExpectedForNotification(risk)) kinds.push('thunder');
  if (isRainExpectedForNotification(risk)) kinds.push('rain');
  if (isWindyExpectedForNotification(risk)) kinds.push('wind');
  if (isHeatExpectedForNotification(risk)) kinds.push('heat');
  return kinds;
}

function rainProbabilityText(risk?: CalendarNotificationRisk) {
  return typeof risk?.rainProbability === 'number'
    ? `\uAC15\uC218 \uD655\uB960 ${Math.round(risk.rainProbability)}%`
    : '';
}

function rainForecastText(risk?: CalendarNotificationRisk) {
  const probability = rainProbabilityText(risk);
  const range = risk?.rainTimeRange ?? '';
  if (range && probability) return `${range} ${probability}예요`;
  if (range) return `${range} 비가 올 수 있어요`;
  if (probability) return `${probability}예요`;
  return '비가 올 수 있어요';
}

// 날씨가 궂을 때의 안내. 괜찮으면 빈 문자열이고, 본문에는 weatherSummary를 대신 쓴다.
function weatherTip(risk?: CalendarNotificationRisk, whoDust = false) {
  const topRisk = notificationRiskKinds(risk)[0];
  if (topRisk === 'coldSnow') return isSnowExpectedForNotification(risk) ? COPY.snow : COPY.cold;
  if (topRisk === 'thunder') return COPY.thunder;
  if (topRisk === 'rain') return `${rainForecastText(risk)}. ${COPY.rain}`;
  if (topRisk === 'wind') return `${risk?.windTimeRange ? `${risk.windTimeRange} ` : ''}${COPY.wind}`;
  if (topRisk === 'heat') return COPY.heat;
  const pm10 = typeof risk?.pm10 === 'number' ? Math.round(risk.pm10) : null;
  return pm10 !== null && pm10 > badAirAbove('pm10', whoDust) ? `미세먼지 ${pm10}㎍/m³예요.\n마스크를 챙기면 좋아요.` : '';
}

// 괜찮은 날의 한 줄. 예: '맑음 · 6°'(12-24 사용자 결정: 알림에 날씨를 항상 넣음).
function weatherSummary(risk?: CalendarNotificationRisk) {
  const temperature = typeof risk?.temperature === 'number' ? `${Math.round(risk.temperature)}°` : '';
  return [risk?.weatherLabel, temperature].filter(Boolean).join(' · ');
}

// 알림은 예약할 때 본 예보로 문구를 미리 써 둔다. 알림이 울릴 때까지 오래 남아 있으면 그사이 예보가 바뀔 수 있어서,
// 이보다 먼 알림은 날씨 안내를 빼고 시간만 쓴다. 앱을 열거나 백그라운드 갱신이 돌면 가까워진 알림을 최신 예보로 다시 쓴다.
const FRESH_FORECAST_WINDOW_MS = 12 * 60 * 60 * 1000;

function eventStartDate(event: CalendarEvent) {
  const date = new Date(`${event.date}T${event.time}:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// '14:00' → '오후 2:00'. 삼성·구글 캘린더 알림처럼 본문 첫 줄에 쓴다.
function clockLabel(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
}

// 본문 첫 줄. 예: '오후 2:00~4:00'. 끝이 다른 날이면 시작만.
function eventTimeLine(event: CalendarEvent) {
  const sameDayEnd = event.endTime && (!event.endDate || event.endDate === event.date) ? event.endTime : null;
  const start = clockLabel(event.time);
  const endLabel = sameDayEnd ? clockLabel(sameDayEnd) : '';
  const end = endLabel ? `~${endLabel.slice(0, 2) === start.slice(0, 2) ? endLabel.slice(3) : endLabel}` : '';
  return `${start}${end}`;
}

async function scheduleLocalNotification({ body, date, event, title }: {
  body: string;
  date: Date;
  event: CalendarEvent;
  title: string;
}) {
  if (date.getTime() <= Date.now()) return null;
  const hasPermission = await ensureNotificationPermission();
  if (!hasPermission) throw new Error('알림 권한이 꺼져 있어요.\n휴대폰 설정에서 알림을 켜 주세요.');
  const Notifications = await import('expo-notifications');
  return Notifications.scheduleNotificationAsync({
    content: {
      body,
      categoryIdentifier: CALENDAR_CATEGORY_ID,
      data: { calendarEventDate: event.date, calendarEventId: event.id, calendarEventTime: calendarEventTimeKey(event), targetTab: 'calendar', triggerAt: date.getTime() },
      title,
    },
    trigger: {
      channelId: CALENDAR_CHANNEL_ID,
      date,
      type: Notifications.SchedulableTriggerInputTypes.DATE,
    },
  });
}

// 일정 알림의 '해제'·'다시 알림' 버튼. 앱 안(리스너)과 앱이 꺼졌을 때(백그라운드 작업) 둘 다 여기로 온다.
export async function handleCalendarNotificationAction(response: NotificationResponse) {
  const { actionIdentifier, notification } = response;
  if (actionIdentifier !== 'dismiss' && actionIdentifier !== 'snooze') return;
  const Notifications = await import('expo-notifications');
  const { content, identifier } = notification.request;
  await Notifications.dismissNotificationAsync(identifier);
  if (actionIdentifier === 'dismiss') return;
  const fireAt = Date.now() + SNOOZE_MINUTES * 60_000;
  // 같은 id로 다시 예약해서 두 경로가 함께 받아도 알림은 하나만 남는다. snoozed는 목록 정리에서 지우지 않게 하는 표시.
  await Notifications.scheduleNotificationAsync({
    content: { body: content.body, categoryIdentifier: CALENDAR_CATEGORY_ID, data: { ...content.data, snoozed: true }, title: content.title },
    identifier: `${identifier.replace(/-snooze$/, '')}-snooze`,
    trigger: { channelId: CALENDAR_CHANNEL_ID, date: new Date(fireAt), type: Notifications.SchedulableTriggerInputTypes.DATE },
  });
}

export async function scheduleCalendarEventNotifications(event: CalendarEvent, risk?: CalendarNotificationRisk, whoDust = false) {
  if (IS_EXPO_GO) return [];

  const eventStart = eventStartDate(event);
  if (!eventStart) return [];
  const notificationIds: string[] = [];

  // 지난 알림 시각은 건너뛴다. 모두 지났는데 일정이 아직이면 시작할 때 한 번 알린다.
  // shortcut: 일정 60개 × 알림 5개까지 예약(Android 한도 500). iOS(64개)를 낼 때는 알림 수 기준으로 잘라야 한다.
  const requested = eventLeads(event).map((hours) => eventStart.getTime() - hours * 60 * 60 * 1000);
  const upcoming = requested.filter((time) => time > Date.now());
  const triggers = upcoming.length || !requested.length ? upcoming : [eventStart.getTime()];

  for (const time of triggers) {
    const triggerDate = new Date(time);
    const isForecastStaleAtTrigger = time - Date.now() > FRESH_FORECAST_WINDOW_MS;
    const notificationId = await scheduleLocalNotification({
      body: [eventTimeLine(event), isForecastStaleAtTrigger ? '' : weatherTip(risk, whoDust) || weatherSummary(risk)].filter(Boolean).join('\n'),
      date: triggerDate,
      event,
      // 제목은 입력한 일정 이름 그대로(12-19 사용자 결정, 삼성 캘린더처럼). 언제인지는 본문 첫 줄에.
      title: event.title,
    });
    if (notificationId) notificationIds.push(notificationId);
  }

  return notificationIds;
}






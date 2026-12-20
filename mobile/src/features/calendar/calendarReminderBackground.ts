import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { calendarEventLocationKey } from '../../components/calendar/calendarLocation';
import type { CalendarLocationForecast } from '../../components/calendar/calendarForecast';
import { loadStoredAppState } from '../../storage/appStorage';
import { toIsoDate } from '../../utils/date';
import { toNumber } from '../../utils/format';
import { handleCalendarNotificationAction } from '../../notifications/expoPush';
import { refreshStatusBarWeather } from '../../widget/refreshWidget';
import { fetchDashboardDust, fetchDashboardWeather } from '../dashboard/dashboardService';
import { syncCalendarReminders } from './calendarReminderSchedule';
import { loadCalendarLocationForecast } from './useCalendarLocationForecasts';

// 앱이 꺼져 있어도 휴대폰(안드로이드 WorkManager, iOS BGTask)이 가끔 앱을 깨워 일정 알림 문구를 최신 예보로 다시 씁니다.
// 서버가 알림을 보내지 않으므로 서버가 멈춰도 알림은 그대로 울립니다. 실행 간격은 OS가 정하며(최소 약 15분) 절전 중엔 늦어질 수 있습니다.
// 알림창 날씨를 켰으면 같은 작업에서 그 알림도 새로 씁니다(이름은 예전 그대로 둬야 이미 등록된 작업을 찾습니다).
export const CALENDAR_REMINDER_TASK = 'calendar-reminder-refresh';
const MINIMUM_INTERVAL_MINUTES = 30;

// 위젯 갱신도 이걸 부른다(위젯이 앱을 깨우면 expo가 이 작업을 30분 뒤로 다시 미루기 때문).
// 위젯이 여럿이면 한꺼번에 불려서, 도는 중이면 그 실행을 같이 기다린다(알림이 겹쳐 예약되지 않게).
let reminderRefresh: Promise<void> | null = null;
export function refreshCalendarRemindersOnce() {
  reminderRefresh ??= refreshCalendarRemindersInBackground().finally(() => { reminderRefresh = null; });
  return reminderRefresh;
}

export async function refreshCalendarRemindersInBackground() {
  const state = await loadStoredAppState();
  const remindersEnabled = state.notificationSettings.enabled && state.notificationSettings.calendarReminders;
  const region = state.selectedRegion ?? state.gpsRegion;
  if (!remindersEnabled || !region) return;
  const today = toIsoDate(new Date());
  const upcoming = state.calendarEvents.filter((event) => (event.endDate ?? event.date) >= today && typeof event.notificationHoursBefore === 'number');
  if (upcoming.length === 0) return;

  const uniqueLocated = Array.from(new Map(
    upcoming.filter((event) => !!calendarEventLocationKey(event)).map((event) => [calendarEventLocationKey(event), event]),
  ).values());
  const [weatherResult, dustResult, ...locationResults] = await Promise.allSettled([
    fetchDashboardWeather(region, today, []),
    fetchDashboardDust(region, today, null),
    ...uniqueLocated.map((event) => loadCalendarLocationForecast(event, today)),
  ]);
  const weather = weatherResult.status === 'fulfilled' ? weatherResult.value : null;
  const dust = dustResult.status === 'fulfilled' ? dustResult.value : null;
  // 예보를 하나도 못 받았으면(오프라인 등) 지금 예약된 알림을 그대로 둡니다.
  if (!weather && !dust) return;
  const eventLocationForecasts: Record<string, CalendarLocationForecast> = {};
  locationResults.forEach((result) => {
    if (result.status === 'fulfilled' && result.value) eventLocationForecasts[result.value[0]] = result.value[1] as CalendarLocationForecast;
  });

  await syncCalendarReminders({
    events: state.calendarEvents,
    // 다시 읽다 실패하면 빈 목록이 와서 남은 일정의 알림까지 취소되므로, 이번에는 아무것도 바꾸지 않는다.
    loadEvents: async () => {
      const { calendarEvents, calendarEventsUnreadable } = await loadStoredAppState();
      if (calendarEventsUnreadable) throw new Error('일정 파일을 읽지 못해 일정 알림을 그대로 둡니다.');
      return calendarEvents;
    },
    forecast: {
      currentPm10: toNumber(dust?.currentItem?.pm10Value),
      eventLocationForecasts,
      hourlyItems: dust?.hourlyItems,
      prediction: dust?.prediction,
      sensitiveMode: state.outfitSettings.sensitiveMode,
      whoDust: state.outfitSettings.whoDustStandard,
      todayDateLabel: today,
      weather: weather?.weather,
      weatherHourlyItems: weather?.hourlyItems,
      weatherMidTermItems: weather?.midTermItems,
    },
    remindersEnabled,
  });
}

// 앱 시작 파일(index.ts)에서 한 번 부릅니다. 작업 정의는 전역에 있어야 앱이 꺼진 상태에서도 찾을 수 있습니다.
export function defineCalendarReminderTask() {
  TaskManager.defineTask(CALENDAR_REMINDER_TASK, async () => {
    try {
      // 알림창 날씨가 실패해도 일정 알림은 갱신한다.
      await refreshStatusBarWeather().catch((error) => console.warn('백그라운드에서 알림창 날씨를 갱신하지 못했습니다.', error));
      await refreshCalendarRemindersOnce();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error) {
      console.warn('백그라운드에서 일정 알림을 갱신하지 못했습니다.', error);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

// 앱이 꺼져 있을 때 일정 알림 버튼(해제·다시 알림)을 누르면 이 작업이 받는다(안드로이드). 앱이 열려 있으면 useCalendarReminderSync의 리스너가 받는다.
const CALENDAR_NOTIFICATION_ACTION_TASK = 'calendar-notification-action';
export function defineCalendarNotificationActionTask() {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(CALENDAR_NOTIFICATION_ACTION_TASK, async ({ data }) => {
    if (data && 'actionIdentifier' in data) await handleCalendarNotificationAction(data).catch(() => {});
  });
  void Notifications.registerTaskAsync(CALENDAR_NOTIFICATION_ACTION_TASK).catch(() => {});
}

export async function setCalendarReminderBackgroundTask(enabled: boolean) {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  const isRegistered = await TaskManager.isTaskRegisteredAsync(CALENDAR_REMINDER_TASK);
  if (enabled && !isRegistered) await BackgroundTask.registerTaskAsync(CALENDAR_REMINDER_TASK, { minimumInterval: MINIMUM_INTERVAL_MINUTES });
  if (!enabled && isRegistered) await BackgroundTask.unregisterTaskAsync(CALENDAR_REMINDER_TASK);
}

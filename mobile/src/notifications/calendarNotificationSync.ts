import type { CalendarEvent } from '../types/calendar';

export type CalendarNotificationSyncActions = {
  cancel: (ids: string[]) => Promise<void>;
  isCurrent: () => boolean;
  save: (ids: string[]) => Promise<unknown>;
  schedule: (event: CalendarEvent) => Promise<string[]>;
};

export async function replaceCalendarNotifications(
  previousIds: string[],
  events: CalendarEvent[],
  actions: CalendarNotificationSyncActions,
) {
  const nextIds: string[] = [];
  try {
    for (const event of events) {
      if (!actions.isCurrent()) break;
      nextIds.push(...await actions.schedule(event));
    }
    if (actions.isCurrent()) {
      await actions.save(nextIds);
    } else {
      await actions.cancel(nextIds);
      return;
    }
  } catch (error) {
    await actions.cancel(nextIds);
    throw error;
  }
  await actions.cancel(previousIds);
}

// '알람 및 리마인더' 권한이 없으면 알림이 정한 시각보다 늦게 옵니다. 시각은 됐는데 아직 예약 목록에 있는 알림을
// 다시 예약하면서 지우면 영영 안 옵니다(12-24 폰에서 확인). 그래서 한 시간까지는 남겨 둡니다.
const LATE_DELIVERY_MS = 60 * 60 * 1000;
export function isAwaitingDelivery(data: Record<string, unknown> | null | undefined, now = Date.now()) {
  const due = data?.triggerAt;
  return typeof due === 'number' && due <= now && now - due < LATE_DELIVERY_MS;
}

// 앱 화면과 백그라운드 갱신이 동시에 예약을 바꾸면 서로 예약한 알림을 지우거나, 아무도 모르는 알림을 남긴다(두 번 울림).
// 그래서 한 번에 하나씩 돌린다. 앞 작업이 실패해도 다음 작업은 돈다.
let exclusiveQueue: Promise<unknown> = Promise.resolve();
export function runCalendarNotificationSyncExclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = exclusiveQueue.then(task, task);
  exclusiveQueue = run.catch(() => undefined);
  return run;
}

// 알림에 적어 두는 일정 시각. 다시 알림을 건 뒤 일정 날짜·시간을 바꿨는지 알아보는 데 쓴다.
export const calendarEventTimeKey = (event: CalendarEvent) => [event.date, event.time, event.endDate ?? '', event.endTime ?? ''].join('|');

// 다시 알림이 바꾸기 전 시간으로 울리면 헷갈리니 지운다. 바뀐 시간의 알림은 다시 예약된다(알림 시각이 지났으면 일정 시작에).
// 시각을 안 적은 예전 알림은 건드리지 않는다.
export function isSnoozeOutdated(data: Record<string, unknown> | null | undefined, liveById: Map<string, CalendarEvent>) {
  const event = typeof data?.calendarEventId === 'string' ? liveById.get(data.calendarEventId) : undefined;
  return !!event && typeof data?.calendarEventTime === 'string' && data.calendarEventTime !== calendarEventTimeKey(event);
}

import type { CalendarEvent } from '../../types/calendar';

// 화면에 올릴 수 있는 일정인지. 못 올리는 것도 저장할 때 버리지 않고 파일에 남긴다(appStorage.saveCalendarEvents).
export function isStoredCalendarEvent(event: unknown): event is CalendarEvent {
  const item = event as Partial<CalendarEvent> | null;
  return !!item
    && typeof item.id === 'string'
    && typeof item.title === 'string'
    && typeof item.date === 'string'
    && typeof item.time === 'string'
    && ['outdoor', 'indoor', 'transit'].includes(item.activityType as string);
}

// Calendar events are stored locally, so validate every persisted field before putting it back into app state.
export function parseStoredCalendarEvents(value: string | null): CalendarEvent[] {
  try {
    const parsed = JSON.parse(value ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isStoredCalendarEvent)
      .map((event) => ({
        ...event,
        endDate: typeof event.endDate === 'string' ? event.endDate : undefined,
        endTime: typeof event.endTime === 'string' ? event.endTime : undefined,
        location: typeof event.location === 'string' ? event.location : undefined,
        locationAddress: typeof event.locationAddress === 'string' ? event.locationAddress : undefined,
        locationCity: typeof event.locationCity === 'string' ? event.locationCity : undefined,
        locationLat: typeof event.locationLat === 'number' ? event.locationLat : undefined,
        locationLng: typeof event.locationLng === 'number' ? event.locationLng : undefined,
        locationRegion: typeof event.locationRegion === 'string' ? event.locationRegion : undefined,
        locationSource: typeof event.locationSource === 'string' ? event.locationSource : undefined,
        memo: typeof event.memo === 'string' ? event.memo : '',
        notificationHoursBefore: typeof event.notificationHoursBefore === 'number' ? event.notificationHoursBefore : null,
        notificationExtraHoursBefore: Array.isArray(event.notificationExtraHoursBefore)
          ? event.notificationExtraHoursBefore.filter((hours): hours is number => typeof hours === 'number' && hours >= 0)
          : undefined,
        repeatEndDate: typeof event.repeatEndDate === 'string' ? event.repeatEndDate : undefined,
        repeatGroupId: typeof event.repeatGroupId === 'string' ? event.repeatGroupId : undefined,
        repeatMode: typeof event.repeatMode === 'string' ? event.repeatMode : undefined,
        repeatWeekdays: Array.isArray(event.repeatWeekdays)
          ? event.repeatWeekdays.filter((day): day is number => typeof day === 'number' && day >= 0 && day <= 6)
          : undefined,
        sensitive: Boolean(event.sensitive),
      }));
  } catch {
    return [];
  }
}

import { useEffect, useRef, useState } from 'react';

import { MAX_STORED_EVENTS, withAddedEvents, withoutFollowingOccurrences } from '../../components/calendar/calendarRepeat';
import { saveCalendarEvents } from '../../storage/appStorage';
import type { CalendarEvent } from '../../types/calendar';
import { refreshWidget } from '../../widget/refreshWidget';
import { emitTodu } from '../todu/toduEvents';

export function useCalendarEvents(hasLoadedStore: boolean, notify: (message: string) => void) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  // 일정이 상한(1,000개)을 넘어 지난 일정을 지웠으면, 저장한 뒤 몇 개를 지웠는지 알린다(말없이 지우지 않게).
  const droppedCountRef = useRef(0);
  const addWithLimit = (added: CalendarEvent[]) => {
    setEvents((current) => {
      const next = withAddedEvents(current, added);
      droppedCountRef.current = current.length + added.length - next.length;
      return next;
    });
  };
  useEffect(() => {
    if (droppedCountRef.current <= 0) return;
    notify(`일정이 ${MAX_STORED_EVENTS.toLocaleString()}개를 넘어 지난 일정 중 가장 오래된 ${droppedCountRef.current}개를 삭제했어요.`);
    droppedCountRef.current = 0;
  }, [events, notify]);

  // 앱을 켤 때 일정 파일을 못 읽었으면, 다시 읽어 합칠 때까지 저장마다 기존 일정을 되찾는다(12-19 B안).
  const recoverRef = useRef(false);
  // 같은 상태를 화면 쪽에도 알린다: 목록이 비어 보여도 일정이 지워진 것이 아니다(걸음 기록을 지우지 않게).
  const [eventsUnreadable, setEventsUnreadable] = useState(false);
  // 저장해 둔 일정을 화면에 올린다. 불러오는 사이(앱을 켠 직후) 추가한 일정은 덮어써져 사라지지 않게 뒤에 붙인다.
  const hydrateEvents = (stored: CalendarEvent[], unreadable: boolean) => {
    recoverRef.current = unreadable;
    setEventsUnreadable(unreadable);
    setEvents((current) => {
      const storedIds = new Set(stored.map((event) => event.id));
      const addedMeanwhile = current.filter((event) => !storedIds.has(event.id));
      return addedMeanwhile.length ? [...stored, ...addedMeanwhile] : stored;
    });
  };

  useEffect(() => {
    if (!hasLoadedStore) return;
    void saveCalendarEvents(events, recoverRef.current).then(({ blocked, failed, recovered }) => {
      // 못 읽었던 기존 일정을 되찾았으면 화면에도 보여 준다(다음 저장이 새 일정만으로 덮어쓰지 않게).
      if (recovered) {
        recoverRef.current = false;
        setEventsUnreadable(false);
        setEvents(recovered);
      }
      // 아직 넣은 일정이 없으면(앱을 막 켠 때) 알릴 것도 없다.
      if (blocked && events.length) notify('저장된 일정을 불러오지 못해 지금은 저장하지 않았어요. 앱을 다시 켜 주세요.');
      if (failed) notify('일정을 저장하지 못했어요. 휴대폰 저장 공간을 확인해 주세요.');
      void refreshWidget();
    });
  }, [events, hasLoadedStore, notify]);

  const addEvent = (event: CalendarEvent) => { addWithLimit([event]); emitTodu({ kind: 'eventAdded' }); };
  const addEvents = (newEvents: CalendarEvent[]) => { addWithLimit(newEvents); if (newEvents.length) emitTodu({ kind: 'eventAdded' }); };
  const removeEvent = (eventId: string) => {
    setEvents((current) => current.filter((event) => event.id !== eventId));
  };
  const removeFollowingEvents = (target: CalendarEvent) => {
    setEvents((current) => withoutFollowingOccurrences(current, target));
  };
  const updateEvent = (updatedEvent: CalendarEvent) => {
    setEvents((current) => current
      .map((event) => (event.id === updatedEvent.id ? updatedEvent : event))
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)));
  };
  const updateEventSeries = (updatedEvent: CalendarEvent) => {
    if (!updatedEvent.repeatGroupId) {
      updateEvent(updatedEvent);
      return;
    }
    setEvents((current) => current
      .map((event) => {
        if (event.repeatGroupId !== updatedEvent.repeatGroupId) return event;
        return {
          ...event,
          activityType: updatedEvent.activityType,
          endTime: updatedEvent.endTime,
          location: updatedEvent.location,
          locationAddress: updatedEvent.locationAddress,
          locationCity: updatedEvent.locationCity,
          locationLat: updatedEvent.locationLat,
          locationLng: updatedEvent.locationLng,
          locationRegion: updatedEvent.locationRegion,
          locationSource: updatedEvent.locationSource,
          memo: updatedEvent.memo,
          notificationHoursBefore: updatedEvent.notificationHoursBefore,
          notificationExtraHoursBefore: updatedEvent.notificationExtraHoursBefore,
          sensitive: updatedEvent.sensitive,
          time: updatedEvent.time,
          title: updatedEvent.title,
        };
      })
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)));
  };

  return { events, eventsUnreadable, hydrateEvents, addEvent, addEvents, removeEvent, removeFollowingEvents, updateEvent, updateEventSeries };
}

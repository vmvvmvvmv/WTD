import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { styles } from '../../styles/appStyles';
import type { CalendarEvent } from '../../types/calendar';
import type { HourlyDustItem } from '../../types/dust';
import type { WeatherHourlyItem } from '../../types/weather';
import { findBestOutingWindow, firstOpenHour } from '../../features/dashboard/bestOutingWindow';
import { hotPlaceEvent, isOutsidePlace } from '../../features/dashboard/hotPlaces';
import { makeCalendarId } from '../calendar/calendarUtils';
import { HomeActivityGuideList } from '../home/HomeActivityGuideList';
import { useHotPlaceRows } from '../home/useHotPlaces';
import { FestivalList } from './FestivalList';

type Area = { city?: string; lat?: number; lng?: number; region?: string };

// 아래 '추천' 탭: 홈 추천 가이드와 같은 장소(같은 검색 결과를 함께 씀)를 종류마다 5곳씩 한 번에 보여 줌.
export function RecommendScreen({
  area,
  currentPm10,
  hourlyItems,
  onAddToday,
  onOpenCalendar,
  onOpenCalendarDraft,
  sensitiveMode,
  todayDateLabel,
  weatherHourlyItems,
  whoDust,
}: {
  area?: Area;
  currentPm10?: number;
  hourlyItems: HourlyDustItem[];
  onAddToday: () => void;
  onOpenCalendar: () => void;
  onOpenCalendarDraft: (event: CalendarEvent) => void;
  sensitiveMode: boolean;
  todayDateLabel: string;
  weatherHourlyItems?: WeatherHourlyItem[];
  whoDust: boolean;
}) {
  const nowHour = firstOpenHour(new Date());
  const best = useMemo(() => findBestOutingWindow({
    dustItems: hourlyItems,
    fallbackPm10: currentPm10,
    nowHour,
    sensitive: sensitiveMode,
    todayDateLabel,
    weatherItems: weatherHourlyItems ?? [],
    whoDust,
  }), [currentPm10, hourlyItems, nowHour, sensitiveMode, todayDateLabel, weatherHourlyItems, whoDust]);
  const [kind, setKind] = useState<string>();
  const rows = useHotPlaceRows(area, best, true, todayDateLabel, kind);
  return (
    <View style={styles.recommendScreen}>
      <FestivalList city={area?.city} nowHour={nowHour} onAdd={(event) => onOpenCalendarDraft({ ...event, id: makeCalendarId() })} today={todayDateLabel} />
      <HomeActivityGuideList
        activityGuideRows={[]}
        defaultActivityGuides={[]}
        hidden={false}
        hotGroups={rows}
        hotKind={kind}
        onAddHotPlace={(place) => onOpenCalendarDraft(hotPlaceEvent(place, place.slot, isOutsidePlace(place), makeCalendarId(), area))}
        onAddToday={onAddToday}
        onChangeHotKind={setKind}
        onOpenCalendar={onOpenCalendar}
        pageSize={5}
        todayCalendarEvents={[]}
      />
    </View>
  );
}

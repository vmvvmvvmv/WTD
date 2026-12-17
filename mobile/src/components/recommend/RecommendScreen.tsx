import { View } from 'react-native';

import { styles } from '../../styles/appStyles';
import type { CalendarEvent } from '../../types/calendar';
import { firstOpenHour } from '../../features/dashboard/bestOutingWindow';
import { makeCalendarId } from '../calendar/calendarUtils';
import { FestivalList } from './FestivalList';

// 아래 '추천' 탭: 내 시·도에서 곧 열리는 축제·공연·행사.
export function RecommendScreen({ city, onOpenCalendarDraft, todayDateLabel }: { city?: string; onOpenCalendarDraft: (event: CalendarEvent) => void; todayDateLabel: string }) {
  return (
    <View style={styles.recommendScreen}>
      <FestivalList city={city} nowHour={firstOpenHour(new Date())} onAdd={(event) => onOpenCalendarDraft({ ...event, id: makeCalendarId() })} today={todayDateLabel} />
    </View>
  );
}

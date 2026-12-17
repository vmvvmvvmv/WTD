import { View } from 'react-native';

import { styles } from '../../styles/appStyles';
import { buildSelectedCalendarForecast, type CalendarForecastContext } from '../calendar/calendarForecast';
import type { CalendarEvent } from '../../types/calendar';
import { firstOpenHour } from '../../features/dashboard/bestOutingWindow';
import { makeCalendarId } from '../calendar/calendarUtils';
import { FestivalList } from './FestivalList';

// 아래 '일정 추천' 탭: 내 시·도에서 곧 열리는 축제·공연·행사.
// weather 등: 홈과 같은 내 지역 예보(행사 날의 날씨를 보여 줄 때 씀)
export function RecommendScreen({ city, onOpenCalendarDraft, todayDateLabel, weather, weatherHourlyItems, weatherMidTermItems }: { city?: string; onOpenCalendarDraft: (event: CalendarEvent) => void; todayDateLabel: string } & Pick<CalendarForecastContext, 'weather' | 'weatherHourlyItems' | 'weatherMidTermItems'>) {
  // 날마다 같은 기준(낮 최고기온·낮 날씨)으로: 단기예보는 그날 시간별 중 최고기온과 12~15시 날씨, 없으면 중기예보
  const weatherOn = (day: string) => {
    const hours = (weatherHourlyItems ?? []).filter((item) => (item.date ?? item.measuredAt?.slice(0, 10)) === day);
    const temps = hours.filter((item) => item.temperature !== null && item.temperature !== undefined && item.temperature !== '').map((item) => Number(item.temperature)).filter(Number.isFinite);
    const noon = hours.find((item) => /^1[2-5]/.test(item.hour ?? item.measuredAt?.slice(11, 13) ?? ''));
    const fallback = buildSelectedCalendarForecast(day, { todayDateLabel, weather, weatherHourlyItems: [], weatherMidTermItems });
    return {
      temperature: temps.length ? Math.max(...temps) : fallback.temperature,
      weatherLabel: noon?.label ?? hours[0]?.label ?? fallback.weatherLabel,
    };
  };
  return (
    <View style={styles.recommendScreen}>
      <FestivalList city={city} nowHour={firstOpenHour(new Date())} onAdd={(event) => onOpenCalendarDraft({ ...event, id: makeCalendarId() })} today={todayDateLabel} weatherOn={weatherOn} />
    </View>
  );
}

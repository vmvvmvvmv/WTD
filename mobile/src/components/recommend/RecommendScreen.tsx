import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { styles } from '../../styles/appStyles';
import { buildSelectedCalendarForecast, type CalendarForecastContext } from '../calendar/calendarForecast';
import type { CalendarEvent } from '../../types/calendar';
import { firstOpenHour } from '../../features/dashboard/bestOutingWindow';
import { makeCalendarId } from '../calendar/calendarUtils';
import { FestivalList } from './FestivalList';
import { PlaceList } from './PlaceList';
import type { PlaceGroup } from '../../features/places/guideList';
import { accentTone } from '../../theme/appTheme';
import { getHourlyWeather } from '../../api/dustEndpoints';
import { buildDashboardWeatherHourlyItems } from '../../features/dashboard/dashboardData';
import { weatherStateFromHourlyItem } from '../../features/weather/weatherData';
import type { WeatherHourlyItem } from '../../types/weather';
import { toCompactDate } from '../../utils/date';

// 그날 시간별 예보에서 낮 최고기온과 12~15시 날씨(없으면 첫 시간)
const dayWeather = (items: WeatherHourlyItem[], day: string) => {
  const hours = items.filter((item) => (item.date ?? item.measuredAt?.slice(0, 10)) === day);
  const temps = hours.filter((item) => item.temperature !== null && item.temperature !== undefined && item.temperature !== '').map((item) => Number(item.temperature)).filter(Number.isFinite);
  const noon = hours.find((item) => /^1[2-5]/.test(item.hour ?? item.measuredAt?.slice(11, 13) ?? ''));
  return { temperature: temps.length ? Math.max(...temps) : undefined, weatherLabel: noon?.label ?? hours[0]?.label };
};

type Section = PlaceGroup | 'event';
const SECTIONS: { key: Section; label: string }[] = [{ key: 'spot', label: '관광지' }, { key: 'food', label: '맛집' }, { key: 'event', label: '행사' }];
// 나갔다 와도 보던 칸 그대로(앱을 켜 둔 동안)
let lastSection: Section = 'spot';

// 홈 '더 보기'의 '일정 추천': 내 시·도의 관광지·맛집과 곧 열리는 행사.
// weather 등: 홈과 같은 내 지역 예보(행사 날의 날씨를 보여 줄 때 씀)
export function RecommendScreen({ center, city, onOpenCalendarDraft, todayDateLabel, weather, weatherHourlyItems, weatherMidTermItems }: { center: { lat: number; lng: number } | null; city?: string; onOpenCalendarDraft: (event: CalendarEvent) => void; todayDateLabel: string } & Pick<CalendarForecastContext, 'weather' | 'weatherHourlyItems' | 'weatherMidTermItems'>) {
  const [section, setSection] = useState(lastSection);
  // 날마다 같은 기준(낮 최고기온·낮 날씨)으로: 단기예보는 그날 시간별 중 최고기온과 12~15시 날씨, 없으면 중기예보
  const weatherOn = (day: string) => {
    const hourly = dayWeather(weatherHourlyItems ?? [], day);
    const fallback = buildSelectedCalendarForecast(day, { todayDateLabel, weather, weatherHourlyItems: [], weatherMidTermItems });
    return { temperature: hourly.temperature ?? fallback.temperature, weatherLabel: hourly.weatherLabel ?? fallback.weatherLabel };
  };
  // 스키장 등 다른 곳의 오늘 날씨(그 좌표 예보를 한 번 받음)
  const weatherAt = async (lat: number, lng: number) => {
    const data = await getHourlyWeather({ date: toCompactDate(new Date()), forecastHours: 24, lat, lng });
    const stored = Array.isArray(data?.items) ? data.items as WeatherHourlyItem[] : [];
    return dayWeather(buildDashboardWeatherHourlyItems(data, weatherStateFromHourlyItem(stored[stored.length - 1]), todayDateLabel), todayDateLabel);
  };
  return (
    <View style={styles.recommendScreen}>
      <View accessibilityRole="tablist" style={styles.recommendTabRow}>
        {SECTIONS.map(({ key, label }) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: key === section }}
            key={key}
            onPress={() => { lastSection = key; setSection(key); }}
            style={[styles.recommendTab, key === section && { borderBottomColor: accentTone }]}
          >
            <Text style={[styles.recommendTabText, key === section && styles.recommendTabTextSelected]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {section !== 'event' && <PlaceList center={center} city={city} group={section} onAdd={onOpenCalendarDraft} today={todayDateLabel} todayWeather={weatherOn(todayDateLabel)} />}
      {section === 'event' && <FestivalList city={city} nowHour={firstOpenHour(new Date())} onAdd={(event) => onOpenCalendarDraft({ ...event, id: makeCalendarId() })} today={todayDateLabel} weatherAt={weatherAt} weatherOn={weatherOn} />}
    </View>
  );
}

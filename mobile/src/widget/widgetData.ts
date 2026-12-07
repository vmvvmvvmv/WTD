import { getOptionalCurrentDust } from '../api/dustEndpoints';
import { evaluateCalendarEventRisk } from '../components/calendar/calendarRiskEvaluator';
import { isDateInEventRange } from '../components/calendar/calendarUtils';
import { dailyWeatherByDate } from '../components/calendar/calendarWeatherRisk';
import { weatherIconKind } from '../components/shared/WeatherIcon';
import { getAirQualityMeta } from '../features/airQuality/airQualityGrade';
import { fetchDashboardWeather } from '../features/dashboard/dashboardService';
import { loadStoredAppState } from '../storage/appStorage';
import type { CurrentDustItem } from '../types/dust';
import { toIsoDate } from '../utils/date';
import { toNumber } from '../utils/format';
import type { WidgetIconName } from './widgetIcons';
import { buildWidgetMonth, pickNextEvent, shortRegionLabel, widgetBackground, widgetRiskIcon, widgetRiskLine, widgetSuggestionLine, widgetWeatherIcon, type WidgetBackground, type WidgetMonthCell } from './widgetSummary';

export type WidgetData = {
  background: WidgetBackground;
  // 4×4 달력 위젯용 이번 달. 날씨 그림은 예보가 있는 날(약 10일)만.
  month?: { cells: WidgetMonthCell[]; title: string; today: string };
  dustLabel: string;
  nextEvent?: { riskIcon: WidgetIconName; riskLine: string; suggestionLine: string; time: string; title: string };
  regionLabel: string;
  temperature?: number;
  weatherIcon: WidgetIconName;
  weatherLabel: string;
};

// 위젯 갱신 때마다 실행됩니다. 일부 요청이 실패해도 나머지는 보여 주려고 항목별로 따로 받습니다.
export async function loadWidgetData(): Promise<WidgetData | null> {
  const state = await loadStoredAppState();
  const region = state.selectedRegion ?? state.gpsRegion;
  if (!region) return null;

  const now = new Date();
  const today = toIsoDate(now);
  const [weatherResult, dustResult] = await Promise.allSettled([
    fetchDashboardWeather(region, today, []),
    getOptionalCurrentDust(region),
  ]);

  const dustItem = dustResult.status === 'fulfilled' ? dustResult.value?.item as CurrentDustItem | undefined : undefined;
  const dustValue = toNumber(dustItem?.pm10Value);
  const weatherData = weatherResult.status === 'fulfilled' ? weatherResult.value : null;
  const weather = weatherData?.weather;

  const event = pickNextEvent(state.calendarEvents.filter((item) => isDateInEventRange(today, item)), today, now);
  // 앱 일정 화면과 같은 판단(현재 지역 기준)을 쓴다. 장소별 예보까지는 받지 않는다.
  const risk = event && evaluateCalendarEventRisk(event, {
    currentPm10: dustValue,
    todayDateLabel: today,
    weather,
    weatherItems: weatherData?.hourlyItems,
  });
  const kind = weatherIconKind(weather?.label, weather?.windSpeed);
  const month = buildWidgetMonth(state.calendarEvents, dailyWeatherByDate({
    todayDateLabel: today,
    weatherHourlyItems: weatherData?.hourlyItems,
    weatherMidTermItems: weatherData?.midTermItems,
  }), now);
  const background = widgetBackground(kind, now.getHours());
  return {
    background,
    dustLabel: getAirQualityMeta('pm10', dustValue).label,
    month,
    nextEvent: event && risk ? {
      riskIcon: widgetRiskIcon(risk),
      riskLine: widgetRiskLine(risk),
      suggestionLine: widgetSuggestionLine(risk),
      time: event.time,
      title: event.title,
    } : undefined,
    regionLabel: shortRegionLabel(region.label || region.region),
    temperature: weather?.temperature,
    weatherIcon: widgetWeatherIcon(kind, background),
    weatherLabel: weather?.label ?? '',
  };
}


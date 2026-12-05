import { getOptionalCurrentDust } from '../api/dustEndpoints';
import { evaluateCalendarEventRisk } from '../components/calendar/calendarRiskEvaluator';
import { isDateInEventRange } from '../components/calendar/calendarUtils';
import { weatherIconKind, type WeatherIconKind } from '../components/shared/WeatherIcon';
import { getAirQualityGrade, getAirQualityMeta, type AirQualityGrade } from '../features/airQuality/airQualityGrade';
import { fetchDashboardWeather } from '../features/dashboard/dashboardService';
import { loadStoredAppState } from '../storage/appStorage';
import type { CurrentDustItem } from '../types/dust';
import { toIsoDate } from '../utils/date';
import { toNumber } from '../utils/format';
import { pickNextEvent, shortRegionLabel, widgetRiskLine, widgetSuggestionLine } from './widgetSummary';

export type WidgetData = {
  dustGrade: AirQualityGrade;
  dustLabel: string;
  measuredLabel: string;
  nextEvent?: { riskLine: string; suggestionLine: string; title: string };
  regionLabel: string;
  temperature?: number;
  weatherKind: WeatherIconKind;
};

// "2026-12-06T02:00:00" → "02:00 기준". 측정 시각이 없으면 비워 둔다.
function measuredLabel(measuredAt?: string) {
  const time = measuredAt?.match(/(\d{2}:\d{2})/)?.[1];
  return time ? `${time} 기준` : '';
}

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
  return {
    dustGrade: getAirQualityGrade('pm10', dustValue),
    dustLabel: getAirQualityMeta('pm10', dustValue).label,
    measuredLabel: measuredLabel(weather?.measured_at),
    nextEvent: event && risk ? {
      riskLine: widgetRiskLine(risk),
      suggestionLine: widgetSuggestionLine(risk),
      title: `${event.time} ${event.title}`,
    } : undefined,
    regionLabel: shortRegionLabel(region.label || region.region),
    temperature: weather?.temperature,
    weatherKind: weatherIconKind(weather?.label, weather?.windSpeed),
  };
}

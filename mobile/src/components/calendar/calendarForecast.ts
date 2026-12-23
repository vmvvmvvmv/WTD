import type { CalendarEvent } from '../../types/calendar';
import type { HourlyDustItem, PredictionResponse } from '../../types/dust';
import type { WeatherHourlyItem, WeatherMidTermItem, WeatherState } from '../../types/weather';
import { toNumber } from '../../utils/format';
import { closestToNoon } from '../../utils/weather';
import { calendarEventLocationKey } from './calendarLocation';
import { evaluateCalendarEventRisk, type CalendarRiskResult } from './calendarRiskEvaluator';

export type CalendarLocationForecast = {
  currentPm10?: number;
  dustItems?: HourlyDustItem[];
  prediction?: PredictionResponse | null;
  weather?: WeatherState | null;
  weatherHourlyItems?: WeatherHourlyItem[];
  weatherMidTermItems?: WeatherMidTermItem[];
};

export type CalendarForecastContext = {
  currentPm10?: number;
  eventLocationForecasts?: Record<string, CalendarLocationForecast>;
  hourlyItems?: HourlyDustItem[];
  prediction?: PredictionResponse | null;
  // 켜면 저장된 일정은 그대로 두고 판단할 때만 모든 일정을 민감군으로 봅니다.
  sensitiveMode?: boolean;
  todayDateLabel: string;
  weather?: WeatherState | null;
  weatherHourlyItems?: WeatherHourlyItem[];
  weatherMidTermItems?: WeatherMidTermItem[];
  whoDust?: boolean;
};

export type SelectedCalendarForecast = {
  pm10?: number;
  temperature?: number;
  weatherLabel?: string;
};

type DustPoint = {
  date: string;
  label: string;
  value: number;
};

type WeatherPoint = {
  date: string;
  label: string;
  temperature: number | undefined;
  weatherLabel: string | undefined;
};

function itemDate(item: { date?: string; measuredAt?: string }) {
  return item.date ?? (item.measuredAt ? item.measuredAt.slice(0, 10) : '');
}

function itemHour(item: { hour?: string; measuredAt?: string }) {
  return item.hour ?? (item.measuredAt ? item.measuredAt.slice(11, 16) : '');
}

// Calendar cards should prefer precise hourly data. Daily predictions and mid-term weather are fallback sources.
export function buildSelectedCalendarForecast(selectedDate: string, context: CalendarForecastContext): SelectedCalendarForecast {
  const dustForecastItems: DustPoint[] = (context.hourlyItems ?? [])
    .map((item) => ({
      date: itemDate(item),
      label: itemHour(item),
      value: toNumber(item.pm10Value),
    }))
    .filter((item): item is DustPoint => !!item.date && !!item.label && typeof item.value === 'number');

  const weatherForecastItems: WeatherPoint[] = (context.weatherHourlyItems ?? [])
    .map((item) => ({
      date: itemDate(item),
      label: itemHour(item),
      temperature: toNumber(item.temperature),
      weatherLabel: item.label,
    }))
    .filter((item): item is WeatherPoint => !!item.date && !!item.label);

  const hourlyDust = dustForecastItems.find((item) => item.date === selectedDate);
  // 오늘은 지금(첫 칸), 다른 날은 낮 12시에 가장 가까운 날씨와 그날 최고기온. 0시 날씨를 쓰면 달력 칸·홈과 달라 보인다.
  const dayWeatherItems = weatherForecastItems.filter((item) => item.date === selectedDate);
  const hourlyWeather = selectedDate === context.todayDateLabel || dayWeatherItems.length === 0
    ? dayWeatherItems[0]
    : {
      temperature: dayWeatherItems.reduce<number | undefined>((max, { temperature }) => (temperature === undefined || (max ?? -Infinity) > temperature ? max : temperature), undefined),
      weatherLabel: closestToNoon(dayWeatherItems, (item) => Number(item.label.slice(0, 2)))?.weatherLabel,
    };
  const midTermWeather = context.weatherMidTermItems?.find((item) => item.date === selectedDate);
  const predictionIndex = context.prediction?.future_dates?.findIndex((date) => date === selectedDate) ?? -1;
  const predictedPm10 = predictionIndex >= 0 ? toNumber(context.prediction?.predictions?.[predictionIndex]) : undefined;
  const midTermTemperature = toNumber(midTermWeather?.maxTemperature) ?? toNumber(midTermWeather?.minTemperature);

  return {
    pm10: hourlyDust?.value ?? (selectedDate === context.todayDateLabel ? context.currentPm10 : undefined) ?? predictedPm10,
    temperature: hourlyWeather?.temperature ?? (selectedDate === context.todayDateLabel ? context.weather?.temperature : undefined) ?? midTermTemperature,
    weatherLabel: hourlyWeather?.weatherLabel ?? (selectedDate === context.todayDateLabel ? context.weather?.label : undefined) ?? midTermWeather?.weatherPm ?? midTermWeather?.weatherAm,
  };
}

// Keep all calendar and home guide risk decisions on one shared evaluator path.
export function buildCalendarRiskByEvent(events: CalendarEvent[], context: CalendarForecastContext): Record<string, CalendarRiskResult> {
  return Object.fromEntries(events.map((event) => [
    event.id,
    (() => {
      const locationForecast = context.eventLocationForecasts?.[calendarEventLocationKey(event)];
      const selectedLocationName = [event.locationCity, event.locationRegion].filter(Boolean).join(' ') || event.location || '\uC120\uD0DD\uD55C \uC9C0\uC5ED';
      const locationBasis = locationForecast
        ? `선택 장소: ${selectedLocationName} 기준`
        : event.location
          ? '현재 지역 기준'
          : undefined;
      // 선택 장소 예보가 있으면 그 장소 값만 씁니다. 빈 값을 홈 지역 값으로 채우면 '선택 장소 기준'이라 적고 다른 지역 수치로 판단하게 됩니다.
      const source = locationForecast ?? {
        currentPm10: context.currentPm10,
        dustItems: context.hourlyItems,
        prediction: context.prediction,
        weather: context.weather,
        weatherHourlyItems: context.weatherHourlyItems,
        weatherMidTermItems: context.weatherMidTermItems,
      };
      return evaluateCalendarEventRisk(context.sensitiveMode ? { ...event, sensitive: true } : event, {
        currentPm10: source.currentPm10,
        dustItems: source.dustItems,
        locationBasis,
        prediction: source.prediction,
        todayDateLabel: context.todayDateLabel,
        weather: source.weather,
        weatherItems: source.weatherHourlyItems,
        weatherMidTermItems: source.weatherMidTermItems,
        whoDust: context.whoDust,
      });
    })(),
  ]));
}

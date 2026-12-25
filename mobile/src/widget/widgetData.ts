import { getHolidays, getOptionalCurrentDust } from '../api/dustEndpoints';
import { evaluateCalendarEventRisk } from '../components/calendar/calendarRiskEvaluator';
import { isDateInEventRange } from '../components/calendar/calendarUtils';
import { dailyWeatherByDate } from '../components/calendar/calendarWeatherRisk';
import { weatherIconKind, type WeatherIconKind } from '../components/shared/WeatherIcon';
import { getAirQualityMeta } from '../features/airQuality/airQualityGrade';
import { parseHolidayCache, parseHolidayItems, replaceHolidayYear } from '../features/calendar/holidayData';
import { fetchDashboardWeather } from '../features/dashboard/dashboardService';
import { loadHolidayCache, loadStoredAppState, loadWidgetLooks, loadWidgetMonthPrefs, loadWidgetSnapshot, saveHolidayCache, saveWidgetSnapshot, type WidgetLook, type WidgetMonthPrefs } from '../storage/appStorage';
import type { CalendarEvent } from '../types/calendar';
import type { CurrentDustItem } from '../types/dust';
import { toIsoDate } from '../utils/date';
import { toNumber } from '../utils/format';
import type { WidgetIconName } from './widgetIcons';
import { buildWidgetMonth, keepLastWeather, pickNextEvent, shortRegionLabel, widgetBackground, widgetRiskIcon, widgetRiskLine, widgetSuggestionLine, widgetWeatherIcon, type WidgetBackground, type WidgetMonthCell } from './widgetSummary';

export type WidgetData = {
  background: WidgetBackground;
  // 4×4 달력 위젯용 한 달(설정에서 고른 달·색·투명도 포함). 날씨 그림은 예보가 있는 날(약 10일)만.
  month?: WidgetMonthPrefs & { cells: WidgetMonthCell[]; title: string; today: string };
  dustLabel: string;
  // 오늘 일정이 있었지만 모두 끝났음('없어요' 대신 '끝났어요').
  eventsDone?: boolean;
  // 작은 위젯 크기별 색·투명도(위젯 이름 → 설정). 없으면 자동·0%.
  looks?: Record<string, WidgetLook>;
  nextEvent?: { riskIcon: WidgetIconName; riskLine: string; suggestionLine: string; time: string; title: string };
  regionLabel: string;
  temperature?: number;
  weatherIcon: WidgetIconName;
  weatherLabel: string;
  // 날씨를 받은 시각(HH:MM). 위젯에 '· 14:30'처럼 적어 언제 날씨인지 알 수 있게 한다.
  weatherTime?: string;
};

type DailyWeather = Record<string, { kind: WeatherIconKind } | undefined>;

// 보여 줄 해의 공휴일이 저장돼 있지 않으면 서버에 한 번 묻는다. 안 되면 있는 것만 쓴다.
async function holidaysFor(year: number) {
  const cached = parseHolidayCache(await loadHolidayCache());
  if (Object.keys(cached).some((date) => date.startsWith(`${year}-`))) return cached;
  try {
    const fresh = parseHolidayItems((await getHolidays(year)).items);
    if (!Object.keys(fresh).length) return cached;
    const next = replaceHolidayYear(cached, year, fresh);
    void saveHolidayCache(next);
    return next;
  } catch {
    return cached;
  }
}

async function buildMonth(events: CalendarEvent[], daily: DailyWeather, now: Date): Promise<WidgetData['month']> {
  const prefs = await loadWidgetMonthPrefs();
  const holidays = await holidaysFor(new Date(now.getFullYear(), now.getMonth() + prefs.offset, 1).getFullYear());
  return { ...buildWidgetMonth(events, daily, now, { holidays, offset: prefs.offset }), ...prefs };
}

// 달력 위젯의 달 넘기기처럼 바로 다시 그려야 할 때: 날씨는 마지막으로 받은 값을 쓰고 일정·설정만 새로 읽는다.
export async function loadWidgetDataQuick(): Promise<WidgetData | null> {
  const snapshot = await loadWidgetSnapshot() as { base?: Omit<WidgetData, 'month'>; daily?: DailyWeather } | null;
  if (!snapshot?.base || !snapshot.daily) return loadWidgetData();
  const state = await loadStoredAppState();
  return { ...snapshot.base, looks: await loadWidgetLooks(), month: await buildMonth(state.calendarEvents, snapshot.daily, new Date()) };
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

  const todayEvents = state.calendarEvents.filter((item) => isDateInEventRange(today, item));
  const event = pickNextEvent(todayEvents, today, now);
  const whoDust = state.outfitSettings.whoDustStandard;
  // 민감군 모드면 앱처럼 모든 일정을 민감군으로 판단한다.
  const sensitive = state.outfitSettings.sensitiveMode || event?.sensitive === true;
  // 앱 일정 화면과 같은 판단(현재 지역 기준)을 쓴다. 장소별 예보까지는 받지 않는다.
  const risk = event && evaluateCalendarEventRisk({ ...event, sensitive }, {
    currentPm10: dustValue,
    todayDateLabel: today,
    weather,
    weatherItems: weatherData?.hourlyItems,
    whoDust,
  });
  const kind = weatherIconKind(weather?.label, weather?.windSpeed);
  const daily: DailyWeather = dailyWeatherByDate({
    todayDateLabel: today,
    weatherHourlyItems: weatherData?.hourlyItems,
    weatherMidTermItems: weatherData?.midTermItems,
  });
  const background = widgetBackground(kind, now.getHours());
  const base: Omit<WidgetData, 'month'> = {
    background,
    dustLabel: getAirQualityMeta('pm10', dustValue, whoDust).label,
    eventsDone: !event && todayEvents.length > 0,
    nextEvent: event && risk ? {
      riskIcon: widgetRiskIcon(risk),
      riskLine: widgetRiskLine(risk, whoDust, sensitive),
      suggestionLine: widgetSuggestionLine(risk),
      time: event.time,
      title: event.title,
    } : undefined,
    regionLabel: shortRegionLabel(region.name || region.label || region.region),
    temperature: weather?.temperature,
    weatherIcon: widgetWeatherIcon(kind, background),
    weatherLabel: weather?.label ?? '',
    weatherTime: weather?.label ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` : undefined,
  };
  const last = await loadWidgetSnapshot().catch(() => null) as { base?: Omit<WidgetData, 'month'>; daily?: DailyWeather; savedAt?: number } | null;
  const kept = keepLastWeather({ base, daily }, { dust: dustValue === undefined, weather: !weather?.label }, last, now.getTime());
  // 날씨·먼지를 다 새로 받았을 때만 저장 시각을 새로 한다(옛 값을 3시간 넘게 끌고 가지 않게).
  const complete = !!weather?.label && dustValue !== undefined;
  void saveWidgetSnapshot({ ...kept, savedAt: complete || !last?.savedAt ? now.getTime() : last.savedAt });
  return { ...kept.base, looks: await loadWidgetLooks(), month: await buildMonth(state.calendarEvents, kept.daily, now) };
}


import type { HourlyDustItem, PastDustItem } from '../../types/dust';
import type { WeatherState } from '../../types/weather';
import { semanticColors } from '../../theme/semanticColors';
import { toNumber } from '../../utils/format';
import { getWeatherVisualKind } from '../../utils/weather';
import { airQualityThresholds, getAirQualityMeta } from '../airQuality/airQualityGrade';

export type HomeMetricSlide = {
  comparison: string;
  // 체감온도(반올림한 정수). 기온 칸에만.
  feelsLike?: number;
  gaugeSize: number;
  label: string;
  progress: number;
  status: string;
  title: string;
  // '오늘 최저 14° · 최고 20°'. 오늘 값이 둘 이상 있을 때만.
  todayRange?: string;
  tone: string;
  unit: string;
  value: string;
};

type BuildHomeMetricSlidesInput = {
  currentO3?: number;
  currentPm10?: number;
  currentPm25?: number;
  gaugeSize: number;
  pastItems: PastDustItem[];
  // 강수량 칸의 비 소식 한 줄(rainOutlookText). 없으면 어제와 비교한다.
  rainOutlook?: string;
  todayDateLabel: string;
  // 오늘 시간별 기온(지난 실측 + 남은 예보), 오늘 시간별 미세먼지(측정 + 예측).
  todayDustItems?: HourlyDustItem[];
  todayTemperatures?: number[];
  // 내일 시간별 기온 예보. 있으면 기온 칸 아래 줄을 '오늘 6~10° · 내일 5~11°'로.
  tomorrowTemperatures?: number[];
  weather?: WeatherState | null;
  // 설정에서 WHO 미세먼지 기준을 골랐을 때.
  whoDust?: boolean;
  yesterdayWeather?: WeatherState | null;
};

// 날씨 값은 '좋음·나쁨'으로 매기면 뜻이 애매해서(기온 16 좋음?) 체감 낱말로 보여 준다. 등급(좋음·보통)은 대기질에만 쓴다.
type MetricStatus = { status: string; tone: string };
const TONE = { caution: semanticColors.weather.caution.tone, danger: semanticColors.weather.danger.tone, normal: semanticColors.weather.normal.tone };
const UNKNOWN: MetricStatus = { status: '확인 중', tone: semanticColors.weather.unavailable.tone };

// [이 값 미만이면, 낱말, 색] 순서로 본다. 마지막 칸은 그 위 전부.
function bandStatus(value: number | undefined, bands: [number, string, keyof typeof TONE][]): MetricStatus {
  if (typeof value !== 'number') return UNKNOWN;
  const [, status, tone] = bands.find(([limit]) => value < limit) ?? bands[bands.length - 1];
  return { status, tone: TONE[tone] };
}

// 추운 쪽은 파랑(주황·빨강은 더위로 읽힘).
export const temperatureStatus = (value?: number) => bandStatus(value, [[0, '매우 추움', 'normal'], [5, '추움', 'normal'], [12, '쌀쌀함', 'normal'], [20, '선선함', 'normal'], [27, '따뜻함', 'normal'], [32, '더움', 'caution'], [Infinity, '매우 더움', 'danger']]);
export const humidityStatus = (value?: number) => bandStatus(value, [[30, '건조', 'caution'], [40, '보통', 'normal'], [61, '쾌적', 'normal'], [71, '보통', 'normal'], [Infinity, '습함', 'caution']]);
export const windStatus = (value?: number) => bandStatus(value, [[4, '잔잔함', 'normal'], [8, '바람 조금', 'normal'], [13, '바람 강함', 'caution'], [Infinity, '매우 강함', 'danger']]);
export const rainStatus = (value?: number) => bandStatus(value, [[0.1, '비 없음', 'normal'], [1, '약한 비', 'normal'], [5, '비', 'caution'], [Infinity, '많은 비', 'danger']]);

// 겨울 체감온도. 옷차림 추천(서버 aggregation.py의 wind_chill)과 같은 식·조건이라 숫자가 서로 맞는다.
// 기온과 같아도 늘 보여 준다(12-23 사용자 결정).
// shortcut: 10°가 넘으면 기온 그대로, 서버에 여름 체감 식이 생기면 여기도 맞추기.
export function feelsLike(temperature?: number, windSpeed?: number) {
  if (temperature === undefined) return undefined;
  if (windSpeed === undefined || temperature > 10 || windSpeed < 1.3) return Math.round(temperature);
  const wind = (windSpeed * 3.6) ** 0.16;
  return Math.round(13.12 + 0.6215 * temperature - 11.37 * wind + 0.3965 * temperature * wind);
}

function gaugeProgress(value: number | undefined, max: number) {
  return typeof value === 'number' ? Math.max(0.04, Math.min(1, Math.abs(value) / max)) : 0.04;
}

function metricValue(value: string | number | null | undefined, decimals: number) {
  const numericValue = toNumber(value);
  return typeof numericValue === 'number' ? numericValue.toFixed(decimals) : '-';
}

function yesterdayComparison(current: number | undefined, yesterday: number | undefined, unit: string, decimals = 0) {
  if (typeof current !== 'number' || typeof yesterday !== 'number') return '어제 비교 데이터 없음';
  const difference = current - yesterday;
  const roundedDifference = Number(Math.abs(difference).toFixed(decimals));
  if (roundedDifference === 0) return '어제와 같아요';
  return `어제보다 ${roundedDifference}${unit} ${difference > 0 ? '높아요' : '낮아요'}`;
}

// 기온 칸 아래 줄: 내일 예보가 있으면 오늘과 나란히 짧게(한 줄에 들어가게), 없으면 오늘 최저·최고만.
export function temperatureRangeText(today: number[], tomorrow: number[]) {
  if (tomorrow.length < 2) return todayRangeText(today.map((value) => ({ value })), '°');
  const range = (values: number[]) => `${Math.round(Math.min(...values))}~${Math.round(Math.max(...values))}°`;
  return today.length >= 2 ? `오늘 ${range(today)} · 내일 ${range(tomorrow)}` : `내일 ${range(tomorrow)}`;
}

// 오늘 최저·최고 문구. 미세먼지처럼 시각이 중요한 값은 최고일 때 시각을 붙인다.
export function todayRangeText(points: { hour?: number; value: number }[], unit: string) {
  if (points.length < 2) return undefined;
  const low = points.reduce((best, point) => (point.value < best.value ? point : best));
  const high = points.reduce((best, point) => (point.value > best.value ? point : best));
  const highHour = high.hour === undefined ? '' : ` (${high.hour}시)`;
  return `오늘 최저 ${Math.round(low.value)}${unit} · 최고 ${Math.round(high.value)}${unit}${highHour}`;
}

function todayDustPoints(items: HourlyDustItem[], todayDateLabel: string, key: 'pm10Value' | 'pm25Value') {
  const byHour = new Map<number, number>();
  items.forEach((item) => {
    const date = item.date || item.measuredAt?.slice(0, 10);
    const hour = Number(item.hour?.slice(0, 2) || item.measuredAt?.slice(11, 13));
    const value = toNumber(item[key]);
    // 같은 시각에 측정과 예측이 함께 있으면 먼저 온 것(측정)을 쓴다.
    if (date === todayDateLabel && Number.isFinite(hour) && typeof value === 'number' && !byHour.has(hour)) byHour.set(hour, value);
  });
  return [...byHour].map(([hour, value]) => ({ hour, value }));
}

// 비 소식 한 줄(배너 강수량 칸): 지금 비·눈이 오면 언제 그치는지, 아니면 언제부터 오는지 앞으로 24시간 안에서 찾는다.
// 날씨 이름·강수량이 비·눈이거나 강수확률이 60% 이상이면 온다고 본다(시간별 예보의 '22시~내일 10시 비'와 같은 기준, 12-24 사용자 결정). 남은 예보가 세 시간도 안 되면 말하지 않는다(어제와 비교로 돌아감).
type OutlookHour = { date: string; hour: string; label?: string; rainMm?: number; rainProbability?: number };
export function isWetHour({ label, rainMm, rainProbability }: Pick<OutlookHour, 'label' | 'rainMm' | 'rainProbability'>) {
  const kind = getWeatherVisualKind(label);
  return kind === 'rain' || kind === 'snow' || (rainMm ?? 0) > 0 || (rainProbability ?? 0) >= 60;
}
export function rainOutlookText(items: OutlookHour[], now: Date, current?: { label?: string; rainMm?: number }) {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  const ahead = items.filter((item) => {
    const gap = new Date(`${item.date}T${item.hour.slice(0, 2)}:00:00`).getTime() - start.getTime();
    // 지금 시각은 반 넘게 지났으면 뺌(firstOpenHour와 같은 기준)
    return gap >= (now.getMinutes() >= 30 ? 3600000 : 0) && gap <= 24 * 3600000;
  });
  if (ahead.length < 3) return undefined;
  const when = (item: OutlookHour) => {
    const hour = Number(item.hour.slice(0, 2));
    // 0시는 그 전날 '밤 12시'로 말한다.
    const day = new Date(`${item.date}T12:00:00`);
    if (hour === 0) day.setDate(day.getDate() - 1);
    const part = hour === 0 ? '밤' : hour < 6 ? '새벽' : hour < 9 ? '아침' : hour < 12 ? '오전' : hour === 12 ? '낮' : hour < 18 ? '오후' : hour < 21 ? '저녁' : '밤';
    return `${day.getDate() === now.getDate() ? '' : '내일 '}${part} ${hour % 12 || 12}시`;
  };
  // [은/는, 이/가]: 비는·비가, 눈은·눈이, 진눈깨비나 '비/눈'은 비·눈은·비·눈이.
  const words = (label = '') => {
    const name = label.includes('눈') ? (label.includes('비') ? '비·눈' : '눈') : '비';
    return name === '비' ? ['비는', '비가'] : [`${name}은`, `${name}이`];
  };
  // 지금 오는지는 실측 강수량이나 지금 날씨 이름(배너 비·눈 효과와 같은 기준)으로 본다.
  const nowKind = getWeatherVisualKind(current?.label);
  if ((current?.rainMm ?? 0) >= 0.1 || nowKind === 'rain' || nowKind === 'snow') {
    const [topic, subject] = words(current?.label);
    const stop = ahead.find((item) => !isWetHour(item));
    return stop ? `${topic} ${when(stop)}쯤 그쳐요` : `${when(ahead[ahead.length - 1])}까지 ${subject} 계속 와요`;
  }
  // 지금 안 오면 이번 시각은 확률만으로 '온다'고 하지 않는다(forecastHour의 현재 칸과 같은 기준).
  const isNow = (item: OutlookHour) => new Date(`${item.date}T${item.hour.slice(0, 2)}:00:00`).getTime() === start.getTime();
  const first = ahead.findIndex((item) => isWetHour(isNow(item) ? { ...item, rainProbability: undefined } : item));
  if (first >= 0) {
    // 첫 칸이 확률만 높은 '흐림'이면 비인지 눈인지는 이어지는 비·눈 칸에서 본다.
    const dry = ahead.findIndex((item, index) => index > first && !isWetHour(item));
    const named = ahead.slice(first, dry < 0 ? undefined : dry).find(({ label }) => ['rain', 'snow'].includes(getWeatherVisualKind(label)));
    return `${when(ahead[first])}쯤부터 ${words(named?.label)[1]} 와요`;
  }
  // 옷차림은 확률 30%부터 우산을 권한다(서버 rule_engine). '소식이 없어요'라고 하면 서로 어긋나 보여 확률을 말한다.
  const likely = ahead.reduce((best, item) => ((item.rainProbability ?? 0) > (best.rainProbability ?? 0) ? item : best));
  if ((likely.rainProbability ?? 0) >= 30) return `${when(likely)} 비 올 확률 ${likely.rainProbability}%예요`;
  return `${when(ahead[ahead.length - 1])}까지 비·눈 소식이 없어요`;
}

export function buildHomeMetricSlides({ currentO3, currentPm10, currentPm25, gaugeSize, pastItems, rainOutlook, todayDateLabel, todayDustItems = [], todayTemperatures = [], tomorrowTemperatures = [], weather, whoDust = false, yesterdayWeather }: BuildHomeMetricSlidesInput): HomeMetricSlide[] {
  const yesterdayDate = new Date(`${todayDateLabel}T12:00:00`);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayDateKey = [yesterdayDate.getFullYear(), String(yesterdayDate.getMonth() + 1).padStart(2, '0'), String(yesterdayDate.getDate()).padStart(2, '0')].join('');
  const yesterdayDust = pastItems.find((item) => item.msurDt.replace(/\D/g, '').slice(0, 8) === yesterdayDateKey);
  const yesterdayPm10 = toNumber(yesterdayDust?.pm10Value);
  const yesterdayPm25 = toNumber(yesterdayDust?.pm25Value);
  const yesterdayO3 = toNumber(yesterdayDust?.o3Value);
  const temperature = temperatureStatus(weather?.temperature);
  const humidity = humidityStatus(weather?.humidity);
  const wind = windStatus(weather?.windSpeed);
  const rain = rainStatus(weather?.rainMm);
  const pm10 = getAirQualityMeta('pm10', currentPm10, whoDust);
  const pm25 = getAirQualityMeta('pm25', currentPm25, whoDust);
  const o3 = getAirQualityMeta('o3', currentO3);
  return [
    { comparison: yesterdayComparison(weather?.temperature, yesterdayWeather?.temperature, '°'), feelsLike: feelsLike(weather?.temperature, weather?.windSpeed), gaugeSize, label: '기온', todayRange: temperatureRangeText(todayTemperatures, tomorrowTemperatures), progress: gaugeProgress(weather?.temperature, 40), status: temperature.status, title: weather?.label ? `기온 · ${weather.label}` : '기온', tone: temperature.tone, unit: '°', value: metricValue(weather?.temperature, 0) },
    { comparison: yesterdayComparison(weather?.humidity, yesterdayWeather?.humidity, '%'), gaugeSize, label: '습도', progress: gaugeProgress(weather?.humidity, 100), status: humidity.status, title: '습도', tone: humidity.tone, unit: '%', value: metricValue(weather?.humidity, 0) },
    { comparison: yesterdayComparison(weather?.windSpeed, yesterdayWeather?.windSpeed, 'm/s', 1), gaugeSize, label: '풍속', progress: gaugeProgress(weather?.windSpeed, 20), status: wind.status, title: '풍속', tone: wind.tone, unit: 'm/s', value: metricValue(weather?.windSpeed, 1) },
    { comparison: rainOutlook ?? yesterdayComparison(weather?.rainMm, yesterdayWeather?.rainMm, 'mm', 1), gaugeSize, label: '강수량', progress: gaugeProgress(weather?.rainMm, 20), status: rain.status, title: '강수량', tone: rain.tone, unit: 'mm', value: metricValue(weather?.rainMm, 1) },
    { comparison: yesterdayComparison(currentPm10, yesterdayPm10, '㎍/m³'), gaugeSize, label: 'PM10', todayRange: todayRangeText(todayDustPoints(todayDustItems, todayDateLabel, 'pm10Value'), ''), progress: gaugeProgress(currentPm10, airQualityThresholds('pm10', whoDust)[2]), status: pm10.label, title: '미세먼지', tone: pm10.tone, unit: 'µg/m³', value: metricValue(currentPm10, 0) },
    { comparison: yesterdayComparison(currentPm25, yesterdayPm25, '㎍/m³'), gaugeSize, label: 'PM2.5', todayRange: todayRangeText(todayDustPoints(todayDustItems, todayDateLabel, 'pm25Value'), ''), progress: gaugeProgress(currentPm25, airQualityThresholds('pm25', whoDust)[2]), status: pm25.label, title: '초미세먼지', tone: pm25.tone, unit: 'µg/m³', value: metricValue(currentPm25, 0) },
    { comparison: yesterdayComparison(currentO3, yesterdayO3, 'ppm', 3), gaugeSize, label: 'O3', progress: gaugeProgress(currentO3, 0.15), status: o3.label, title: '오존', tone: o3.tone, unit: 'ppm', value: metricValue(currentO3, 3) },
  ];
}

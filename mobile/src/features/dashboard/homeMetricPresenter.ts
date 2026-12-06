import type { PastDustItem } from '../../types/dust';
import type { WeatherState } from '../../types/weather';
import { semanticColors } from '../../theme/semanticColors';
import { toNumber } from '../../utils/format';
import { getAirQualityMeta } from '../airQuality/airQualityGrade';

export type HomeMetricSlide = {
  comparison: string;
  gaugeSize: number;
  label: string;
  progress: number;
  status: string;
  title: string;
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
  todayDateLabel: string;
  weather?: WeatherState | null;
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

export const temperatureStatus = (value?: number) => bandStatus(value, [[0, '매우 추움', 'danger'], [5, '추움', 'caution'], [12, '쌀쌀함', 'normal'], [20, '선선함', 'normal'], [27, '따뜻함', 'normal'], [32, '더움', 'caution'], [Infinity, '매우 더움', 'danger']]);
export const humidityStatus = (value?: number) => bandStatus(value, [[30, '건조', 'caution'], [40, '보통', 'normal'], [61, '쾌적', 'normal'], [71, '보통', 'normal'], [Infinity, '습함', 'caution']]);
export const windStatus = (value?: number) => bandStatus(value, [[4, '잔잔함', 'normal'], [8, '바람 조금', 'normal'], [13, '바람 강함', 'caution'], [Infinity, '매우 강함', 'danger']]);
export const rainStatus = (value?: number) => bandStatus(value, [[0.1, '비 없음', 'normal'], [1, '약한 비', 'normal'], [5, '비', 'caution'], [Infinity, '많은 비', 'danger']]);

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

export function buildHomeMetricSlides({ currentO3, currentPm10, currentPm25, gaugeSize, pastItems, todayDateLabel, weather, yesterdayWeather }: BuildHomeMetricSlidesInput): HomeMetricSlide[] {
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
  const pm10 = getAirQualityMeta('pm10', currentPm10);
  const pm25 = getAirQualityMeta('pm25', currentPm25);
  const o3 = getAirQualityMeta('o3', currentO3);
  return [
    { comparison: yesterdayComparison(weather?.temperature, yesterdayWeather?.temperature, '°'), gaugeSize, label: '기온', progress: gaugeProgress(weather?.temperature, 40), status: temperature.status, title: weather?.label ? `기온 · ${weather.label}` : '기온', tone: temperature.tone, unit: '°', value: metricValue(weather?.temperature, 0) },
    { comparison: yesterdayComparison(weather?.humidity, yesterdayWeather?.humidity, '%p'), gaugeSize, label: '습도', progress: gaugeProgress(weather?.humidity, 100), status: humidity.status, title: '습도', tone: humidity.tone, unit: '%', value: metricValue(weather?.humidity, 0) },
    { comparison: yesterdayComparison(weather?.windSpeed, yesterdayWeather?.windSpeed, 'm/s', 1), gaugeSize, label: '풍속', progress: gaugeProgress(weather?.windSpeed, 20), status: wind.status, title: '풍속', tone: wind.tone, unit: 'm/s', value: metricValue(weather?.windSpeed, 1) },
    { comparison: yesterdayComparison(weather?.rainMm, yesterdayWeather?.rainMm, 'mm', 1), gaugeSize, label: '강수량', progress: gaugeProgress(weather?.rainMm, 20), status: rain.status, title: '강수량', tone: rain.tone, unit: 'mm', value: metricValue(weather?.rainMm, 1) },
    { comparison: yesterdayComparison(currentPm10, yesterdayPm10, '㎍/m³'), gaugeSize, label: 'PM10', progress: gaugeProgress(currentPm10, 150), status: pm10.label, title: '미세먼지', tone: pm10.tone, unit: 'µg/m³', value: metricValue(currentPm10, 0) },
    { comparison: yesterdayComparison(currentPm25, yesterdayPm25, '㎍/m³'), gaugeSize, label: 'PM2.5', progress: gaugeProgress(currentPm25, 75), status: pm25.label, title: '초미세먼지', tone: pm25.tone, unit: 'µg/m³', value: metricValue(currentPm25, 0) },
    { comparison: yesterdayComparison(currentO3, yesterdayO3, 'ppm', 3), gaugeSize, label: 'O3', progress: gaugeProgress(currentO3, 0.15), status: o3.label, title: '오존', tone: o3.tone, unit: 'ppm', value: metricValue(currentO3, 3) },
  ];
}

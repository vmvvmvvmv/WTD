import type { HourlyDustItem } from '../../types/dust';
import { airQualityThresholds, getAirQualityMeta } from '../airQuality/airQualityGrade';
import type { WeatherHourlyItem } from '../../types/weather';
import { toNumber } from '../../utils/format';
import { calculateOutingIndex, isRainyWeather, isThunderWeather } from '../outing/outingIndex';

export type BestOutingWindow = {
  startHour: number;
  endHour: number;
  weatherLabel?: string;
  temperature?: number;
  pm10?: number;
};

// 시간마다 바깥에 있기 좋은 정도. good은 산책하기 좋은 시간으로 고를 수 있는 시간, bad는 비·천둥이거나 미세먼지 나쁨.
export type OutingHour = {
  // level이 bad인 까닭
  badReason?: '비' | '눈' | '천둥' | '미세먼지 나쁨';
  // 기온·강수확률·바람을 이어서 본 쾌적함(클수록 좋음). 같은 점수끼리 견줄 때 씀
  comfort: number;
  hour: number;
  level: 'good' | 'watch' | 'bad';
  pm10?: number;
  score: number;
  temperature?: number;
  weatherLabel?: string;
};

const FIRST_HOUR = 6;
const LAST_START_HOUR = 21; // 21~22시가 마지막 창
const GOOD_SCORE = 62;

// 남은 시간을 볼 때 첫 시각: 반 넘게 지난 시각(3시 40분의 3시)은 지난 것으로 봄.
// 배너·일정 가이드·산책 시간·옷차림(서버)이 모두 이 기준이라 '3시 비'와 '6시부터 비'가 엇갈리지 않음.
export const firstOpenHour = (now: Date) => now.getHours() + (now.getMinutes() >= 30 ? 1 : 0);

// '비가 온다'고 말하는 글에 쓰는 예보: 이번 시각은 강수확률을 빼서 안 오는데 지금부터 비로 나오지 않게 한다(forecastHour의 현재 칸과 같은 기준).
// 산책 시간 추천에는 쓰지 않는다(비 올 확률이 높은 지금을 나가기 좋다고 하지 않게).
export const withoutNowRainChance = (items: WeatherHourlyItem[], todayDateLabel: string, clockHour: number) => items
  .map((item) => (dateOf(item) === todayDateLabel && hourOf(item) === clockHour ? { ...item, rain_probability: undefined } : item));

function hourOf(item: { hour?: string; measuredAt?: string }) {
  const text = item.hour?.slice(0, 2) || item.measuredAt?.slice(11, 13);
  const hour = Number(text);
  return text && Number.isFinite(hour) ? hour : undefined;
}

function dateOf(item: { date?: string; measuredAt?: string }) {
  return item.date || item.measuredAt?.slice(0, 10) || '';
}

// 오늘 시간마다 외출 지수와 등급. 민감군이면 미세먼지 '보통'(30 초과)인 시간도 좋은 시간에서 뺍니다.
export function outingHours({ dustItems, fallbackPm10, sensitive = false, todayDateLabel, weatherItems, whoDust = false }: {
  dustItems: HourlyDustItem[];
  fallbackPm10?: number;
  sensitive?: boolean;
  todayDateLabel: string;
  weatherItems: WeatherHourlyItem[];
  whoDust?: boolean;
}): OutingHour[] {
  // 민감군은 '좋음'까지, 아니면 '보통'까지(환경공단 30·80, WHO 30·50).
  const [dustGoodMax, dustModerateMax] = airQualityThresholds('pm10', whoDust);
  const dustLimit = sensitive ? dustGoodMax : dustModerateMax;
  const dustByHour = new Map<number, number>();
  dustItems.forEach((item) => {
    const hour = hourOf(item);
    const pm10 = toNumber(item.pm10Value);
    if (dateOf(item) === todayDateLabel && hour !== undefined && pm10 !== undefined) dustByHour.set(hour, pm10);
  });

  const hours = new Map<number, OutingHour>();
  weatherItems.forEach((item) => {
    const hour = hourOf(item);
    if (dateOf(item) !== todayDateLabel || hour === undefined) return;
    const pm10 = dustByHour.get(hour) ?? fallbackPm10;
    const rainMm = toNumber(item.rain_mm);
    const rainProbability = toNumber(item.rain_probability);
    const temperature = toNumber(item.temperature);
    const windSpeed = toNumber(item.wind_speed);
    const score = calculateOutingIndex({ pm10, rainMm, rainProbability, temperature, weatherLabel: item.label, windSpeed });
    if (score === undefined) return;
    // 외출 지수는 비에 16점만 깎아 '좋음'에 남을 수 있어, 비·천둥 시간은 따로 뺍니다.
    const wet = isRainyWeather(item.label) || isThunderWeather(item.label) || (rainMm ?? 0) > 0 || (rainProbability ?? 0) >= 60;
    const badReason = isThunderWeather(item.label) ? '천둥' : wet ? (/눈|snow/i.test(item.label ?? '') ? '눈' : '비') : (pm10 ?? 0) > dustModerateMax ? '미세먼지 나쁨' : undefined;
    const level = badReason ? 'bad' : score < GOOD_SCORE || (pm10 ?? 0) > dustLimit ? 'watch' : 'good';
    // 16~24°에서 멀수록, 비 올 확률과 바람이 클수록 덜 쾌적함
    const comfort = -Math.max(0, 16 - (temperature ?? 20), (temperature ?? 20) - 24) / 25 - (rainProbability ?? 0) / 300 - (windSpeed ?? 0) / 40;
    hours.set(hour, { badReason, comfort, hour, level, pm10, score, temperature, weatherLabel: item.label });
  });
  return [...hours.values()].sort((a, b) => a.hour - b.hour);
}

// 오늘 남은 시간 중 외출 지수가 가장 좋은 연속 2시간(없으면 1시간)을 고릅니다. 지수가 같으면 더 쾌적한 쪽.
export function findBestOutingWindow({ hours, nowHour }: {
  hours: OutingHour[];
  nowHour: number;
}): BestOutingWindow | null {
  const good = new Map(hours.filter((item) => item.level === 'good' && item.hour >= Math.max(nowHour, FIRST_HOUR) && item.hour <= LAST_START_HOUR).map((item) => [item.hour, item]));

  let best: { comfort: number; first: OutingHour; length: number; score: number } | null = null;
  for (const first of good.values()) {
    const second = good.get(first.hour + 1);
    const next = {
      comfort: Math.min(first.comfort, second?.comfort ?? first.comfort),
      first,
      length: second ? 2 : 1,
      score: Math.min(first.score, second?.score ?? first.score),
    };
    if (!best || (next.length - best.length || next.score - best.score || next.comfort - best.comfort) > 0) best = next;
  }
  if (!best) return null;
  const { first, length } = best;
  return { endHour: first.hour + length, pm10: first.pm10, startHour: first.hour, temperature: first.temperature, weatherLabel: first.weatherLabel };
}

// 등급 이름은 대기질 등급 표 하나를 쓴다(따로 두면 '매우나쁨'·'매우 나쁨'처럼 갈라짐).
export function dustGradeLabel(pm10?: number, whoDust = false) {
  return pm10 === undefined ? undefined : getAirQualityMeta('pm10', pm10, whoDust).label;
}

export function bestOutingWindowText(window: BestOutingWindow, whoDust = false) {
  const details = [
    window.weatherLabel,
    window.pm10 === undefined ? undefined : `미세먼지 ${dustGradeLabel(window.pm10, whoDust)}`,
    window.temperature === undefined ? undefined : `${Math.round(window.temperature)}°`,
  ].filter(Boolean).join(' · ');
  return { details, time: `${window.startHour}~${window.endHour}시` };
}

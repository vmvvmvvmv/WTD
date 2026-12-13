import { semanticColors } from '../../theme/semanticColors';

export type AirQualityMetric = 'pm10' | 'pm25' | 'o3' | 'no2';
export type AirQualityGrade = 'good' | 'moderate' | 'bad' | 'veryBad' | 'unavailable';

const AIR_QUALITY_THRESHOLDS: Record<AirQualityMetric, readonly [number, number, number]> = {
  pm10: [30, 80, 150],
  pm25: [15, 35, 75],
  o3: [0.03, 0.09, 0.15],
  no2: [0.03, 0.06, 0.2],
};

// 설정에서 WHO 기준을 고르면 미세먼지·초미세먼지만 흔히 쓰는 WHO 4단계 표로 나눕니다(오존·이산화질소는 그대로).
const WHO_DUST_THRESHOLDS = { pm10: [30, 50, 100], pm25: [15, 25, 50] } as const;

// 좋음·보통·나쁨의 끝값(이 값을 넘으면 다음 단계).
export function airQualityThresholds(metric: AirQualityMetric, who = false): readonly [number, number, number] {
  return who && (metric === 'pm10' || metric === 'pm25') ? WHO_DUST_THRESHOLDS[metric] : AIR_QUALITY_THRESHOLDS[metric];
}

// 이 값을 넘으면 '나쁨'(미세먼지 환경공단 80·WHO 50, 초미세먼지 35·25).
export function badAirAbove(metric: 'pm10' | 'pm25', who = false) {
  return airQualityThresholds(metric, who)[1];
}

const AIR_QUALITY_LABELS: Record<AirQualityGrade, string> = {
  good: '좋음',
  moderate: '보통',
  bad: '나쁨',
  veryBad: '매우 나쁨',
  unavailable: '대기 중',
};

export function getAirQualityGrade(metric: AirQualityMetric, value?: number, who = false): AirQualityGrade {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'unavailable';
  const [goodMax, moderateMax, badMax] = airQualityThresholds(metric, who);
  if (value <= goodMax) return 'good';
  if (value <= moderateMax) return 'moderate';
  if (value <= badMax) return 'bad';
  return 'veryBad';
}

export function getAirQualityMeta(metric: AirQualityMetric, value?: number, who = false) {
  const grade = getAirQualityGrade(metric, value, who);
  return {
    grade,
    label: AIR_QUALITY_LABELS[grade],
    ...semanticColors.airQuality[grade],
  };
}

// 지도 정보창에서 쓰는 등급 글자·색. 지도 표시 색이 서버의 환경공단 기준이라 설정과 상관없이 환경공단 기준으로 맞춥니다.
export function getPm10Label(value?: number) { return getAirQualityMeta('pm10', value).label; }
export function getPm25Label(value?: number) { return getAirQualityMeta('pm25', value).label; }
export function getO3Label(value?: number) { return getAirQualityMeta('o3', value).label; }
export function getPm10Tone(value?: number) { return getAirQualityMeta('pm10', value).tone; }
export function getPm25Tone(value?: number) { return getAirQualityMeta('pm25', value).tone; }
export function getO3Tone(value?: number) { return getAirQualityMeta('o3', value).tone; }

// 지도 정보창 PM10 막대 길이(0~100%).
export function getPm10Progress(value?: number) {
  if (typeof value !== 'number') return 0;
  return Math.max(4, Math.min(100, (value / 150) * 100));
}

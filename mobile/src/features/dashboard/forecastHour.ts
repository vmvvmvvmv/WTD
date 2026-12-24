import type { WeatherHourlyItem } from '../../types/weather';
import { toNumber } from '../../utils/format';
import { getWeatherVisualKind } from '../../utils/weather';
import { isWetHour, rainOutlookText } from './homeMetricPresenter';

// 서버 시간별 날씨를 시간별 예보 줄의 한 칸으로 바꿈(홈 배너·전국 지도 창이 같이 씀).
export function forecastHour(item: WeatherHourlyItem, index: number, todayDateLabel: string, now: Date) {
  const date = item.date || item.measuredAt?.slice(0, 10) || '';
  const hour = item.hour?.slice(0, 5) || item.measuredAt?.slice(11, 16) || '--:--';
  const isCurrent = date === todayDateLabel && Number(hour.slice(0, 2)) === now.getHours();
  const rainProbability = toNumber(item.rain_probability);
  const rainMm = toNumber(item.rain_mm);
  return {
    date,
    hour,
    isCurrent,
    // 비·눈이 예보됐거나 강수확률 60% 이상인 시간은 파란색으로 강조합니다.
    // 현재 칸은 확률로 정하지 않는다(안 오는데 '현재~ 비'로 나오지 않게).
    isRainy: isWetHour({ label: item.label, rainMm, rainProbability: isCurrent ? undefined : rainProbability }),
    key: `${date || item.measuredAt || 'hour'}-${item.hour || index}`,
    label: item.label || '날씨 확인 중',
    rainMm,
    rainProbability,
    temperature: toNumber(item.temperature),
    windSpeed: item.wind_speed,
    // 시간별 줄은 하루씩 보여서 날짜는 빼고 '3시'처럼 짧게 적는다.
    timeLabel: isCurrent ? '현재' : `${Number(hour.slice(0, 2))}시`,
  };
}

// 지금 비·눈이 오는지. 날씨 이름이 '흐림'이어도 강수량이 있으면 비로 봄.
export function wetNow(label?: string | null, rainMm?: number): 'rain' | 'snow' | undefined {
  const kind = getWeatherVisualKind(label ?? undefined);
  if (kind === 'rain' || kind === 'snow') return kind;
  return (rainMm ?? 0) >= 0.1 ? 'rain' : undefined;
}

// 예: '현재 비 1.5mm · 저녁 9시쯤 그쳐요'. 비·눈이 오지 않으면 빈 글자. 예보가 아직 없으면 앞부분만.
export function wetNowText(hours: ReturnType<typeof forecastHour>[], now: Date, label?: string, rainMm?: number) {
  const wet = wetNow(label, rainMm);
  if (!wet) return '';
  const name = wet === 'rain' ? '비' : label?.includes('비') ? '비·눈' : '눈';
  const outlook = rainOutlookText(hours, now, { label, rainMm })?.replace(/^[비·눈]+[는은] /, '');
  return [`현재 ${name}${wet === 'rain' && rainMm ? ` ${rainMm}mm` : ''}`, outlook].filter(Boolean).join(' · ');
}

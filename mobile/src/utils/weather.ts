export type WeatherVisualKind = 'clear' | 'cloudy' | 'rain' | 'snow';

export function getWeatherVisualKind(label?: string): WeatherVisualKind {
  if (label?.includes('눈')) return 'snow';
  if (label && /비|소나기|뇌우|강수|천둥|번개|낙뢰/.test(label)) return 'rain';
  if (label && /흐림|구름|안개/.test(label)) return 'cloudy';
  return 'clear';
}

// 하루를 대표하는 칸: 낮 12시에 가장 가까운 것(같으면 앞의 것). 홈 날짜별 예보·달력 칸·날짜 창이 같이 써서 같은 날 다른 날씨가 나오지 않게 한다.
export function closestToNoon<T>(items: T[], hourOf: (item: T) => number): T | undefined {
  const gap = (item: T) => Math.abs(hourOf(item) - 12);
  return items.reduce<T | undefined>((best, item) => (best === undefined || gap(item) < gap(best) ? item : best), undefined);
}

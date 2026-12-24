import type { StationDustItem } from '../../types/dust';

// 서버 /dust/weather/map-forecast/ 응답. grids의 t(기온)·l(labels 순번)·w(풍속)는 times와 같은 순서이고, 예보가 없는 시각은 null.
export type MapForecast = {
  grids: { l: (number | null)[]; t: (number | null)[]; w: (number | null)[] }[];
  labels: string[];
  stations: Record<string, number>;
  times: string[];
};
export type MapForecastWeather = { label?: string; temperature: number; windSpeed?: number };

const dateOf = (time: string) => new Date(time.replace(' ', 'T'));

// 지도 시간 자의 눈금: 0번은 현재, 그다음부터 아직 오지 않은 예보 시각.
export function mapForecastHours(forecast: MapForecast | null, now: Date) {
  return (forecast?.times ?? []).flatMap((time, index) => (dateOf(time) > now ? [{ date: dateOf(time), index }] : []));
}

export function mapForecastAt(forecast: MapForecast, station: StationDustItem, index: number): MapForecastWeather | null {
  if (station.lat == null || station.lng == null) return null;
  const grid = forecast.grids[forecast.stations[`${Number(station.lat).toFixed(4)},${Number(station.lng).toFixed(4)}`]];
  const temperature = grid?.t[index];
  if (temperature == null) return null;
  const label = grid.l[index];
  return { label: label == null ? undefined : forecast.labels[label], temperature, windSpeed: grid.w[index] ?? undefined };
}

// 자의 눈금 이름(0번은 현재). 날짜가 먼저고, 6시간마다의 시각은 다른 이름과 네 칸 이상 떨어질 때만(예보 끝쪽은 3시간 간격이라 붙음).
export function mapTickNames(dates: Date[]) {
  const names = ['현재', ...dates.map((date, index) => (date.getHours() === 0 && index >= 3 ? `${date.getDate()}일` : ''))];
  dates.forEach((date, index) => {
    if (date.getHours() % 6 === 0 && names.slice(Math.max(0, index - 2), index + 5).every((name) => !name)) names[index + 1] = `${date.getHours()}시`;
  });
  return names;
}

// 예: '오늘 23시', '24일(목) 17시'
export function mapHourText(date: Date, now: Date) {
  const day = date.toDateString() === now.toDateString() ? '오늘' : `${date.getDate()}일(${'일월화수목금토'[date.getDay()]})`;
  return `${day} ${date.getHours()}시`;
}

import { useMemo } from 'react';

import { airQualityThresholds, getPm10Label, getPm10Tone } from '../../features/airQuality/airQualityGrade';
import { wetNow } from '../../features/dashboard/forecastHour';
import { temperatureStatus } from '../../features/dashboard/homeMetricPresenter';
import { mapForecastAt, type MapForecast } from '../../features/regionMap/mapForecast';
import { NEIGHBOR_LANDS } from '../../features/regionMap/neighborLands';
import { hasDust, hasFreshTemperature, mapSpot, projectPoint, PROJECT_SOURCE, regionAt, regionStations, sidoBorders, type SggRegion, temperatureColor } from '../../features/regionMap/regionMap';
import { sggRegions } from '../../features/regionMap/sggRegions';
import { semanticColors } from '../../theme/semanticColors';
import type { StationDustItem } from '../../types/dust';
import type { WeatherState } from '../../types/weather';
import { toNumber } from '../../utils/format';
import type { HomeMapData } from '../home/HomeMapPreview';
import { flatIconSvg } from '../shared/flatIcons';
import { weatherIconKind } from '../shared/WeatherIcon';
import { buildRegionMapPage, type RegionMapPageLegend, type RegionMapPageValue, type RegionMapPageValues } from './regionMapPage';

const ALERT_ICONS = ['rain', 'snow', 'thunder', 'wind'] as const;
// 미세먼지 등급 색: 글자가 읽히게 등급 색을 옅게 하되 넷이 서로 또렷하게
const DUST_FILLS: Record<string, string> = {
  [semanticColors.airQuality.good.tone]: '#9FB4F5',
  [semanticColors.airQuality.moderate.tone]: '#9BD6B5',
  [semanticColors.airQuality.bad.tone]: '#F5BE7D',
  [semanticColors.airQuality.veryBad.tone]: '#EE8F9B',
};
const dustColor = (pm10: number) => DUST_FILLS[getPm10Tone(pm10)] ?? temperatureColor(null);
// 색 설명 띠의 칸 경계. 말은 홈 배너와 같은 기준(temperatureStatus·getPm10Label)에서 가져옴.
const TEMPERATURE_EDGES = [0, 5, 12, 20, 27, 32];
const DUST_EDGES = airQualityThresholds('pm10');
const LEGENDS = {
  dust: [...DUST_EDGES, Infinity].map((edge): RegionMapPageLegend[number] => ({ colors: [dustColor(edge === Infinity ? 999 : edge), dustColor(edge === Infinity ? 999 : edge)], edge: edge === Infinity ? undefined : String(edge), label: getPm10Label(edge === Infinity ? 999 : edge) })),
  weather: [...TEMPERATURE_EDGES, 37].map((edge, index): RegionMapPageLegend[number] => {
    const from = TEMPERATURE_EDGES[index - 1] ?? -10;
    return { colors: [temperatureColor(from), temperatureColor(edge)], edge: edge === 37 ? undefined : `${edge}°`, label: temperatureStatus((from + edge) / 2).status };
  }),
};

// 전국이 보일 때 적는 시·도 이름과, 그 값을 대신하는 도청·시청이 있는 시·군·구(앞의 것부터 자리를 잡음).
const CITY_SEATS: [name: string, lat: number, lng: number, dx?: number, dy?: number][] = [
  ['서울', 37.5663, 126.9779], ['부산', 35.1798, 129.075, 6, 4], ['제주', 33.4996, 126.5312], ['강원', 37.8813, 127.73], ['대전', 36.3504, 127.3845],
  ['대구', 35.8714, 128.6014], ['광주', 35.1595, 126.8526, 4], ['인천', 37.4562, 126.7052, -14, 6], ['울산', 35.5384, 129.3114, 6, -4], ['경기', 37.2893, 127.0535, 8, 10],
  ['경북', 36.576, 128.5056], ['경남', 35.2378, 128.6922, -10], ['전북', 35.8203, 127.1088], ['전남', 34.8161, 126.4629, -4, 4], ['충북', 36.6357, 127.4914, 6, -6], ['충남', 36.6, 126.66], ['세종', 36.48, 127.289, -10],
];

function pageRegions(regions: SggRegion[]) {
  return regions.map((region) => {
    const rings = region.rings.map((ring) => ring.map(projectPoint));
    const xs = rings.flat().map(([x]) => x), ys = rings.flat().map(([, y]) => y);
    const round = (value: number) => Math.round(value * 100) / 100;
    return {
      box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(round),
      name: region.name,
      rings: rings.map((ring) => ring.flat().map(round)),
      spot: mapSpot(region).map(round),
    };
  });
}

let page: string | null = null;
function regionMapPage() {
  if (page) return page;
  const regions = sggRegions();
  page = buildRegionMapPage({
    borders: sidoBorders(regions).map((line) => line.flatMap((point) => projectPoint(point).map((value) => Math.round(value * 100) / 100))),
    cities: CITY_SEATS.flatMap(([name, lat, lng, dx = 0, dy = 0]) => {
      const seat = regionAt(regions, lat, lng);
      return seat ? [{ dx, dy, name, region: regions.indexOf(seat) }] : [];
    }),
    icons: Object.fromEntries(ALERT_ICONS.map((kind) => [kind, flatIconSvg(kind).replace('<svg ', '<svg width="42" height="42" ')])),
    legends: LEGENDS,
    mainland: projectPoint([127.75, 36]),
    neighbors: NEIGHBOR_LANDS.map(({ rings }) => ({
      rings: rings.map((ring) => ring.flatMap((lng, index) => (index % 2 ? [] : projectPoint([lng, ring[index + 1]]).map((value) => Math.round(value * 10) / 10)))),
    })),
    project: PROJECT_SOURCE,
    regions: pageRegions(regions),
  });
  return page;
}

function weatherValue(temperature: number, label?: string, windSpeed?: number, rainMm?: number): RegionMapPageValue {
  const kind = weatherIconKind(label, windSpeed);
  return { color: temperatureColor(temperature), wet: wetNow(label, rainMm), icon: ALERT_ICONS.find((icon) => icon === kind), text: `${Math.round(temperature)}°` };
}

// 전국 지도(구별 지도) 페이지와, 거기에 넣을 구마다의 기온·미세먼지 값. forecastIndex가 있으면 그 시각의 예보(forecastValues)도.
export function useRegionMapPage(map: HomeMapData, mode: 'dust' | 'weather', weather: WeatherState | null | undefined, forecast: MapForecast | null, forecastIndex: number | null) {
  const html = regionMapPage();
  const { center, isHomeRegion, stations } = map;
  const centerLat = center?.lat, centerLng = center?.lng;
  const values = useMemo((): RegionMapPageValues => {
    const regions = sggRegions();
    // 내 지역은 홈 맨 위와 같은 날씨로(지도·상세 창·홈의 숫자가 서로 어긋나지 않게)
    const withHomeWeather = (station: StationDustItem): StationDustItem => (weather?.temperature === undefined ? station : {
      ...station,
      weatherHumidity: weather.humidity,
      weatherLabel: weather.label,
      weatherRainMm: weather.rainMm,
      weatherTemperature: weather.temperature,
      weatherTime: weather.measured_at,
      weatherWindSpeed: weather.windSpeed,
    });
    const me = centerLat !== undefined && centerLng !== undefined ? regionAt(regions, centerLat, centerLng) : undefined;
    const weatherStations = regionStations(regions, stations, hasFreshTemperature(new Date()));
    const dustStations = regionStations(regions, stations, hasDust);
    const anyStations = regionStations(regions, stations, () => true);
    return {
      dust: regions.map((region): RegionMapPageValue => {
        const pm10 = toNumber(dustStations.get(region)?.pm10);
        if (pm10 === undefined) return { color: temperatureColor(null) };
        return { color: dustColor(pm10), text: String(Math.round(pm10)) };
      }),
      me: me ? { region: regions.indexOf(me), spot: mapSpot(me, [centerLng!, centerLat!]) } : null,
      mode,
      // 날씨와 미세먼지를 재는 곳이 다를 수 있어 지도에 적은 값끼리 합쳐 둠(창의 숫자가 지도와 같게)
      stations: regions.map((region) => {
        const base = weatherStations.get(region) ?? dustStations.get(region) ?? anyStations.get(region);
        if (!base) return null;
        const { no2, o3, pm10, pm25, time } = dustStations.get(region) ?? base;
        // 새 기온이 없으면 지도처럼 창도 비워 둠(오래된 값이 나오지 않게)
        const noWeather = weatherStations.has(region) ? {} : { weatherHumidity: undefined, weatherLabel: undefined, weatherRainMm: undefined, weatherTemperature: undefined, weatherTime: undefined, weatherWindSpeed: undefined };
        const station = { ...base, ...noWeather, areaName: region.name, no2, o3, pm10, pm25, time };
        return region === me && isHomeRegion ? withHomeWeather(station) : station;
      }),
      weather: regions.map((region): RegionMapPageValue => {
        const measured = weatherStations.get(region);
        const station = measured && region === me && isHomeRegion ? withHomeWeather(measured) : measured;
        const temperature = toNumber(station?.weatherTemperature);
        if (!station || temperature === undefined) return { color: temperatureColor(null) };
        return weatherValue(temperature, station.weatherLabel, toNumber(station.weatherWindSpeed), toNumber(station.weatherRainMm));
      }),
    };
  }, [centerLat, centerLng, isHomeRegion, mode, stations, weather]);
  const forecastValues = useMemo(() => (!forecast || forecastIndex === null ? null : (values.stations as (StationDustItem | null)[]).map((station): RegionMapPageValue => {
    const at = station && mapForecastAt(forecast, station, forecastIndex);
    return at ? weatherValue(at.temperature, at.label, at.windSpeed) : { color: temperatureColor(null) };
  })), [forecast, forecastIndex, values]);
  return { forecastValues, html, values };
}

import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg';

import { buildRegionMap, hasFreshTemperature, regionStations, type SggRegion, temperatureColor } from '../../features/regionMap/regionMap';
import type { StationDustItem } from '../../types/dust';
import type { WeatherState } from '../../types/weather';
import { toNumber } from '../../utils/format';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';

const MY_REGION_FILL = '#24477D';
const LABEL_INK = '#1D2B4A';
const ALERT_KINDS = ['rain', 'snow', 'thunder', 'wind'];

// 내 시·군·구를 가운데 두고 이웃 지역까지 기온 색·이름·기온을 그린 지도. 비·눈·뇌우·강풍인 곳에는 작은 그림이 붙음.
export function RegionWeatherMap({ at, height, me, myWeather, regions, stations, width }: {
  // 내 위치(섬이 흩어진 곳에서 어느 섬을 가운데 둘지)
  at: { lat: number; lng: number } | null;
  height: number;
  me: SggRegion;
  // 홈 맨 위와 같은 지역이면 그 날씨(숫자가 서로 어긋나지 않게)
  myWeather?: WeatherState | null;
  regions: SggRegion[];
  stations: StationDustItem[];
  width: number;
}) {
  const items = useMemo(() => buildRegionMap(regions, me, width, height, at ? [at.lng, at.lat] : undefined), [at, height, me, regions, width]);
  const stationByRegion = useMemo(() => regionStations(regions, stations, hasFreshTemperature(new Date())), [regions, stations]);
  const drawn = items.map((item) => {
    const station = stationByRegion.get(item.region);
    const mine = item.isMe ? myWeather : null;
    const temperature = mine?.temperature ?? toNumber(station?.weatherTemperature) ?? null;
    const kind = mine ? weatherIconKind(mine.label, mine.windSpeed) : weatherIconKind(station?.weatherLabel, toNumber(station?.weatherWindSpeed));
    return { ...item, kind: temperature !== null && ALERT_KINDS.includes(kind) ? kind : null, temperature };
  });
  return (
    <View style={{ height, width }}>
      <Svg height={height} width={width}>
        {drawn.map(({ isMe, path, region, temperature }) => (
          <Path d={path} fill={isMe ? MY_REGION_FILL : temperatureColor(temperature)} key={`${region.sido}${region.name}${region.center[0]}`} stroke="#FFFFFF" strokeLinejoin="round" strokeWidth={1} />
        ))}
        {drawn.map(({ isMe, kind, label, region, temperature }) => label && (
          <G key={`${region.sido}${region.name}${region.center[0]}`}>
            {label.pill && <Rect fill={MY_REGION_FILL} height={40} rx={12} width={Math.max(32, region.name.length * 13) + 18} x={label.x - Math.max(32, region.name.length * 13) / 2 - 9} y={label.y - 20} />}
            <SvgText fill={isMe ? '#FFFFFF' : LABEL_INK} fontSize={isMe ? 13 : 11} fontWeight="600" textAnchor="middle" x={label.x} y={temperature === null ? label.y + 4 : label.y - 3}>{region.name}</SvgText>
            {temperature !== null && <SvgText fill={isMe ? '#FFFFFF' : LABEL_INK} fontSize={isMe ? 17 : 13} fontWeight="700" textAnchor="middle" x={label.x + (kind ? -6 : 2)} y={label.y + (isMe ? 14 : 11)}>{`${Math.round(temperature)}°`}</SvgText>}
          </G>
        ))}
      </Svg>
      {drawn.map(({ isMe, kind, label, region }) => label && kind && (
        <WeatherIcon key={`${region.sido}${region.name}${region.center[0]}`} kind={kind} size={14} style={[mapStyles.icon, { left: label.x + (isMe ? 9 : 5), top: label.y + (isMe ? 1 : -1) }]} />
      ))}
    </View>
  );
}

const mapStyles = StyleSheet.create({ icon: { position: 'absolute' } });

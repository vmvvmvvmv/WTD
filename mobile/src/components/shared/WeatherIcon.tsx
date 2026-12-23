import { Ionicons } from '@expo/vector-icons';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { flatIconSvg } from './flatIcons';

export type WeatherIconKind = 'clear' | 'clearNight' | 'partlyCloudy' | 'cloudy' | 'rain' | 'snow' | 'wind' | 'thunder' | 'unknown';

const WEATHER_ICON_LABELS: Record<WeatherIconKind, string> = {
  clear: '맑음',
  clearNight: '맑음',
  partlyCloudy: '구름 조금',
  cloudy: '흐림',
  rain: '비',
  snow: '눈',
  wind: '강풍',
  thunder: '뇌우',
  unknown: '날씨 확인 중',
};

export function weatherIconKind(label?: string | null, windSpeed?: number | null): WeatherIconKind {
  const value = label ?? '';
  if (/천둥|번개|낙뢰|뇌우|thunder|lightning|storm/i.test(value)) return 'thunder';
  if (/눈|snow/.test(value)) return 'snow';
  if (/비|소나기|강수|rain|shower/i.test(value)) return 'rain';
  if (/강풍|강한 바람|wind/i.test(value) || (windSpeed != null && windSpeed >= 8)) return 'wind';
  if (/구름\s*(?:조금|많)|partly/i.test(value)) return 'partlyCloudy';
  if (/흐림|구름|안개|cloud|fog/i.test(value)) return 'cloudy';
  if (/맑음|clear|sun/i.test(value)) return 'clear';
  return value ? 'clear' : 'unknown';
}

export function WeatherIcon({
  accessibilityLabel,
  kind,
  size = 24,
  style,
}: {
  accessibilityLabel?: string;
  kind: WeatherIconKind;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  if (kind === 'unknown') {
    return <Ionicons color="#B7C0CC" name="time-outline" size={size} />;
  }

  // 그림은 flatIcons.ts(홈 배너·위젯과 같은 납작한 스타일).
  return (
    <View
      accessibilityLabel={accessibilityLabel ?? WEATHER_ICON_LABELS[kind]}
      accessible={!!accessibilityLabel}
      style={[{ flexShrink: 0, height: size, width: size }, style]}
    >
      <SvgXml height={size} width={size} xml={flatIconSvg(kind)} />
    </View>
  );
}

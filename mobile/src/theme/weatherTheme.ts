// 지금 날씨·시간에 따라 바뀌는 화면 윗부분 색. 홈 배너 그림(assets/home-banner-*)의 바탕색과 같다.
// 모두 흰 글자가 읽히는 짙은 색이다.
import { widgetBackground, type WidgetBackground } from '../widget/widgetSummary';

export type WeatherScene = WidgetBackground;
type Hex = `#${string}`;

// 장면 고르는 규칙은 위젯과 같다: 비·눈은 그 그림, 저녁 7시~아침 6시는 밤, 나머지는 맑음·흐림.
export const weatherScene = widgetBackground;

export const WEATHER_SCENE_COLORS: Record<WeatherScene, Hex> = {
  clear: '#B8472A',
  cloudy: '#2F4F78',
  night: '#13244D',
  rain: '#26394F',
  snow: '#3D6590',
};

// 미세먼지 '나쁨' 이상(PM10 81 이상 또는 PM2.5 36 이상)이면 배너에 뿌연 먼지 효과를 덮는다.
export function isDustHazy(pm10?: number, pm25?: number) {
  return (pm10 !== undefined && pm10 > 80) || (pm25 !== undefined && pm25 > 35);
}

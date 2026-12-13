// 지금 날씨·시간에 따라 바뀌는 화면 윗부분 색. 홈 배너 그림(assets/home-banner-*)의 맨 위 색과 같다.
// 그림은 위젯과 같은 밝은 일러스트라 맑음·흐림·눈은 밝은 바탕, 밤·비는 어두운 바탕이다. 글자색은 sceneInk로 고른다.
import { createContext, useContext } from 'react';

import type { AccentPalette } from './appTheme';
import { badAirAbove } from '../features/airQuality/airQualityGrade';

import { WIDGET_TEXT, widgetBackground, type WidgetBackground } from '../widget/widgetSummary';

export type WeatherScene = WidgetBackground;
type Hex = `#${string}`;

// 장면 고르는 규칙은 위젯과 같다: 비·눈은 그 그림, 저녁 7시~아침 6시는 밤, 나머지는 맑음·흐림.
export const weatherScene = widgetBackground;

export const WEATHER_SCENE_COLORS: Record<WeatherScene, Hex> = {
  // 맑음은 남녀 누구나 무난한 연두(연분홍이던 것을 바꿈, 배너 그림도 같이 칠함).
  clear: '#BFDDB0',
  cloudy: '#5A9BE0',
  night: '#0E2A57',
  nightCloudy: '#152F57',
  rain: '#214385',
  snow: '#A9C6E3',
};

// 장면별 앱 강조색(예전 파랑 자리). 배너 그림의 주된 색을 따른다: 맑음은 초록, 밤은 남색.
export const SCENE_ACCENT: Record<WeatherScene, AccentPalette> = {
  clear: { blue: '#4E8A3E', blueLine: '#D3E6C9', blueSoft: '#F0F7EC', blueText: '#3A6B2D' },
  cloudy: { blue: '#3D8BE0', blueLine: '#C7DDF5', blueSoft: '#EAF3FC', blueText: '#2268B8' },
  night: { blue: '#2B4A80', blueLine: '#C9D2E3', blueSoft: '#EEF1F7', blueText: '#1F3B6E' },
  nightCloudy: { blue: '#34507F', blueLine: '#CCD4E1', blueSoft: '#EEF1F6', blueText: '#253E68' },
  rain: { blue: '#2F5BB0', blueLine: '#C6D4EE', blueSoft: '#ECF1FA', blueText: '#23468C' },
  snow: { blue: '#4C8BD6', blueLine: '#CFE0F2', blueSoft: '#EDF4FB', blueText: '#2F6CB5' },
};

// 장면 위 글자·선 색. 위젯과 같은 색을 쓴다: 밝은 바탕은 짙은 글자(light: true), 어두운 바탕은 흰 글자.
export type SceneInk = { faint: string; light: boolean; main: string; sub: string };

export function sceneInk(scene: WeatherScene): SceneInk {
  const { main, sub } = WIDGET_TEXT[scene];
  return { faint: `${main}57`, light: main !== '#FFFFFF', main, sub };
}

// 헤더·배너 안쪽 컴포넌트가 지금 장면의 글자색을 꺼내 쓴다. 기본값은 흰 글자(밤).
export const SceneInkContext = createContext<SceneInk>(sceneInk('night'));
export const useSceneInk = () => useContext(SceneInkContext);

// 미세먼지 '나쁨' 이상(환경공단 PM10 81·PM2.5 36 이상, WHO 51·26 이상)이면 배너에 뿌연 먼지 효과를 덮는다.
export function isDustHazy(pm10?: number, pm25?: number, whoDust = false) {
  return (pm10 !== undefined && pm10 > badAirAbove('pm10', whoDust)) || (pm25 !== undefined && pm25 > badAirAbove('pm25', whoDust));
}

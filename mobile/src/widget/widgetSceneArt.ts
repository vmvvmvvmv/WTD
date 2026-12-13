import type { WidgetBackground } from './widgetSummary';

// 작은 위젯 바탕 그림(하늘색 판 위에 올리는 투명 그림)을 위젯 크기(dp)대로 그린 SVG.
// 2:1 그림 한 장을 위젯 칸에 늘려 붙이면 좁은 2×2·2×3에선 구름·해가 옆으로 눌려 보여서,
// 모양은 늘 동그랗게 두고 구름 혹을 위젯 너비만큼 늘어놓는다(좁으면 혹 수만 준다). 색·높이는 예전 그림에서 잰 값.

// 구름 띠: 색, 투명도, 혹 꼭대기 높이(위젯 높이 대비).
type Band = [color: string, opacity: number, top: number];
const SCENES: Record<WidgetBackground, { bands: Band[]; glow?: [color: string, opacity: number] }> = {
  clear: { bands: [['#F4DDFF', 0.15, 0.52], ['#F6DDFF', 0.29, 0.68]], glow: ['#F4DDFF', 0.08] },
  cloudy: { bands: [['#EBFBFF', 0.29, 0.3], ['#E3F1FF', 0.61, 0.49], ['#F0F8FF', 0.81, 0.69]], glow: ['#D6F4FF', 0.12] },
  night: { bands: [['#4FA5FF', 0.31, 0.55], ['#52A4FF', 0.46, 0.72]], glow: ['#439DFF', 0.13] },
  nightCloudy: { bands: [['#57A8FF', 0.25, 0.56], ['#59A5FF', 0.38, 0.7]], glow: ['#4D9FFF', 0.11] },
  rain: { bands: [['#5E9EFF', 0.07, 0.64], ['#5A9BFF', 0.26, 0.76]] },
  snow: { bands: [['#EBF4FF', 0.39, 0.5], ['#F9FDFF', 0.71, 0.68]], glow: ['#F6FAFF', 0.25] },
};
// 그림 색 묶음: 날씨 색 바탕(sky), 흰색 테마(light), 검은색 테마(dark). 흰·검은 바탕엔 바탕에 가까운 옅은 색으로 깐다.
type Tone = 'dark' | 'light' | 'sky';
// 흰·검은 바탕의 구름 띠 색(불투명, 띠마다 한 색).
const PLAIN_BANDS: Record<'dark' | 'light', Record<WidgetBackground, string[]>> = {
  dark: {
    clear: ['#242B26', '#2B342D'],
    cloudy: ['#232A33', '#29313C', '#303945'],
    night: ['#252A38', '#2C3243'],
    nightCloudy: ['#252A38', '#2C3243'],
    rain: ['#232A36', '#2A3342'],
    snow: ['#262C34', '#2E3540'],
  },
  light: {
    clear: ['#EEF4E8', '#E4EEDC'],
    cloudy: ['#EEF3FA', '#E5EDF8', '#DCE7F5'],
    night: ['#EAEDF5', '#E0E5F0'],
    nightCloudy: ['#EAEDF5', '#E0E5F0'],
    rain: ['#E8EEF7', '#DCE5F2'],
    snow: ['#EEF2F8', '#E3EAF4'],
  },
};
// 해·달·별·빗줄기·눈·떠 있는 구름 색.
const INK: Record<Tone, { cloud: string; cloudOpacity: number; moon: string; rain: string; snow: string; snowOpacity: number; star: string; sun: string }> = {
  dark: { cloud: '#2C333E', cloudOpacity: 1, moon: '#7A6C45', rain: '#4A5B78', snow: '#4A5566', snowOpacity: 1, star: '#5C5640', sun: '#5E5230' },
  light: { cloud: '#E2E8F1', cloudOpacity: 1, moon: '#F3D27E', rain: '#B9CBE4', snow: '#C9D7E8', snowOpacity: 1, star: '#EBD9A6', sun: '#FFE7A0' },
  sky: { cloud: '#C9D7FF', cloudOpacity: 0.17, moon: '#FFE7A3', rain: '#91B4EE', snow: '#FFFFFF', snowOpacity: 0.9, star: '#FFE7A3', sun: '#FFD25E' },
};
// 반지름 1인 초승달(오른쪽 위를 베어 낸 달).
const CRESCENT = 'M0.907 0.422A1 1 0 1 1 0.002-1A0.85 0.85 0 0 0 0.907 0.422Z';

// 0~1 고정값: 같은 크기 위젯은 늘 같은 그림(갱신할 때마다 별·빗줄기가 자리를 바꾸지 않게).
const rand = (seed: number) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
const n = (value: number) => Math.round(value * 10) / 10;
const circle = (x: number, y: number, r: number) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;

// 넓이에 맞춘 개수(per dp²마다 하나)를 흩뿌린다.
const scatter = (width: number, height: number, per: number, seed: number, draw: (x: number, y: number, t: number) => string) =>
  Array.from({ length: Math.round((width * height) / per) }, (_, i) => draw(rand(seed + i * 5) * width, rand(seed + i * 5 + 1) * height, rand(seed + i * 5 + 2))).join('');

// 혹(겹친 동그라미)이 이어진 구름 띠. 같은 색으로 칠하고 묶음째 투명하게 해 겹친 곳이 진해지지 않게 한다.
function band(width: number, height: number, [color, opacity, top]: Band, r: number, seed: number) {
  const base = top * height + r;
  let shapes = '';
  for (let i = 0, x = -rand(seed) * r; x < width + r; i += 1, x += r * 1.5) {
    shapes += circle(x, base + r * 0.6 * (rand(seed + i * 3 + 1) - 0.5), r * (0.85 + 0.3 * rand(seed + i * 3 + 2)));
  }
  return `<g fill="${color}" opacity="${opacity}">${shapes}<rect x="0" y="${n(base)}" width="${width}" height="${n(height - base)}"/></g>`;
}

// 흐린 밤에 떠 있는 납작한 구름(동그라미 셋, 바닥은 평평하게).
const puff = (x: number, y: number, w: number) =>
  circle(x - 0.22 * w, y, 0.2 * w) + circle(x + 0.02 * w, y - 0.1 * w, 0.27 * w) + circle(x + 0.26 * w, y + 0.02 * w, 0.18 * w)
  + `<rect x="${n(x - 0.22 * w)}" y="${n(y)}" width="${n(0.48 * w)}" height="${n(0.2 * w)}"/>`;

function extras(scene: WidgetBackground, width: number, height: number, k: number, tone: Tone) {
  const ink = INK[tone];
  const short = Math.min(width, height);
  if (scene === 'clear') {
    const r = 0.3 * short;
    return `<circle cx="${n(width - 0.62 * r)}" cy="${n(0.3 * r)}" r="${n(r)}" fill="${ink.sun}"/>`;
  }
  if (scene === 'night') {
    const r = 0.105 * short;
    // 넓은 위젯은 두 글자 칸 사이 위쪽, 좁은 위젯은 지역 줄 아래 오른쪽(글자와 겹치지 않게).
    const wide = width > height * 1.3;
    const cx = wide ? 0.49 * width : width - 1.6 * r;
    const cy = (wide ? 0.2 : 0.27) * Math.min(height, 228);
    return `<g fill="${ink.star}">${scatter(width, 0.6 * height, 1500, 11, (x, y, t) => circle(x, y, 0.8 + t))}</g>`
      + (tone !== 'sky' ? '' : `<circle cx="${n(cx + 0.55 * r)}" cy="${n(cy - 0.35 * r)}" r="${n(0.85 * r)}" fill="#489FFF" opacity="0.14"/>`)
      + `<path d="${CRESCENT}" fill="${ink.moon}" transform="translate(${n(cx)} ${n(cy)}) scale(${n(r)})"/>`;
  }
  if (scene === 'nightCloudy') {
    const count = Math.max(2, Math.round(width / 120));
    const clouds = Array.from({ length: count }, (_, i) => puff((i + 0.5 + 0.3 * (rand(21 + i) - 0.5)) * (width / count), (0.14 + 0.22 * rand(31 + i)) * height, 74 * k)).join('');
    return `<g fill="${ink.cloud}" opacity="${ink.cloudOpacity}">${clouds}</g>`;
  }
  if (scene === 'rain') {
    return `<g stroke="${ink.rain}" stroke-linecap="round" stroke-opacity="0.62" stroke-width="1.3">${scatter(width, 0.7 * height, 900, 41, (x, y) => `<path d="M${n(x + 2)} ${n(y)}l-4 11"/>`)}</g>`;
  }
  return '';
}

// tone: 바탕 종류(흰·검은 바탕엔 하늘 번짐 없이 옅은 색). bottom: 4×4 달력처럼 글자가 많으면 날짜 칸 위엔 아무것도 없이 맨 아래에만 구름 띠.
export function widgetSceneArt(scene: WidgetBackground, width: number, height: number, radius: number, { bottom = false, tone = 'sky' }: { bottom?: boolean; tone?: Tone } = {}) {
  const { bands } = SCENES[scene];
  const glow = tone === 'sky' ? SCENES[scene].glow : undefined;
  // 구름 혹 크기는 높이로만 정한다(4×1처럼 낮으면 작게, 좁은 위젯도 같은 크기).
  const k = Math.min(1, height / 228);
  const sky = glow
    ? `<linearGradient id="glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${glow[0]}" stop-opacity="0"/><stop offset="0.5" stop-color="${glow[0]}" stop-opacity="${glow[1]}"/></linearGradient>`
    : '';
  const ink = INK[tone];
  const snow = scene === 'snow' && !bottom ? `<g fill="${ink.snow}" opacity="${ink.snowOpacity}">${scatter(width, height, 1700, 51, (x, y, t) => circle(x, y, 1.2 + 1.2 * t))}</g>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<defs><clipPath id="round"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath>${sky}</defs>`
    + `<g clip-path="url(#round)">${glow ? `<rect width="${width}" height="${height}" fill="url(#glow)"/>` : ''}`
    + (bottom ? '' : extras(scene, width, height, k, tone))
    + bands.map(([color, opacity, top], index) => band(width, height, [
      tone === 'sky' ? color : PLAIN_BANDS[tone][scene][index],
      tone === 'sky' ? opacity : 1,
      bottom ? 1 - (1 - top) * 0.45 : top,
    ], 30 * k, 7 + index * 13)).join('')
    + `${snow}</g></svg>`;
}

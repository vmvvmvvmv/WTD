import { recolorText } from '../../theme/appTheme';
// 앱 아이콘(SVG 문자열, 24x24). 손그림 느낌: 남색 선 + 선에서 살짝 어긋난 파란 면 + 살구색·노랑 포인트 + 반짝이(✦).
const CLOUD = 'M7 18.5a4.5 4.5 0 0 1-.6-8.96A5.5 5.5 0 0 1 17 8.6a4 4 0 0 1 .5 7.97V16.6c0 1.05-.85 1.9-1.9 1.9Z';

const INK = '#1C1C22';
const ROYAL = '#3E63E6';
const PEACH = '#F6C3AF';
const ink = (d: string, width = 1.2) => `<path d="${d}" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
// 파란 면을 왼쪽 아래로 어긋나게 깔고 그 위에 선을 긋는다. fill을 주면 선 안쪽을 그 색으로 덮는다.
const inked = (d: string, fill = 'none') => `<path d="${d}" fill="${ROYAL}" transform="translate(-0.9 0.9)"/><path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
const outlined = (d: string, fill = '#FFFFFF') => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;
// 반짝이 장식은 그리지 않는다(아이콘을 깔끔하게). 그림 정의는 그대로 두고 여기서만 끈다.
const spark = (_x: number, _y: number, _r: number) => '';
const dot = (x: number, y: number, r: number, fill = '#FFFFFF') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const peachDot = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${PEACH}" stroke="${INK}" stroke-width="1.1"/>`;

const YELLOW = '#FFC94D';
// 구름: 어긋난 파란 면 위에 fill 색 구름 + 남색 선. tx·ty로 위치를 옮긴다.
const cloud = (tx: number, ty: number, fill: string, scale = 1) => `<g transform="translate(${tx} ${ty}) scale(${scale})"><path d="${CLOUD}" fill="${ROYAL}" transform="translate(-0.9 0.9)"/><path d="${CLOUD}" fill="${fill}" stroke="${INK}" stroke-width="${1.2 / scale}" stroke-linejoin="round"/></g>`;
const drop = (x: number, y: number) => `<path d="M${x} ${y}c.8 1.2 1.3 2 1.3 2.7a1.3 1.3 0 0 1-2.6 0c0-.7.5-1.5 1.3-2.7Z" fill="${ROYAL}" stroke="${INK}" stroke-width="1"/>`;
const snowDot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="1.3" fill="#FFFFFF" stroke="${INK}" stroke-width="1"/>`;

const ICON_BODIES = {
  search: `<circle cx="9.1" cy="10.9" r="6" fill="${ROYAL}"/><circle cx="10" cy="10" r="6" fill="none" stroke="${INK}" stroke-width="1.2"/>${ink('M7.2 8.4a3.4 3.4 0 0 1 2.6-1.8', 1.1).replace(INK, '#FFFFFF')}${ink('M14.6 14.6l5 5', 3)}<path d="M15.2 15.2l4.2 4.2" stroke="${PEACH}" stroke-width="1.2" stroke-linecap="round"/>${spark(20, 4, 1.4)}${spark(3.2, 3.5, 0.9)}`,
  location: `<ellipse cx="12" cy="21.3" rx="4.2" ry="1.1" fill="${PEACH}"/>${inked('M12 20.5s-6-5.4-6-10a6 6 0 0 1 12 0c0 4.6-6 10-6 10Z')}${outlined('M14.2 10.4a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Z')}${spark(19.8, 4, 1.3)}`,
  schedule: `${inked('M5 6.5h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2Z')}${ink('M3 10.5h17')}${ink('M7.5 4.4v3.6M15.5 4.4v3.6')}${dot(6.9, 13.6, 0.95)}${dot(10.4, 13.6, 0.95)}${dot(13.9, 13.6, 0.95)}${dot(6.9, 17, 0.95)}${dot(10.4, 17, 0.95)}${peachDot(17.6, 17.6, 2.6)}${spark(21.2, 3.6, 1.4)}`,
  delete: `${outlined('M6 8h12l-1 11.3a1.6 1.6 0 0 1-1.6 1.4H8.6A1.6 1.6 0 0 1 7 19.3Z')}${ink('M10 11v6.5M14 11v6.5', 1.1)}${inked('M4 5.8h16v2.4H4Z')}${ink('M9.5 5.8V4.3h5v1.5', 1.1)}${spark(20.6, 3.2, 1.2)}${ink('M2.6 20.6c.9-.9 1.8-.2 2.5-1.1', 1)}`,
  edit: `${inked('M5 16 15.5 5.5l3 3L8 19Z')}${outlined('M15.5 5.5 17 4a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2l-1.5 1.5Z', PEACH)}${outlined('M5 16l3 3-3.8.8Z')}${ink('M14 7l3 3', 1)}${ink('M10.5 21.5c1.4-.8 2.8-.8 4.2 0s2.8.8 4.2 0', 1)}`,
  favorite: `${inked('M12 3.6l2.5 5.1 5.6.8-4 4 1 5.6L12 16.5l-5 2.6 1-5.6-4-4 5.6-.8Z')}${dot(10.3, 9.8, 0.9, PEACH)}${spark(20.6, 4, 1.4)}${spark(4, 19, 1)}`,
  news: `${outlined('M4 5h13v13.5c0 .83.67 1.5 1.5 1.5H6a2 2 0 0 1-2-2Z')}${outlined('M17 9h3v9.5a1.5 1.5 0 0 1-3 0Z')}${inked('M7 8h7v4H7Z')}${ink('M7 15h7M7 17.5h5', 1)}${spark(21.2, 3.6, 1.4)}`,
  map: `${outlined('M3 6.6l5.5-2.1V18L3 20.1Z')}${inked('M8.5 4.5l6 2.1V20l-6-2Z')}${outlined('M14.5 6.6l6-2.1V18l-6 2.1Z')}${peachDot(17.5, 10, 1.8)}${ink('M17.5 11.8v2.2', 1)}${spark(21.6, 2.8, 1.2)}`,
  notification: `<path d="M12 4a5.5 5.5 0 0 0-5.5 5.5v3.5L5 16h14l-1.5-3V9.5A5.5 5.5 0 0 0 12 4Z" fill="${ROYAL}" transform="translate(-0.9 0.9)"/>${outlined('M12 4a5.5 5.5 0 0 0-5.5 5.5v3.5L5 16h14l-1.5-3V9.5A5.5 5.5 0 0 0 12 4Z')}${peachDot(12, 18.4, 1.6)}${ink('M12 2.5V4', 1.1)}${ink('M19.6 6.4c.8.8 1.2 1.9 1.2 3.1M4.4 6.4c-.8.8-1.2 1.9-1.2 3.1', 1)}`,
  outfit: `${inked('M8.5 4.5 4 7l1.8 3.5 2-.8v9.8h8.4V9.7l2 .8L20 7l-4.5-2.5c-.6 1.6-1.9 2.3-3.5 2.3s-2.9-.7-3.5-2.3Z')}<path d="M8.9 5.1c.7 1.3 1.8 1.9 3.1 1.9s2.4-.6 3.1-1.9" stroke="${PEACH}" stroke-width="1.6" stroke-linecap="round" fill="none"/>${ink('M13.4 12.4h2.2', 1)}${spark(20.6, 3.4, 1.3)}${ink('M2.8 19.4c.8-.8 1.6-.2 2.2-1', 1)}`,
  // 산책: 걷는 사람 대신 운동화(작은 칸에서도 모양이 또렷하다).
  activityOutdoor: `${inked('M3 17.5V12c0-1 .7-1.8 1.7-1.8h2.1c.6 0 1 .3 1.3.8.8 1.3 2.1 2 3.6 2h1.6c3.4 0 6.3 1.4 7.4 3.3.2.4.3.8.3 1.2v1H3Z')}${outlined('M3 12c0-1 .7-1.8 1.7-1.8h1.6V15H3Z', PEACH)}${outlined('M3 17.5h18.3v1.1c0 .6-.5 1.1-1.1 1.1H4.1c-.6 0-1.1-.5-1.1-1.1Z')}${ink('M9.6 12.6l1.2-1.4M11.8 13.1l1.1-1.4', 1).replace(new RegExp(INK, 'g'), '#FFFFFF')}${ink('M.8 9.6h1.6M.6 12.4h1.4', 1)}${spark(20, 7.6, 1.4)}`,
  activityIndoor: `${inked('M6 10.5h12V20H6Z')}${outlined('M4.6 10.4 12 4.3l7.4 6.1Z', PEACH)}${ink('M3.4 11.2 12 4l8.6 7.2', 1.3)}${outlined('M10.3 14.6h3.4V20h-3.4Z')}${spark(20.6, 3.8, 1.3)}${ink('M1.8 20.4h2.6M19.6 20.4c.9 0 1.4-.6 2.4-.6', 1)}`,
  activityTransit: `${inked('M6 4h12a2 2 0 0 1 2 2v11H4V6a2 2 0 0 1 2-2Z')}${outlined('M7 6.4h10a1 1 0 0 1 1 1v3.6H6V7.4a1 1 0 0 1 1-1Z')}${peachDot(7.6, 14, 1)}${peachDot(16.4, 14, 1)}<rect x="6" y="17" width="3" height="3" rx="1" fill="${INK}"/><rect x="15" y="17" width="3" height="3" rx="1" fill="${INK}"/>${ink('M1.2 9h1.6M.8 12h2', 1)}${spark(21.8, 2.8, 1.2)}`,
  // 날씨: 같은 손그림 스타일. 구름은 흰 면 + 어긋난 파란 면, 해·번개는 노랑.
  clear: `<circle cx="11.1" cy="12.9" r="4.6" fill="${PEACH}"/><circle cx="12" cy="12" r="4.6" fill="${YELLOW}" stroke="${INK}" stroke-width="1.2"/>${ink('M12 3.2v2M12 18.8v2M3.2 12h2M18.8 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M5.8 18.2l1.4-1.4M16.8 7.2l1.4-1.4', 1.2)}${spark(21, 3.4, 1.2)}`,
  partlyCloudy: `<circle cx="8.4" cy="8.4" r="3.8" fill="${YELLOW}" stroke="${INK}" stroke-width="1.2"/>${ink('M8.4 2.4v1.4M2.4 8.4h1.4M4.2 4.2l1 1M12.6 4.2l-1 1', 1.1)}${cloud(2.6, 3, '#FFFFFF')}${spark(21.2, 4, 1.2)}`,
  cloudy: `${cloud(-0.6, -3.2, ROYAL, 0.8)}${cloud(1.6, 1.2, '#FFFFFF')}${spark(3.2, 19.5, 1)}`,
  rain: `${cloud(0, -4, '#FFFFFF')}${drop(8, 16.6)}${drop(12.5, 18)}${drop(17, 16.6)}`,
  snow: `${cloud(0, -4, '#FFFFFF')}${snowDot(8, 18)}${snowDot(12.5, 20.2)}${snowDot(17, 18)}${spark(21.4, 21, 1)}`,
  thunder: `${cloud(0, -4, ROYAL)}${outlined('M13 14.2l-3.2 4.6h3l-1.4 4 4.8-6.2h-3l1.6-2.4Z', YELLOW)}`,
  wind: `${ink('M3 9h10.5a2.8 2.8 0 1 0-2.8-2.8', 1.4)}<path d="M3 13.5h15a2.8 2.8 0 1 1-2.8 2.8" stroke="${ROYAL}" stroke-width="2" stroke-linecap="round" fill="none"/>${ink('M3 13.5h15a2.8 2.8 0 1 1-2.8 2.8', 1.1)}${ink('M3 18h5', 1.4)}${spark(20.6, 5, 1.3)}`,
} as const;

export type FlatIconName = keyof typeof ICON_BODIES;

export function flatIconSvg(name: FlatIconName) {
  return recolorText(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${ICON_BODIES[name]}</svg>`);
}

export const FLAT_ICON_NAMES = Object.keys(ICON_BODIES) as FlatIconName[];


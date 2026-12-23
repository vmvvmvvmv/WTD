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
const spark = (x: number, y: number, r: number) => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${INK}"/>`;
const dot = (x: number, y: number, r: number, fill = '#FFFFFF') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const peachDot = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${PEACH}" stroke="${INK}" stroke-width="1.1"/>`;

const YELLOW = '#FFC94D';
const MOON = 'M13 4A8.4 8.4 0 1 0 20.4 14.4A6.45 6.45 0 1 1 13 4Z';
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
  // 밤의 맑음: 해와 같은 노랑·살구 그림자의 가는 초승달과 별 두 개
  clearNight: `<path d="${MOON}" fill="${PEACH}" transform="translate(-0.9 0.9)"/>${outlined(MOON, YELLOW)}${spark(18, 7.6, 2)}${spark(21.6, 3.4, 1.1)}`,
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

// 작은 글리프(화살표·X·체크 등)와 일정 화면용 아이콘. Ionicons 이름 그대로 키를 써서 바꿔 끼우기 쉽게 했다.
// 선 글리프: 파란 선을 왼쪽 아래로 어긋나게 깔고 남색 선을 위에 긋는다.
const line = (d: string) => `<path d="${d}" stroke="${ROYAL}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="0.55" transform="translate(-0.9 0.9)"/>${ink(d, 2)}`;
const CIRCLE = 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z';

const GLYPH_BODIES: Record<string, string> = {
  add: line('M12 5v14M5 12h14'),
  close: line('M6.5 6.5l11 11M17.5 6.5l-11 11'),
  checkmark: line('M5 12.5l4.5 4.5L19 7.5'),
  'chevron-down': line('M6 9.5l6 6 6-6'),
  'chevron-up': line('M6 14.5l6-6 6 6'),
  'chevron-back': line('M14.5 6l-6 6 6 6'),
  'chevron-forward': line('M9.5 6l6 6-6 6'),
  stop: inked('M7.5 6.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z', '#FFFFFF'),
  'time-outline': `${inked(CIRCLE, '#FFFFFF')}${ink('M12 7.5V12l3 2', 1.6)}${peachDot(12, 12, 1.1)}`,
  sparkles: `${outlined('M10 3.5Q10.6 9.4 16.5 10 10.6 10.6 10 16.5 9.4 10.6 3.5 10 9.4 9.4 10 3.5Z', YELLOW)}${spark(18, 17.5, 2.6)}${spark(19, 4.5, 1.3)}`,
  'repeat-outline': line('M5 11.5V10a3.5 3.5 0 0 1 3.5-3.5H18M15.5 4 18 6.5 15.5 9M19 12.5V14a3.5 3.5 0 0 1-3.5 3.5H6M8.5 20 6 17.5 8.5 15'),
  'compass-outline': `${inked(CIRCLE, '#FFFFFF')}${outlined('M15 9l-2 4h-2Z', PEACH)}${outlined('M9 15l2-2h2Z', ROYAL)}${spark(21, 3.6, 1.2)}`,
  'document-text-outline': `${inked('M6.5 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5Z', '#FFFFFF')}${outlined('M13.5 3.5v4h4', PEACH)}${ink('M8 11.5h6M8 14.5h6M8 17.5h3.5', 1.2)}`,
  'lock-closed-outline': `${ink('M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5', 1.6)}${inked('M6 10.5h12v9H6Z', '#FFFFFF')}${peachDot(12, 15, 1.4)}`,
  mic: `${inked('M9 4.5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0Z', '#FFFFFF')}${ink('M6 10.5a6 6 0 0 0 12 0M12 16.5v3.5M9 20h6', 1.6)}${spark(20.5, 4, 1.2)}`,
  'alert-circle-outline': `${inked(CIRCLE, '#FFFFFF')}${ink('M12 7.8v5', 2)}<circle cx="12" cy="16" r="1.1" fill="${INK}"/>`,
  leaf: `${inked('M5 19C5 10 10 5 19 5c0 9-5 14-14 14Z')}${ink('M5 19 13 11', 1.2)}${dot(14.5, 8.5, 0.9, PEACH)}`,
  'leaf-outline': `${inked('M5 19C5 10 10 5 19 5c0 9-5 14-14 14Z')}${ink('M5 19 13 11', 1.2)}${dot(14.5, 8.5, 0.9, PEACH)}`,
  thermometer: `${inked('M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0Z', '#FFFFFF')}<circle cx="12" cy="17.5" r="2" fill="${PEACH}" stroke="${INK}" stroke-width="1.1"/>${ink('M12 15.5V9', 1.6)}`,
  'warning-outline': `${inked('M12 4 21 19.5H3Z', '#FFFFFF')}${ink('M12 9.5v4.5', 2)}<circle cx="12" cy="16.9" r="1.1" fill="${INK}"/>`,
  'thermometer-outline': `${inked('M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0Z', '#FFFFFF')}<circle cx="12" cy="17.5" r="2" fill="${PEACH}" stroke="${INK}" stroke-width="1.1"/>${ink('M12 15.5V9', 1.6)}`,
  star: `${inked('M12 3.6l2.5 5.1 5.6.8-4 4 1 5.6L12 16.5l-5 2.6 1-5.6-4-4 5.6-.8Z', YELLOW)}${dot(10.3, 9.8, 0.9, '#FFFFFF')}${spark(20.6, 4, 1.4)}`,
  'star-outline': line('M12 3.6l2.5 5.1 5.6.8-4 4 1 5.6L12 16.5l-5 2.6 1-5.6-4-4 5.6-.8Z'),
  'heart-outline': `${inked('M12 19.5S4 14.8 4 9.3A4 4 0 0 1 12 7.6a4 4 0 0 1 8 1.7c0 5.5-8 10.2-8 10.2Z')}${dot(8.2, 9.4, 1, PEACH)}${spark(20.8, 4, 1.3)}`,
  'information-circle': `${inked(CIRCLE, '#FFFFFF')}${ink('M12 11v5.2', 2)}<circle cx="12" cy="8" r="1.1" fill="${INK}"/>${spark(21, 3.6, 1.2)}`,
  'options-outline': `${line('M4 7h16M4 12h16M4 17h16')}${peachDot(9, 7, 1.9)}${peachDot(15, 12, 1.9)}${peachDot(8, 17, 1.9)}`,
  settings: `${inked('M21.3 12.6L20.8 15.0L18.5 15.1L17.4 16.8L18.2 19.0L16.1 20.4L14.4 18.8L12.4 19.2L11.4 21.3L9.0 20.8L8.9 18.5L7.2 17.4L5.0 18.2L3.6 16.1L5.2 14.4L4.8 12.4L2.7 11.4L3.2 9.0L5.5 8.9L6.6 7.2L5.8 5.0L7.9 3.6L9.6 5.2L11.6 4.8L12.6 2.7L15.0 3.2L15.1 5.5L16.8 6.6L19.0 5.8L20.4 7.9L18.8 9.6L19.2 11.6Z')}${outlined('M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', PEACH)}${spark(21.6, 2.6, 1.2)}`,
  home: ICON_BODIES.activityIndoor,
  calendar: ICON_BODIES.schedule,
  search: ICON_BODIES.search,
  'cloud-offline-outline': `${cloud(0, -1, '#FFFFFF')}${ink('M4 4l16 16', 1.8)}`,
  locate: `${inked('M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z')}${outlined('M14.2 12a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Z', PEACH)}${ink('M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3', 1.6)}`,
  'locate-outline': `${outlined('M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z')}${dot(12, 12, 1.8, ROYAL)}${ink('M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3', 1.6)}`,
  'water-outline': `${inked('M12 3.5C9 7.5 6.3 10.7 6.3 14.2a5.7 5.7 0 0 0 11.4 0C17.7 10.7 15 7.5 12 3.5Z')}<path d="M9 14.5a3 3 0 0 0 2.3 2.8" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" fill="none"/>`,
  // Ionicons에 없는 이름(바람)
  wind: ICON_BODIES.wind,
  'umbrella-outline': `${inked('M12 4a8.5 8.5 0 0 1 8.5 8.5h-17A8.5 8.5 0 0 1 12 4Z')}${ink('M12 12.5v6a2 2 0 0 1-4 0', 1.6)}${ink('M12 4v8.5', 1.1)}${drop(19, 16)}`,
  'shield-checkmark-outline': `${inked('M12 3.5 19 6v5.5c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6Z', '#FFFFFF')}${ink('M8.8 12.2l2.2 2.2 4.2-4.4', 1.8)}`,
  // 공유('친구에게 보내기'): 종이비행기 + 날아가는 꼬리선
  'paper-plane-outline': `${inked('M3.5 11.2 20 4.5l-5.2 15-3.3-6.3Z', '#FFFFFF')}${ink('M11.5 13.2 20 4.5', 1.1)}${peachDot(7.6, 11.4, 1)}${ink('M4.8 15.6c-.9.9-1.8.4-2.6 1.2M7 18.4c-.8.7-1.6.4-2.3 1', 1)}${spark(20.6, 16.8, 1.3)}`,
  'flag-outline': `${ink('M6 21V4', 1.8)}${inked('M6 4.5c3-1.5 5 1.5 8 0s4 0 4 0v8s-1-1.5-4 0-5-1.5-8 0Z')}${spark(21, 18, 1.3)}`,
  'footsteps-outline': ICON_BODIES.activityOutdoor,
  'calendar-outline': ICON_BODIES.schedule,
  'calendar-clear': ICON_BODIES.schedule,
  'location-sharp': ICON_BODIES.location,
  'home-outline': ICON_BODIES.activityIndoor,
  'walk-outline': ICON_BODIES.activityOutdoor,
  'bus-outline': ICON_BODIES.activityTransit,
  'shirt-outline': ICON_BODIES.outfit,
  'sunny-outline': ICON_BODIES.clear,
  'rainy-outline': ICON_BODIES.rain,
  'snow-outline': ICON_BODIES.snow,
  'thunderstorm-outline': ICON_BODIES.thunder,
};

// 손그림 글리프가 있으면 SVG를, 없으면 null. color를 주면 남색 선을 그 색으로 바꾸고, 흰색이면 파란 면도 흐린 흰색으로 바꾼다(파란 바탕 위).
// solid: 파란 바탕 위 '선택됨' 표시용. 어긋난 면 없이 흰 면 + 파란 점으로 또렷하게 그린다.
export function doodleGlyphSvg(name: string, color?: string, solid = false) {
  const body = GLYPH_BODIES[name];
  if (!body) return null;
  let xml = body;
  if (solid) {
    xml = xml.split(' transform="translate(-0.9 0.9)"').join('')
      .split('fill="#FFFFFF"').join('fill="@R"')
      .split(ROYAL).join('#FFFFFF')
      .split('@R').join(ROYAL)
      .split(INK).join('#FFFFFF');
    return recolorText(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${xml}</svg>`);
  }
  if (color) {
    const white = /^#?f{3}(f{3})?$/i.test(color) || color.toLowerCase() === 'white';
    xml = xml.split(INK).join(color);
    if (white) xml = xml.split(ROYAL).join('rgba(255,255,255,0.45)').split('fill="#FFFFFF"').join('fill="none"');
  }
  return recolorText(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${xml}</svg>`);
}

// 앱 아이콘(SVG 문자열, 24x24). 홈 배너·위젯 그림과 같은 납작한 스타일:
// 반투명 바탕 면 하나 + 진한 선이나 면 하나 + 필요하면 강조색 한 점.
const NAVY = '#2F4F78';
const BLUE = '#3D7FEA';
const SUN = '#F59F00';
const CLOUD_COLOR = '#7FA3D1';
const STORM_CLOUD = '#5F7799';
const SNOW = '#8CC0F0';

const CLOUD = 'M7 18.5a4.5 4.5 0 0 1-.6-8.96A5.5 5.5 0 0 1 17 8.6a4 4 0 0 1 .5 7.97V16.6c0 1.05-.85 1.9-1.9 1.9Z';
const line = (d: string, color = NAVY, width = 2.2) => `<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;

const ICON_BODIES = {
  // 동작 아이콘도 구름 아이콘처럼 하늘색 면(반투명 뒤 + 진한 앞)으로 그린다. 선 아이콘은 쓰지 않는다.
  search: `<circle cx="10.5" cy="10.5" r="7" fill="${CLOUD_COLOR}" opacity="0.45"/><circle cx="10.5" cy="10.5" r="4.2" fill="#FFFFFF"/><rect x="15" y="13.6" width="3.4" height="8" rx="1.7" fill="${CLOUD_COLOR}" transform="rotate(-45 16.7 17.6)"/>`,
  location: `<ellipse cx="12" cy="21.3" rx="4.5" ry="1.3" fill="${CLOUD_COLOR}" opacity="0.45"/><path d="M12 21s-6.5-6-6.5-10.7a6.5 6.5 0 0 1 13 0C18.5 15 12 21 12 21Z" fill="${BLUE}"/><circle cx="12" cy="10.3" r="2.4" fill="#FFFFFF"/>`,
  schedule: `<rect x="3.5" y="5" width="17" height="15.5" rx="3.5" fill="${CLOUD_COLOR}" opacity="0.45"/><path d="M7 5h10a3.5 3.5 0 0 1 3.5 3.5V10h-17V8.5A3.5 3.5 0 0 1 7 5Z" fill="${CLOUD_COLOR}"/><rect x="6.9" y="2.8" width="2.4" height="4.6" rx="1.2" fill="${STORM_CLOUD}"/><rect x="14.7" y="2.8" width="2.4" height="4.6" rx="1.2" fill="${STORM_CLOUD}"/><circle cx="8" cy="14.2" r="1.4" fill="${CLOUD_COLOR}"/><circle cx="12" cy="14.2" r="1.4" fill="${CLOUD_COLOR}"/><circle cx="16" cy="14.2" r="1.4" fill="${SUN}"/><circle cx="8" cy="17.6" r="1.4" fill="${CLOUD_COLOR}"/><circle cx="12" cy="17.6" r="1.4" fill="${CLOUD_COLOR}"/>`,
  delete: `<path d="M6 8.5h12l-.9 10.6a2 2 0 0 1-2 1.9H8.9a2 2 0 0 1-2-1.9Z" fill="${CLOUD_COLOR}" opacity="0.45"/><rect x="3.5" y="5.2" width="17" height="3" rx="1.5" fill="${CLOUD_COLOR}"/><rect x="9.2" y="2.8" width="5.6" height="3" rx="1.5" fill="${CLOUD_COLOR}"/><rect x="9.3" y="11" width="1.8" height="7" rx="0.9" fill="${CLOUD_COLOR}"/><rect x="12.9" y="11" width="1.8" height="7" rx="0.9" fill="${CLOUD_COLOR}"/>`,
  edit: `<rect x="3.5" y="18.6" width="17" height="2.4" rx="1.2" fill="${CLOUD_COLOR}" opacity="0.45"/><path d="M15.3 3.9a2 2 0 0 1 2.8 0l2 2a2 2 0 0 1 0 2.8L9.6 19.2 4.5 20l.8-5.1Z" fill="${CLOUD_COLOR}"/><path d="M5.3 14.9l3.8 3.8-4.6.8Z" fill="${SUN}"/>`,
  favorite: `<circle cx="12" cy="12.5" r="9" fill="${SUN}" opacity="0.2"/><path d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85Z" fill="${SUN}"/>`,
  map: `<path d="M3.5 6.6 9 4.5v13.1l-5.5 2.1Z" fill="${CLOUD_COLOR}" opacity="0.45"/><path d="M9 4.5l6 2v13.1l-6-2Z" fill="${CLOUD_COLOR}"/><path d="M15 6.5l5.5-2.1v13.1L15 19.6Z" fill="${CLOUD_COLOR}" opacity="0.45"/><circle cx="12" cy="11" r="2.3" fill="${SUN}"/>`,
  notification: `<path d="M12 3.2A5.8 5.8 0 0 0 6.2 9v3.7L4.6 15.6a1 1 0 0 0 .9 1.4h13a1 1 0 0 0 .9-1.4l-1.6-2.9V9A5.8 5.8 0 0 0 12 3.2Z" fill="${CLOUD_COLOR}"/><path d="M9.5 18.5a2.5 2.5 0 0 0 5 0Z" fill="${CLOUD_COLOR}" opacity="0.45"/><circle cx="18" cy="5" r="2.5" fill="${SUN}"/>`,
  outfit: `<path d="M8.5 3.8l-5.3 3.1a1 1 0 0 0-.4 1.3l1.7 3.4 2.5-1.1V19a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5v-8.5l2.5 1.1 1.7-3.4a1 1 0 0 0-.4-1.3l-5.3-3.1a3.5 3.5 0 0 1-7 0Z" fill="${CLOUD_COLOR}"/><path d="M8.5 3.8a3.5 3.5 0 0 0 7 0Z" fill="${CLOUD_COLOR}" opacity="0.45"/>`,
  activityOutdoor: `<ellipse cx="12" cy="21.2" rx="7.5" ry="1.5" fill="${CLOUD_COLOR}" opacity="0.45"/><circle cx="13.3" cy="4.6" r="2.6" fill="${CLOUD_COLOR}"/><path d="M12.6 9.2 11 14.6l2.7 2.6v3.4M11 14.6l-2.5 5.6M12.4 10.6 9.4 12.9M12.4 10.6l2.5 2 2.6.4" stroke="${CLOUD_COLOR}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  activityIndoor: `<path d="M5 11v7.5A2 2 0 0 0 7 20.5h10a2 2 0 0 0 2-2V11Z" fill="${CLOUD_COLOR}" opacity="0.45"/><path d="M3.2 11.2 12 4l8.8 7.2a1 1 0 0 1-.64 1.8H3.84a1 1 0 0 1-.64-1.8Z" fill="${CLOUD_COLOR}"/><rect x="10" y="14.5" width="4" height="6" rx="1.2" fill="${SUN}"/>`,
  activityTransit: `<path d="M8 3.5h8a3 3 0 0 1 3 3V17a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 17V6.5a3 3 0 0 1 3-3Z" fill="${CLOUD_COLOR}" opacity="0.45"/><rect x="7.3" y="6.2" width="9.4" height="5" rx="1.2" fill="${CLOUD_COLOR}"/><rect x="6.8" y="18" width="2.6" height="3" rx="1.3" fill="${CLOUD_COLOR}"/><rect x="14.6" y="18" width="2.6" height="3" rx="1.3" fill="${CLOUD_COLOR}"/><circle cx="8.7" cy="14.6" r="1.3" fill="${SUN}"/><circle cx="15.3" cy="14.6" r="1.3" fill="${SUN}"/>`,
  // 날씨
  clear: `<circle cx="12" cy="12" r="9" fill="${SUN}" opacity="0.3"/><circle cx="12" cy="12" r="5.6" fill="${SUN}"/>`,
  partlyCloudy: `<circle cx="9" cy="8.5" r="6.5" fill="${SUN}" opacity="0.3"/><circle cx="9" cy="8.5" r="4.2" fill="${SUN}"/><path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(2.5 2.5)"/>`,
  cloudy: `<path d="${CLOUD}" fill="${CLOUD_COLOR}" opacity="0.45" transform="translate(-2 -3)"/><path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(1.5 1)"/>`,
  rain: `<path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(0 -4)"/>${line('M8 17.5l-1.2 3M12.5 17.5l-1.2 3M17 17.5l-1.2 3', BLUE, 2)}`,
  snow: `<path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(0 -4)"/><circle cx="8" cy="19" r="1.5" fill="${SNOW}"/><circle cx="12.5" cy="21" r="1.5" fill="${SNOW}"/><circle cx="17" cy="19" r="1.5" fill="${SNOW}"/>`,
  thunder: `<path d="${CLOUD}" fill="${STORM_CLOUD}" transform="translate(0 -4)"/><path d="M13 14.5l-3 4.5h3l-1.5 4 4.5-6h-3l1.5-2.5Z" fill="${SUN}"/>`,
  wind: `${line('M3 9h10.5a3 3 0 1 0-3-3', CLOUD_COLOR)}${line('M3 13.5h15a3 3 0 1 1-3 3', STORM_CLOUD)}${line('M3 18h6', CLOUD_COLOR)}`,
} as const;

export type FlatIconName = keyof typeof ICON_BODIES;

export function flatIconSvg(name: FlatIconName) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${ICON_BODIES[name]}</svg>`;
}

export const FLAT_ICON_NAMES = Object.keys(ICON_BODIES) as FlatIconName[];

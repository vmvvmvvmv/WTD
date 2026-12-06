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
const soft = (d: string, color = NAVY) => `<path d="${d}" fill="${color}" opacity="0.25"/>`;

const ICON_BODIES = {
  search: `<circle cx="10.5" cy="10.5" r="6.5" fill="${NAVY}" opacity="0.25"/><circle cx="10.5" cy="10.5" r="6.5" stroke="${NAVY}" stroke-width="2.2" fill="none"/>${line('M15.5 15.5L20 20', NAVY, 2.6)}`,
  location: `<ellipse cx="12" cy="21.3" rx="4.5" ry="1.3" fill="${NAVY}" opacity="0.25"/><path d="M12 21s-6.5-6-6.5-10.7a6.5 6.5 0 0 1 13 0C18.5 15 12 21 12 21Z" fill="${BLUE}"/><circle cx="12" cy="10.3" r="2.4" fill="#FFFFFF"/>`,
  schedule: `${soft('M6.5 5h11a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z')}<path d="M6.5 5h11a3 3 0 0 1 3 3v2h-17V8a3 3 0 0 1 3-3Z" fill="${NAVY}"/>${line('M8 3v3.5M16 3v3.5')}<circle cx="8" cy="14" r="1.25" fill="${NAVY}"/><circle cx="12" cy="14" r="1.25" fill="${NAVY}"/><circle cx="16" cy="14" r="1.25" fill="${BLUE}"/><circle cx="8" cy="17.5" r="1.25" fill="${NAVY}"/><circle cx="12" cy="17.5" r="1.25" fill="${NAVY}"/>`,
  delete: `${soft('M6 8.5h12l-.9 10.6a2 2 0 0 1-2 1.9H8.9a2 2 0 0 1-2-1.9Z')}${line('M4 6.5h16M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5')}${line('M10 11.5v6M14 11.5v6', NAVY, 1.7)}`,
  edit: `${soft('M14.8 4.6l4.6 4.6L9.6 19H5v-4.6Z')}${line('M14.8 4.6l4.6 4.6L9.6 19H5v-4.6ZM12.6 6.8l4.6 4.6')}`,
  favorite: `<circle cx="12" cy="12.5" r="9" fill="${SUN}" opacity="0.2"/><path d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85Z" fill="${SUN}"/>`,
  map: `${soft('M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2Z')}${line('M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2ZM9 4.5v13M15 6.5v13')}<circle cx="12" cy="11" r="2.4" fill="${BLUE}"/>`,
  notification: `${soft('M12 3.5A5.5 5.5 0 0 0 6.5 9v3.6L5 15.5h14l-1.5-2.9V9A5.5 5.5 0 0 0 12 3.5Z')}${line('M12 3.5A5.5 5.5 0 0 0 6.5 9v3.6L5 15.5h14l-1.5-2.9V9A5.5 5.5 0 0 0 12 3.5ZM10 18.5a2 2 0 0 0 4 0')}<circle cx="17.8" cy="5.2" r="2.4" fill="${SUN}"/>`,
  outfit: `${soft('M8.5 4l-5 3 2 4 2-1V20h9V10l2 1 2-4-5-3a3.5 3.5 0 0 1-7 0Z', BLUE)}${line('M8.5 4l-5 3 2 4 2-1V20h9V10l2 1 2-4-5-3a3.5 3.5 0 0 1-7 0Z')}`,
  activityOutdoor: `<ellipse cx="12" cy="21.2" rx="7" ry="1.4" fill="${NAVY}" opacity="0.25"/><circle cx="13.2" cy="4.4" r="2.3" fill="${NAVY}"/>${line('M12.6 8.6L11 14.2l2.6 2.8v4M11 14.2l-2.6 6M12.3 10.2L9.2 12.6M12.3 10.2l2.6 2.2 2.6.3', NAVY, 2.4)}<circle cx="18.6" cy="6" r="1.8" fill="${SUN}"/>`,
  activityIndoor: `${soft('M4.5 10.5L12 4l7.5 6.5V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19Z')}${line('M4.5 10.5L12 4l7.5 6.5V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19Z')}<rect x="10" y="13.5" width="4" height="7" rx="1" fill="${NAVY}"/><circle cx="12" cy="9.6" r="1.4" fill="${SUN}"/>`,
  activityTransit: `${soft('M8 3.5h8a3 3 0 0 1 3 3V17a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 17V6.5a3 3 0 0 1 3-3Z')}${line('M8 3.5h8a3 3 0 0 1 3 3V17a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 17V6.5a3 3 0 0 1 3-3ZM8 18.5v2M16 18.5v2', NAVY)}<rect x="7.3" y="6.2" width="9.4" height="5" rx="1.2" fill="${NAVY}"/><circle cx="8.7" cy="14.6" r="1.2" fill="${SUN}"/><circle cx="15.3" cy="14.6" r="1.2" fill="${SUN}"/>`,
  // 날씨
  clear: `<circle cx="12" cy="12" r="9" fill="${SUN}" opacity="0.3"/><circle cx="12" cy="12" r="5.6" fill="${SUN}"/>`,
  partlyCloudy: `<circle cx="9" cy="8.5" r="6.5" fill="${SUN}" opacity="0.3"/><circle cx="9" cy="8.5" r="4.2" fill="${SUN}"/><path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(2.5 2.5)"/>`,
  cloudy: `<path d="${CLOUD}" fill="${CLOUD_COLOR}" opacity="0.45" transform="translate(-2 -3)"/><path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(1.5 1)"/>`,
  rain: `<path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(0 -4)"/>${line('M8 17.5l-1.2 3M12.5 17.5l-1.2 3M17 17.5l-1.2 3', BLUE, 2)}`,
  snow: `<path d="${CLOUD}" fill="${CLOUD_COLOR}" transform="translate(0 -4)"/><circle cx="8" cy="19" r="1.5" fill="${SNOW}"/><circle cx="12.5" cy="21" r="1.5" fill="${SNOW}"/><circle cx="17" cy="19" r="1.5" fill="${SNOW}"/>`,
  thunder: `<path d="${CLOUD}" fill="${STORM_CLOUD}" transform="translate(0 -4)"/><path d="M13 14.5l-3 4.5h3l-1.5 4 4.5-6h-3l1.5-2.5Z" fill="${SUN}"/>`,
  wind: `${line('M3 9h10.5a3 3 0 1 0-3-3', CLOUD_COLOR)}${line('M3 13.5h15a3 3 0 1 1-3 3', NAVY)}${line('M3 18h6', CLOUD_COLOR)}`,
} as const;

export type FlatIconName = keyof typeof ICON_BODIES;

export function flatIconSvg(name: FlatIconName) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${ICON_BODIES[name]}</svg>`;
}

export const FLAT_ICON_NAMES = Object.keys(ICON_BODIES) as FlatIconName[];

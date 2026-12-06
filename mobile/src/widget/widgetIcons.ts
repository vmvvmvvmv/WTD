// 위젯 아이콘(SVG 문자열). 앱과 같은 손그림 스타일, 색은 배경별 글자 색(선)과 강조색(면)을 받는다.
// 위젯 라이브러리의 SvgWidget이 문자열을 그대로 그린다. 모두 24x24 기준.
export type WidgetIconName = 'clear' | 'night' | 'cloudy' | 'rain' | 'snow' | 'thunder' | 'dust' | 'time' | 'ok' | 'alert' | 'umbrella' | 'move';

const CLOUD = 'M7 18.5a4.5 4.5 0 0 1-.6-8.96A5.5 5.5 0 0 1 17 8.6a4 4 0 0 1 .5 7.97V16.6c0 1.05-.85 1.9-1.9 1.9Z';

function body(name: WidgetIconName, main: string, accent: string) {
  // 앱 아이콘과 같은 손그림: 강조색 면을 왼쪽 아래로 어긋나게 깔고 글자색 선을 위에 긋는다.
  const ink = (d: string, w = 1.5) => `<path d="${d}" stroke="${main}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  const inked = (d: string) => `<path d="${d}" fill="${accent}" opacity="0.6" transform="translate(-1.1 1.1)"/>${ink(d)}`;
  const spark = (x: number, y: number, r: number) => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${main}"/>`;
  const cloud = (ty: number) => `<g transform="translate(0 ${ty})">${inked(CLOUD)}</g>`;
  const CIRCLE = 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z';
  switch (name) {
    case 'clear':
      return `${inked('M16.6 12a4.6 4.6 0 1 1-9.2 0 4.6 4.6 0 0 1 9.2 0Z')}${ink('M12 3.2v2M12 18.8v2M3.2 12h2M18.8 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M5.8 18.2l1.4-1.4M16.8 7.2l1.4-1.4')}${spark(21, 3.4, 1.2)}`;
    case 'night':
      return `${inked('M15.5 3.5a8.5 8.5 0 1 0 5 13.9A7 7 0 0 1 15.5 3.5Z')}${spark(19.5, 6, 1.4)}${spark(9, 9, 0.9)}`;
    case 'cloudy':
      return `<g transform="translate(-1.5 -3.5) scale(0.8)" opacity="0.6">${inked(CLOUD)}</g>${cloud(1.2)}${spark(3.2, 19.5, 1)}`;
    case 'rain':
      return `${cloud(-4)}${ink('M8 17.5l-1 2.8M12.5 17.5l-1 2.8M17 17.5l-1 2.8', 1.8)}`;
    case 'snow':
      return `${cloud(-4)}<circle cx="8" cy="19" r="1.3" fill="${accent}" stroke="${main}" stroke-width="1"/><circle cx="12.5" cy="21" r="1.3" fill="${accent}" stroke="${main}" stroke-width="1"/><circle cx="17" cy="19" r="1.3" fill="${accent}" stroke="${main}" stroke-width="1"/>`;
    case 'thunder':
      return `${cloud(-4)}<path d="M13 14.2l-3.2 4.6h3l-1.4 4 4.8-6.2h-3l1.6-2.4Z" fill="${accent}" stroke="${main}" stroke-width="1.1" stroke-linejoin="round"/>`;
    case 'dust':
      return `${inked('M13.8 12a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0Z')}${inked('M9.2 7.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z')}${inked('M19.4 13.5a1.9 1.9 0 1 1-3.8 0 1.9 1.9 0 0 1 3.8 0Z')}${ink('M9 17.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM16.2 6.2a1.3 1.3 0 1 1-2.6 0 1.3 1.3 0 0 1 2.6 0ZM15.4 19a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0Z', 1.1)}`;
    case 'time':
      return `${inked(CIRCLE)}${ink('M12 7.5V12l3.2 2', 1.8)}`;
    case 'ok':
      return `${inked(CIRCLE)}${ink('M8 12.3l2.7 2.7L16 9.5', 1.9)}`;
    case 'alert':
      return `${inked('M12 4 21 19.5H3Z')}${ink('M12 9.5v4.5', 1.9)}<circle cx="12" cy="16.9" r="1.1" fill="${main}"/>`;
    case 'umbrella':
      return `${inked('M12 4a8.5 8.5 0 0 1 8.5 8.5h-17A8.5 8.5 0 0 1 12 4Z')}${ink('M12 12.5v6a2 2 0 0 1-4 0', 1.6)}`;
    case 'move':
      return `<path d="M5 17a7 7 0 0 1 12.5-7.5M18.5 5v5h-5" stroke="${accent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none" transform="translate(-0.9 0.9)"/>${ink('M5 17a7 7 0 0 1 12.5-7.5M18.5 5v5h-5', 1.8)}`;
  }
}

export function widgetIconSvg(name: WidgetIconName, main: string, accent: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body(name, main, accent)}</svg>`;
}

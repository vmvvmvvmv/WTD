// 위젯 아이콘(SVG 문자열). 배경 그림과 같은 납작한 면 + 반투명 겹 스타일, 색은 배경별 글자 색과 강조색을 받는다.
// 위젯 라이브러리의 SvgWidget이 문자열을 그대로 그린다. 모두 24x24 기준.
export type WidgetIconName = 'clear' | 'night' | 'cloudy' | 'rain' | 'snow' | 'thunder' | 'dust' | 'time' | 'ok' | 'alert' | 'umbrella' | 'move';

const CLOUD = 'M7 18.5a4.5 4.5 0 0 1-.6-8.96A5.5 5.5 0 0 1 17 8.6a4 4 0 0 1 .5 7.97V16.6c0 1.05-.85 1.9-1.9 1.9Z';

function body(name: WidgetIconName, main: string, accent: string) {
  switch (name) {
    case 'clear':
      return `<circle cx="12" cy="12" r="8.5" fill="${accent}" opacity="0.35"/><circle cx="12" cy="12" r="5.5" fill="${accent}"/>`;
    case 'night':
      return `<path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.9A7 7 0 0 1 15.5 3.5Z" fill="${accent}"/><circle cx="19" cy="6" r="1.2" fill="${accent}" opacity="0.6"/>`;
    case 'cloudy':
      return `<path d="${CLOUD}" fill="${main}" opacity="0.45" transform="translate(-2 -3)"/><path d="${CLOUD}" fill="${main}" transform="translate(1.5 1)"/>`;
    case 'rain':
      return `<path d="${CLOUD}" fill="${main}" transform="translate(0 -4)"/><path d="M8 17.5l-1.2 3M12.5 17.5l-1.2 3M17 17.5l-1.2 3" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>`;
    case 'snow':
      return `<path d="${CLOUD}" fill="${main}" transform="translate(0 -4)"/><circle cx="8" cy="19" r="1.4" fill="${accent}"/><circle cx="12.5" cy="21" r="1.4" fill="${accent}"/><circle cx="17" cy="19" r="1.4" fill="${accent}"/>`;
    case 'thunder':
      return `<path d="${CLOUD}" fill="${main}" transform="translate(0 -4)"/><path d="M13 14.5l-3 4.5h3l-1.5 4 4.5-6h-3l1.5-2.5Z" fill="${accent}"/>`;
    case 'dust':
      return `<circle cx="7" cy="8" r="2.2" fill="${main}" opacity="0.45"/><circle cx="15" cy="6.5" r="1.6" fill="${main}" opacity="0.45"/><circle cx="11" cy="12" r="2.8" fill="${main}"/><circle cx="17.5" cy="13" r="2" fill="${main}" opacity="0.7"/><circle cx="7.5" cy="17" r="1.8" fill="${main}" opacity="0.7"/><circle cx="14" cy="18.5" r="1.4" fill="${main}" opacity="0.45"/>`;
    case 'time':
      return `<circle cx="12" cy="12" r="9" fill="${main}" opacity="0.3"/><path d="M12 7v5l3.5 2" stroke="${main}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    case 'ok':
      return `<circle cx="12" cy="12" r="9" fill="${main}" opacity="0.3"/><path d="M8 12.3l2.7 2.7L16 9.5" stroke="${main}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    case 'alert':
      return `<path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.4 12.8A2 2 0 0 1 19.4 20H4.6a2 2 0 0 1-1.7-2.9Z" fill="${accent}" opacity="0.85"/><path d="M12 9v4.5" stroke="${main}" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1.2" fill="${main}"/>`;
    case 'umbrella':
      return `<path d="M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9Z" fill="${accent}"/><path d="M12 12v6.5a2 2 0 0 1-4 0" stroke="${main}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
    case 'move':
      return `<path d="M5 17a7 7 0 0 1 12.5-7.5" stroke="${main}" stroke-width="2.2" stroke-linecap="round" fill="none"/><path d="M18.5 5v5h-5" stroke="${main}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  }
}

export function widgetIconSvg(name: WidgetIconName, main: string, accent: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body(name, main, accent)}</svg>`;
}

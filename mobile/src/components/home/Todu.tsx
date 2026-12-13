import { Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { styles } from '../../styles/appStyles';
import type { ToduMood } from '../../features/todu/toduLine';

// 토두 그림: 홈 배너처럼 테두리 없는 납작한 색면 + 아래쪽 같은 계열 그림자. 시안은 docs/agent-character/cat-weather-v1.svg.
const INK = '#2A2A33';
const SHADE = '#C9D6E6';
const CHEEK = '#F6B9A4';
const YELLOW = '#FFC94D';
const YELLOW_SHADE = '#E0A928';
const BODY = 'M62 186C58 142 76 132 100 132C124 132 142 142 138 186Z';
const line = (d: string, width = 4) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const at = (y: number, inner: string) => `<g transform="translate(100 ${y})">${inner}</g>`;

const cheeks = (y: number) => at(y, `<ellipse cx="-30" cy="11" rx="8" ry="5.5" fill="${CHEEK}"/><ellipse cx="30" cy="11" rx="8" ry="5.5" fill="${CHEEK}"/>`);
const mouth = line('M-5 10q5 5 10 0', 3.5);
const EYES = {
  happy: line('M-22 0q6-7 12 0M10 0q6-7 12 0'),
  dot: `<circle cx="-16" cy="-2" r="5" fill="${INK}"/><circle cx="16" cy="-2" r="5" fill="${INK}"/>`,
  up: `<circle cx="-14" cy="-7" r="5" fill="${INK}"/><circle cx="18" cy="-7" r="5" fill="${INK}"/>`,
  sleep: line('M-22-2q6 5 12 0M10-2q6 5 12 0'),
  squint: line('M-22-7l10 5-10 5M22-7l-10 5 10 5'),
  wide: `<circle cx="-16" cy="-2" r="8" fill="${INK}"/><circle cx="16" cy="-2" r="8" fill="${INK}"/><circle cx="-13" cy="-5" r="2.6" fill="#FFFFFF"/><circle cx="19" cy="-5" r="2.6" fill="#FFFFFF"/>`,
};
const tail = `<path d="M136 176q32 0 28-34q-2-12-12-10" fill="none" stroke="${SHADE}" stroke-width="10" stroke-linecap="round"/>`;

// 하얀 고양이(맑음·흐림·밤·눈·바람)
const plainCat = `${tail}<path d="${BODY}" fill="${SHADE}" transform="translate(0 7)"/><path d="${BODY}" fill="#FFFFFF"/>`
  + `<path d="M64 84L60 46 96 66ZM136 84l4-38-36 20Z" fill="#FFFFFF"/><path d="M68 76l-2-20 18 12ZM132 76l2-20-18 12Z" fill="${CHEEK}"/>`
  + `<circle cx="100" cy="106" r="40" fill="${SHADE}"/><circle cx="100" cy="100" r="40" fill="#FFFFFF"/>${cheeks(104)}`;
// 노란 우비 고양이(비·천둥): 우비 모자에 귀 모양이 솟아 있다.
const raincoatCat = `${tail}<path d="${BODY}" fill="${YELLOW_SHADE}" transform="translate(0 7)"/><path d="${BODY}" fill="${YELLOW}"/>`
  + `<path d="M58 64l2-24 22 14ZM142 64l-2-24-22 14Z" fill="${YELLOW}"/>`
  + `<circle cx="100" cy="104" r="52" fill="${YELLOW_SHADE}"/><circle cx="100" cy="98" r="52" fill="${YELLOW}"/><circle cx="100" cy="108" r="40" fill="#FFFFFF"/>${cheeks(112)}`;
const scarf = (tailPiece: string) => `<path d="M68 132Q100 146 132 132v14Q100 160 68 146Z" fill="#EE8F7A"/><path d="${tailPiece}" fill="#D9786A"/>`;

const TODU_SVG: Record<ToduMood, string> = {
  clear: plainCat + at(102, EYES.happy + mouth),
  cloudy: plainCat + at(102, EYES.up) + at(104, mouth),
  night: plainCat
    + '<path d="M62 80C66 40 134 40 138 80Q100 70 62 80Z" fill="#8FA8D8"/><path d="M100 46C120 30 150 30 168 52 150 48 134 52 126 64Z" fill="#8FA8D8"/><circle cx="168" cy="52" r="9" fill="#FFFFFF"/>'
    + at(104, EYES.sleep + mouth),
  nightCloudy: plainCat
    + '<path d="M56 150Q100 136 144 150l-4 40H60Z" fill="#8FA8D8"/><path d="M70 160h60M66 174h68" stroke="#A9BCE2" stroke-width="4"/>'
    + at(104, EYES.sleep + mouth),
  rain: raincoatCat + at(112, EYES.dot + mouth),
  snow: plainCat
    + '<path d="M64 92C62 44 138 44 136 92" fill="none" stroke="#EE8F7A" stroke-width="7" stroke-linecap="round"/><circle cx="62" cy="96" r="13" fill="#EE8F7A"/><circle cx="138" cy="96" r="13" fill="#EE8F7A"/>'
    + scarf('M114 148l4 28 14-2-4-28Z') + at(102, EYES.happy + mouth),
  wind: plainCat + scarf('M128 136q28-4 50-22l6 12q-24 18-54 22Z') + at(104, EYES.squint + mouth),
  thunder: raincoatCat + at(112, `${EYES.wide}<ellipse cx="0" cy="13" rx="4" ry="5" fill="${INK}"/>`),
};

// 그림 둘레: 꼬리·모자 방울·펄럭이는 목도리까지 들어가는 칸.
const VIEW_BOX = '40 28 150 166';
const ASPECT = 166 / 150;

export function ToduCat({ mood, size = 52 }: { mood: ToduMood; size?: number }) {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW_BOX}">${TODU_SVG[mood]}</svg>`;
  return <SvgXml height={size * ASPECT} width={size} xml={xml} />;
}

// 홈 배너 아래쪽 줄: 한마디(오른쪽 정렬) + 토두. 글자색은 배너 장면 글자색을 받는다.
export function HomeTodu({ color, line: text, mood }: { color: string; line: string; mood: ToduMood }) {
  return (
    <View accessible accessibilityLabel={`토두: ${text}`} style={styles.homeToduRow}>
      <Text numberOfLines={2} style={[styles.homeToduText, { color }]}>{text}</Text>
      <ToduCat mood={mood} />
    </View>
  );
}

import { bauhausColors } from './bauhaus';

// 앱 강조색. 홈 배너 장면(밤·맑음·흐림·비·눈)을 따라 바뀐다: 아이콘의 파란 면, 탭 바, 버튼, 링크 글자.
// 흰 바탕·배치는 그대로 두고 강조색 묶음만 바꾼다. AppContent가 그릴 때마다 applyAccentPalette로 지금 장면 색을 넣는다.
export type AccentPalette = { blue: string; blueLine: string; blueSoft: string; blueText: string };

// 처음 만든 파랑 묶음. 스타일 파일에 이 값으로 박혀 있어 recolor가 이 값을 찾아 바꾼다.
export const BASE_ACCENT: AccentPalette = { blue: '#3E63E6', blueLine: '#C9D3F6', blueSoft: '#ECF0FD', blueText: '#3553D1' };

export let accentTone = BASE_ACCENT.blue;
export let accentSoftTone = BASE_ACCENT.blueSoft;
export const accentBorderTone = bauhausColors.border;

let current = BASE_ACCENT;
let version = 0;
const listeners: (() => void)[] = [];

export function currentAccent() {
  return current;
}

// 모듈에서 미리 만든 스타일(StyleSheet)을 새 색으로 다시 만들 때 쓰는 알림.
export function onAccentChange(listener: () => void) {
  listeners.push(listener);
}

export function applyAccentPalette(palette: AccentPalette) {
  if (palette === current) return;
  current = palette;
  version += 1;
  accentTone = palette.blue;
  accentSoftTone = palette.blueSoft;
  // 여러 화면이 bauhausColors.blue를 직접 읽어서 같은 객체 값도 바꾼다.
  Object.assign(bauhausColors as Record<string, string>, { blue: palette.blue, blueSoft: palette.blueSoft, blueText: palette.blueText });
  listeners.forEach((listener) => listener());
}

export function accentVersion() {
  return version;
}

// 문자열 안의 처음 파랑 값을 지금 장면 색으로 바꾼다(SVG 문자열, 스타일 값).
export function recolorText(text: string) {
  if (current === BASE_ACCENT) return text;
  let out = text;
  (Object.keys(BASE_ACCENT) as (keyof AccentPalette)[]).forEach((key) => {
    out = out.split(BASE_ACCENT[key]).join(current[key]).split(BASE_ACCENT[key].toLowerCase()).join(current[key]);
  });
  return out;
}

// 스타일 객체를 깊이 돌며 처음 파랑 값만 지금 색으로 바꾼 복사본을 만든다.
export function recolorStyles<T>(styles: T): T {
  if (current === BASE_ACCENT) return styles;
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') return recolorText(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, inner]) => [key, walk(inner)]));
    }
    return value;
  };
  return walk(styles) as T;
}

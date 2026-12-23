// 홈 '오늘 이따가' 그래프의 하늘 띠 색과 위쪽 한 줄 요약. 화면 코드와 떼어 두어 테스트할 수 있게 했다.

// dayPrefix: 다른 날 시간일 때 앞에 붙일 말(예: '내일 '). 요약 문구에서 비가 다음 날 그칠 때 쓴다.
export type HourGraphPoint = { dayPrefix?: string; hour: string; isCurrent?: boolean; isRainy: boolean; label: string; temperature?: number };

// 시간대별 하늘 띠: 비·눈 오는 시간은 회청색, 해 뜰·질 녘은 살구, 밤은 남색 빛, 나머지는 낮 하늘색.
export type SkyBand = 'day' | 'dusk' | 'night' | 'rain';
// 그래프 맨 아래 얇은 띠의 색과 이름(띠가 바뀌는 칸에만 이름을 적는다).
export const SKY_STRIP_COLORS: Record<SkyBand, string> = { day: '#BFDAF5', dusk: '#F0C9A4', night: '#B9C5DC', rain: '#9DB6DD' };
// 해가 뜨고 지는 칸은 이름 대신 시각(비가 와서 띠가 '비' 색이어도 시각은 보이게).
export function skyBandName(band: SkyBand, hour: number, sun: SunHours) {
  if (hour === Math.floor(sun.sunrise)) return `일출 ${clockText(sun.sunrise)}`;
  if (hour === Math.floor(sun.sunset)) return `일몰 ${clockText(sun.sunset)}`;
  return { day: '낮', dusk: '', night: '밤', rain: '비' }[band];
}

export type SunHours = { sunrise: number; sunset: number };

// 그날 해 뜨고 지는 시각(한국 시간, 시 단위 소수). NOAA 근사식.
// 좌표를 안 넘기면 한국 가운데(북위 36.5°, 동경 127.8°) 기준이라 지역마다 ±15분쯤 어긋난다. 시각을 글자로 보여 줄 땐 지역 좌표를 넘기기.
export function sunHours(date: string, lat = 36.5, lng = 127.8): SunHours {
  const [year, month, day] = date.split('-').map(Number);
  const dayOfYear = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;
  const g = (2 * Math.PI / 365) * (dayOfYear - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const rad = Math.PI / 180;
  const hourAngle = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl)) / rad;
  const kst = (utcMinutes: number) => (utcMinutes + 540) / 60;
  return { sunrise: kst(720 - 4 * (lng + hourAngle) - eqTime), sunset: kst(720 - 4 * (lng - hourAngle) - eqTime) };
}

// '7:29'. 분으로 먼저 반올림해 '7:60'이 나오지 않게.
export function clockText(hours: number) {
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

// 해 뜨는 시각·지는 시각이 든 한 시간 칸이 '해 뜰·질 녘', 그 사이 낮, 나머지 밤. 비가 오면 비가 먼저.
export function skyBand(point: Pick<HourGraphPoint, 'hour' | 'isRainy'>, sun: SunHours): SkyBand {
  if (point.isRainy) return 'rain';
  const hour = Number(point.hour.slice(0, 2));
  const rise = Math.floor(sun.sunrise);
  const set = Math.floor(sun.sunset);
  if (hour === rise || hour === set) return 'dusk';
  if (hour < rise || hour > set) return 'night';
  return 'day';
}

// 하늘 띠가 '밤'인 시각의 맑음은 해 대신 달. 해 뜰·질 녘 칸과 다른 날씨는 그대로
export function nightIconKind<Kind extends string>(kind: Kind, date: string, hour: number, sun = sunHours(date)) {
  const time = String(Math.floor(hour)).padStart(2, '0');
  return kind === 'clear' && skyBand({ hour: time, isRainy: false }, sun) === 'night' ? 'clearNight' as const : kind;
}

const hourText = (point: HourGraphPoint) => `${point.dayPrefix ?? ''}${Number(point.hour.slice(0, 2))}시`;

// 예: { headline: '15시~19시 비', kind: 'rain', range: '최저 5° · 최고 9°' }. 앞에 비·눈 아이콘을 붙여 짧게 보여 준다.
// 비가 그날 끝까지 이어지면 다음 시간들(after)에서 그치는 시각을 찾아 '현재~내일 8시 비', 거기서도 안 그치면 '15시부터 비'.
export function hourGraphSummary(points: HourGraphPoint[], after: HourGraphPoint[] = []) {
  const temperatures = points.map((point) => point.temperature).filter((value): value is number => value !== undefined);
  const range = temperatures.length
    ? `최저 ${Math.round(Math.min(...temperatures))}° · 최고 ${Math.round(Math.max(...temperatures))}°`
    : '';
  const first = points.findIndex((point) => point.isRainy);
  if (first < 0) return { headline: '', kind: null, range, rainy: false };
  const last = points.length - 1 - [...points].reverse().findIndex((point) => point.isRainy);
  const kind = points.slice(first, last + 1).some((point) => point.isRainy && point.label.includes('눈')) ? '눈' : '비';
  const start = points[first].isCurrent ? '현재' : hourText(points[first]);
  const stop = last === points.length - 1 ? after.find((point) => !point.isRainy) : points[last + 1];
  const rain = stop ? `${start}~${hourText(stop)} ${kind}` : `${start}부터 ${kind}`;
  return { headline: rain, kind: kind === '눈' ? 'snow' as const : 'rain' as const, range, rainy: true };
}

// 시간별 줄은 여러 날이 이어져 있다. 날짜 줄에서 고른 날로 넘길 칸(그날 첫 칸, 없으면 0).
export function dayStartIndex(items: { date: string }[], date: string) {
  return Math.max(0, items.findIndex((item) => item.date === date));
}

// 넘기는 중 날짜 줄 밑줄을 옮길 날: 화면 맨 왼쪽 칸(조금이라도 보이는 칸)의 날짜.
// 전날 칸이 한 칸이라도 보이면 전날을 유지하고, 다 넘어가야 다음 날로 바뀐다(12-20 사용자 결정).
export function dateAtScroll(items: { date: string }[], offsetX: number, cellWidth: number) {
  if (!items.length || cellWidth <= 0) return undefined;
  const index = Math.min(items.length - 1, Math.max(0, Math.floor(offsetX / cellWidth + 0.001)));
  return items[index].date;
}

// 날짜가 바뀌는 칸(앞 칸과 날짜가 다른 칸)에 붙일 짧은 날짜 글자. 예: '21일(월)'.
export function dayChangeMark(items: { date: string }[], position: number) {
  if (position === 0 || items[position].date === items[position - 1].date) return null;
  const date = items[position].date;
  return `${Number(date.slice(8, 10))}일(${'일월화수목금토'[new Date(`${date}T12:00:00`).getDay()]})`;
}

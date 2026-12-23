import type { StationDustItem } from '../../types/dust';

// 홈 '날씨 지도': 시·군·구 모양 위에 구마다 기온을 적는 지도의 계산(그리기는 RegionWeatherMap).
type Point = [number, number];
export type SggShape = { name: string; rings: number[][]; sido: string };
export type SggRegion = { center: Point; box: [number, number, number, number]; name: string; rings: Point[][]; sido: string };
export type RegionMapItem = { isMe: boolean; label?: { pill: boolean; x: number; y: number }; path: string; region: SggRegion };

const UNIT = 10000; // sggShapes.json의 좌표 단위(scripts/build-sgg-map.mjs)
const KM_PER_LAT = 111;
const NAME_SIZE = 11;
const MY_NAME_SIZE = 13;
const MY_LABEL_RADIUS = 15; // 내 지역 글자가 들어갈 만큼만 확대(px)
const LABEL_RADIUS = 9.5; // 이보다 좁은 이웃 지역은 글자를 뺌(px)
const MIN_LABELS = 3; // 섬처럼 주변이 안 보이면 이만큼 보일 때까지 넓힘
const MAX_SCALE = 14; // 가장 가까이(km당 px)
const MIN_SCALE = 0.5; // 가장 멀리: 전국이 다 보이는 정도(km당 px)

const boxOf = (ring: Point[]): [number, number, number, number] => ring.reduce(
  (box, [x, y]) => [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] as [number, number, number, number],
  [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number],
);

export function parseSggShapes(shapes: SggShape[]): SggRegion[] {
  return shapes.map(({ name, rings, sido }) => {
    const points = rings.map((flat) => {
      const ring: Point[] = [];
      let x = 0, y = 0;
      for (let i = 0; i < flat.length; i += 2) {
        x += flat[i];
        y += flat[i + 1];
        ring.push([x / UNIT, y / UNIT]);
      }
      return ring;
    });
    const main = boxOf(points[0]); // 첫 고리가 가장 큰 덩어리
    // '수원시장안구' → '장안구'
    return { box: boxOf(points.flat()), center: [(main[0] + main[2]) / 2, (main[1] + main[3]) / 2], name: name.replace(/^.+시(?=.+구$)/, ''), rings: points, sido };
  });
}

function isInside([x, y]: Point, ring: Point[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function distanceToRing([x, y]: Point, ring: Point[]) {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return best;
}

// 좌표가 속한 시·군·구. 단순하게 줄인 해안선 밖(부두 등)이면 5km 안에서 가장 가까운 곳.
export function regionAt(regions: SggRegion[], lat: number, lng: number) {
  const point: Point = [lng, lat];
  const near = regions.filter(({ box }) => lng > box[0] - 0.05 && lng < box[2] + 0.05 && lat > box[1] - 0.05 && lat < box[3] + 0.05);
  const inside = near.find((region) => region.rings.some((ring) => isInside(point, ring)));
  if (inside) return inside;
  let best: SggRegion | undefined;
  let bestDistance = 0.05;
  near.forEach((region) => region.rings.forEach((ring) => {
    const distance = distanceToRing(point, ring);
    if (distance < bestDistance) { best = region; bestDistance = distance; }
  }));
  return best;
}

// 그 자리가 속한 덩어리. 섬이 흩어진 곳(옹진군 등)은 사용자가 있는 섬, 자리를 모르면 가장 큰 덩어리.
function ringAt(region: SggRegion, at?: Point) {
  if (!at) return region.rings[0];
  return region.rings.find((ring) => isInside(at, ring))
    ?? region.rings.reduce((best, ring) => (distanceToRing(at, ring) < distanceToRing(at, best) ? ring : best));
}

// 글자를 놓기 가장 넓은 자리와 그 반지름. area(왼쪽·위·오른쪽·아래)를 주면 그 안에서만 찾음.
function labelSpot(ring: Point[], area = [-Infinity, -Infinity, Infinity, Infinity]) {
  const box = boxOf(ring);
  const left = Math.max(area[0], box[0]), top = Math.max(area[1], box[1]), right = Math.min(area[2], box[2]), bottom = Math.min(area[3], box[3]);
  if (left > right || top > bottom) return null;
  const step = Math.min(right - left, bottom - top) / 14 || 1;
  let best: { radius: number; x: number; y: number } | null = null;
  for (let x = left; x <= right; x += step) {
    for (let y = top; y <= bottom; y += step) {
      if (!isInside([x, y], ring)) continue;
      const radius = distanceToRing([x, y], ring);
      if (!best || radius > best.radius) best = { radius, x, y };
    }
  }
  return best;
}

export function buildRegionMap(regions: SggRegion[], me: SggRegion, width: number, height: number, at?: Point): RegionMapItem[] {
  const area = [20, 18, width - 20, height - 20];
  const myRing = ringAt(me, at);
  const main = boxOf(myRing);
  const lng = (main[0] + main[2]) / 2, lat = (main[1] + main[3]) / 2;
  const kmPerLng = KM_PER_LAT * Math.cos((lat * Math.PI) / 180);
  const projectAt = (scale: number) => ([x, y]: Point): Point => [width / 2 + (x - lng) * kmPerLng * scale, height / 2 - (y - lat) * KM_PER_LAT * scale];
  const fit = Math.min(MAX_SCALE, (height * 0.88) / ((main[3] - main[1]) * KM_PER_LAT), (width * 0.88) / ((main[2] - main[0]) * kmPerLng));
  const mine = labelSpot(myRing.map(projectAt(fit)), area);
  const start = mine ? Math.min(fit, (MY_LABEL_RADIUS * fit) / mine.radius) : fit;

  // 글자가 모자라면 점점 넓혀 보고, 그래도 모자라면(제주 등) 조금 키워 본다. 가장 많이 보인 배율을 씀.
  const scales = [start];
  for (let scale = start * 0.75; scale > MIN_SCALE; scale *= 0.75) scales.push(scale);
  scales.push(Math.min(start, MIN_SCALE), Math.min(fit, start * 1.35), Math.min(fit, start * 1.8));
  let most = 0;
  let result: RegionMapItem[] = [];
  for (const scale of scales) {
    const project = projectAt(scale);
    const items = regions.flatMap((region) => {
      const [x1, y1] = project([region.box[0], region.box[3]]);
      const [x2, y2] = project([region.box[2], region.box[1]]);
      if (region !== me && (x2 < 0 || x1 > width || y2 < 0 || y1 > height)) return [];
      const rings = region.rings.map((ring) => ring.map(project));
      return [{ isMe: region === me, region, rings, spot: labelSpot(region === me ? myRing.map(project) : rings[0], area) }];
    });
    const taken: number[][] = [];
    const labels = new Map<SggRegion, RegionMapItem['label']>();
    // 내 지역 먼저, 그다음 자리가 넓은 순서. 글자가 겹치면 그 지역은 색만 칠함.
    [...items].sort((a, b) => Number(b.isMe) - Number(a.isMe) || (b.spot?.radius ?? 0) - (a.spot?.radius ?? 0)).forEach(({ isMe, region, spot }) => {
      if (!isMe && (!spot || spot.radius < LABEL_RADIUS)) return;
      const { x, y } = spot ?? { x: width / 2, y: height / 2 };
      const pill = isMe && (spot?.radius ?? 0) < Math.max(MY_LABEL_RADIUS - 2, region.name.length * 4.4);
      const half = Math.max(16, (region.name.length * (isMe ? MY_NAME_SIZE : NAME_SIZE)) / 2) + (pill ? 9 : 1);
      const box = [x - half, y - (isMe ? 20 : 15), x + half, y + (isMe ? 20 : 15)];
      if (!isMe && (box[0] < 0 || box[2] > width || taken.some((other) => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3]))) return;
      taken.push(box);
      labels.set(region, { pill, x, y });
    });
    if (labels.size > most) {
      most = labels.size;
      result = items.map(({ isMe, region, rings }) => ({
        isMe,
        label: labels.get(region),
        path: rings.map((ring) => `M${ring.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`).join(''),
        region,
      }));
    }
    if (most >= MIN_LABELS) break;
  }
  return result;
}

// 측정소 날씨가 지금 것인지: 저장해 둔 목록은 며칠 전 것일 수 있어 2시간 넘은 값은 쓰지 않음.
export function isFreshWeather(station: StationDustItem, now: Date) {
  const time = station.weatherTime ? new Date(station.weatherTime.replace(' ', 'T')).getTime() : NaN;
  return now.getTime() - time < 2 * 60 * 60 * 1000;
}

const hasNumber = (value?: string | number | null) => value != null && value !== '' && Number.isFinite(Number(value));
export const hasFreshTemperature = (now: Date) => (station: StationDustItem) => hasNumber(station.weatherTemperature) && isFreshWeather(station, now);
export const hasDust = (station: StationDustItem) => hasNumber(station.pm10);

const BORROW_LIMIT = 0.25; // 약 25km

// 구마다 한 곳: 그 구 안에서 값이 있고(accepts) 구 가운데에 가장 가까운 측정소. 구 안에 없으면 25km 안에서 가장 가까운 곳을 빌림.
export function regionStations(regions: SggRegion[], stations: StationDustItem[], accepts: (station: StationDustItem) => boolean) {
  const best = new Map<SggRegion, { distance: number; station: StationDustItem }>();
  const usable: { lat: number; lng: number; station: StationDustItem }[] = [];
  stations.forEach((station) => {
    if (station.lat == null || station.lng == null || !accepts(station)) return;
    usable.push({ lat: station.lat, lng: station.lng, station });
    const region = regionAt(regions, station.lat, station.lng);
    if (!region) return;
    const distance = Math.hypot((station.lng - region.center[0]) * 0.8, station.lat - region.center[1]);
    if (distance < (best.get(region)?.distance ?? Infinity)) best.set(region, { distance, station });
  });
  regions.forEach((region) => {
    if (best.has(region)) return;
    let distance = BORROW_LIMIT;
    usable.forEach(({ lat, lng, station }) => {
      const away = Math.hypot((lng - region.center[0]) * 0.8, lat - region.center[1]);
      if (away < distance) { distance = away; best.set(region, { distance, station }); }
    });
  });
  return new Map([...best].map(([region, { station }]) => [region, station]));
}

const COLOR_STOPS: [number, number[]][] = [
  [-12, [106, 134, 230]], [-5, [134, 168, 242]], [0, [166, 203, 248]], [4, [162, 220, 228]], [7, [180, 226, 180]],
  [10, [227, 232, 143]], [15, [248, 216, 120]], [22, [248, 183, 106]], [28, [242, 149, 104]], [34, [229, 115, 108]],
];

// 시·도의 테두리(다른 시·도와 맞닿은 선 + 바다 쪽 외곽선). 이웃한 시·군·구는 경계의 꼭짓점이 똑같아서, 같은 시·도 두 곳이 함께 가진 변만 빼고 이으면 된다.
export function sidoBorders(regions: Pick<SggRegion, 'name' | 'rings' | 'sido'>[]) {
  // 자료에는 광주와 전남이 한 시·도지만 지도에 이름을 따로 적으므로 광주(구)를 나눔
  const groupOf = ({ name, sido }: { name: string; sido: string }) => (sido === '전남광주통합특별시' && name.endsWith('구') ? '광주' : sido);
  const edgeKey = (a: Point, b: Point) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`);
  const edges = new Map<string, { drawn?: boolean; groups: string[] }>();
  const eachEdge = (visit: (key: string, region: { name: string; sido: string }, from: Point, to: Point, index: number) => void) => regions.forEach((region) => region.rings.forEach((ring) => ring.forEach((from, index) => {
    const to = ring[(index + 1) % ring.length];
    visit(edgeKey(from, to), region, from, to, index);
  })));
  eachEdge((key, region) => {
    const edge = edges.get(key);
    if (edge) edge.groups.push(groupOf(region)); else edges.set(key, { groups: [groupOf(region)] });
  });
  const lines: Point[][] = [];
  let line: Point[] | null = null;
  eachEdge((key, _region, from, to, index) => {
    if (index === 0) line = null;
    const edge = edges.get(key)!;
    const inside = edge.groups.length > 1 && edge.groups.every((group) => group === edge.groups[0]);
    if (inside || edge.drawn) { line = null; return; }
    edge.drawn = true;
    if (line) line.push(to); else lines.push(line = [from, to]);
  });
  return lines;
}

// 기온 색(같은 기온은 언제나 같은 색). 값이 없으면 회색.
export function temperatureColor(temperature: number | null) {
  if (temperature === null) return '#E6E9EE';
  const next = COLOR_STOPS.findIndex(([at]) => temperature < at);
  if (next === 0) return `rgb(${COLOR_STOPS[0][1].join(',')})`;
  if (next < 0) return `rgb(${COLOR_STOPS[COLOR_STOPS.length - 1][1].join(',')})`;
  const [from, a] = COLOR_STOPS[next - 1], [to, b] = COLOR_STOPS[next];
  const t = (temperature - from) / (to - from);
  return `rgb(${a.map((value, i) => Math.round(value + (b[i] - value) * t)).join(',')})`;
}

// 전국 지도의 화면 좌표: 메르카토르를 북위 36도에서 약 1km = 1이 되게 맞춤. 지도 페이지(JS)에도 이 글자 그대로 들어감.
export const PROJECT_SOURCE = '(function(lng,lat){var k=5154.25;return[(lng-127.8)*Math.PI/180*k,(0.6742755-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360)))*k]})';
export function projectPoint([lng, lat]: Point): Point {
  const k = 5154.25;
  return [((lng - 127.8) * Math.PI / 180) * k, (0.6742755 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) * k];
}

// 전국 지도의 글자 자리 [x, y, 반지름]. at을 주면 그 자리가 속한 섬에서 찾음.
export function mapSpot(region: SggRegion, at?: Point) {
  const spot = labelSpot(ringAt(region, at).map(projectPoint));
  const [x, y] = projectPoint(region.center);
  return spot ? [spot.x, spot.y, spot.radius] : [x, y, 1];
}

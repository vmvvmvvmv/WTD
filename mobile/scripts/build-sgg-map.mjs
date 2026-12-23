// 홈 '날씨 지도'의 시·군·구 경계(src/features/regionMap/sggShapes.json)를 만든다. 행정구역이 바뀌면 다시 돌린다.
// 원자료: https://github.com/vuski/admdongkor 의 parquet/simplified/sgg_<날짜>_light.parquet (통계청 SGIS, 공공누리 1유형 / CC BY 4.0)
// 준비: npm i --no-save hyparquet hyparquet-compressors
// 실행: node scripts/build-sgg-map.mjs <받은 parquet> src/features/regionMap/sggShapes.json
import fs from 'node:fs';

import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';

const [input, output] = process.argv.slice(2);
const bytes = fs.readFileSync(input);
const rows = await parquetReadObjects({ compressors, file: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) });

const UNIT = 10000; // 좌표를 0.0001도(약 10m) 단위 정수로
const key = (p) => `${p[0]},${p[1]}`;
const areaOf = (ring) => {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
};

const regions = rows.map((row) => {
  const polygons = row.geometry.type === 'Polygon' ? [row.geometry.coordinates] : row.geometry.coordinates;
  const rings = polygons.map(([outer]) => {
    const ring = outer.map(([lng, lat]) => [Math.round(lng * UNIT), Math.round(lat * UNIT)]).filter((p, i, all) => !i || key(p) !== key(all[i - 1]));
    if (key(ring[0]) === key(ring[ring.length - 1])) ring.pop();
    return ring;
  }).filter((ring) => ring.length > 2).sort((a, b) => areaOf(b) - areaOf(a));
  const size = Math.sqrt(areaOf(rings[0]));
  // 작은 섬은 뺀다(큰 덩어리의 1/300보다 작은 것)
  return { name: row.sggnm, rings: rings.filter((ring, i) => !i || areaOf(ring) > areaOf(rings[0]) / 300), sido: row.sidonm, size };
});

// 맞닿은 경계는 양쪽이 똑같이 단순해져야 틈이 안 생긴다: 세 갈래로 만나는 점에서 끊어, 조각마다 같은 방향으로 줄인다.
const neighbours = new Map();
const sizeAt = new Map();
regions.forEach(({ rings, size }) => rings.forEach((ring) => ring.forEach((p, i) => {
  const k = key(p);
  if (!neighbours.has(k)) neighbours.set(k, new Set());
  neighbours.get(k).add(key(ring[(i + 1) % ring.length])).add(key(ring[(i + ring.length - 1) % ring.length]));
  sizeAt.set(k, Math.min(size, sizeAt.get(k) ?? Infinity));
})));
const simplify = (points, tolerance) => {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const x = points[i][0] - a[0], y = points[i][1] - a[1];
    const distance = length ? Math.abs(x * dy - y * dx) / length : Math.hypot(x, y);
    if (distance > far) { far = distance; at = i; }
  }
  if (far <= tolerance) return [a, b];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
};
const simplifyArc = (arc) => {
  const flip = key(arc[0]) > key(arc[arc.length - 1]);
  const tolerance = Math.min(...arc.map((p) => sizeAt.get(key(p)))) / 110;
  const line = simplify(flip ? [...arc].reverse() : arc, tolerance);
  return flip ? [...line].reverse() : line;
};
const simplifyRing = (ring) => {
  let cuts = ring.flatMap((p, i) => (neighbours.get(key(p)).size > 2 ? [i] : []));
  if (cuts.length < 2) {
    const first = cuts[0] ?? ring.reduce((best, p, i) => (key(p) < key(ring[best]) ? i : best), 0);
    const far = ring.reduce((best, p, i) => (Math.hypot(p[0] - ring[first][0], p[1] - ring[first][1]) > Math.hypot(ring[best][0] - ring[first][0], ring[best][1] - ring[first][1]) ? i : best), first);
    cuts = [first, far].sort((a, b) => a - b);
  }
  return cuts.flatMap((from, i) => {
    const to = cuts[(i + 1) % cuts.length];
    const arc = to > from ? ring.slice(from, to + 1) : [...ring.slice(from), ...ring.slice(0, to + 1)];
    return simplifyArc(arc).slice(0, -1);
  });
};

// 고리마다 [첫 점 x, y, 다음 점까지 dx, dy, …]
const shapes = regions.map(({ name, rings, sido }) => ({
  name,
  rings: rings.map(simplifyRing).filter((ring) => ring.length > 2).map((ring) => ring.flatMap((p, i) => (i ? [p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]] : p))),
  sido,
}));
fs.writeFileSync(output, `${JSON.stringify(shapes)}\n`);
console.log(shapes.length, '곳', shapes.reduce((sum, s) => sum + s.rings.reduce((n, r) => n + r.length / 2, 0), 0), '점', fs.statSync(output).size, 'bytes');

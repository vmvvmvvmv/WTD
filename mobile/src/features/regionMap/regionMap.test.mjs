import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { NEIGHBOR_LANDS } from './neighborLands.ts';
import { buildRegionMapPage } from '../../components/map/regionMapPage.ts';
import { buildRegionMap, hasDust, hasFreshTemperature, mapSpot, parseSggShapes, projectPoint, PROJECT_SOURCE, regionAt, regionStations, sidoBorders, temperatureColor } from './regionMap.ts';

const regions = parseSggShapes(JSON.parse(readFileSync(new URL('./sggShapes.json', import.meta.url), 'utf8')));

test('좌표가 속한 구를 찾는다', () => {
  assert.equal(regionAt(regions, 35.117, 129.015).name, '서구');
  assert.equal(regionAt(regions, 37.5636, 126.9976).name, '중구');
  assert.equal(regionAt(regions, 33.4996, 126.5312).name, '제주시');
  assert.equal(regionAt(regions, 36.5, 131.5), undefined); // 바다
});

test('전국 어느 곳이든 내 지역이 보이고, 이웃도 보이고, 글자가 겹치지 않는다', () => {
  for (const [width, height] of [[411, 324], [360, 156]]) {
    for (const me of regions) {
      const labels = buildRegionMap(regions, me, width, height).filter((item) => item.label);
      assert.ok(labels.some((item) => item.isMe), `${me.sido} ${me.name}`);
      // 섬만 있는 옹진군은 자기 지역만, 제주는 두 곳이 전부
      assert.ok(labels.length >= (me.name === '옹진군' ? 1 : 2), `${me.sido} ${me.name} ${labels.length}곳`);
      labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => {
        assert.ok(Math.abs(a.label.x - b.label.x) > 32 || Math.abs(a.label.y - b.label.y) > 29, `${a.region.name} ${b.region.name}`);
      }));
    }
  }
});

test('구 가운데에 가장 가까운 측정소 값을 쓰고, 오래된 값은 쓰지 않는다', () => {
  const now = new Date(2026, 11, 23, 16, 20);
  const seogu = regionAt(regions, 35.117, 129.015);
  const [lng, lat] = seogu.center;
  const station = (name, offset, weatherTime = '2026-12-23 16:00') => ({ lat: lat + offset, lng, name, weatherTemperature: 3, weatherTime });
  assert.equal(regionStations(regions, [station('멀리', 0.02), station('가까이', 0.005)], hasFreshTemperature(now)).get(seogu).name, '가까이');
  // 측정소가 없는 옆 구는 빌려 쓰고, 먼 곳은 비워 둔다
  const borrowed = regionStations(regions, [station('가까이', 0.005)], hasFreshTemperature(now));
  assert.equal(borrowed.get(regionAt(regions, 35.09, 129.07)).name, '가까이');
  assert.equal(borrowed.get(regionAt(regions, 37.5636, 126.9976)), undefined);
  assert.equal(regionStations(regions, [station('어제', 0.005, '2026-12-22 16:00')], hasFreshTemperature(now)).size, 0);
});

test('기온이 다르면 색이 다르고, 값이 없으면 회색', () => {
  assert.notEqual(temperatureColor(1), temperatureColor(3));
  assert.equal(temperatureColor(-20), 'rgb(106,134,230)');
  assert.equal(temperatureColor(40), 'rgb(229,115,108)');
  assert.equal(temperatureColor(null), '#E6E9EE');
});

test('미세먼지는 값이 있는 측정소만 쓴다', () => {
  const [lng, lat] = regionAt(regions, 35.117, 129.015).center;
  assert.equal(regionStations(regions, [{ lat, lng, pm10: '-' }], hasDust).size, 0);
  assert.equal(regionStations(regions, [{ lat, lng, pm10: '35' }], hasDust).get(regionAt(regions, lat, lng)).pm10, '35');
});

test('섬이 흩어진 곳은 내가 있는 섬을 가운데 둔다', () => {
  const at = [126.48, 37.25]; // 옹진군 영흥도
  const ongjin = regionAt(regions, at[1], at[0]);
  assert.equal(ongjin.name, '옹진군');
  const [x, y] = mapSpot(ongjin, at), [px, py] = projectPoint(at);
  assert.ok(Math.hypot(x - px, y - py) < 8);
  assert.ok(buildRegionMap(regions, ongjin, 411, 260, at).filter((item) => item.label).length >= 3);
});

test('전국 지도 페이지: 스크립트가 문법에 맞고 좌표 식이 앱과 같다', () => {
  const project = new Function(`return ${PROJECT_SOURCE}`)();
  project(129.015, 35.117).forEach((value, i) => assert.ok(Math.abs(value - projectPoint([129.015, 35.117])[i]) < 1e-9));
  const html = buildRegionMapPage({ borders: [], cities: [], legends: { dust: [], weather: [] }, neighbors: [], icons: {}, mainland: [0, 0], project: PROJECT_SOURCE, regions: [] });
  assert.doesNotThrow(() => new Function(html.match(/<script>([\s\S]*)<\/script>/)[1]));
  assert.deepEqual([...html.matchAll(/<button[^>]* value="(\w+)"/g)].map((button) => button[1]), ['weather', 'dust']);
});

test('이웃 나라 윤곽: 평양·다롄·후쿠오카는 그 나라 안, 서울·부산과 서해·동해는 밖', () => {
  const landAt = (lat, lng) => NEIGHBOR_LANDS.find(({ rings }) => rings.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if (ring[i + 1] > lat !== ring[j + 1] > lat && lng < ((ring[j] - ring[i]) * (lat - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i]) inside = !inside;
    }
    return inside;
  }))?.name;
  assert.deepEqual([landAt(39.02, 125.75), landAt(39.0, 121.7), landAt(33.55, 130.45), landAt(43.2, 132.0)], ['북한', '중국', '일본', '러시아']);
  assert.deepEqual([landAt(37.57, 126.98), landAt(35.18, 129.08), landAt(36, 124), landAt(38, 131)], [undefined, undefined, undefined, undefined]);
});

test('시·도 테두리: 같은 시·도 안의 선만 빼고, 맞닿은 선과 바깥 선을 한 번씩. 광주는 전남과 나눔', () => {
  const square = (x, name, sido) => ({ name, rings: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1]]], sido });
  const edges = (regions) => sidoBorders(regions).flatMap((line) => line.slice(1).map((to, i) => [line[i], to].map(String).sort().join(' ')));
  const drawn = edges([square(0, '가군', '갑도'), square(1, '나군', '갑도'), square(2, '다군', '을도')]);
  assert.equal(drawn.length, 9); // 바깥 8 + 갑도·을도 사이 1
  assert.equal(new Set(drawn).size, 9);
  assert.ok(drawn.includes('2,0 2,1') && !drawn.includes('1,0 1,1'));
  assert.ok(edges([square(0, '북구', '전남광주통합특별시'), square(1, '담양군', '전남광주통합특별시')]).includes('1,0 1,1'));
});

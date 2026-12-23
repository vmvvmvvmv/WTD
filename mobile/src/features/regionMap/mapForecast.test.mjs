import assert from 'node:assert/strict';
import test from 'node:test';

import { mapForecastAt, mapForecastHours, mapHourText } from './mapForecast.ts';

const forecast = {
  grids: [{ l: [0, 1], t: [0, -3], w: [2, null] }, { l: [0, null], t: [5, null], w: [9, null] }],
  labels: ['맑음', '눈'],
  stations: { '37.5665,126.9780': 0, '35.1798,129.0750': 1 },
  times: ['2026-12-23 23:00', '2026-12-24 00:00'],
};

test('지난 시각은 빼고, 남은 시각은 원래 순번을 지킨다', () => {
  assert.deepEqual(mapForecastHours(forecast, new Date(2026, 11, 23, 22, 40)).map((hour) => hour.index), [0, 1]);
  assert.deepEqual(mapForecastHours(forecast, new Date(2026, 11, 23, 23, 5)).map((hour) => hour.index), [1]);
  assert.deepEqual(mapForecastHours(null, new Date()), []);
});

test('측정소 좌표로 그 시각 예보를 찾는다. 0도는 값이고, 없는 시각·모르는 곳은 null', () => {
  assert.deepEqual(mapForecastAt(forecast, { lat: 37.5665, lng: 126.978 }, 0), { label: '맑음', temperature: 0, windSpeed: 2 });
  assert.deepEqual(mapForecastAt(forecast, { lat: 37.5665, lng: 126.978 }, 1), { label: '눈', temperature: -3, windSpeed: undefined });
  assert.equal(mapForecastAt(forecast, { lat: 35.1798, lng: 129.075 }, 1), null);
  assert.equal(mapForecastAt(forecast, { lat: 33, lng: 126 }, 0), null);
  assert.equal(mapForecastAt(forecast, {}, 0), null);
});

test('시각 이름: 오늘은 오늘, 다른 날은 날짜와 요일', () => {
  const now = new Date(2026, 11, 23, 22, 40);
  assert.equal(mapHourText(new Date(2026, 11, 23, 23), now), '오늘 23시');
  assert.equal(mapHourText(new Date(2026, 11, 24, 17), now), '24일(목) 17시');
});

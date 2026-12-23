import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.')) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { buildDashboardWeatherHourlyItems, newerHourItem } = await import('./dashboardData.ts');

test('지금 시각 칸에 같은 시각 저장값의 강수확률·강수량을 채운다', () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const hour = `${pad(now.getHours())}:00`;
  const measuredAt = `${date}T${hour}:00`;
  const items = buildDashboardWeatherHourlyItems(
    { items: [{ date, hour, label: '흐림', measuredAt, rain_mm: 0, rain_probability: 70, temperature: 14 }], forecastItems: [] },
    { label: '흐림', measured_at: measuredAt, temperature: 14 },
    date,
  );
  assert.equal(items[0].rain_probability, 70);
  assert.equal(items[0].rain_mm, 0);
});

test('정각이 지나면 받아 둔 지난 시각 날씨 대신 이번 시각 칸을 쓴다', () => {
  const items = [{ date: '2026-12-23', hour: '03:00', temperature: 4 }, { date: '2026-12-23', hour: '04:00', temperature: 3 }];
  const three = { label: '흐림', measured_at: '2026-12-23T03:00:00+09:00', temperature: 4 };
  assert.equal(newerHourItem(three, items, new Date(2026, 11, 23, 4, 2)).temperature, 3);
  assert.equal(newerHourItem(three, items, new Date(2026, 11, 23, 3, 59)), undefined);
  // 이번 시각 칸이 없으면 받아 둔 값을 그대로 쓴다.
  assert.equal(newerHourItem(three, items, new Date(2026, 11, 23, 5, 1)), undefined);
  assert.equal(newerHourItem(null, items, new Date(2026, 11, 23, 4, 2)), undefined);
});

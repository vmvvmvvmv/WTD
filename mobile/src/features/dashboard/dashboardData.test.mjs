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

const { buildDashboardWeatherHourlyItems } = await import('./dashboardData.ts');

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

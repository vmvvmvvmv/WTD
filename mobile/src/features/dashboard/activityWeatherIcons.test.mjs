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

const { eventWeatherIcon } = await import('./activityWeatherIcons.ts');

test('맑은 밤 일정만 달이고, 여러 날 일정은 보는 날짜로 판단한다', () => {
  const day = '2026-12-22';
  const icon = (event, date = day, kind = 'clear') => eventWeatherIcon(kind, { date: day, ...event }, date);
  assert.equal(icon({ endTime: '21:00', time: '19:00' }), 'clearNight');
  assert.equal(icon({ endTime: '15:00', time: '14:00' }), 'clear');
  assert.equal(icon({ endTime: '21:00', time: '19:00' }, day, 'rain'), 'rain');
  const trip = { endDate: '2026-12-24', endTime: '04:00', time: '20:00' };
  assert.deepEqual([day, '2026-12-23', '2026-12-24'].map((date) => icon(trip, date)), ['clearNight', 'clear', 'clearNight']);
});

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

const { walkTip } = await import('./walkTip.ts');

const hour = (value, level = 'good') => ({ comfort: 0, hour: value, level, pm10: 20, score: 80, temperature: 12, weatherLabel: '맑음' });
const today = (...hours) => ({ date: '2026-12-25', hours });
const tomorrow = (...hours) => ({ date: '2026-12-26', hours });

test('오늘 남은 시간에 좋은 때가 있으면 오늘', () => {
  assert.deepEqual(walkTip({ clockHour: 13, today: today(hour(15), hour(16)), tomorrow: tomorrow(hour(10)) }),
    { date: '2026-12-25', endHour: 17, label: '맑음', pm10: 20, startHour: 15, temperature: 12 });
});

test('이미 시작한 시각은 권하지 않고 내일로', () => {
  const tip = walkTip({ clockHour: 14, today: today(hour(14), hour(15, 'bad')), tomorrow: tomorrow(hour(10), hour(11)) });
  assert.equal(tip.date, '2026-12-26');
  assert.equal(tip.startHour, 10);
});

test('오늘도 내일도 없으면 null', () => {
  assert.equal(walkTip({ clockHour: 14, today: today(hour(16, 'bad')), tomorrow: tomorrow() }), null);
});

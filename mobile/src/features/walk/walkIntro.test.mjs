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

const { hillTicks, sampleWalkRows } = await import('./walkIntro.ts');
const { weekOf } = await import('./walkViews.ts');

test('언덕 눈금: 고른 값이 꼭대기(0도), 20~300 밖은 없음', () => {
  assert.equal(hillTicks(65).find((tick) => tick.value === 65).angle, 0);
  assert.equal(hillTicks(65).length, 29);
  assert.equal(hillTicks(20)[0].value, 20);
  assert.equal(hillTicks(300).at(-1).value, 300);
});

test('켜기 창 견본은 확정 시안과 같은 숫자', () => {
  const week = weekOf(sampleWalkRows('2026-12-20'), '2026-12-20');
  assert.deepEqual([week.steps, week.kcal, week.count], [16030, 520, 3]);
  assert.deepEqual(week.walked, ['2026-12-24', '2026-12-23', '2026-12-21']);
});

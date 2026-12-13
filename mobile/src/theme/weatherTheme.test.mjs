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

const { isDustHazy, WEATHER_SCENE_COLORS, weatherScene } = await import('./weatherTheme.ts');

test('scene follows weather first, then night hours', () => {
  assert.equal(weatherScene('rain', 22), 'rain');
  assert.equal(weatherScene('clear', 22), 'night');
  assert.equal(weatherScene('clear', 12), 'clear');
  assert.equal(weatherScene('wind', 12), 'cloudy');
  assert.ok(WEATHER_SCENE_COLORS[weatherScene('snow', 3)]);
});

test('dust haze only from the bad grade', () => {
  assert.equal(isDustHazy(80, 35), false);
  assert.equal(isDustHazy(81), true);
  assert.equal(isDustHazy(undefined, 36), true);
  assert.equal(isDustHazy(), false);
});

test('WHO 기준이면 먼지 효과가 미세먼지 51·초미세먼지 26부터 덮인다', () => {
  assert.equal(isDustHazy(60, undefined, true), true);
  assert.equal(isDustHazy(50, 25, true), false);
  assert.equal(isDustHazy(undefined, 26, true), true);
});

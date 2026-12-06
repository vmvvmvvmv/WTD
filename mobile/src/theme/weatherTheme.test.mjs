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

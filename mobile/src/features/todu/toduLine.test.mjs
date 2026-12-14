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

const { toduLine, toduMood } = await import('./toduLine.ts');

test('천둥·바람 효과가 장면보다 앞서고, 밤 바람은 밤 모습', () => {
  assert.equal(toduMood('rain', 'thunder'), 'thunder');
  assert.equal(toduMood('clear', 'wind'), 'wind');
  assert.equal(toduMood('night', 'wind'), 'night');
  assert.equal(toduMood('snow', 'snow'), 'snow');
});

test('같은 날엔 같은 문장, 비 올 예정이면 우산부터', () => {
  assert.equal(toduLine({ day: 5, hour: 12, mood: 'clear' }), toduLine({ day: 5, hour: 15, mood: 'clear' }));
  assert.equal(toduLine({ day: 5, hour: 12, mood: 'clear', rainOutlook: '오후 3시쯤부터 비가 와요' }), '오후 3시쯤부터 비가 와요. 우산 챙겨요!');
  // 이미 비가 오면 '그쳐요' 문구라 우산 문장을 붙이지 않는다.
  assert.notEqual(toduLine({ day: 5, hour: 12, mood: 'rain', rainOutlook: '비는 오후 3시쯤 그쳐요' }), '비는 오후 3시쯤 그쳐요. 우산 챙겨요!');
  assert.equal(toduLine({ day: 5, hour: 4, mood: 'night' }), '아직 깜깜해요. 조금 더 자도 돼요');
});

test('모든 모습에 문장이 있다', () => {
  for (const mood of ['clear', 'cloudy', 'night', 'nightCloudy', 'rain', 'snow', 'wind', 'thunder']) {
    for (let day = 1; day <= 31; day += 1) assert.ok(toduLine({ day, hour: 12, mood }).length > 0, `${mood} ${day}`);
  }
});

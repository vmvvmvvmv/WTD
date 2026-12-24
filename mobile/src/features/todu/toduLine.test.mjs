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

const { toduLine, toduMood, toduTapLines, toduFacts } = await import('./toduLine.ts');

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

test('누를 때 한마디: 지금 기온·어제 비교·내일 기온·비 소식 다음에 기분 문장', () => {
  const lines = toduTapLines('cloudy', toduFacts({ now: 7.6, rainOutlook: '내일 오전 9시쯤부터 비가 와요', tomorrow: { temperatures: [3, 5.4, 4] }, yesterday: 9.4 }));
  assert.equal(lines[0], '지금 8°예요. 어제보다 2° 추워요');
  assert.equal(lines[1], '내일은 3~5°래요. 목도리 챙겨요');
  assert.equal(lines[2], '내일 오전 9시쯤부터 비가 와요');
  assert.ok(lines.length > 3);
  // 기온만이 아니라 하늘이 어떤지 먼저
  const facts = toduFacts({ now: 7, sky: 'clear', today: { sky: 'cloudy', temperatures: [2, 8] }, tomorrow: { rainy: 'rain', sky: 'clear', temperatures: [4, 12] }, yesterday: 5 });
  assert.deepEqual(facts, { compare: '어제보다 2° 따뜻해요', day: '낮엔 흐리고 최고 8°예요', now: '지금 맑고 7°예요', tomorrow: '내일은 비 소식이 있고 4~12°래요' });
  assert.equal(toduFacts({ now: 7, sky: 'unknown' }).now, '지금 7°예요');
  // 날씨 값을 모르면 기분 문장만
  assert.equal(toduTapLines('clear', {})[0], toduLine({ day: 0, hour: 12, mood: 'clear' }));
});

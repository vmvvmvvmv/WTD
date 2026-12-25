import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// 앱 코드는 확장자 없이 import하므로, 테스트에서만 상대 경로를 .ts로 이어 줍니다.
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

const { forecastHour, wetNow, wetNowText } = await import('./forecastHour.ts');

const now = new Date('2026-12-23T18:10:00');
const hours = (labels) => labels.map((label, index) => forecastHour({ date: '2026-12-23', hour: `${18 + index}:00`, label }, index, '2026-12-23', now));

test('지금 비가 오면 양과 그치는 시각을 한 줄로 말한다', () => {
  assert.equal(wetNowText(hours(['비', '비', '비', '흐림', '흐림']), now, '비', 1.5), '현재 비 1.5mm · 밤 9시쯤 그쳐요');
  assert.equal(wetNowText(hours(['눈', '눈', '흐림', '흐림']), now, '눈'), '현재 눈 · 저녁 8시쯤 그쳐요');
});

test('예보가 없으면 지금 상태만, 오지 않으면 아무 말도 하지 않는다', () => {
  assert.equal(wetNowText([], now, '비', 0.5), '현재 비 0.5mm');
  assert.equal(wetNowText(hours(['흐림', '비', '비']), now, '흐림', 0), '');
});

test('이름이 흐림이어도 강수량이 있으면 비로 본다', () => {
  assert.equal(wetNow('흐림', 0.5), 'rain');
  assert.equal(wetNow('비/눈', 0), wetNow('비/눈'));
  assert.equal(wetNow('맑음', 0), undefined);
});

test('시간 칸: 지금 칸과 비 오는 칸을 표시한다', () => {
  const [first, second] = hours(['흐림', '비']);
  assert.deepEqual([first.timeLabel, first.isCurrent, first.isRainy], ['현재', true, false]);
  assert.deepEqual([second.timeLabel, second.isCurrent, second.isRainy], ['19시', false, true]);
});

test('현재 칸은 강수확률이 높아도 실제로 안 오면 비로 치지 않는다', () => {
  const rainy = (hour, extra) => forecastHour({ date: '2026-12-23', hour, label: '흐림', rain_probability: 60, ...extra }, 0, '2026-12-23', now).isRainy;
  assert.equal(rainy('18:00'), false);
  assert.equal(rainy('18:00', { rain_mm: 0.5 }), true);
  assert.equal(rainy('18:00', { label: '비' }), true);
  assert.equal(rainy('19:00'), true);
});

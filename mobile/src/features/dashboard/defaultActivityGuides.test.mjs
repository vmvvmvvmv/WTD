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

const { buildDefaultActivityGuides } = await import('./defaultActivityGuides.ts');

const today = '2026-10-10';
const hour = (h, overrides = {}) => ({ date: today, hour: `${String(h).padStart(2, '0')}:00`, label: '맑음', rain_probability: 10, temperature: 18, ...overrides });

test('맑은 날은 산책 시간이 배너 줄에 있으니 실외 가이드는 빼고 환기를 권한다', () => {
  const guides = buildDefaultActivityGuides({
    bestWindow: { endHour: 17, pm10: 20, startHour: 15, temperature: 19, weatherLabel: '맑음' },
    currentPm10: 20,
    nowHour: 12,
    todayDateLabel: today,
    weatherItems: [hour(12), hour(15), hour(18)],
  });
  assert.deepEqual(guides.map((guide) => guide.title), ['환기하기 좋은 날']);
});

test('비 오는 날은 첫 비 시간대를 알리고 실내 활동을 권한다', () => {
  const guides = buildDefaultActivityGuides({
    bestWindow: null,
    currentPm10: 40,
    nowHour: 12,
    todayDateLabel: today,
    weatherItems: [hour(13), hour(15, { label: '비', rain_probability: 80 }), hour(16, { label: '비' }), hour(20, { label: '비' }), hour(9, { label: '비' })],
  });
  assert.equal(guides[0].detail, '15~17시 비 예보 · 그 시간은 피하세요');
  assert.equal(guides[1].title, '실내 활동 추천');
  assert.equal(guides.length, 2);
});

test('민감군이면 미세먼지 보통부터 야외를 줄이고 실내를 권한다', () => {
  const guides = buildDefaultActivityGuides({
    bestWindow: null,
    currentPm10: 50,
    nowHour: 6,
    sensitive: true,
    todayDateLabel: today,
    weatherItems: [hour(6, { temperature: 4 }), hour(14, { temperature: 17 })],
  });
  assert.equal(guides[0].detail, '미세먼지가 나빠요.\n마스크를 챙기고 밖에 오래 있지 않는 게 좋아요.');
  assert.equal(guides[1].title, '실내 활동 추천');
});

test('산책 좋은 시간이 따로 있으면 비 오는 시간만 실내를 권한다(오늘 종일 실내라고 하지 않음)', () => {
  const guides = buildDefaultActivityGuides({
    bestWindow: { endHour: 9, pm10: 20, startHour: 7, temperature: 6, weatherLabel: '흐림' },
    currentPm10: 20,
    nowHour: 4,
    todayDateLabel: today,
    weatherItems: [hour(5), hour(6, { rain_probability: 70 }), hour(7), hour(8)],
  });
  assert.equal(guides.length, 1);
  assert.equal(guides[0].detail, '6~7시 비 예보 · 그 시간엔 실내가 좋아요');
});

test('이번 시각은 확률만 높으면 비 예보라고 하지 않고, 다음 시각부터는 말한다', async () => {
  const { outingHours, withoutNowRainChance } = await import('./bestOutingWindow.ts');
  const { badTimeText } = await import('./dayCapsules.ts');
  const say = (items, clockHour, nowHour = clockHour) => {
    const weatherItems = withoutNowRainChance(items, today, clockHour);
    const [outdoor] = buildDefaultActivityGuides({ bestWindow: null, currentPm10: 40, nowHour, todayDateLabel: today, weatherItems });
    return [outdoor.detail.split(' · ')[0], badTimeText(outingHours({ dustItems: [], fallbackPm10: 40, todayDateLabel: today, weatherItems }), nowHour)];
  };
  const likely = [10, 11, 12, 13].map((h) => hour(h, { label: '흐림', rain_probability: h < 13 ? 60 : 10 }));
  assert.deepEqual(say(likely, 10), ['11~13시 비 예보', '11~13시 비']);
  // 10시 반이 지나면 다음 시각(11시)부터 보지만 11시 확률은 그대로 쓴다.
  assert.deepEqual(say(likely, 10, 11), ['11~13시 비 예보', '13시까지 비']);
  assert.deepEqual(say([hour(10, { label: '비' }), hour(11)], 10), ['10~11시 비 예보', '11시까지 비']);
});

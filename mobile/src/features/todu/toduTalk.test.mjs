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
const { syncPlans, talkPlan, toduTalk } = await import('./toduTalk.ts');

const now = new Date(2026, 11, 23, 13, 0);
const hike = { canMove: true, done: false, end: '16:00', id: 'a', kind: 'outdoor', move: { endTime: '18:00', time: '17:00' }, moveTo: '17:00', start: '15:00', temp: 4, title: '등산', weather: 'rain' };
const meet = { canMove: false, done: false, end: '15:00', id: 'b', kind: 'indoor', start: '14:00', temp: 8, title: '회의', weather: 'clear' };
const base = { badNow: false, facts: { now: '지금 5°예요', rain: '밤 9시쯤부터 비가 와요', tomorrow: '내일은 1~4°래요' }, now, outfit: '패딩, 니트 어때요?', plans: [], tomorrow: [] };
const labels = (step, more) => toduTalk(step, { ...base, ...more }).choices.map((c) => c.label);

test('이야기할 일정: 옮기면 좋은 일정 먼저, 없으면 가장 이른 것, 지난 것은 뺌', () => {
  assert.equal(talkPlan([meet, hike], now), hike);
  assert.equal(talkPlan([{ ...hike, move: undefined }, meet], now).id, 'b');
  assert.equal(talkPlan([meet], new Date(2026, 11, 23, 14, 30)), undefined);
});

test('일정 대화: 궂으면 옮기기를 고를 수 있고, 옮긴 뒤엔 되돌릴 수 있다', () => {
  assert.match(toduTalk('plans', { ...base, target: hike }).say, /오후 3시 등산 때 비 와요\. 오후 5시로 옮겨/);
  assert.deepEqual(labels('plans', { target: hike }), ['오후 5시로 옮겨 줘', '그땐 뭐 챙겨?', '다른 갈 곳 보여 줘', '다른 거 물어볼래']);
  assert.deepEqual(labels('plans', { target: { ...hike, move: { date: '2026-12-24', time: '10:00' } } })[0], '내일 10시로 옮겨 줘');
  assert.deepEqual(labels('plans', { target: meet }), ['그땐 뭐 챙겨?', '다른 거 물어볼래']);
  assert.ok(labels('moved', { target: hike }).includes('되돌려 줘'));
  assert.ok(labels('plans').includes('일정 적을래'));
});

test('다른 탭에서 고친 일정: 지운 건 빠지고, 시간을 바꾼 것과 새 일정은 날씨를 모른다고 말한다', () => {
  const event = (o) => ({ activityType: 'outdoor', date: '2026-12-23', endTime: '16:00', id: 'a', time: '15:00', title: '등산', ...o });
  assert.deepEqual(syncPlans([hike, meet], [event()]), [hike]);
  const [moved] = syncPlans([hike], [event({ endTime: '19:00', time: '18:00' })]);
  assert.equal(moved.weather, 'unknown');
  assert.equal(moved.move, undefined);
  assert.match(toduTalk('plans', { ...base, target: moved }).say, /아직 모른다냥/);
});

test('모든 단계에 할 말이 있고, 고른 말은 있는 단계나 할 일로 이어진다', () => {
  const steps = ['moved', 'moveFailed', 'outfit', 'pack', 'places', 'plans', 'start', 'tomorrow', 'undone', 'weather'];
  for (const c of [base, { ...base, facts: {}, outfit: undefined }, { ...base, target: hike }]) {
    for (const step of steps) {
      const { choices, say } = toduTalk(step, c);
      assert.ok((say || step === 'start') && !/undefined|NaN/.test(say), step);
      assert.ok(choices.length > 0 && choices.length <= 5, step);
      assert.equal(new Set(choices.map((x) => x.label)).size, choices.length, step);
      for (const x of choices) assert.ok(x.action ? !x.step : steps.includes(x.step), `${step} ${x.label}`);
    }
  }
  assert.match(toduTalk('tomorrow', { ...base, facts: { rain: '내일 밤 9시쯤부터 비가 와요', tomorrow: '내일은 4~12°래요' } }).say, /4~12.*밤 9시/);
  assert.doesNotMatch(toduTalk('tomorrow', base).say, /비가 와요/);
  assert.equal(toduTalk('weather', { ...base, facts: { compare: '어제랑 비슷해요', day: '낮엔 흐리고 최고 8°예요', now: '지금 맑고 7°예요', rain: '밤 9시쯤부터 비가 와요' } }).say, '지금 맑고 7°예요. 낮엔 흐리고 최고 8°예요. 밤 9시쯤부터 비가 와요');
  assert.ok(!labels('start', { outfit: undefined }).includes('뭐 입고 나가지?'));
});

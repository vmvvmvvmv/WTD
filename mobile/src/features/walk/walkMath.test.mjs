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


const { assignSteps, sumSteps, walkKcal, walkSpan } = await import('./walkMath.ts');

const M = 60_000;
const minute = (at, steps, meters = steps * 0.7) => ({ meters, minutes: 1, start: at * M, steps });
const event = (extra = {}) => ({ activityType: 'outdoor', date: '2026-12-24', endTime: '10:00', id: 'a', sensitive: false, time: '09:00', title: '산책', ...extra });
const span = (extra) => { const found = walkSpan(event(extra)); return found.end - found.start; };

test('칼로리: 기획서의 두 예(65kg)', () => {
  const walk = sumSteps([...Array.from({ length: 52 }, (_, i) => minute(i, 100)), minute(52, 50)]);
  assert.equal(walk.steps, 5250);
  assert.equal(walk.walkMinutes, 53);
  assert.equal(walkKcal(walk.load, 65), 170);
  assert.equal(walkKcal(sumSteps(Array.from({ length: 30 }, (_, i) => minute(i, 165))).load, 65), 290);
});

test('1분 20걸음 미만은 걸음·거리·칼로리에서 모두 뺀다. 걸은 시간은 40걸음부터', () => {
  assert.deepEqual(sumSteps([minute(0, 19, 500)]), { load: 0, meters: 0, steps: 0, walkMinutes: 0 });
  assert.deepEqual(sumSteps([minute(1, 20, 10)]), { load: 0.6, meters: 10, steps: 20, walkMinutes: 0 });
  assert.equal(sumSteps([minute(0, 39), minute(1, 40)]).walkMinutes, 1);
});

test('5분 간격으로 오면 기준도 5배', () => {
  assert.equal(sumSteps([{ meters: 60, minutes: 5, start: 0, steps: 99 }]).steps, 0);
  const five = sumSteps([{ meters: 350, minutes: 5, start: 0, steps: 500 }]);
  assert.equal(five.walkMinutes, 5);
  assert.equal(five.load, 15);
});

test('차로 간 거리: 1분 거리는 걸음 × 1.5m까지만', () => assert.equal(sumSteps([minute(0, 40, 900)]).meters, 60));

test('겹치면 더 짧은 일정, 길이가 같으면 먼저 시작한 일정, 끝 시각의 1분은 안 넣는다', () => {
  const starts = (got, id) => (got.get(id) ?? []).map((item) => item.start / M);
  const long = { end: 10 * M, id: '긴', start: 0 };
  const short = { end: 4 * M, id: '짧은', start: 2 * M };
  const minutes = [1, 2, 3, 4, 10].map((at) => minute(at, 100));
  for (const spans of [[long, short], [short, long]]) {
    const got = assignSteps(spans, minutes);
    assert.deepEqual([starts(got, '짧은'), starts(got, '긴')], [[2, 3], [1, 4]]);
  }
  const later = { end: 5 * M, id: '뒤', start: 3 * M };
  const same = assignSteps([later, short], [2, 3, 4].map((at) => minute(at, 100)));
  assert.deepEqual([starts(same, '짧은'), starts(same, '뒤')], [[2, 3], [4]]);
});

test('대상 일정: 실외, 24시간 이하, 자전거 아님', () => {
  for (const activityType of ['indoor', 'transit']) assert.equal(walkSpan(event({ activityType })), null);
  for (const title of ['자전거 타기', '한강 라이딩', '사이클', '따릉이']) assert.equal(walkSpan(event({ title })), null);
  assert.equal(span({}), 60 * M);
  assert.equal(span({ endTime: undefined }), 60 * M);
  assert.equal(span({ endDate: '2026-12-25', endTime: '01:00', time: '23:00' }), 120 * M);
  assert.equal(span({ endDate: '2026-12-25', endTime: '09:00' }), 24 * 60 * M);
  assert.equal(walkSpan(event({ endDate: '2026-12-25', endTime: '09:01' })), null);
  assert.equal(walkSpan(event({ endDate: '2026-12-26', endTime: undefined })), null);
  assert.equal(walkSpan(event({ time: '' })), null);
});

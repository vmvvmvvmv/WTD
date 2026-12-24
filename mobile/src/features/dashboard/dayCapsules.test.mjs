import assert from 'node:assert/strict';
import test from 'node:test';

const { badTimeText, capsuleHeight, dayOrder, eventHours, walkTitle, worstDust } = await import('./dayCapsules.ts');

const day = (bad = {}) => Array.from({ length: 24 }, (_, hour) => ({ badReason: bad[hour], comfort: 0, hour, level: bad[hour] ? 'bad' : 'good', score: 100 }));
const rain = (from, to) => Object.fromEntries(Array.from({ length: to - from }, (_, index) => [from + index, '비']));

test('처음 나빠지는 때를 말로 적는다', () => {
  assert.equal(badTimeText(day(rain(19, 24)), 10), '19시부터 비');
  assert.equal(badTimeText(day(rain(15, 17)), 10), '15~17시 비');
  assert.equal(badTimeText(day(rain(9, 18)), 10), '18시까지 비');
  assert.equal(badTimeText(day(rain(0, 24)), 10), '밤까지 비');
  assert.equal(badTimeText(day(rain(5, 9)), 10), undefined);
});

test('일정이 오늘 차지하는 시각만 본다', () => {
  const today = '2026-12-22';
  const hours = (event) => { const { end, start } = eventHours({ date: today, time: '14:30', ...event }, today); return [start, end]; };
  assert.deepEqual(hours({ endTime: '16:00' }), [14.5, 16]);
  assert.deepEqual(hours({}), [14.5, 15.5]);
  assert.deepEqual(hours({ time: '23:30' }), [23.5, 24]);
  assert.deepEqual(hours({ endDate: '2026-12-23', endTime: '10:00' }), [14.5, 24]);
  assert.deepEqual(hours({ date: '2026-12-21', endDate: today, endTime: '10:00' }), [0, 10]);
});

test('산책 추천은 시작 시각에 맞는 이름으로 부른다', () => {
  assert.deepEqual([6, 10, 11, 16, 17, 19, 20].map((hour) => walkTitle(hour).split(' ')[0]), ['아침', '아침', '낮', '낮', '저녁', '저녁', '밤']);
});

test('캡슐은 긴 일정일수록 길고 범위를 벗어나지 않는다', () => {
  const height = (length) => capsuleHeight({ end: 10 + length, start: 10 });
  assert.deepEqual([0, 0.5, 1, 1.5, 2, 3, 14].map(height), [50, 50, 52, 69, 86, 120, 120]);
});

test('미세먼지는 일정 시간에 예보가 있을 때만 가장 나쁜 값으로', () => {
  const hours = [{ hour: 13, pm10: 90 }, { hour: 14, pm10: 40 }, { hour: 15, pm10: 60 }, { hour: 16, pm10: 95 }, { hour: 22 }];
  assert.equal(worstDust(hours, { end: 16, start: 14.5 }), 60);
  assert.equal(worstDust(hours, { end: 23, start: 22 }), undefined);
});

test('기상과 수면은 일정과 함께 시간 순서로 놓인다', () => {
  const order = (events, frame = { sleep: '23:00', wake: '07:00' }) => dayOrder(events, frame).map((row) => [row.kind === 'event' ? row.event.id : row.kind, row.free]);
  const run = { end: 6.5, id: 'run', start: 6 };
  const meeting = { end: 15, id: 'meeting', start: 14 };
  const late = { end: 24, id: 'late', start: 22 };
  assert.deepEqual(order([meeting]), [['wake', true], ['meeting', true], ['sleep', true]]);
  assert.deepEqual(order([run, meeting]).map(([id]) => id), ['run', 'wake', 'meeting', 'sleep']);
  assert.deepEqual(order([late]), [['wake', true], ['late', true], ['sleep', false]]);
  // 자정을 넘긴 수면은 맨 뒤
  assert.deepEqual(order([late], { sleep: '01:00', wake: '07:00' }).at(-1), ['sleep', true]);
  // 같은 시각이면 기상은 앞, 수면은 뒤
  assert.deepEqual(order([{ end: 8, id: 'a', start: 7 }, { end: 24, id: 'b', start: 23 }]).map(([id]) => id), ['wake', 'a', 'b', 'sleep']);
});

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


const { EMPTY_WALK_LOG, mergeWalkRecords, parseKg, parseWalkLog } = await import('./walkLog.ts');

const M = 60_000;
const at = (text) => new Date(`${text}:00`).getTime();
const now = at('2026-12-25T12:00');
const event = (extra = {}) => ({ activityType: 'outdoor', date: '2026-12-24', endTime: '10:00', id: 'a', sensitive: false, time: '09:00', title: '산책', ...extra });
const saved = (extra = {}) => ({ end: at('2026-12-24T10:00'), id: 'a', load: 157.5, meters: 3500, start: at('2026-12-24T09:00'), steps: 5250, walkMinutes: 53, weather: { label: '흐림', temperature: 3 }, ...extra });
const walk = (from, count, steps = 100) => Array.from({ length: count }, (_, i) => ({ meters: 70, minutes: 1, start: at(from) + i * M, steps }));
const merge = (extra) => mergeWalkRecords({ events: [event()], minutes: [], now, records: { a: saved() }, unreadable: false, ...extra });

test('일정 파일을 못 읽었으면 기록을 하나도 안 건드린다', () => {
  assert.deepEqual(merge({ events: [], minutes: walk('2026-12-24T09:00', 10), unreadable: true }), { a: saved() });
});

test('지운 일정의 기록만 지운다', () => {
  assert.deepEqual(Object.keys(merge({ records: { a: saved(), b: saved({ id: 'b' }) } })), ['a']);
});

test('새로 읽으면 덮어쓰고 날씨는 남긴다', () => {
  const next = merge({ minutes: walk('2026-12-24T09:00', 10) }).a;
  assert.equal(next.steps, 1000);
  assert.deepEqual(next.weather, { label: '흐림', temperature: 3 });
});

test('시간이 그대로인데 읽힌 것이 없으면(권한 꺼짐) 저장한 값을 둔다', () => assert.deepEqual(merge({}), { a: saved() }));

test('시간이 바뀌었으면 옛 걸음과 날씨를 버린다', () => {
  const moved = event({ endTime: '16:00', time: '15:00' });
  assert.deepEqual(merge({ events: [moved] }), {});
  const next = merge({ events: [moved], minutes: walk('2026-12-24T15:00', 6) }).a;
  assert.equal(next.steps, 600);
  assert.equal(next.weather, undefined);
});

test('더 짧은 일정이 새로 겹치면 긴 일정에서 빠져 두 번 세지 않는다', () => {
  const short = event({ endTime: '09:20', id: 'b' });
  const next = merge({ events: [event(), short], minutes: walk('2026-12-24T09:00', 10) });
  assert.deepEqual([next.a.steps, next.b.steps], [0, 1000]);
});

test('9일보다 앞선 일정은 저장한 값을 그대로 둔다', () => {
  const old = event({ date: '2026-12-15' });
  const records = { a: saved({ end: at('2026-12-15T10:00'), start: at('2026-12-15T09:00') }) };
  assert.deepEqual(merge({ events: [old], minutes: walk('2026-12-15T09:00', 5), records }), records);
});

test('아직 안 끝난 일정은 기록이 없다', () => {
  const running = event({ date: '2026-12-25', endTime: '12:01', time: '11:00' });
  assert.deepEqual(merge({ events: [running], minutes: walk('2026-12-25T11:00', 30) }), {});
  assert.equal(merge({ events: [{ ...running, endTime: '12:00' }], minutes: walk('2026-12-25T11:00', 30), records: {} }).a.steps, 3000);
});

test('실내로 바꾼 일정의 기록은 남겨 둔다', () => assert.deepEqual(merge({ events: [event({ activityType: 'indoor' })] }), { a: saved() }));

test('몸무게: 20~300 정수, 비우면 없음', () => {
  assert.deepEqual(['19', '301', '6.5', '가', '-50'].map(parseKg), Array(5).fill(undefined));
  assert.deepEqual(['20', ' 65 ', '300', '', ' '].map(parseKg), [20, 65, 300, null, null]);
});

test('저장한 값 읽기: 깨진 파일은 빈 값, 모양이 틀린 기록만 뺀다', () => {
  for (const raw of [null, '{깨짐', '[]', '"x"', 'null']) assert.deepEqual(parseWalkLog(raw), EMPTY_WALK_LOG);
  const log = { enabled: true, kg: 65, records: { a: saved() } };
  assert.deepEqual(parseWalkLog(JSON.stringify(log)), log);
  assert.deepEqual(parseWalkLog(JSON.stringify({ ...log, kg: 5, records: { a: saved(), b: { steps: '많이' }, c: null } })), { ...log, kg: null });
});

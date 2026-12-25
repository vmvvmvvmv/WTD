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


const { syncWalkOnce, weatherDuring } = await import('./walkSync.ts');

const M = 60_000;
const at = (text) => new Date(`${text}:00`).getTime();
const event = (extra = {}) => ({ activityType: 'outdoor', date: '2026-12-24', endTime: '10:00', id: 'a', sensitive: false, time: '09:00', title: '산책', ...extra });
const saved = (extra = {}) => ({ end: at('2026-12-24T10:00'), id: 'a', load: 157.5, meters: 3500, start: at('2026-12-24T09:00'), steps: 5250, walkMinutes: 53, ...extra });
const minutes = Array.from({ length: 10 }, (_, i) => ({ meters: 70, minutes: 1, start: at('2026-12-24T09:00') + i * M, steps: 100 }));

// 한 번 돌리고 불린 순서와 화면에 넘긴 기록을 돌려준다
async function run(extra = {}) {
  const calls = [];
  const applied = [];
  await syncWalkOnce({
    apply: (records) => applied.push(records),
    events: [event()],
    isCurrent: () => true,
    now: at('2026-12-25T12:00'),
    read: async () => { calls.push('read'); return minutes; },
    records: {},
    subscribe: async () => { calls.push('subscribe'); },
    unreadable: false,
    weatherOf: async () => { calls.push('weather'); return { label: '흐림', temperature: 3 }; },
    ...extra,
  });
  return { applied, calls };
}

test('먼저 읽고 그다음 구독, 걸음부터 넘기고 날씨는 나중에 붙인다', async () => {
  const { applied, calls } = await run();
  assert.deepEqual(calls, ['read', 'subscribe', 'weather']);
  assert.deepEqual(applied.map((records) => [records.a.steps, records.a.weather?.label]), [[1000, undefined], [1000, '흐림']]);
});

test('9일 전부터 지금까지 읽는다', async () => {
  let range;
  await run({ read: async (from, to) => { range = [from, to]; return []; } });
  assert.deepEqual(range, [at('2026-12-16T12:00'), at('2026-12-25T12:00')]);
});

test('읽지 못하면 저장된 기록을 안 건드린다', async () => {
  const { applied } = await run({ read: async () => { throw new Error('x'); }, records: { a: saved() } });
  assert.deepEqual(applied, []);
});

test('구독이 실패해도(권한 꺼짐) 읽은 것은 남긴다', async () => {
  const { applied } = await run({ subscribe: async () => { throw new Error('x'); } });
  assert.equal(applied[0].a.steps, 1000);
});

test('읽는 도중 끄면 늦게 온 결과를 버리고 다시 구독하지 않는다', async () => {
  let on = true;
  const { applied, calls } = await run({ isCurrent: () => on, read: async () => { on = false; return minutes; } });
  assert.deepEqual([applied, calls], [[], []]);
});

test('날씨를 받는 도중 끄면 날씨도 버린다', async () => {
  let on = true;
  const { applied } = await run({ isCurrent: () => on, weatherOf: async () => { on = false; return { label: '흐림' }; } });
  assert.equal(applied.length, 1);
});

test('날씨가 이미 있거나 500걸음이 안 되면 묻지 않는다', async () => {
  assert.equal((await run({ records: { a: saved({ weather: { label: '맑음' } }) } })).calls.includes('weather'), false);
  assert.equal((await run({ read: async () => minutes.slice(0, 4) })).calls.includes('weather'), false);
});

test('날씨를 못 받아도 걸음은 남고 다음에 다시 묻는다', async () => {
  const { applied } = await run({ weatherOf: async () => { throw new Error('x'); } });
  assert.deepEqual(applied.map((records) => [records.a.steps, 'weather' in records.a]), [[1000, false]]);
});

const hour = (time, label, temperature = 3) => ({ date: '2026-12-24', hour: time, label, temperature });

test('일정 날씨: 비·눈이 있었으면 그것, 없으면 시작 시각', () => {
  const span = { end: at('2026-12-24T11:00'), id: 'a', start: at('2026-12-24T09:30') };
  const items = [hour('08:00', '눈'), hour('09:00', '맑음', 1), hour('10:00', '흐림', 2), hour('11:00', '비')];
  assert.deepEqual(weatherDuring(items, span), { label: '맑음', temperature: 1 });
  assert.deepEqual(weatherDuring([...items.slice(0, 2), hour('10:00', '약한 비', 2)], span), { label: '약한 비', temperature: 2 });
  assert.equal(weatherDuring([hour('08:00', '눈')], span), undefined);
  assert.deepEqual(weatherDuring([{ ...hour('09:00', '맑음'), temperature: null }], span), { label: '맑음' });
  assert.equal(weatherDuring([hour('09:00', undefined)], span), undefined);
});

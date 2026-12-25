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


const { previousSame, walkRows, weatherAverages, weekOf } = await import('./walkViews.ts');

// 65kg에서 load 157.5는 약 170kcal
const day = (date, extra = {}) => ({ activityType: 'outdoor', date, endTime: '10:00', id: `${extra.title ?? '산책'}${date}`, sensitive: false, time: '09:00', title: '산책', ...extra });
const record = (event, extra = {}) => {
  const start = new Date(`${event.date}T${event.time}:00`).getTime();
  return { end: start + 3_600_000, id: event.id, load: 157.5, meters: 3500, start, steps: 5250, walkMinutes: 53, ...extra };
};
const build = (pairs, kg = 65) => walkRows(Object.fromEntries(pairs.map(([event, extra]) => [event.id, record(event, extra)])), pairs.map(([event]) => event), kg);

test('한 주는 일요일부터, 자정을 넘긴 일정은 시작한 날에 한 번', () => {
  const rows = build([[day('2026-12-26', { endDate: '2026-12-27', endTime: '01:00', time: '23:00' })]]);
  assert.deepEqual(weekOf(rows, '2026-12-20').walked, ['2026-12-26']);
  assert.equal(weekOf(rows, '2026-12-27').count, 0);
});

test('499걸음은 목록·합계·평균에서 빠지고 500은 들어간다', () => {
  const rows = build([[day('2026-12-21'), { steps: 499 }], [day('2026-12-22'), { steps: 500 }]]);
  assert.deepEqual(rows.map((row) => row.date), ['2026-12-22']);
  assert.equal(weekOf(rows, '2026-12-20').steps, 500);
});

test('합계 칼로리는 줄에 보이는 값의 합, 날짜와 일정은 최근 것부터', () => {
  const rows = build([[day('2026-12-21'), { load: 80 }], [day('2026-12-23'), { load: 238 }], [day('2026-12-24')], [day('2026-12-24', { endTime: '16:00', time: '15:00', title: '저녁' }), { load: 80 }]]);
  assert.deepEqual(rows.map((row) => row.kcal), [90, 170, 260, 90]);
  const week = weekOf(rows, '2026-12-20');
  assert.equal(week.kcal, 610);
  assert.equal(week.count, 4);
  assert.deepEqual(week.days.map((item) => [item.date, item.rows.map((row) => row.title)]), [['2026-12-24', ['저녁', '산책']], ['2026-12-23', ['산책']], ['2026-12-21', ['산책']]]);
});

test('몸무게가 없으면 kcal이 어디에도 없다', () => {
  const rows = build([[day('2026-12-24')]], null);
  assert.equal('kcal' in rows[0], false);
  assert.equal('kcal' in weekOf(rows, '2026-12-20'), false);
});

test('줄의 시간: 끝 시각이 없으면 시작만', () => {
  assert.deepEqual(build([[day('2026-12-24')], [day('2026-12-23', { endTime: undefined })]]).map((row) => row.timeLabel), ['09:00~10:00', '09:00']);
});

test('날씨 평균: 28일 밖과 날씨 없는 기록은 빼고, 한 가지뿐이면 빈 목록', () => {
  const clear = { label: '맑음' };
  const rain = { label: '약한 비' };
  const rows = build([
    [day('2026-12-25'), { steps: 1000, weather: clear }], [day('2026-12-24'), { steps: 2001, weather: clear }],
    [day('2026-11-28'), { steps: 3000, weather: rain }], [day('2026-11-27'), { steps: 9000, weather: rain }], [day('2026-12-01'), { steps: 9000 }],
  ]);
  assert.deepEqual(weatherAverages(rows, '2026-12-25'), [{ kind: 'clear', steps: 1501 }, { kind: 'rain', steps: 3000 }]);
  assert.deepEqual(weatherAverages(rows, '2026-12-26'), []);
});

test('실내로 바꾸거나 지운 일정은 안 보이고, 다시 실외로 바꾸면 보인다', () => {
  const event = day('2026-12-24');
  const records = { [event.id]: record(event) };
  assert.equal(walkRows(records, [{ ...event, activityType: 'indoor' }], 65).length, 0);
  assert.equal(walkRows(records, [], 65).length, 0);
  assert.equal(walkRows(records, [event], 65).length, 1);
});

test('지난번: 제목이 같은 바로 앞 일정', () => {
  const rows = build([[day('2026-12-24')], [day('2026-12-23', { title: '등산' })], [day('2026-12-17')], [day('2026-12-10')]]);
  assert.equal(previousSame(rows, rows[0]).date, '2026-12-17');
  assert.equal(previousSame(rows, rows[1]), undefined);
});

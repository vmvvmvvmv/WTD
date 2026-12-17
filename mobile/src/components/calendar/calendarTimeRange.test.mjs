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

const { durationMinutes, endForTime, formatDuration } = await import('./calendarUtils.ts');

test('종료 시각이 시작보다 늦으면 같은 날', () => {
  assert.deepEqual(endForTime('2026-10-10', '09:00', '11:30'), { date: '2026-10-10', time: '11:30' });
});

test('종료 시각이 시작과 같거나 이르면 다음 날(자정을 넘는 일정)', () => {
  assert.deepEqual(endForTime('2026-10-10', '23:00', '01:00'), { date: '2026-10-11', time: '01:00' });
  assert.deepEqual(endForTime('2026-10-31', '22:00', '22:00'), { date: '2026-11-01', time: '22:00' });
});

test('일정 길이를 분으로 계산하고 읽기 쉽게 보여준다', () => {
  assert.equal(durationMinutes('2026-10-10', '23:00', '2026-10-11', '01:30'), 150);
  assert.equal(formatDuration(150), '2시간 30분');
  assert.equal(formatDuration(60), '1시간');
  assert.equal(formatDuration(30), '30분');
  assert.equal(formatDuration(0), '');
});

test('기본 종료 시각은 자정을 넘으면 그날 23:59로 자른다', async () => {
  const { addMinutesWithinDay } = await import('./calendarUtils.ts');
  assert.deepEqual(addMinutesWithinDay('2026-10-10', '23:00', 60), { date: '2026-10-10', time: '23:59' });
  assert.deepEqual(addMinutesWithinDay('2026-10-10', '14:00', 60), { date: '2026-10-10', time: '15:00' });
});

test('맑은 날로 옮기면 시각과 일정 길이는 그대로, 자정을 넘는 일정도 다음 날로 이어진다', async () => {
  const { endAfterMove } = await import('./calendarUtils.ts');
  assert.deepEqual(endAfterMove('2026-12-21', '2026-12-13', '15:00', '2026-12-13', '17:30'), { date: '2026-12-21', time: '17:30' });
  assert.deepEqual(endAfterMove('2026-12-21', '2026-12-13', '23:00', '2026-12-14', '01:00'), { date: '2026-12-22', time: '01:00' });
  // 길이가 0이면 1시간으로 본다.
  assert.deepEqual(endAfterMove('2026-12-21', '2026-12-13', '15:00', '2026-12-13', '15:00'), { date: '2026-12-21', time: '16:00' });
});

test('맑은 날로 옮기면 매주 반복 요일은 하나일 때만 옮긴 날 요일로 바뀐다', async () => {
  const { weekdaysAfterMove } = await import('./calendarUtils.ts');
  assert.deepEqual(weekdaysAfterMove('2026-12-21', [6]), [1]);
  const several = [3, 6];
  assert.equal(weekdaysAfterMove('2026-12-21', several), several);
});

test('맑은 날 후보는 맑음·구름 조금만 가까운 순으로 4개까지, 짧은 날짜 이름은 14일(월)', async () => {
  const { clearDays, shortDayLabel } = await import('./calendarUtils.ts');
  const byDate = {
    '2026-12-20': { kind: 'clear' }, '2026-12-13': { kind: 'rain', time: '19~24시' }, '2026-12-12': { kind: 'partlyCloudy' },
    '2026-12-14': { kind: 'cloudy' }, '2026-12-15': { kind: 'clear' }, '2026-12-16': { kind: 'clear' }, '2026-12-18': { kind: 'clear' },
  };
  assert.deepEqual(clearDays(byDate), ['2026-12-12', '2026-12-15', '2026-12-16', '2026-12-18']);
  assert.deepEqual(clearDays(undefined), []);
  assert.equal(shortDayLabel('2026-12-14'), '14일(월)');
});

test('새 일정 기본 시작: 낮엔 다음 정시, 밤엔 내일 9시, 새벽엔 오늘 9시, 다른 날은 9시', async () => {
  const { nextWholeHourDateTime } = await import('./calendarUtils.ts');
  const at = (h, m) => new Date(2026, 11, 17, h, m);
  assert.deepEqual(nextWholeHourDateTime('2026-12-17', at(14, 20)), { date: '2026-12-17', time: '15:00' });
  assert.deepEqual(nextWholeHourDateTime('2026-12-17', at(15, 0)), { date: '2026-12-17', time: '15:00' });
  assert.deepEqual(nextWholeHourDateTime('2026-12-17', at(22, 10)), { date: '2026-12-18', time: '09:00' });
  assert.deepEqual(nextWholeHourDateTime('2026-12-17', at(23, 19)), { date: '2026-12-18', time: '09:00' });
  assert.deepEqual(nextWholeHourDateTime('2026-12-17', at(2, 5)), { date: '2026-12-17', time: '09:00' });
  assert.deepEqual(nextWholeHourDateTime('2026-12-20', at(23, 19)), { date: '2026-12-20', time: '09:00' });
});

test('며칠 남았는지: 내일 1, 연말 넘어 7, 지난 날 음수', async () => {
  const { daysUntil } = await import('./calendarUtils.ts');
  assert.equal(daysUntil('2026-12-17', '2026-12-18'), 1);
  assert.equal(daysUntil('2026-12-28', '2027-01-04'), 7);
  assert.equal(daysUntil('2026-12-17', '2026-12-16'), -1);
});

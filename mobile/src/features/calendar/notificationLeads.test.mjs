import assert from 'node:assert/strict';
import test from 'node:test';

const { addRecentLead, alertClock, eventLeads, leadFields, leadLabel } = await import('./notificationLeads.ts');

test('알림 시각 문구', () => {
  assert.deepEqual([0, 10 / 60, 1, 1.5, 24, 48].map(leadLabel), ['시작할 때', '10분 전', '1시간 전', '1시간 30분 전', '1일 전', '2일 전']);
});

test('저장 형식: 겹친 값은 하나, 가까운 순, 없으면 null', () => {
  const fields = leadFields([1, 10 / 60, 1, 0]);
  assert.deepEqual(fields, { notificationHoursBefore: 0, notificationExtraHoursBefore: [10 / 60, 1] });
  assert.deepEqual(eventLeads(fields), [0, 10 / 60, 1]);
  assert.deepEqual(leadFields([]), { notificationHoursBefore: null, notificationExtraHoursBefore: undefined });
  assert.deepEqual(eventLeads({ notificationHoursBefore: 3 }), [3]);
  assert.equal(leadFields([1, 2, 3, 4, 5, 6, 7]).notificationExtraHoursBefore.length, 4);
});

test('직접 설정은 최근 3개, 기본 칩 값은 제외', () => {
  let recent = [];
  for (const hours of [0.75, 2, 48, 0.75, 1, 5]) recent = addRecentLead(recent, hours);
  assert.deepEqual(recent, [5, 0.75, 48]);
});

test('알림이 울릴 시각', () => {
  const start = new Date(2026, 11, 24, 5, 0).getTime();
  assert.equal(alertClock(start - 20 * 60_000, start), '오전 4:40');
  assert.equal(alertClock(new Date(2026, 11, 23, 17, 5).getTime(), start), '12/23 오후 5:05');
});

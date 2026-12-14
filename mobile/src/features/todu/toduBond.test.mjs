import assert from 'node:assert/strict';
import test from 'node:test';

const { BOND_START, bondLevel, canFeed, dayKey, feedBond, finishBond, greetLine, parseBond, touchBond, visitBond } = await import('./toduBond.ts');

test('하루에 한 번만 방문 점수, 며칠 만인지 계산', () => {
  const a = visitBond(BOND_START, '2026-12-14');
  assert.deepEqual([a.first, a.gap, a.bond.points], [true, 0, 3]);
  const again = visitBond(a.bond, '2026-12-14');
  assert.deepEqual([again.first, again.bond.points], [false, 3]);
  const later = visitBond(a.bond, '2026-12-20');
  assert.deepEqual([later.first, later.gap, later.bond.points], [true, 6, 6]);
  // 해 넘어가도
  assert.equal(visitBond({ ...BOND_START, lastDay: '2026-12-31' }, '2027-01-02').gap, 2);
});

test('쓰다듬기는 하루 5번까지만 점수', () => {
  let b = BOND_START;
  for (let i = 0; i < 9; i++) b = touchBond(b, '2026-12-14');
  assert.equal(b.points, 5);
  b = touchBond(b, '2026-12-15');
  assert.equal(b.points, 6);
});

test('친한 단계와 일정 점수', () => {
  assert.equal(bondLevel({ ...BOND_START, points: 9 }), 0);
  assert.equal(bondLevel(finishBond({ ...BOND_START, points: 8 })), 1);
  assert.equal(bondLevel({ ...BOND_START, points: 40 }), 2);
});

test('저장 값이 깨져도 처음 상태로', () => {
  assert.deepEqual(parseBond('{oops'), BOND_START);
  assert.deepEqual(parseBond(null), BOND_START);
  assert.equal(parseBond('{"points":12,"lastDay":"2026-12-14"}').points, 12);
});

test('하루 첫 인사', () => {
  assert.match(greetLine(9, 0, true), /토두/);
  assert.match(greetLine(9, 5, false), /5일 만/);
  assert.match(greetLine(8, 1, false, () => 0), /아침/);
  assert.equal(dayKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('간식은 하루 한 번만 점수', () => {
  const fed = feedBond(BOND_START, '2026-12-14');
  assert.equal(fed.points, 2);
  assert.equal(canFeed(fed, '2026-12-14'), false);
  assert.equal(feedBond(fed, '2026-12-14').points, 2);
  assert.equal(feedBond(fed, '2026-12-15').points, 4);
});

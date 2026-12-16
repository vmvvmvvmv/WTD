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

const { pickWalkTarget, sitSeconds } = await import('./toduWalk.ts');
const { TODU_WALK_BOUNDS, TODU_WALK_FRAMES } = await import('./toduWalkArt.ts');

test('다음 자리는 화면 안이고, 지금 자리에서 70dp 넘게, 가운데 캘린더 동그라미에서 62dp 넘게 떨어짐', () => {
  let s = 3;
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 200; i++) {
    const x = 40 + random() * 300;
    const target = pickWalkTarget(x, 380, random);
    assert.ok(target >= 40 && target <= 340, `${target}`);
    assert.ok(Math.abs(target - x) >= 70, `${x}→${target}`);
    assert.ok(Math.abs(target - 190) >= 62, `가운데 동그라미 뒤 ${target}`);
  }
});

test('좁은 화면에선 먼 쪽 끝으로', () => {
  assert.equal(pickWalkTarget(50, 150, () => 0.5), 110);
  assert.equal(pickWalkTarget(100, 150, () => 0.5), 40);
});

test('앉아 쉬는 시간은 20~40초', () => {
  assert.equal(sitSeconds(() => 0), 20);
  assert.equal(sitSeconds(() => 1), 40);
});

test('걷기 4장: 발바닥이 원점(바닥) 근처이고 그림이 비지 않음', () => {
  assert.equal(TODU_WALK_FRAMES.length, 4);
  assert.ok(Math.abs(TODU_WALK_BOUNDS.maxY) < 60);
  for (const frame of TODU_WALK_FRAMES) for (const key of ['blue', 'white', 'peach', 'ink']) assert.ok(frame[key].length > 50, key);
});

const { fallStep, peekX } = await import('./toduWalk.ts');

test('떨어지기: 점점 빨라지다 땅에 닿으면 멈춤', () => {
  let s = { elev: 300, landed: false, speed: 0 };
  const speeds = [];
  for (let i = 0; i < 100 && !s.landed; i++) { s = fallStep(s.elev, s.speed, 1 / 30); speeds.push(s.speed); }
  assert.ok(s.landed && s.elev === 0);
  assert.ok(speeds[3] > speeds[1]);
});

test('가장자리 매달림: 양쪽 다 그림 칸이 화면 옆 여백(18dp) 안에만 들어옴', () => {
  const c = 0.415;
  const left = peekX(-1, 380, 56, c) - 56 * c;
  const right = peekX(1, 380, 56, c) - 56 * c;
  assert.ok(left + 56 > 0 && left + 56 <= 18, `왼쪽 ${left + 56}`);
  assert.ok(380 - right > 0 && 380 - right <= 18, `오른쪽 ${380 - right}`);
});

test('간식은 토두 옆, 가운데 캘린더 탭 띠는 피해서 화면 안에', async () => {
  const { snackX } = await import('./toduWalk.ts');
  const middle = (v) => v > 480 / 3 - 22 && v < 960 / 3 + 22;
  for (const cat of [40, 120, 200, 240, 280, 360, 440]) {
    const v = snackX(cat, 480);
    assert.ok(!middle(v) && v >= 20 && v <= 460, `${cat} → ${v}`);
    assert.ok(Math.abs(v - cat) <= 180, `${cat} → ${v}`);
  }
  assert.equal(snackX(100, 480), 36);
});

test('글 있는 칸을 피해 가장 가까운 빈 자리를 고름', async () => {
  const { coversContent, nearestEmptyX, COL_DP } = await import('./toduWalk.ts');
  const width = 400;
  const cols = Array.from({ length: width / COL_DP }, (_, i) => (i * COL_DP >= 260 && i * COL_DP < 340 ? 0.2 : 0));
  assert.equal(coversContent(cols, 280, 320), true);
  assert.equal(coversContent(cols, 100, 150), false);
  const x = nearestEmptyX(300, cols, width, 24, 56);
  assert.ok(x !== null && !coversContent(cols, x - 24, x + 32) && Math.abs(x - 200) >= 62, `자리 ${x}`);
  assert.equal(nearestEmptyX(300, cols.map(() => 0.5), width, 24, 56), null);
});

test('빈 자리가 없으면 가장 덜 가리는 자리로', async () => {
  const { busyAmount, leastBusyX, COL_DP } = await import('./toduWalk.ts');
  const width = 400;
  // 왼쪽 글(0.3), 오른쪽 끝 사진 칸(0.9), 340~400 사이만 옅음(0.05)
  const cols = Array.from({ length: width / COL_DP }, (_, i) => (i * COL_DP < 250 ? 0.3 : i * COL_DP < 330 ? 0.9 : 0.05));
  const spot = leastBusyX(120, cols, width, 24, 56);
  assert.ok(spot.x - 24 >= 330, `자리 ${spot.x}`);
  assert.ok(spot.cost < busyAmount(cols, 120 - 24, 120 + 32));
});

const { markSpans, nearestClearX, overlapsSpans } = await import('./toduWalk.ts');

test('누를 것 범위: 겹침 판정, 칸 채우기, 안 겹치는 가장 가까운 자리', () => {
  assert.equal(overlapsSpans([100, 160], 150, 200), true);
  assert.equal(overlapsSpans([100, 160], 160, 200), false);
  assert.equal(overlapsSpans([], 0, 400), false);
  const cols = markSpans(new Array(100).fill(0), [40, 48]);
  assert.deepEqual(cols.slice(9, 13), [0, 1, 1, 0]);
  // 폭 400, 몸은 x-20~x+30. 누를 것 250~330 위에 앉은 고양이(x=290)는 그 밖 가장 가까운 자리로
  const x = nearestClearX(290, [250, 330], 400, 20, 50);
  assert.ok(x !== null && !overlapsSpans([250, 330], x - 20, x + 30));
  assert.equal(x, 352); // 오른쪽: 몸 왼쪽이 330 넘고 화면 끝 40 안쪽인 첫 자리(왼쪽은 가운데 동그라미 때문에 더 멂)
  // 가운데 캘린더 동그라미 쪽(200±62)은 고르지 않음
  assert.ok(Math.abs(x - 200) >= 62);
  // 어디에도 자리가 없으면 null
  assert.equal(nearestClearX(200, [0, 400], 400, 20, 50), null);
});

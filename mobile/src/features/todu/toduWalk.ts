// 탭 바 위를 돌아다니는 토두의 걸음 계획: 앉아 쉬다가, 화면 안 다른 자리로 걸어가 다시 앉는다.
// 가운데 캘린더 버튼은 탭 바 위로 솟아 있어서, 지나갈 땐 토두가 그 뒤로 지나간다(그리는 순서로 처리).

export const TODU_SIT_SIZE = 56; // 앉은 토두 그림 폭(dp)
// 탭 바 위 토두 키(약 57dp)+틈: 스크롤 화면 맨 아래에 이만큼 비워 마지막 줄까지 토두 위로 올려 볼 수 있게
export const TODU_ROOM = 64;
export const TODU_WALK_SCALE = 0.064; // 걷는 그림 1칸 → dp(앉은 키와 비슷하게)
export const TODU_WALK_FPS = 8;
// dp/초. 걷기 4장은 발 위치가 거의 같은 자세라 어떤 빠르기든 발이 조금 미끄러진다: 느리게 걷고 장마다 몸을 통통 튀겨 덜 보이게 함.
// shortcut: 발이 땅에 붙어 보이려면 발이 뒤로 밀리는 진짜 걷기 한 바퀴 그림이 필요함.
export const TODU_WALK_SPEED = 12;
export const TODU_WALK_BOB = [0, -1.6, 0, -1.2]; // 장마다 몸 높이(dp, 위가 −)

const EDGE = 40; // 화면 양끝에서 이만큼은 비움(고양이 몸이 잘리지 않게)
const MIN_STEP = 70; // 너무 짧게 걷지 않게
const CENTER_GAP = 62; // 가운데 캘린더 동그라미(60dp) 뒤에는 앉지 않게, 화면 가운데에서 이만큼은 비움

// 지금 자리 x(몸 가운데, dp)에서 다음에 걸어갈 자리. random은 0~1.
export function pickWalkTarget(x: number, width: number, random: () => number = Math.random) {
  const lo = EDGE, hi = Math.max(EDGE, width - EDGE);
  for (let i = 0; i < 6; i++) {
    const target = lo + (hi - lo) * random();
    if (Math.abs(target - x) >= MIN_STEP && Math.abs(target - width / 2) >= CENTER_GAP) return target;
  }
  // 화면이 좁으면 멀리 있는 쪽 끝으로
  return x - lo > hi - x ? lo : hi;
}

// 앉아서 쉬는 시간(초): 너무 자주 걸으면 정신없다
export const sitSeconds = (random: () => number = Math.random) => 20 + random() * 20;

// ── 집기·떨어지기·가장자리 오르기 ──
export const GRAVITY = 2000; // dp/초²: 놓으면 이만큼 빨라지며 떨어짐
export const CLIMB_SECONDS = 2.4;
export const CLIMB_CHANCE = 0.25; // 쉬다 움직일 때 가장자리를 타고 오를 확률
// 가장자리에 매달렸을 때 화면에 보이는 몸 비율: 56dp × 0.3 ≈ 17dp로 화면 옆 여백(18dp) 안에만 걸쳐 글자를 안 가림
export const PEEK_SHOW = 0.3;

// 한 번 떨어지는 걸음: 새 높이·속도와 땅에 닿았는지
export function fallStep(elev: number, speed: number, dt: number) {
  const v = speed + GRAVITY * dt;
  const next = elev - v * dt;
  return next <= 0 ? { elev: 0, landed: true, speed: 0 } : { elev: next, landed: false, speed: v };
}

// 가장자리에 매달렸을 때 몸 가운데 x(center: 그림 칸에서 몸 가운데 비율): 그림 칸의 PEEK_SHOW만 화면 안에 들어오게
export const peekX = (side: -1 | 1, width: number, size: number, center = 0.5) =>
  (side < 0 ? -size * (1 - PEEK_SHOW) : width - size * PEEK_SHOW) + size * center;

// 매달려 있는 시간(초)
export const perchSeconds = (random: () => number = Math.random) => 10 + random() * 8;

// 간식 놓을 자리: 토두 옆 가까운 곳 중 가운데 캘린더 탭(가운데 1/3, 윗선 위까지 눌림)을 피한 곳. 땅에 놓여 거기선 누르면 캘린더로 넘어가므로.
export function snackX(catX: number, width: number) {
  const ok = (v: number) => v >= 20 && v <= width - 20 && (v < width / 3 - 22 || v > (width * 2) / 3 + 22);
  for (const gap of [64, 100, 140, 180]) {
    const spots = [catX - gap, catX + gap].filter(ok);
    if (spots.length) return spots.sort((a, b) => Math.abs(b - width / 2) - Math.abs(a - width / 2))[0];
  }
  return catX < width / 2 ? 20 : width - 20;
}

// ── 뒤에 글·그림이 있는 자리 피하기(modules/todu-scan이 땅 위 띠를 COL_DP 칸마다 잰 값) ──
export const COL_DP = 4;
const BUSY = 0.03; // 칸에서 배경과 다른 점이 이만큼 넘으면 글·그림이 있다고 봄

// 몸이 [left, right) dp를 차지할 때 뒤에 글·그림이 있는지
export function coversContent(cols: number[], left: number, right: number) {
  for (let i = Math.max(0, Math.floor(left / COL_DP)); i < Math.min(cols.length, Math.ceil(right / COL_DP)); i++) if (cols[i] > BUSY) return true;
  return false;
}

// target에서 가장 가까운 빈 자리(몸 가운데 x). 몸은 x-back ~ x-back+body. 없으면 null.
export function nearestEmptyX(target: number, cols: number[], width: number, back: number, body: number) {
  let best: number | null = null;
  for (let x = EDGE; x <= width - EDGE; x += COL_DP) {
    if (Math.abs(x - width / 2) < CENTER_GAP || coversContent(cols, x - back, x - back + body)) continue;
    if (best === null || Math.abs(x - target) < Math.abs(best - target)) best = x;
  }
  return best;
}

// 몸 뒤에 그림·글이 얼마나 있는지(칸마다 채워진 정도의 합)
export function busyAmount(cols: number[], left: number, right: number) {
  let sum = 0;
  for (let i = Math.max(0, Math.floor(left / COL_DP)); i < Math.min(cols.length, Math.ceil(right / COL_DP)); i++) sum += cols[i];
  return sum;
}

// 빈 자리가 아예 없을 때: 가장 덜 가리는 자리(같으면 target에 가까운 쪽)
export function leastBusyX(target: number, cols: number[], width: number, back: number, body: number) {
  let best = { cost: Infinity, x: target };
  for (let x = EDGE; x <= width - EDGE; x += COL_DP) {
    if (Math.abs(x - width / 2) < CENTER_GAP) continue;
    const cost = busyAmount(cols, x - back, x - back + body);
    if (cost < best.cost - 1e-9 || (Math.abs(cost - best.cost) < 1e-9 && Math.abs(x - target) < Math.abs(best.x - target))) best = { cost, x };
  }
  return best;
}

// ── 뒤에 누를 것(버튼 등)이 있으면 급히 비켜 주기. spans는 [왼, 오른, 왼, 오른, …] dp ──
export function overlapsSpans(spans: readonly number[], left: number, right: number) {
  for (let k = 0; k + 1 < spans.length; k += 2) if (spans[k] < right && spans[k + 1] > left) return true;
  return false;
}

// 누를 것이 있는 칸은 가득 찬 칸으로(그 위엔 앉지 않게)
export function markSpans(cols: readonly number[], spans: readonly number[]) {
  const out = cols.slice();
  for (let k = 0; k + 1 < spans.length; k += 2) {
    for (let i = Math.max(0, Math.floor(spans[k] / COL_DP)); i < Math.min(out.length, Math.ceil(spans[k + 1] / COL_DP)); i++) out[i] = 1;
  }
  return out;
}

// 누를 것과 안 겹치는 가장 가까운 자리(글·그림은 따지지 않음). 없으면 null.
export function nearestClearX(target: number, spans: readonly number[], width: number, back: number, body: number) {
  let best: number | null = null;
  for (let x = EDGE; x <= width - EDGE; x += COL_DP) {
    if (Math.abs(x - width / 2) < CENTER_GAP || overlapsSpans(spans, x - back, x - back + body)) continue;
    if (best === null || Math.abs(x - target) < Math.abs(best - target)) best = x;
  }
  return best;
}

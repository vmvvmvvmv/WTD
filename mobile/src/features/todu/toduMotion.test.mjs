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

const { TODU_ART } = await import('./toduArt.ts');
const { partAt, restPath, sepDist, ToduMotion } = await import('./toduMotion.ts');

const nums = (d) => d.match(/-?[\d.]+/g).map(Number);
// 고정된 난수: 매번 같은 움직임
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const run = (motion, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) motion.step(1 / 60); };

test('가만히 있는 첫 모습은 기준 그림 그대로(1칸 안)', () => {
  const frame = new ToduMotion(seeded()).frame();
  for (const key of ['blue', 'white', 'peach', 'ink', 'hl']) {
    const a = nums(restPath(key)), b = nums(frame[key]);
    assert.equal(a.length, b.length, key);
    assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 1), key);
  }
});

test('머리·몸과 꼬리를 가르는 선: 머리 쪽 −, 꼬리 쪽 +', () => {
  assert.ok(sepDist(500, 400) < 0);
  assert.ok(sepDist(845, 665) < 0); // 머리 오른쪽 아래 테두리
  assert.ok(sepDist(950, 800) > 0);
  assert.ok(sepDist(862, 720) > 0); // 꼬리 말린 윗부분
});

test('누른 자리로 부위를 찾음', () => {
  assert.deepEqual(partAt(216, 180), ['ear', 0]);
  assert.deepEqual(partAt(736, 150), ['ear', 1]);
  assert.deepEqual(partAt(256, 570), ['cheek', -1]);
  assert.deepEqual(partAt(486, 420), ['head', 0]);
  assert.deepEqual(partAt(480, 1000), ['body', 0]);
  assert.deepEqual(partAt(980, 900), ['tail', 0]);
  assert.equal(partAt(10, 10), null);
});

test('꼬리 쪽만 곡선 조각을 잘게 나눠서 점이 2배를 넘지 않음', () => {
  for (const key of ['white', 'ink']) {
    const before = nums(TODU_ART[key]).length, after = nums(restPath(key)).length;
    assert.ok(after > before && after < before * 2, `${key} ${before}→${after}`);
  }
});

test('움직이는 동안 점 수는 그대로이고 값이 모두 숫자', () => {
  const motion = new ToduMotion(seeded());
  motion.tap(980, 900);
  run(motion, 0.4);
  const frame = motion.frame();
  for (const key of ['blue', 'white', 'peach', 'ink']) {
    const b = nums(frame[key]);
    assert.equal(b.length, nums(restPath(key)).length);
    assert.ok(b.every(Number.isFinite));
  }
});

test('쓰다듬으면 눈을 감고 골골, 손을 떼면 다시 뜸', () => {
  const motion = new ToduMotion(seeded());
  motion.petStart();
  for (let i = 0; i < 90; i++) { motion.petMove(i % 30 < 15 ? 4 : -4); motion.step(1 / 60); }
  const petted = motion.frame();
  assert.ok(petted.hlOpacity < 0.1, '눈 감음(반짝이 사라짐)');
  assert.ok(petted.purr > 0.5, '골골');
  motion.petEnd();
  run(motion, 4);
  assert.ok(motion.frame().purr < 0.1);
  assert.equal(motion.isPetting, false);
});

test('꼬리를 연달아 눌러도 꼬리 끝이 몸 안으로 들어가지 않음', () => {
  const motion = new ToduMotion(seeded());
  let minTipX = Infinity;
  for (let k = 0; k < 4; k++) { motion.tap(980, 900); for (let i = 0; i < 40; i++) { motion.step(1 / 60); minTipX = Math.min(minTipX, ...tipXs(motion.frame().ink)); } }
  assert.ok(minTipX > 780, `꼬리 끝 x ${minTipX}`);
});
// 꼬리 끝 근처(쉬는 모습에서 y<760, x>950) 점들의 지금 x
function tipXs(ink) {
  const a = nums(restPath('ink')), b = nums(ink), xs = [];
  for (let i = 0; i < a.length; i += 2) if (a[i] > 950 && a[i + 1] < 760) xs.push(b[i]);
  return xs;
}

test('자는 동안 눈 감고, 누르면 잠깐 깼다가 8초 뒤 다시 잠', () => {
  const motion = new ToduMotion(() => 0.5);
  motion.setTemper('asleep');
  run(motion, 2);
  assert.ok(motion.isAsleep);
  assert.ok(motion.frame().hlOpacity < 0.1, '감은 눈');
  motion.tap(486, 300); // 머리
  run(motion, 3);
  assert.equal(motion.isAsleep, false);
  assert.ok(motion.frame().hlOpacity > 0.1, '눈 뜸');
  run(motion, 7);
  assert.ok(motion.isAsleep);
  run(motion, 2);
  assert.ok(motion.frame().hlOpacity < 0.1, '다시 감음');
});

test('밖에서 시키는 동작·날씨 동작을 해도 값이 모두 숫자이고 다시 제자리로', () => {
  let s = 7;
  const motion = new ToduMotion(() => ((s = (s * 16807) % 2147483647) / 2147483647));
  for (const weather of ['rain', 'snow', 'wind', 'thunder']) {
    motion.setWeather(weather);
    for (const cue of ['stretch', 'call', 'happy', 'loveBlink', 'hop', 'lookAround', 'held', 'land', 'peek']) {
      motion.perform(cue);
      for (let i = 0; i < 40; i++) { motion.step(1 / 30); assert.ok(!/NaN|Infinity/.test(motion.frame().ink), `${weather} ${cue}`); }
    }
    run(motion, 20); // 날씨 동작도 섞여 나옴
  }
  assert.ok(!/NaN/.test(motion.frame().white));
});

test('자는 중엔 신남·깡충 같은 동작은 안 하고, 기지개는 함', () => {
  const make = () => { const m = new ToduMotion(() => 0.5); m.setTemper('asleep'); run(m, 2); return m; };
  const plain = make(), happy = make(), stretch = make();
  happy.perform('happy');
  stretch.perform('stretch');
  for (const m of [plain, happy, stretch]) run(m, 0.6);
  assert.equal(happy.frame().ink, plain.frame().ink);
  assert.notEqual(stretch.frame().ink, plain.frame().ink);
});

test('목덜미 잡히면 몸이 아래로 늘어지고 발이 버둥, 내려놓으면 돌아옴', () => {
  const motion = new ToduMotion(() => 0.5);
  run(motion, 1);
  const bottom = (ink) => Math.max(...nums(ink).filter((_, i) => i % 2 === 1));
  const rest = bottom(motion.frame().ink);
  motion.perform('held');
  run(motion, 1);
  const feet = [];
  for (let i = 0; i < 20; i++) { motion.step(1 / 30); feet.push(bottom(motion.frame().ink)); }
  assert.ok(Math.min(...feet) > rest + 40, `늘어짐 ${rest}→${Math.min(...feet)}`);
  assert.ok(Math.max(...feet) - Math.min(...feet) > 5, '발이 움직임');
  motion.perform('land');
  run(motion, 3);
  assert.ok(Math.abs(bottom(motion.frame().ink) - rest) < 6);
});

test('날씨 소품: 켠 것만 나오고, 값이 멀쩡하고, 부채는 움직임', () => {
  const motion = new ToduMotion(() => 0.5);
  assert.equal(motion.frame().props.length, 0);
  motion.setProps(['umbrella', 'scarf', 'mask', 'fan', 'tongue']);
  run(motion, 1);
  const a = motion.frame().props;
  assert.ok(a.length >= 10);
  for (const p of a) assert.ok(nums(p.d).every(Number.isFinite), p.d.slice(0, 40));
  assert.ok(a.some((p) => p.layer === 'back') && a.some((p) => p.layer === 'front'));
  const fan = (props) => props.find((p) => p.fill === 'accent' && nums(p.d)[0] > 900).d;
  const f1 = fan(a);
  run(motion, 0.15);
  assert.notEqual(fan(motion.frame().props), f1);
});

test('목도리를 하면 가끔 오들오들', () => {
  let k = 0;
  const motion = new ToduMotion(() => (k++ * 0.618) % 1);
  motion.setProps(['scarf']);
  let shook = false;
  for (let i = 0; i < 30 * 60 && !shook; i++) { motion.step(1 / 30); shook = motion.frame().purr > 0.3; }
  assert.ok(shook);
});

const pawLift = (bond) => {
  let k = 0;
  const motion = new ToduMotion(() => (k++ * 0.618) % 1);
  motion.setBond(bond);
  const rest = nums(motion.frame().ink);
  let lifted = 0;
  for (let i = 0; i < 60 * 90; i++) {
    motion.step(1 / 60);
    const now = nums(motion.frame().ink);
    for (let j = 1; j < now.length; j += 2) if (rest[j] > 1120 && rest[j - 1] > 300 && rest[j - 1] < 700) lifted = Math.max(lifted, rest[j] - now[j]);
  }
  return lifted;
};

test('단짝이면 가끔 꾹꾹이(앞발이 들썩임), 아니면 안 함', () => {
  const bestie = pawLift(2), stranger = pawLift(0);
  assert.ok(bestie >= 20, `단짝 앞발 ${bestie}`);
  assert.ok(stranger < 12, `처음 앞발 ${stranger}`);
});

test('가만히 숨만 쉴 땐 움직이는 중이 아님, 동작하면 움직이는 중', () => {
  const motion = new ToduMotion(() => 0.999);
  // 첫 동작·깜빡임이 끝날 때까지 기다린 뒤 잠깐이라도 '가만히'가 있어야 함
  let idle = 0;
  for (let i = 0; i < 60 * 20; i++) { motion.step(1 / 60); if (!motion.isLively) idle++; }
  assert.ok(idle > 60 * 3, `가만히 ${idle / 60}초`);
  motion.perform('happy');
  motion.step(1 / 60);
  assert.equal(motion.isLively, true);
});

test('쓰다듬다 바로 들어도 눈 감은 채로 매달리지 않음', () => {
  const motion = new ToduMotion(() => 0.5);
  run(motion, 1);
  motion.petStart();
  for (let i = 0; i < 30; i++) { motion.petMove(3); motion.step(1 / 60); }
  motion.petEnd();
  motion.perform('held');
  run(motion, 1);
  assert.equal(motion.isPetting, false);
  assert.ok(motion.frame().hlOpacity > 0.9, `눈 반짝이 ${motion.frame().hlOpacity}`);
});

test('새 몸짓(쳐다보기·하품·세수·털기)을 시키면 실제로 움직임', () => {
  const diff = (a, b) => Math.max(...nums(a).map((v, i) => Math.abs(v - nums(b)[i])));
  for (const [cue, gx, gy] of [['look', 1, 0.5], ['yawn'], ['groom'], ['shake']]) {
    const motion = new ToduMotion(seeded());
    run(motion, 0.5);
    const rest = motion.frame().white;
    motion.perform(cue, gx, gy);
    run(motion, 0.7);
    assert.ok(diff(motion.frame().white, rest) > 15, `${cue}: 움직임`);
  }
});

test('화면이 버벅여 한 번에 0.1초씩 건너뛰어도 그림 좌표가 터지지 않음', () => {
  const motion = new ToduMotion(seeded());
  motion.tap(980, 900);
  for (let i = 0; i < 200; i++) motion.step(0.1);
  const frame = motion.frame();
  // 지수 표기(1e+39)·NaN이 끼면 안드로이드 SVG가 앱을 끔
  for (const key of ['blue', 'white', 'peach', 'ink']) assert.ok(/^[-\d MCLZ]+$/.test(frame[key]) && nums(frame[key]).every((v) => Math.abs(v) < 5000), key);
  assert.ok(Object.values(motion.cur).every((v) => Math.abs(v) < 100));
});

// 토두 움직임: 기준 그림 한 장을 자르지 않고 점마다 연속으로 휘어서(이음매 없음) 동작을 만든다.
// 값마다 용수철로 움직이고, 가만히 두면 저절로 숨쉬기·깜빡임·두리번 등을 하며, 누르거나 쓰다듬으면 반응한다.
// 미리보기와 같은 방식: docs/agent-character/todu-motion.html. 좌표는 TODU_ART 그림 좌표(1080×1260 칸).
import { TODU_ART } from './toduArt';
import { TODU_PROPS, type ToduPropName, type ToduPropPart } from './toduProps';

export const TODU_KEYS = ['blue', 'white', 'peach', 'ink', 'hl'] as const;
export type ToduPathKey = (typeof TODU_KEYS)[number];
export type ToduPart = 'ear' | 'tail' | 'cheek' | 'head' | 'body';
export type ToduTemper = 'normal' | 'sleepy' | 'alert' | 'asleep';
// 날씨에 따라 가끔 더 하는 동작: 비=귀 털며 위 보기, 눈=하늘 올려다보기, 바람=귀 젖히고 휘청, 천둥=깜짝
export type ToduWeather = 'rain' | 'snow' | 'wind' | 'thunder' | null;
// 밖에서 시키는 동작: 기지개(아침), 부르기(일정 전), 신남(두 번 톡), 눈인사(길게 누름), 깡충(땅이 움직일 때)
// 들림(집혀서 대롱대롱)·착지(내려앉아 털기)·매달림(가장자리에서 빼꼼)
export type ToduCue = 'stretch' | 'call' | 'happy' | 'loveBlink' | 'hop' | 'lookAround' | 'held' | 'land' | 'peek' | 'look' | 'yawn' | 'groom' | 'shake';
// 휜 소품 조각(그릴 순서대로)
export type ToduPropShape = Omit<ToduPropPart, 'follow' | 'pant' | 'swing'>;
export type ToduFrame = Record<ToduPathKey, string> & { hlOpacity: number; props: ToduPropShape[]; purr: number };
// 꼬리를 바깥으로 휘두를 자리까지 들어가는 칸
export const TODU_VIEW_BOX = { x: 0, y: 60, w: 1180, h: 1190 };

// ---- 그림 좌표에 직접 넣은 기준점
const EYES = [[348, 497], [621, 497]] as const;
const EARS = [[216, 169, -1], [736, 142, 1]] as const;
const EARB = [[285, 262], [700, 250]] as const; // 귀 털 때 도는 귀뿌리
const CHEEKS = [[256, 570, -1], [713, 567, 1]] as const;
const NECK = [490, 740] as const; // 고개 회전 중심
// 목덜미(집는 자리): 머리 뒤 아래쪽 가운데. 화면에서 이 점이 손가락 밑에 오게 매달림
export const TODU_SCRUFF = [490, 640] as const;
const TAILB = [870, 1070] as const; // 꼬리 회전 중심(꼬리 시작점)
const SEP = [[785, 1010], [815, 770], [850, 692], [905, 652], [1100, 640]] as const; // 머리·몸 | 꼬리 가르는 선
const A = { tilt: -0.15, tail: 0.27, gaze: 34, gazeY: 16, ear: 40, turn: 20 };

const ss = (a: number, b: number, v: number) => { let t = (v - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const rot = (x: number, y: number, cx: number, cy: number, a: number): [number, number] => {
  const dx = x - cx, dy = y - cy, c = Math.cos(a), s = Math.sin(a);
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
};

// 꼬리 쪽이면 +, 머리·몸 쪽이면 −
export function sepDist(x: number, y: number) {
  let best = 1e9, sign = 1;
  for (let i = 0; i < SEP.length - 1; i++) {
    const [ax, ay] = SEP[i], [bx, by] = SEP[i + 1];
    const dx = bx - ax, dy = by - ay;
    let t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
    if (i > 0) t = Math.max(t, 0);
    if (i < SEP.length - 2) t = Math.min(t, 1);
    const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
    if (d < best) { best = d; sign = dx * (y - ay) - dy * (x - ax) > 0 ? 1 : -1; }
  }
  return best * sign;
}

// 누른 자리(쉬는 모습 기준)의 부위. arg: 귀는 0 왼쪽·1 오른쪽, 볼은 −1 왼쪽·1 오른쪽.
export function partAt(x: number, y: number): [ToduPart, number] | null {
  for (let i = 0; i < 2; i++) if (Math.hypot(x - EARS[i][0], y - EARS[i][1]) < 95) return ['ear', i];
  if (y > 640 && sepDist(x, y) > 0 && x < 1110 && y < 1215) return ['tail', 0];
  for (const [cx, cy, s] of CHEEKS) if (Math.hypot(x - cx, y - cy) < 70) return ['cheek', s];
  if (y < 745 && ((x - 490) / 430) ** 2 + ((y - 440) / 320) ** 2 < 1.15) return ['head', 0];
  if (x > 70 && x < 880 && y >= 700 && y < 1215) return ['body', 0];
  return null;
}

// ---- 경로 읽기(potrace 출력은 M/C/L/Z 절대 좌표뿐) + 점마다 변하지 않는 머리·꼬리 무게
type Parsed = { src: Float64Array; tpl: (string | null)[]; head: Float32Array; tail: Float32Array };
// 꼬리 쪽 곡선 조각은 짧게 나눔: 조각이 길면 흰 면과 검은 선이 서로 다르게 휘어 흰 면이 선 밖으로 삐져나옴
const TAIL_PIECE = 28;
const inTail = (x: number, y: number) => y > 600 && sepDist(x, y) > -30;
function splitCubic(p: number[], out: number[]) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = p;
  if (Math.hypot(x3 - x0, y3 - y0) <= TAIL_PIECE) { out.push(x1, y1, x2, y2, x3, y3); return; }
  // 가운데(t=0.5)에서 둘로(de Casteljau)
  const ax = (x0 + x1) / 2, ay = (y0 + y1) / 2, bx = (x1 + x2) / 2, by = (y1 + y2) / 2, cx = (x2 + x3) / 2, cy = (y2 + y3) / 2;
  const dx = (ax + bx) / 2, dy = (ay + by) / 2, ex = (bx + cx) / 2, ey = (by + cy) / 2, mx = (dx + ex) / 2, my = (dy + ey) / 2;
  splitCubic([x0, y0, ax, ay, dx, dy, mx, my], out);
  splitCubic([mx, my, ex, ey, cx, cy, x3, y3], out);
}
function parsePath(d: string) {
  const toks = d.match(/[MCLQZ]|-?[\d.]+/g) ?? [];
  const xy: number[] = [], tpl: (string | null)[] = [];
  const pushPts = (pts: number[]) => { for (let i = 0; i < pts.length; i += 2) { xy.push(pts[i], pts[i + 1]); tpl.push(null); } };
  let cx = 0, cy = 0, sx = 0, sy = 0, i = 0;
  while (i < toks.length) {
    const c = toks[i++];
    if (c === 'Z') { tpl.push('Z'); cx = sx; cy = sy; continue; }
    // 같은 명령이 이어지면 글자 없이 숫자만 오는 경우도 받음
    const n = c === 'C' ? 6 : c === 'Q' ? 4 : 2;
    while (i < toks.length && !/[MCLQZ]/.test(toks[i])) {
      let p = toks.slice(i, i + n).map(Number);
      i += n;
      // 2차 곡선(소품 그림)은 같은 모양의 3차 곡선으로
      if (c === 'Q') p = [cx + (2 / 3) * (p[0] - cx), cy + (2 / 3) * (p[1] - cy), p[2] + (2 / 3) * (p[0] - p[2]), p[3] + (2 / 3) * (p[1] - p[3]), p[2], p[3]];
      const cmd = c === 'Q' ? 'C' : c;
      if (cmd === 'M') { tpl.push('M'); pushPts(p); cx = sx = p[0]; cy = sy = p[1]; continue; }
      const [ex, ey] = [p[p.length - 2], p[p.length - 1]];
      if (cmd === 'C') {
        tpl.push('C');
        if (inTail(cx, cy) || inTail(ex, ey)) { const out: number[] = []; splitCubic([cx, cy, ...p], out); for (let k = 0; k < out.length; k += 6) { if (k) tpl.push('C'); pushPts(out.slice(k, k + 6)); } }
        else pushPts(p);
      } else {
        // 직선도 꼬리에선 여러 토막으로(휘면 곡선이 되게)
        const pieces = inTail(cx, cy) || inTail(ex, ey) ? Math.max(1, Math.ceil(Math.hypot(ex - cx, ey - cy) / TAIL_PIECE)) : 1;
        for (let k = 1; k <= pieces; k++) { tpl.push('L'); pushPts([cx + ((ex - cx) * k) / pieces, cy + ((ey - cy) * k) / pieces]); }
      }
      cx = ex; cy = ey;
    }
  }
  return { tpl, xy };
}
// 움직임 없는 모습(꼬리 토막 나눈 뒤): 테스트에서 비교용
export const restPath = (k: ToduPathKey) => { const { tpl, xy } = parsePath(TODU_ART[k]); let j = 0; return tpl.map((t) => t ?? `${xy[2 * j]} ${xy[2 * j++ + 1]}`).join(' '); };
const PATHS = Object.fromEntries(TODU_KEYS.map((k) => {
  const { tpl, xy } = parsePath(TODU_ART[k]);
  const n = xy.length / 2, head = new Float32Array(n), tail = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = xy[2 * i], y = xy[2 * i + 1], T = ss(-18, 18, sepDist(x, y));
    head[i] = ss(930, 745, y) * (1 - T);
    tail[i] = T * ss(1070, 780, y);
  }
  return [k, { src: Float64Array.from(xy), tpl, head, tail }];
})) as Record<ToduPathKey, Parsed>;

// 소품: 머리를 따르면 머리 무게 1, 몸에 붙으면 0(꼬리 흔들림은 안 받음), 정하지 않으면 고양이 그림과 같은 규칙
const PROP_PATHS = Object.fromEntries(Object.entries(TODU_PROPS).map(([name, parts]) => [name, parts.map((part) => {
  const { tpl, xy } = parsePath(part.d);
  const n = xy.length / 2, head = new Float32Array(n), tail = new Float32Array(n);
  for (let i = 0; i < n; i++) head[i] = part.follow === 'head' ? 1 : part.follow === 'body' ? 0 : ss(930, 745, xy[2 * i + 1]);
  return { part, src: Float64Array.from(xy), tpl, head, tail };
})])) as Record<ToduPropName, (Parsed & { part: ToduPropPart })[]>;

type Params = Record<string, number>;
function warp(x: number, y: number, wh: number, wt: number, P: Params): [number, number] {
  // 눈: 동그랗게 커짐 → 감김(살짝 아래로 휜 선)
  for (const [ex, ey] of EYES) {
    const w = ss(78, 50, Math.hypot(x - ex, y - ey));
    if (!w) continue;
    if (P.eyeBig) { const k = 1 + 0.2 * P.eyeBig * w; x = ex + (x - ex) * k; y = ey + (y - ey) * k; }
    if (P.blink > 0) { const b = w * P.blink, u = (x - ex) / 46; y = ey + (y - ey) * (1 - 0.68 * b) + b * 11 * Math.max(0, 1 - u * u); }
  }
  // 눈길: 얼굴 안쪽(눈·입·볼)만 먼저
  if (P.gaze || P.gazeY) { const wf = ss(1.02, 0.8, Math.hypot((x - 486) / 360, (y - 530) / 135)); x += P.gaze * A.gaze * wf; y += P.gazeY * A.gazeY * wf; }
  // 귀: 쫑긋 + 한쪽씩 털기
  for (let i = 0; i < 2; i++) {
    const [tx, ty, sg] = EARS[i], g = Math.exp(-((x - tx) ** 2 + (y - ty) ** 2) / (2 * 85 * 85));
    if (g < 1e-3) continue;
    if (P.ear) { y -= P.ear * A.ear * g; x += sg * P.ear * 7 * g; }
    const f = i ? P.earR : P.earL;
    if (f) [x, y] = rot(x, y, EARB[i][0], EARB[i][1], sg * f * 0.75 * g);
  }
  // 머리 전체: 갸웃 + 돌아보기 + 끄덕
  if (wh) {
    [x, y] = rot(x, y, NECK[0], NECK[1], (P.tilt * A.tilt + P.turn * 0.05) * wh);
    x += P.turn * A.turn * wh; y += P.nod * 16 * wh;
  }
  // 꼬리: 멀수록 더 휨 + 끝으로 흐르는 물결. 몸 쪽(−)으로는 0.3까지만(더 휘면 몸 선을 넘음)
  if (wt) {
    const a = (P.tail * wt + (P.tailTip - P.tail) * wt * wt) * A.tail + P.wave * 0.2 * wt * Math.sin(P.phase - 2.6 * wt);
    if (a) [x, y] = rot(x, y, TAILB[0], TAILB[1], Math.max(a, -0.3));
  }
  // 목덜미 잡혀 매달림: 목 아래 몸이 축 늘어지며(길어지고 좁아짐) 양쪽 발을 번갈아 버둥
  if (P.dangle > 0.01) {
    const below = ss(700, 1205, y);
    x = NECK[0] + (x - NECK[0]) * (1 - P.dangle * 0.2 * below);
    y += P.dangle * Math.max(0, y - NECK[1]) * 0.45;
  }
  // 꾹꾹이: 앞발을 번갈아 들었다 누름(꼬리 쪽은 안 움직임)
  if (P.knead > 0.01 && wt < 0.01) {
    const w = ss(1060, 1170, y) * ss(250, 300, x) * ss(740, 690, x), ph = P.phase * 7 + (x < NECK[0] ? 0 : Math.PI);
    y -= P.knead * 80 * w * Math.max(0, Math.sin(ph));
  }
  // 세수: 왼 앞발을 얼굴 쪽으로 들어 올림
  if (P.paw > 0.01 && wt < 0.01 && x < NECK[0]) {
    // 왼 앞발(왼 다리 선 ~ 가운데 선 사이)만: 뒷다리·몸 바깥선은 그대로
    const w = ss(1000, 1180, y) * ss(318, 342, x) * ss(488, 468, x);
    y -= P.paw * 120 * w;
    x += P.paw * 25 * w;
  }
  if (P.kick > 0.01) {
    const w = ss(920, 1160, y), s = x < NECK[0] ? 1 : -1, ph = P.phase * 9 + (s > 0 ? 0 : Math.PI);
    y -= P.kick * 110 * w * Math.max(0, Math.sin(ph));
    x += P.kick * 34 * w * s * Math.cos(ph);
  }
  // 몸 전체: 숨쉬기 + 무게 옮기기 + 골골 떨림 + 콩 뛰기
  const up = (1205 - y) / 1000;
  y = 1205 - (1205 - y) * (1 + P.breath * 0.012);
  x += P.lean * 26 * up * up;
  if (P.purr > 0.01) x += P.purr * 1.6 * Math.sin(P.phase * 35);
  if (P.hop) y -= P.hop * 34 + Math.max(0, P.hop) * up * 18;
  return [x, y];
}

// 용수철 [세기, 감쇠]: 감쇠가 낮을수록 탱탱하게 넘쳤다 돌아옴
const SPR: Record<string, [number, number]> = {
  tilt: [70, 0.55], gaze: [420, 0.75], gazeY: [420, 0.75], turn: [60, 0.65], ear: [320, 0.35], earL: [520, 0.18], earR: [520, 0.18],
  tail: [30, 0.6], tailTip: [26, 0.35], eyeBig: [200, 0.6], nod: [90, 0.5], lean: [8, 0.8], wave: [3, 1],
  petBlink: [30, 0.9], purr: [14, 1], hop: [220, 0.3], dangle: [70, 0.45], kick: [40, 0.8], knead: [60, 0.6], paw: [90, 0.55],
};
const POSE_KEYS = ['tilt', 'gaze', 'gazeY', 'turn', 'ear', 'tail', 'eyeBig', 'nod'] as const;
// 날씨 동작은 다른 동작 합(10)의 약 1/3 무게로 섞음. 자는 동안엔 귀·꼬리만 가끔 움찔.
const WEATHER_ACT: Record<NonNullable<ToduWeather>, [string, number]> = { rain: ['rainEars', 4], snow: ['lookUp', 4], wind: ['windBlown', 4], thunder: ['startle', 3] };
// 이보다 빠르게 변하는 값이 있으면 '움직이는 중'(가만히 있을 때 꼬리·몸 살랑은 0.2쯤)
const LIVELY_VEL = 0.4;
const BOND_ACTS: [string, number][] = [['loveBlink', 2], ['knead', 2]];
const ASLEEP_WEIGHTS: [string, number][] = [['earFlick', 1], ['tailFlick', 1]];

export class ToduMotion {
  private cur: Params = { breath: 0, blink: 0, phase: 0 };
  private vel: Params = {};
  private tgt: Params = {};
  private clock = 0;
  private blinks: [number, number, number, number, number][] = [];
  private timeline: [number, () => void][] = [];
  private nextAct = 2;
  private nextBlink = 1;
  private busyUntil = 0;
  private petting = false;
  private petDir = 0;
  private temper: ToduTemper = 'normal';
  private weather: ToduWeather = null;
  private awakeUntil = 0;
  private held = false;
  private nextFlail = 0;
  private wasAwake = false;
  private props: readonly ToduPropName[] = [];
  private bond = 0;

  private random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    for (const k in SPR) { this.cur[k] = 0; this.vel[k] = 0; this.tgt[k] = 0; }
  }

  // 날씨에 따른 기본 기분: 밤엔 졸린 눈, 천둥엔 동그란 눈
  setTemper(temper: ToduTemper) { this.temper = temper; this.set(this.rest()); }
  setWeather(weather: ToduWeather) { this.weather = weather; }
  // 지금 쓰고 있는 날씨 소품(목도리면 가끔 오들오들)
  setProps(props: readonly ToduPropName[]) { this.props = props; }
  // 친한 단계(toduBond): 친구면 가끔 스스로 눈인사, 단짝이면 꾹꾹이도
  setBond(level: number) { this.bond = level; }
  // 자는 중에 건드리면 잠깐(8초) 깨서 보통 눈
  get mood(): ToduTemper { return this.temper === 'asleep' && this.clock < this.awakeUntil ? 'normal' : this.temper; }
  get isAsleep() { return this.mood === 'asleep'; }
  // 지금 눈에 띄게 움직이는 중인지: 아니면(숨쉬기·느린 꼬리 살랑만) 덜 자주 그려도 티가 안 남(배터리)
  get isLively() {
    if (this.timeline.length || this.petting || this.held || this.blinks.length) return true;
    if (this.props.some((p) => p === 'fan' || p === 'tongue')) return true;
    for (const k in SPR) if (Math.abs(this.vel[k]) > LIVELY_VEL) return true;
    return false;
  }

  private rest(): Params {
    const r: Params = Object.fromEntries(POSE_KEYS.map((k) => [k, 0]));
    const mood = this.mood;
    if (mood === 'alert') r.eyeBig = 0.6;
    if (mood === 'asleep') { r.nod = 0.45; r.ear = -0.25; }
    if (!this.petting) r.petBlink = mood === 'asleep' ? 1 : mood === 'sleepy' ? 0.5 : 0;
    return r;
  }
  private set(o: Params) { Object.assign(this.tgt, o); }
  private kick(k: string, v: number) { this.vel[k] += v; }
  private play(steps: [number, () => void][]) { this.timeline = steps.map(([t, f]) => [this.clock + t, f]); }
  private blink(at = 0, close = 0.07, hold = 0.04, open = 0.13, depth = 1) { this.blinks.push([this.clock + at, close, hold, open, depth]); }
  private side() { return this.random() < 0.5 ? -1 : 1; }

  // 가만히 둘 때 가끔 하는 이어 동작
  private readonly acts: Record<string, () => void> = {
    listen: () => { const s = this.side(); this.play([[0, () => this.set({ ear: 1, eyeBig: 1 })], [0.08, () => this.set({ gaze: s })], [0.22, () => this.set({ turn: s, tilt: s * 0.5 })],
      [1.3, () => this.kick(s < 0 ? 'earL' : 'earR', 9)], [2.1, () => this.set(this.rest())], [2.25, () => this.blink()]]); },
    // 추워서 오들오들: 귀 젖히고 몸 움츠리며 떪
    shiver: () => this.play([[0, () => this.set({ ear: -0.55, nod: 0.3, purr: 1 })], [1.1, () => this.set({ purr: 0 })], [1.7, () => this.set({ ear: 0, nod: 0 })]]),
    // 단짝 행동: 눈 지그시 감고 골골대며 꾹꾹이
    knead: () => this.play([[0, () => { this.blink(0, 0.4, 3.2, 0.5, 0.85); this.set({ knead: 1, purr: 0.8, ear: -0.15, nod: 0.25 }); }], [3.6, () => this.set({ knead: 0, purr: 0, ear: 0, nod: 0 })]]),
    loveBlink: () => this.cues.loveBlink(),
    earFlick: () => { const k = this.random() < 0.5 ? 'earL' : 'earR'; this.play([[0, () => this.kick(k, 11)], [0.32, () => this.kick(k, 8)]]); },
    lookAround: () => { const s = this.side(); this.play([[0, () => this.set({ gaze: s })], [0.18, () => this.set({ turn: s })], [1.1, () => this.blink()], [1.4, () => this.set({ gaze: -s })],
      [1.55, () => this.set({ turn: -s * 0.8 })], [2.6, () => this.set({ gaze: 0 })], [2.7, () => this.set({ turn: 0 })]]); },
    tilt: () => this.play([[0, () => this.set({ ear: 0.6, tilt: 1 })], [1.6, () => this.set({ ear: 0, tilt: 0 })]]),
    slowBlink: () => this.play([[0, () => { this.blink(0, 0.45, 0.55, 0.5, 0.9); this.set({ nod: 0.6 }); }], [1.0, () => this.set({ nod: 0 })]]),
    tailFlick: () => this.play([[0, () => this.kick('tailTip', 9)], [0.4, () => this.kick('tailTip', -8)], [0.75, () => this.kick('tailTip', 7)]]),
    // 날씨 동작
    rainEars: () => this.play([[0, () => { this.kick('earL', 10); this.set({ gazeY: -0.8, gaze: 0.3 }); }], [0.12, () => this.kick('earR', 10)], [0.5, () => this.kick('earL', 7)],
      [0.62, () => this.kick('earR', 7)], [1.4, () => this.set({ gazeY: 0, gaze: 0 })], [1.5, () => this.blink()]]),
    lookUp: () => { const s = this.side(); this.play([[0, () => this.set({ gazeY: -1, ear: 0.6, eyeBig: 0.5 })], [0.25, () => this.set({ tilt: s * 0.5, gaze: s * 0.5 })],
      [1.2, () => this.set({ gaze: -s * 0.5 })], [2.2, () => this.set(this.rest())], [2.3, () => this.blink()]]); },
    windBlown: () => this.play([[0, () => { this.set({ ear: -0.7, tilt: 0.6 }); this.kick('tailTip', -10); this.blink(0, 0.08, 0.3, 0.2, 0.8); }], [0.5, () => this.kick('tilt', -6)],
      [1.2, () => this.set({ ear: 0, tilt: 0 })]]),
    startle: () => this.reactions.body(0),
    // 혼자 노는 몸짓
    stretch: () => this.cues.stretch(),
    yawn: () => this.cues.yawn(),
    groom: () => this.cues.groom(),
    shake: () => this.cues.shake(),
  };
  // 밖에서 시키는 동작(ToduCue)
  private readonly cues: Record<ToduCue, () => void> = {
    // 기지개: 고개 젖히고 눈 꼭 감았다가, 귀 털며 깨어남
    stretch: () => this.play([[0, () => { this.set({ nod: -1, ear: -0.6, tilt: 0.3 }); this.blink(0, 0.3, 1.1, 0.4, 1); }], [1.3, () => this.set({ nod: 0.2, tilt: 0 })],
      [1.5, () => { this.kick('earL', 10); this.kick('hop', 4); }], [1.62, () => this.kick('earR', 10)], [2.0, () => this.set(this.rest())], [2.2, () => this.blink()]]),
    // 부르기: 귀 쫑긋·눈 동그랗게, 깡충 두 번에 꼬리 흔들기
    call: () => this.play([[0, () => { this.set({ ear: 1, eyeBig: 1, gaze: 0, turn: 0 }); this.kick('hop', 8); this.kick('tailTip', 10); }], [0.45, () => { this.kick('hop', 8); this.kick('tailTip', -9); }],
      [0.9, () => this.kick('tailTip', 9)], [1.3, () => this.set({ nod: 0.5 })], [1.6, () => this.set({ nod: 0 })], [2.6, () => this.set(this.rest())]]),
    happy: () => this.play([[0, () => { this.kick('hop', 9); this.set({ ear: 1, tilt: 0.5 }); this.blink(0, 0.1, 0.35, 0.2, 0.85); }], [0.35, () => { this.kick('hop', 7); this.set({ tilt: -0.5 }); }],
      [0.7, () => this.kick('tailTip', 11)], [1.1, () => this.set(this.rest())]]),
    // 눈인사: 고양이식 '좋아해' (천천히 감았다 뜨기)
    loveBlink: () => this.play([[0, () => { this.blink(0, 0.6, 0.9, 0.7, 0.95); this.set({ nod: 0.4, ear: -0.2, purr: 0.5 }); }], [1.8, () => this.set({ nod: 0, ear: 0, purr: 0 })]]),
    hop: () => this.play([[0, () => { this.kick('hop', 7); this.set({ eyeBig: 0.6, ear: 0.8 }); }], [0.6, () => this.set(this.rest())]]),
    lookAround: () => this.acts.lookAround(),
    // 집힘: 눈 동그랗게, 귀 쫑긋, 고개 살짝 젖힘. 놓을 때(land)까지 그대로
    // 목덜미 잡힘: 몸이 축 늘어지고 발을 버둥버둥, 귀는 뒤로, 눈은 동그랗게, 꼬리는 휙휙
    held: () => { this.timeline = []; this.held = true; this.petting = false; this.set({ petBlink: 0, purr: 0, tilt: 0, dangle: 1, kick: 1, eyeBig: 1, ear: -0.6, nod: 0.2, gaze: 0, turn: 0 }); this.kick('tailTip', 12); },
    // 착지: 쿵 하고 몸 낮췄다가 귀 털기
    land: () => this.play([[0, () => { this.held = false; this.set({ dangle: 0, kick: 0 }); this.kick('hop', -6); this.set({ eyeBig: 0, ear: -0.3, nod: 0.5 }); this.blink(0, 0.06, 0.12, 0.15, 1); }], [0.3, () => this.set({ nod: 0, ear: 0 })],
      [0.5, () => this.kick('earL', 9)], [0.6, () => this.kick('earR', 9)], [0.9, () => this.set(this.rest())]]),
    // 매달려 빼꼼: 화면 안쪽을 보며 귀 쫑긋
    peek: () => this.play([[0, () => this.set({ ear: 0.7, eyeBig: 0.4 })], [0.4, () => this.blink()], [2.5, () => this.set({ ear: 0, eyeBig: 0 })]]),
    // 쳐다보기: 누른 곳·스크롤 쪽으로 눈과 고개를 돌렸다가 돌아옴(방향은 perform의 gx·gy)
    // 눈 크기·감긴 정도는 그대로 두고(졸린 눈이 갑자기 동그래지면 어색함) 눈길·고개만 살짝
    look: () => { const { gx, gy } = this.lookAt; this.play([[0, () => this.set({ gaze: gx * 0.7, gazeY: gy * 0.6, ear: 0.5 })], [0.1, () => this.set({ turn: gx * 0.5, tilt: -gx * 0.3 })],
      [1.5, () => this.set(this.rest())], [1.6, () => this.blink()]]); },
    // 하품: 고개 젖히고 눈 꼭 감고 귀 눕혔다가 쩝쩝(끄덕)
    yawn: () => this.play([[0, () => { this.set({ nod: -0.8, ear: -0.5 }); this.blink(0, 0.35, 1.2, 0.45, 1); }], [1.4, () => this.set({ nod: 0.3, ear: 0 })], [1.7, () => this.kick('nod', 5)],
      [2.1, () => this.set(this.rest())]]),
    // 세수: 앞발을 올렸다 내렸다 하며 고개 숙이고 눈 감음
    groom: () => this.play([[0, () => { this.set({ nod: 0.5, tilt: -0.4, ear: -0.2 }); this.blink(0, 0.2, 2.6, 0.3, 0.9); }], [0.15, () => this.set({ paw: 1 })], [0.6, () => this.set({ paw: 0.55 })],
      [0.95, () => this.set({ paw: 1 })], [1.4, () => this.set({ paw: 0.55 })], [1.75, () => this.set({ paw: 1 })], [2.3, () => this.set({ paw: 0 })], [2.6, () => this.set(this.rest())]]),
    // 몸 털기: 고개를 빠르게 좌우로, 귀 털고 몸 부르르
    shake: () => this.play([[0, () => { this.set({ ear: -0.4, purr: 1 }); this.blink(0, 0.05, 0.7, 0.1, 0.9); this.kick('tilt', 9); }], [0.1, () => this.kick('tilt', -14)], [0.2, () => this.kick('tilt', 14)],
      [0.3, () => { this.kick('tilt', -14); this.kick('earL', 10); }], [0.4, () => { this.kick('tilt', 10); this.kick('earR', 10); }], [0.6, () => this.set({ purr: 0, ear: 0 })], [0.9, () => this.kick('tailTip', 10)], [1.1, () => this.set(this.rest())]]),
  };
  private lookAt = { gx: 0, gy: 0 };
  // 밖에서 동작 시키기. 자는 중엔 기지개·부르기만 깨움
  perform(cue: ToduCue, gx = 0, gy = 0) {
    if (this.petting) return;
    this.lookAt = { gx: Math.max(-1, Math.min(1, gx)), gy: Math.max(-1, Math.min(1, gy)) };
    if (this.temper === 'asleep' && cue !== 'stretch' && cue !== 'call' && cue !== 'held' && cue !== 'land' && !(this.clock < this.awakeUntil)) return;
    // 자다가 집히면 깸
    if (cue === 'held' && this.temper === 'asleep') { this.awakeUntil = this.clock + 8; }
    this.busyUntil = this.clock + (cue === 'held' ? 1e9 : 3);
    if (cue === 'land') this.busyUntil = this.clock + 3;
    this.cues[cue]();
  }
  private readonly idleWeights: [string, number][] = [['listen', 2], ['earFlick', 2], ['lookAround', 2], ['tilt', 1], ['slowBlink', 1], ['tailFlick', 2], ['groom', 1], ['yawn', 1], ['stretch', 1]];

  // 콕 눌렀을 때 부위별 반응
  private readonly reactions: Record<ToduPart, (arg: number) => void> = {
    ear: (i) => { const k = i ? 'earR' : 'earL', s = i ? 1 : -1; this.play([[0, () => { this.kick(k, 13); this.set({ gaze: s * 0.6, gazeY: -0.6 }); }], [0.28, () => this.kick(k, 9)],
      [0.55, () => this.kick(k, 6)], [0.9, () => this.set({ gaze: 0, gazeY: 0 })]]); },
    tail: () => this.play([[0, () => { this.kick('tailTip', 14); this.set({ tail: 0.8, ear: 0.7, eyeBig: 0.6 }); }], [0.15, () => this.set({ gaze: 1, gazeY: 0.8 })],
      [0.3, () => this.set({ turn: 0.7, tilt: -0.4 })], [0.6, () => this.kick('tailTip', -9)], [1.0, () => this.kick('tailTip', 10)], [1.6, () => this.set(this.rest())], [1.75, () => this.blink()]]),
    cheek: (s) => this.play([[0, () => { this.blink(0, 0.12, 0.8, 0.3, 0.75); this.set({ tilt: -s * 0.8, turn: s * 0.25, nod: 0.3, purr: 0.6 }); }],
      [1.1, () => this.set({ tilt: 0, turn: 0, nod: 0, purr: 0 })]]),
    head: () => this.play([[0, () => { this.kick('nod', 9); this.set({ ear: -0.5 }); this.blink(0, 0.05, 0.25, 0.15, 0.9); }], [0.45, () => this.set({ ear: 0 })]]),
    body: () => this.play([[0, () => { this.kick('hop', 9); this.set({ ear: 1, eyeBig: 1, nod: -0.5 }); this.kick('tailTip', 11); }], [0.4, () => this.set({ nod: 0 })],
      [1.0, () => this.set(this.rest())], [1.15, () => this.blink()]]),
  };

  // 그림 좌표 (x, y)를 콕 누름. 누른 부위를 돌려준다(없으면 null).
  tap(x: number, y: number) {
    const part = partAt(x, y);
    if (!part) return null;
    this.busyUntil = this.clock + 3;
    if (this.temper === 'asleep') { this.awakeUntil = this.clock + 8; this.set(this.rest()); }
    this.reactions[part[0]](part[1]);
    return part[0];
  }
  // 쓰다듬기: 눈 감고 귀 눕히고, 문지르는 쪽으로 기대며 골골
  canPet(x: number, y: number) { const p = partAt(x, y); return !!p && (p[0] === 'head' || p[0] === 'cheek' || p[0] === 'ear'); }
  petStart() { this.petting = true; this.timeline = []; this.set(this.rest()); }
  petMove(dx: number) {
    if (!this.petting || Math.abs(dx) < 0.5) return;
    this.petDir = this.petDir * 0.85 + Math.sign(dx) * 0.15;
    this.set({ petBlink: 0.88, purr: 1, ear: -0.45, tilt: this.petDir * 0.9, turn: this.petDir * 0.3, nod: 0.35 });
    this.busyUntil = this.clock + 3;
  }
  petEnd() {
    if (!this.petting) return;
    this.petting = false;
    this.play([[0, () => this.set({ petBlink: this.rest().petBlink, ear: 0, tilt: 0, turn: 0 })], [0.4, () => this.set({ nod: 0 })], [0.9, () => this.set({ purr: 0 })],
      [1.3, () => this.blink(0, 0.4, 0.4, 0.45, 0.9)]]);
  }
  get isPetting() { return this.petting; }

  step(dt: number) {
    const { cur, vel, tgt } = this;
    this.clock += dt;
    tgt.wave = 1;
    tgt.lean = 0.5 * Math.sin(this.clock * 0.37);
    if (!this.timeline.length && !this.petting) tgt.tail = 0.25 * Math.sin(this.clock * 0.7);
    // 스프링은 1/60초 이하로 잘게 나눠 계산: 화면이 버벅여 dt가 0.1초가 되면 센 스프링(귀 520)이 발산해
    // 그림 좌표가 1e39까지 커지고 안드로이드 SVG가 앱을 끔(일정 추천 '더 보기'에서 재현)
    const n = Math.ceil(dt * 60), h = dt / n;
    for (let i = 0; i < n; i++) {
      for (const k in SPR) {
        const [kk, z] = SPR[k], goal = k === 'tailTip' ? cur.tail : tgt[k];
        vel[k] += (kk * (goal - cur[k]) - 2 * z * Math.sqrt(kk) * vel[k]) * h;
        cur[k] += vel[k] * h;
      }
    }
    cur.phase += dt * 2.6;
    // 매달린 동안 꼬리를 이리저리 휙휙
    if (this.held && this.clock > this.nextFlail) { this.kick('tailTip', (this.random() < 0.5 ? -1 : 1) * 12); this.nextFlail = this.clock + 0.25 + this.random() * 0.25; }
    const mood = this.mood;
    // 자다 깬 뒤 8초가 지나면 다시 잠
    const awake = this.clock < this.awakeUntil;
    if (this.wasAwake && !awake) this.set(this.rest());
    this.wasAwake = awake;
    cur.breath = Math.sin((this.clock * 2 * Math.PI) / (mood === 'asleep' ? 5 : mood === 'sleepy' ? 4.2 : 3.2));
    // 깜빡임: 빨리 감고 조금 쉬었다 천천히 뜸
    cur.blink = 0;
    this.blinks = this.blinks.filter(([t0, c, h, o, d]) => {
      const t = this.clock - t0;
      if (t < 0) return true;
      if (t > c + h + o) return false;
      cur.blink = Math.max(cur.blink, d * (t < c ? t / c : t < c + h ? 1 : 1 - (t - c - h) / o));
      return true;
    });
    cur.blink = Math.max(cur.blink, cur.petBlink);
    this.timeline = this.timeline.filter(([t, f]) => (this.clock >= t ? (f(), false) : true));
    if (this.clock > this.nextBlink && mood !== 'asleep') { this.blink(); if (this.random() < 0.25) this.blink(0.3); this.nextBlink = this.clock + 2 + this.random() * 3.5; }
    if (!this.timeline.length && !this.petting && this.clock > this.nextAct && this.clock > this.busyUntil) {
      const weights = mood === 'asleep' ? ASLEEP_WEIGHTS : [...this.idleWeights, ...(this.weather ? [WEATHER_ACT[this.weather]] : []), ...(this.weather === 'rain' ? [['shake', 2] as [string, number]] : []), ...(mood === 'sleepy' ? [['yawn', 3] as [string, number]] : []), ...(this.props.includes('scarf') ? [['shiver', 5] as [string, number]] : []), ...BOND_ACTS.slice(0, this.bond)];
      let r = this.random() * weights.reduce((a, b) => a + b[1], 0);
      for (const [n, w] of weights) if ((r -= w) < 0) { this.acts[n](); break; }
      this.nextAct = this.clock + (mood === 'asleep' ? 9 : mood === 'sleepy' ? 6 : 3) + this.random() * 3;
    }
  }

  frame(): ToduFrame {
    const out = { hlOpacity: 1 - ss(0, 0.45, this.cur.blink), props: [], purr: ss(0.15, 0.7, this.cur.purr) } as unknown as ToduFrame;
    for (const k of TODU_KEYS) {
      const { src, tpl, head, tail } = PATHS[k];
      const parts = new Array<string>(tpl.length);
      let j = 0;
      for (let i = 0; i < tpl.length; i++) {
        const t = tpl[i];
        if (t) { parts[i] = t; continue; }
        const [x, y] = warp(src[2 * j], src[2 * j + 1], head[j], tail[j], this.cur);
        j++;
        // 정수로 충분: 1칸이 화면에서 0.1px도 안 됨(toFixed보다 빠름)
        parts[i] = Math.round(x) + ' ' + Math.round(y);
      }
      out[k] = parts.join(' ');
    }
    // 소품: 눈 깜빡임·커짐은 빼고(가리개가 눈 따라 찌그러지지 않게) 같은 방식으로 휨
    const P = { ...this.cur, blink: 0, eyeBig: 0 };
    for (const name of this.props) for (const { part, src, tpl, head, tail } of PROP_PATHS[name]) {
      const sw = part.swing, ang = sw ? sw[2] * Math.sin(this.clock * sw[3]) : 0, cs = Math.cos(ang), sn = Math.sin(ang);
      const dy = part.pant ? part.pant * Math.abs(Math.sin(this.clock * 11)) : 0;
      const parts = new Array<string>(tpl.length);
      let j = 0;
      for (let i = 0; i < tpl.length; i++) {
        const t = tpl[i];
        if (t) { parts[i] = t; continue; }
        let x = src[2 * j], y = src[2 * j + 1] + dy;
        if (sw) { const ux = x - sw[0], uy = y - sw[1]; x = sw[0] + ux * cs - uy * sn; y = sw[1] + ux * sn + uy * cs; }
        const [wx, wy] = warp(x, y, head[j], tail[j], P);
        j++;
        parts[i] = Math.round(wx) + ' ' + Math.round(wy);
      }
      out.props.push({ d: parts.join(' '), fill: part.fill, layer: part.layer, line: part.line, stroke: part.stroke });
    }
    return out;
  }
}

// 토두가 일정·날씨를 보고 하는 말(규칙으로 만듦, AI 호출 없음).
// - 일정 전 알림: 시작 30분 전부터 시작할 때까지 한 번
// - 하루 요약: 아직 안 한 다음 일정과 그때 날씨를 한 줄로
// - 하루 리듬: 시간대로 자는지·아침인지
// - 끝난 일정 칭찬: 앱을 보는 동안 일정이 끝나면 한 번
// - 궂은 날 실외 일정: 3시간 안에 비·눈·천둥·나쁜 미세먼지 속 실외 일정이 있으면 실내로 바꾸거나 시간 옮기자고 한 번(괜찮은 시각이 있으면 그 시각으로)
// - 챙길 것: 일정 전 알림에 그때 날씨로 우산·마스크·외투·물
// - 내일 예고: 저녁에 내일 첫 일정과 그때 날씨

export type ToduPlanWeather = 'clear' | 'cloudy' | 'rain' | 'snow' | 'thunder' | 'wind' | 'unknown';
// kind: 실외·실내·이동(일정의 활동 종류)
// end: 오늘 끝나는 시각('HH:MM', 하루 일정만). 있으면 토두가 지금 시각으로 끝났는지 직접 봄
// dust: 그때 미세먼지 나쁨, temp: 그때 기온, moveTo: 같은 날 옮기면 괜찮은 시각('HH:MM')
// move: 옮기기 제안 그대로(date는 다음 날로 옮길 때만)
export type ToduPlan = {
  canMove: boolean; done: boolean; dust?: boolean; end?: string; id: string; kind?: 'outdoor' | 'indoor' | 'transit';
  move?: { date?: string; endTime?: string; time: string }; moveTo?: string; start: string; temp?: number; title: string; weather: ToduPlanWeather;
};
export type ToduDayPart = 'asleep' | 'morning' | 'day' | 'night';

export const REMIND_MINUTES = 30;

const minutesOf = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const nowMinutes = (now: Date) => now.getHours() * 60 + now.getMinutes();
// '08:00' → '8시', '14:30' → '오후 2시 30분'
export function spokenTime(hhmm: string) {
  const m = minutesOf(hhmm);
  if (m === null) return hhmm;
  const h = Math.floor(m / 60), mm = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h >= 12 ? '오후 ' : ''}${h12}시${mm ? ` ${mm}분` : ''}`;
}
// 끝 글자 받침: 0 없음(한글 아니어도), 8 ㄹ, 그 밖은 받침 있음
// 숫자로 끝나면 읽는 소리로 본다: 영 일 이 삼 사 오 육 칠 팔 구, 끝의 0은 십·백·천·만(test8 → 팔, 10 → 십)
const DIGIT_BATCHIM = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0];
const TENS_BATCHIM = [17, 1, 4, 4];
const batchim = (word: string) => {
  const digits = /(\d+)$/.exec(word)?.[1];
  if (digits) {
    const zeros = /0*$/.exec(digits)![0].length;
    if (zeros === digits.length) return 21;
    return zeros ? TENS_BATCHIM[Math.min(zeros, 4) - 1] : DIGIT_BATCHIM[Number(digits[digits.length - 1])];
  }
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 ? c % 28 : 0;
};
const josaYe = (word: string) => (batchim(word) ? '이에요' : '예요');
// '5시로', '5시 30분으로'
export const toTime = (hhmm: string) => { const s = spokenTime(hhmm); return s + (batchim(s) && batchim(s) !== 8 ? '으로' : '로'); };
export const short = (title: string) => (title.length > 10 ? `${title.slice(0, 10)}…` : title);

const WEATHER_TIP: Partial<Record<ToduPlanWeather, string>> = {
  rain: '비 와요. 우산 챙기자냥!',
  snow: '눈 와요. 미끄럼 조심하자냥!',
  thunder: '천둥 쳐요. 밖은 피하자냥!',
  wind: '바람 세요. 단단히 입자냥!',
};

const WEATHER_HEAD: Partial<Record<ToduPlanWeather, string>> = { rain: '비 와요.', snow: '눈 와요.', wind: '바람 세요.' };

// 나가기 전 챙길 것: 비·눈이면 우산, 미세먼지 나쁘면 마스크, 5도 이하면 따뜻한 외투, 30도 이상이면 물
// 실내 일정은 가는 길에 필요한 우산·마스크만(앱의 '실내 일정이라 날씨 걱정은 덜어도 괜찮아요'와 맞춤, 12-19 사용자 결정)
export function packList(p: ToduPlan) {
  const items: string[] = [];
  if (p.weather === 'rain' || p.weather === 'snow') items.push('우산');
  if (p.dust) items.push('마스크');
  if (p.kind !== 'indoor' && typeof p.temp === 'number' && p.temp <= 5) items.push('따뜻한 외투');
  if (p.kind !== 'indoor' && typeof p.temp === 'number' && p.temp >= 30) items.push('물');
  return items;
}
export const packLine = (items: readonly string[]) => `${items.map((w, i) => (i < items.length - 1 ? w + (batchim(w) ? '이랑' : '랑') : w)).join(' ')} 챙기자냥!`;
// 그때 날씨 한마디 + 챙길 것. 천둥은 챙길 것보다 밖을 피하라는 말이 먼저.
function weatherTip(p: ToduPlan) {
  const items = packList(p);
  if (p.weather === 'thunder' || !items.length) return WEATHER_TIP[p.weather] ?? null;
  const pack = packLine(items);
  const head = WEATHER_HEAD[p.weather] ?? (p.dust ? '미세먼지 나빠요.' : '');
  return head ? `${head} ${pack}` : pack;
}

// 시작 0~30분 전이고 아직 안 한 일정. 이미 알린 건 빼고 가장 이른 것.
export function dueReminder(plans: readonly ToduPlan[], now: Date, reminded: ReadonlySet<string>) {
  const t = nowMinutes(now);
  const due = plans
    .filter((p) => !p.done && !reminded.has(p.id))
    .map((p) => ({ p, left: (minutesOf(p.start) ?? -1e9) - t }))
    .filter(({ left }) => left >= 0 && left <= REMIND_MINUTES)
    .sort((a, b) => a.left - b.left)[0];
  if (!due) return null;
  const when = due.left <= 1 ? '지금' : `${due.left}분 뒤`;
  const tip = weatherTip(due.p) ?? '잘 다녀오라냥!';
  return { id: due.p.id, line: `${when} ${short(due.p.title)}${josaYe(short(due.p.title))}. ${tip}` };
}

// 끝나는 시각이 지난 일정은 끝난 것으로(홈 화면이 다시 그려지지 않아도 토두가 알게)
export function withClock(plans: readonly ToduPlan[], now: Date) {
  const t = nowMinutes(now);
  return plans.map((p) => (!p.done && p.end && (minutesOf(p.end) ?? 1e9) <= t ? { ...p, done: true } : p));
}

// 앱을 보는 동안 막 끝난 일정(처음 본 때 이미 끝난 건 빼고). seen: 일정마다 마지막으로 본 완료 여부(부르는 쪽이 들고 있음, 여기서 고침)
export function justFinished(plans: readonly ToduPlan[], seen: Map<string, boolean>) {
  let finished: ToduPlan | null = null;
  for (const p of plans) {
    if (seen.get(p.id) === false && p.done) finished ??= p;
    seen.set(p.id, p.done);
  }
  return finished;
}

const PRAISE = ['끝! 수고했어요', '해냈어요! 멋져요', '끝났어요. 잠깐 쉬어요'];
export const praiseLine = (plan: ToduPlan, random: () => number = Math.random) =>
  `${short(plan.title)} ${PRAISE[Math.floor(random() * PRAISE.length)]}`;

const BAD_OUTSIDE: Partial<Record<ToduPlanWeather, string>> = { rain: '비 와요', snow: '눈 와요', thunder: '천둥 쳐요' };
export const WARN_MINUTES = 180;

// 3시간 안의 실외 일정인데 비·눈·천둥이면(아니면 미세먼지가 나쁘면) 한 번: 괜찮은 시각이 있으면 그리로, 아니면 실내로 바꾸거나 시간 옮기자고
const badOutside = (p: ToduPlan) => BAD_OUTSIDE[p.weather] ?? (p.dust ? '미세먼지 나빠요' : undefined);
export function outdoorWarning(plans: readonly ToduPlan[], now: Date, warned: ReadonlySet<string>) {
  const t = nowMinutes(now);
  const hit = plans
    .filter((p) => !p.done && p.kind === 'outdoor' && badOutside(p) && !warned.has(p.id))
    .map((p) => ({ p, left: (minutesOf(p.start) ?? -1e9) - t }))
    .filter(({ left }) => left > REMIND_MINUTES && left <= WARN_MINUTES)
    .sort((a, b) => a.left - b.left)[0];
  if (!hit) return null;
  const { p } = hit;
  const ask = p.moveTo ? `${toTime(p.moveTo)} 옮겨 볼래요?`
    : !BAD_OUTSIDE[p.weather] ? '마스크 챙기거나 실내에서 해 볼래요?'
      : p.canMove ? '실내에서 하거나 시간 옮겨 볼래요?' : '실내에서 해 볼래요?';
  return { id: p.id, line: `${spokenTime(p.start)} ${short(p.title)} 때 ${badOutside(p)}. ${ask}` };
}

// 아직 안 끝난 다음 일정 한 줄. 날씨가 궂으면 그걸, 옮길 시간이 있으면 옮기자고.
export function planBrief(plans: readonly ToduPlan[], now: Date) {
  const t = nowMinutes(now);
  const next = plans
    .filter((p) => !p.done && (minutesOf(p.start) ?? -1) >= t)
    .sort((a, b) => (minutesOf(a.start) ?? 0) - (minutesOf(b.start) ?? 0))[0];
  if (!next) return null;
  const head = `${spokenTime(next.start)} ${short(next.title)}`;
  const tip = weatherTip(next);
  if (!tip) return `${head}, 날씨 괜찮아요!`;
  if (!next.canMove || !tip.includes('.')) return `${head} 때 ${tip}`;
  return `${head} 때 ${tip.split('.')[0]}. ${next.moveTo ? toTime(next.moveTo) : '시간'} 옮겨 볼래요?`;
}

// 내일 첫 일정 한 줄(저녁 예고)
export function tomorrowBrief(plans: readonly ToduPlan[]) {
  const first = [...plans].sort((a, b) => (minutesOf(a.start) ?? 0) - (minutesOf(b.start) ?? 0))[0];
  if (!first) return null;
  const head = `내일 ${spokenTime(first.start)} ${short(first.title)}`;
  const tip = weatherTip(first);
  return tip ? `${head} 때 ${tip}` : `${head}, 날씨 괜찮아요!`;
}

// 1~6시 잠, 6~10시 아침, 22~1시 밤, 나머지 낮
export function dayPart(hour: number): ToduDayPart {
  if (hour >= 1 && hour < 6) return 'asleep';
  if (hour >= 6 && hour < 10) return 'morning';
  if (hour >= 22 || hour < 1) return 'night';
  return 'day';
}

// 고양이 말투: 문장 끝 해요체를 반말 + '냥'으로(러닝이에요 → 러닝이다냥, 끝났어요 → 끝났다냥, 먹었어요? → 먹었냥?, 비 와요 → 비 온다냥).
// 글자 뒤 문장부호(. ! ? ~ …)는 그대로 두고, 문장 끝이 아닌 '요'(담요 등)는 건드리지 않음. 규칙에 안 맞으면 '~요' → '~냥'(배고파요 → 배고파냥).
const PLAIN_STEMS = new Set(['있', '없', '좋', '싫', '괜찮', '맑', '많', '같']);
const hasSsBatchim = (c: string) => { const k = c.charCodeAt(0) - 0xac00; return k >= 0 && k < 11172 && k % 28 === 20; };
function catEnd(word: string, ask: boolean) {
  if (word === '안녕하세') return '안녕하냥';
  if (word.endsWith('이에')) return word.slice(0, -2) + (ask ? '이냥' : '이다냥');
  if (word.endsWith('예') || word.endsWith('에')) return word.slice(0, -1) + (ask ? '냥' : '다냥');
  if (word.endsWith('돼')) return word.slice(0, -1) + (ask ? '되냥' : '된다냥');
  if (word.endsWith('어때')) return word.slice(0, -2) + '어떠냥';
  if (word === '줘') return '달라냥';
  // 받침 ㅆ(했·었·났 등) 뒤나 '있·없·좋…' 같은 말 뒤의 '어요·아요'는 '~다냥', 물으면 '~냥?'
  const last = word.slice(-1), stem = word.slice(0, -1);
  if ((last === '어' || last === '아') && stem && (hasSsBatchim(stem.slice(-1)) || [...PLAIN_STEMS].some((p) => stem.endsWith(p)))) {
    return stem + (ask ? '냥' : '다냥');
  }
  return word + '냥';
}
// 앞 문장은 그냥 반말: '등산이에요'→'등산이야', '비 와요'→'비 와'
function plainEnd(word: string) {
  if (word === '안녕하세') return '안녕';
  if (word.endsWith('이에')) return word.slice(0, -2) + '이야';
  if (word.endsWith('예') || word.endsWith('에')) return word.slice(0, -1) + '야';
  return word;
}
// 문장 끝 = 문장부호가 붙었거나 글 끝(담요 덮고 처럼 띄어쓰기만 있으면 문장 끝이 아님)
const SENTENCE_END = /([가-힣]+)요(?=([.!?~…]+|$))/g;
// '냥'은 말풍선 마지막 문장에만(뒤에 이미 '…자냥' 같은 문장이 있으면 앞은 다 그냥 반말). 저는·제 → 나는·내
export function nyang(text: string) {
  const s = text.replace(/(^|[^가-힣])저(는|도) /g, '$1나$2 ').replace(/(^|[^가-힣])제 /g, '$1내 ');
  const ends = [...s.matchAll(SENTENCE_END)];
  const last = ends[ends.length - 1];
  const catAt = last && !s.slice(last.index + last[0].length).includes('냥') ? last.index : -1;
  return s.replace(SENTENCE_END, (_m, word: string, marks: string | undefined, at: number) => {
    if (at !== catAt) return plainEnd(word);
    const before = s.slice(0, at);
    if (word === '와' && /(비가?|눈이?) $/.test(before)) return '온다냥';
    if (word === '쳐' && /(천둥이?|번개가?) $/.test(before)) return '친다냥';
    if (word.endsWith('다')) return word + '냥';
    return catEnd(word, !!marks?.includes('?'));
  });
}

// 먼저 말 걸기 예절: 스스로 하는 혼잣말은 말풍선끼리 45초 넘게 띄우고 하루 8번까지.
// 일정 알림·날씨 경고·칭찬·인사·예고는 횟수 제한 없이(다른 말풍선이 떠 있지 않을 때). 누르면 하는 대답은 언제나 바로.
export const CHAT_GAP_MS = 45000;
export const CHAT_PER_DAY = 8;
export const BRIEFS_PER_DAY = 2; // 혼잣말 중 다음 일정 요약은 하루 2번까지(같은 말 되풀이 줄이기)
export const mayChat = (chats: number, lastBubbleAt: number, now: number) => now - lastBubbleAt >= CHAT_GAP_MS && chats < CHAT_PER_DAY;

// 오늘 이미 한 알림·경고와 일정마다 본 완료 여부: 앱을 껐다 켜도 같은 말을 또 하지 않게 저장. 날이 바뀌면 비움.
export type ToduMemory = { briefs: number; chats: number; previewed: boolean; reminded: Set<string>; seen: Map<string, boolean>; warned: Set<string> };
export function parseToduMemory(raw: string | null | undefined, today: string): ToduMemory {
  const empty: ToduMemory = { briefs: 0, chats: 0, previewed: false, reminded: new Set(), seen: new Map(), warned: new Set() };
  try {
    const v = JSON.parse(raw ?? '');
    if (v?.day !== today) return empty;
    const ids = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);
    const seen = v.seen && typeof v.seen === 'object' ? Object.entries(v.seen).filter((e): e is [string, boolean] => typeof e[1] === 'boolean') : [];
    const count = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 0);
    return { briefs: count(v.briefs), chats: count(v.chats), previewed: v.previewed === true, reminded: new Set(ids(v.reminded)), seen: new Map(seen), warned: new Set(ids(v.warned)) };
  } catch {
    return empty;
  }
}
export const toduMemoryJson = (m: ToduMemory, today: string) =>
  JSON.stringify({ briefs: m.briefs, chats: m.chats, day: today, previewed: m.previewed, reminded: [...m.reminded], seen: Object.fromEntries(m.seen), warned: [...m.warned] });

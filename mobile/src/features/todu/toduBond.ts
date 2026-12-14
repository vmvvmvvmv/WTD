// 토두와 친한 정도(화면엔 안 보임, 행동만 열림). 날짜는 'YYYY-MM-DD'(기기 시간대).
// 점수: 그날 처음 앱 열기 +3, 쓰다듬기·눌러 주기 +1(하루 5번까지), 일정 끝내기 +2, 간식 주기 +2(하루 한 번)
export type ToduBond = { fedDay: string; lastDay: string; points: number; touchDay: string; touches: number };
export const BOND_START: ToduBond = { fedDay: '', lastDay: '', points: 0, touchDay: '', touches: 0 };
export const FRIEND_AT = 10; // 친구: 눈인사를 스스로 가끔
export const BESTIE_AT = 40; // 단짝: 꾹꾹이
const TOUCH_MAX = 5;

export type ToduBondLevel = 0 | 1 | 2;
export const bondLevel = (b: ToduBond): ToduBondLevel => (b.points >= BESTIE_AT ? 2 : b.points >= FRIEND_AT ? 1 : 0);

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// 오늘 처음 열었으면 점수를 주고, 며칠 만인지(처음이면 0) 알려 줌. 이미 연 날이면 first=false.
export function visitBond(b: ToduBond, today: string): { bond: ToduBond; first: boolean; gap: number } {
  if (b.lastDay === today) return { bond: b, first: false, gap: 0 };
  return { bond: { ...b, lastDay: today, points: b.points + 3 }, first: true, gap: b.lastDay ? daysBetween(b.lastDay, today) : 0 };
}

export function touchBond(b: ToduBond, today: string): ToduBond {
  const touches = b.touchDay === today ? b.touches : 0;
  if (touches >= TOUCH_MAX) return b;
  return { ...b, points: b.points + 1, touchDay: today, touches: touches + 1 };
}

export const finishBond = (b: ToduBond): ToduBond => ({ ...b, points: b.points + 2 });

// 간식은 하루 한 번만(이미 준 날이면 그대로)
export const canFeed = (b: ToduBond, today: string) => b.fedDay !== today;
export const feedBond = (b: ToduBond, today: string): ToduBond => (canFeed(b, today) ? { ...b, fedDay: today, points: b.points + 2 } : b);

export function parseBond(raw: string | null): ToduBond {
  try {
    const p = raw ? JSON.parse(raw) : {};
    return {
      fedDay: typeof p.fedDay === 'string' ? p.fedDay : '',
      lastDay: typeof p.lastDay === 'string' ? p.lastDay : '',
      points: Number.isFinite(p.points) && p.points > 0 ? p.points : 0,
      touchDay: typeof p.touchDay === 'string' ? p.touchDay : '',
      touches: Number.isFinite(p.touches) ? p.touches : 0,
    };
  } catch {
    return BOND_START;
  }
}

// 하루 첫 인사: 처음 만난 날, 오래간만(3일 넘게), 아니면 시간대 인사
const HELLO: Record<'morning' | 'noon' | 'evening' | 'night', readonly string[]> = {
  morning: ['좋은 아침이에요!', '잘 잤어요? 저는 푹 잤어요', '아침이에요. 기지개 쭉!'],
  noon: ['점심은 먹었어요?', '안녕하세요! 오늘 처음 보네요', '낮잠 자다 깼어요. 안녕하세요!'],
  evening: ['오늘 하루 어땠어요?', '저녁이에요. 수고 많았어요', '왔어요? 기다리고 있었어요'],
  night: ['밤이에요. 오늘도 수고했어요', '늦게까지 깨어 있네요', '쉿, 조용히 놀자냥'],
};
export function greetLine(hour: number, gap: number, isFirstEver: boolean, random = Math.random) {
  if (isFirstEver) return '안녕하세요! 저는 토두예요. 잘 부탁해요';
  if (gap > 3) return `${gap}일 만이에요! 보고 싶었어요`;
  const part = hour < 5 ? 'night' : hour < 11 ? 'morning' : hour < 17 ? 'noon' : hour < 22 ? 'evening' : 'night';
  const lines = HELLO[part];
  return lines[Math.floor(random() * lines.length)];
}

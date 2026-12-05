// "오늘 옷차림 어땠어요?" 답을 모아 개인 보정 온도(-3~+3)를 만든다. 서버 comfort_offset과 같은 뜻:
// 음수면 추웠다는 뜻이라 더 따뜻하게 추천한다.
export type OutfitFeedbackValue = 'cold' | 'ok' | 'hot';
export type OutfitFeedbackEntry = { date: string; value: OutfitFeedbackValue };

export const MAX_COMFORT_OFFSET = 3;
const RECENT_COUNT = 5;
const SCORE: Record<OutfitFeedbackValue, number> = { cold: -1, ok: 0, hot: 1 };

export function parseOutfitFeedback(raw: unknown): OutfitFeedbackEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is OutfitFeedbackEntry =>
    !!item && typeof item.date === 'string' && (item.value === 'cold' || item.value === 'ok' || item.value === 'hot'));
}

// 같은 날 다시 답하면 그날 답을 바꾼다. 날짜순으로 최근 것만 남긴다.
export function addOutfitFeedback(entries: OutfitFeedbackEntry[], entry: OutfitFeedbackEntry) {
  return [...entries.filter((item) => item.date !== entry.date), entry]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-RECENT_COUNT);
}

export function comfortOffsetFromFeedback(entries: OutfitFeedbackEntry[]) {
  const sum = entries.slice(-RECENT_COUNT).reduce((total, item) => total + SCORE[item.value], 0);
  return Math.max(-MAX_COMFORT_OFFSET, Math.min(MAX_COMFORT_OFFSET, sum));
}

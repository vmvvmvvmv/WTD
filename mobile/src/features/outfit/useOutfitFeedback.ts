import { useEffect, useSyncExternalStore } from 'react';

import { loadOutfitFeedback, saveOutfitFeedback } from '../../storage/appStorage';
import { toIsoDate } from '../../utils/date';
import { addOutfitFeedback, comfortOffsetFromFeedback, parseOutfitFeedback, type OutfitFeedbackEntry, type OutfitFeedbackValue } from './outfitFeedback';

// 홈 카드와 달력 카드가 같은 피드백을 나눠 쓰도록 모듈 하나에 둔다.
let entries: OutfitFeedbackEntry[] = [];
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: OutfitFeedbackEntry[]) {
  entries = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function recordOutfitFeedback(value: OutfitFeedbackValue) {
  const next = addOutfitFeedback(entries, { date: toIsoDate(new Date()), value });
  publish(next);
  void saveOutfitFeedback(next);
}

export function useOutfitFeedback() {
  const current = useSyncExternalStore(subscribe, () => entries);
  useEffect(() => {
    loadPromise ??= loadOutfitFeedback().then((stored) => {
      if (!entries.length) publish(parseOutfitFeedback(stored));
    });
  }, []);
  const today = toIsoDate(new Date());
  return {
    comfortOffset: comfortOffsetFromFeedback(current),
    todayValue: current.find((item) => item.date === today)?.value,
  };
}

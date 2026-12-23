// 토두 기분·한마디(홈 배너가 날씨로 정함)와 오늘 일정(홈 일정 가이드가 넘김)을 담아 두면,
// 탭 바 위를 돌아다니는 토두가 어느 탭에서든 꺼내 쓴다.
import { useSyncExternalStore } from 'react';

import type { ToduPlan } from './toduBrief';
import type { ToduFacts, ToduMood } from './toduLine';
import type { ToduPropName } from './toduProps';

// props: 날씨 소품(배너가 지금 날씨·기온·미세먼지로 고름)
// lines: 혼잣말로 돌아가며 하는 날씨 한마디. facts: 대화에서 쓰는 날씨 사실
type ToduSay = { accent: string; facts: ToduFacts; line: string; lines: readonly string[]; mood: ToduMood; props: readonly ToduPropName[] };
export type ToduPrefs = { quiet: boolean; show: boolean };
// tomorrow: 내일 일정(저녁 예고용)
// outfit: 오늘 옷차림 한 줄, outing: 나가기 좋은 때 한 줄(홈이 정함, 대화에서 씀)
type ToduHome = { outfit?: string; outing?: string };
type Store = { home: ToduHome; plans: readonly ToduPlan[]; prefs: ToduPrefs; say: ToduSay | null; tomorrow: readonly ToduPlan[] };
let current: Store = { home: {}, plans: [], prefs: { quiet: false, show: true }, say: null, tomorrow: [] };
const listeners = new Set<() => void>();
const emit = (next: Store) => { current = next; listeners.forEach((listener) => listener()); };

export function setToduSay(next: ToduSay) {
  const say = current.say;
  if (say && say.accent === next.accent && say.line === next.line && say.mood === next.mood && say.props.join() === next.props.join() && say.lines.join('|') === next.lines.join('|')) return;
  emit({ ...current, say: next });
}

export function setToduHome(next: ToduHome) {
  const home = { ...current.home, ...next };
  if (home.outfit === current.home.outfit && home.outing === current.home.outing) return;
  emit({ ...current, home });
}

export function setToduPlans(plans: readonly ToduPlan[], tomorrow: readonly ToduPlan[]) {
  if (JSON.stringify([plans, tomorrow]) === JSON.stringify([current.plans, current.tomorrow])) return;
  emit({ ...current, plans, tomorrow });
}

// 설정 화면이 바꾸고(저장은 부르는 쪽), 탭 바·토두가 바로 따름
export function setToduPrefs(prefs: ToduPrefs) {
  if (prefs.quiet === current.prefs.quiet && prefs.show === current.prefs.show) return;
  emit({ ...current, prefs });
}

export function useToduStore() {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => current,
  );
}

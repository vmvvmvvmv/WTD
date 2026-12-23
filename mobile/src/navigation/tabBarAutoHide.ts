// 아래 탭 바 자동 숨김: 내용을 아래로 스크롤하면 내려가고, 위로 올리거나 스크롤을 멈추면 다시 올라온다.
// 세로 스크롤 화면은 onScroll={tabBarOnScroll}(scrollEventThrottle 16)만 달면 된다.
import { useSyncExternalStore } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

// 탭 바 위쪽 모서리 둥글기. 모서리 뒤로 화면이 비치게, 화면이 이만큼 탭 바 아래로 들어감(화면 맨 아래에 붙는 것은 이만큼 띄움).
export const TAB_BAR_CORNER = 24;

const MOVE = 8; // 이만큼 넘게 움직여야 방향으로 봄(손 떨림 무시)
const TOP = 12; // 맨 위 근처에선 언제나 보임
const IDLE_MS = 700; // 스크롤이 이만큼 멈추면 다시 보임
const COOLDOWN_MS = 450; // 숨기거나 보인 직후엔 무시: 탭 바 높이만큼 화면이 늘며 생기는 스크롤 값 변화로 깜빡이지 않게

// 스크롤 값 하나로 다음 상태를 정함(테스트용으로 따로 둠)
export function nextHidden(hidden: boolean, y: number, lastY: number) {
  if (y <= TOP) return false;
  if (y - lastY > MOVE) return true;
  if (lastY - y > MOVE) return false;
  return hidden;
}

let hidden = false;
// 바뀔 때마다 새 값: 탭 바가 '이번' 숨기 움직임을 다 마쳤는지 가리는 데 씀
let snapshot = { hidden, seq: 0 };
let lastY = 0;
let changedAt = 0;
let idle: ReturnType<typeof setTimeout> | undefined;
let scrolledAt = 0;
const scrollListeners = new Set<() => void>();

// 토두 뒤(화면 맨 아래 약 64dp)에 글이 깔려 있는지: 맨 아래 빈 여백까지 내려가지 않았으면 그렇다고 봄.
// 화면들은 맨 아래를 토두 키보다 30dp 넘게 비워 둠(AppContent 30+64, 일정 목록 110, 타임라인 86).
export const contentBehind = (offsetY: number, viewHeight: number, contentHeight: number) => contentHeight - (offsetY + viewHeight) > 30;
let behind = false;
const behindListeners = new Set<() => void>();
// 스크롤 안 해도(처음 열 때·글이 늘 때) 알 수 있게 화면 크기·글 길이도 받음
// shortcut: 지금 보이는 스크롤 화면 하나만 기억함, 스크롤 화면 둘이 동시에 보이게 되면 화면별로 나눌 것
const view = { contentH: 0, viewH: 0, y: 0 };
const updateBehind = () => { if (view.viewH > 0 && view.contentH > 0) setContentBehind(contentBehind(view.y, view.viewH, view.contentH)); };
export const tabBarOnLayout = (event: LayoutChangeEvent) => { view.viewH = event.nativeEvent.layout.height; updateBehind(); };
export const tabBarOnContentSize = (_w: number, h: number) => { view.contentH = h; updateBehind(); };
export function setContentBehind(next: boolean) {
  if (!next) Object.assign(view, { contentH: 0, viewH: 0, y: 0 }); // 탭을 바꾸면 새 화면 크기를 다시 받음
  if (next === behind) return;
  behind = next;
  behindListeners.forEach((listener) => listener());
}
export const contentBehindNow = () => behind;
export function useContentBehind() {
  return useSyncExternalStore(
    (listener) => { behindListeners.add(listener); return () => { behindListeners.delete(listener); }; },
    () => behind,
  );
}

// 방금(1.2초 안) 스크롤했는지: 토두가 읽는 중엔 말 걸지 않게
export const scrolledRecently = (now = Date.now()) => now - scrolledAt < 1200;
// 스크롤이 시작될 때마다 알림(떠 있는 말풍선 치우기)
export function onTabScroll(listener: () => void) {
  scrollListeners.add(listener);
  return () => { scrollListeners.delete(listener); };
}
const listeners = new Set<() => void>();

export function setTabBarHidden(next: boolean) {
  if (next === hidden) return;
  hidden = next;
  snapshot = { hidden, seq: snapshot.seq + 1 };
  changedAt = Date.now();
  listeners.forEach((listener) => listener());
}

// 스크롤 방향을 토두에게(0.7초에 한 번까지): 눈이 화면 따라 위아래로
const directionListeners = new Set<(dy: number) => void>();
export function onTabScrollDirection(listener: (dy: number) => void) {
  directionListeners.add(listener);
  return () => { directionListeners.delete(listener); };
}
let toduY = 0;
let toduAt = 0;
export function tabBarOnScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
  const y = event.nativeEvent.contentOffset.y;
  if (Date.now() - toduAt > 2000) { toduY = y; toduAt = Date.now(); } else if (Date.now() - toduAt > 700 && Math.abs(y - toduY) > 40) { { const dy = y - toduY; directionListeners.forEach((listener) => listener(dy)); } toduY = y; toduAt = Date.now(); }
  Object.assign(view, { contentH: event.nativeEvent.contentSize.height, viewH: event.nativeEvent.layoutMeasurement.height, y });
  updateBehind();
  if (Date.now() - scrolledAt > 300) scrollListeners.forEach((listener) => listener());
  scrolledAt = Date.now();
  clearTimeout(idle);
  idle = setTimeout(() => setTabBarHidden(false), IDLE_MS);
  if (Date.now() - changedAt < COOLDOWN_MS) { lastY = y; return; }
  const next = nextHidden(hidden, y, lastY);
  // 방향을 못 정한 작은 움직임은 쌓아서 봄
  if (next !== hidden || Math.abs(y - lastY) > MOVE) lastY = y;
  setTabBarHidden(next);
}

export function useTabBarHidden() {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => snapshot,
  );
}

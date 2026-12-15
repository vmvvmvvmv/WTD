// 앱 곳곳에서 토두에게 알리는 일(손가락·일정 추가·새로고침). ToduRoamer가 듣고 몸짓으로 반응한다.
export type ToduEvent = { kind: 'touch'; x: number; y: number } | { kind: 'eventAdded' } | { kind: 'refresh' };

const listeners = new Set<(event: ToduEvent) => void>();
export const emitTodu = (event: ToduEvent) => listeners.forEach((listener) => listener(event));
export function onTodu(listener: (event: ToduEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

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

const { eventPrecipitationText } = await import('./calendarUtils.ts');

test('일정 시간과 비 시각이 겹치는지', () => {
  const rain = { kind: 'rain', time: '9~22시', hours: [9, 21] };
  // 처음~끝 범위 안이어도 실제 비 시각이 아니면 겹치지 않는다.
  assert.equal(eventPrecipitationText(rain, 18 * 60, 19 * 60), '일정 시간엔 비 없어요 · 9~22시에 비');
  assert.equal(eventPrecipitationText(rain, 21 * 60 + 30, 23 * 60), '일정 시간에 비 예보 · 21~22시');
  assert.equal(eventPrecipitationText({ kind: 'snow', time: '오후' }, 0, 60), '');
  assert.equal(eventPrecipitationText(undefined, 0, 60), '');
});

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

const { pickNextEvent, shortRegionLabel, widgetBackground, widgetRiskIcon, widgetRiskLine, widgetSuggestionLine, widgetWeatherIcon } = await import('./widgetSummary.ts');

const ev = (id, time, endTime, extra = {}) => ({ activityType: 'outdoor', date: '2026-12-06', endTime, id, time, title: id, ...extra });

test('next event skips ones already over and keeps multi-day events', () => {
  const now = new Date(2026, 11, 6, 13, 30);
  assert.equal(pickNextEvent([ev('b', '15:00', '16:00'), ev('a', '09:00', '10:00')], '2026-12-06', now)?.id, 'b');
  assert.equal(pickNextEvent([ev('a', '09:00', '10:00')], '2026-12-06', now), undefined);
  assert.equal(pickNextEvent([ev('trip', '09:00', '10:00', { endDate: '2026-12-07' })], '2026-12-06', now)?.id, 'trip');
});

test('risk and suggestion lines are short', () => {
  assert.equal(widgetRiskLine({ badge: '부적합', rainProbability: 60 }), '부적합 · 비 60%');
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 120 }), '조정 · 먼지 나쁨');
  assert.equal(widgetRiskLine({ badge: '좋음', rainProbability: 10 }), '좋음');
  assert.equal(widgetSuggestionLine({ rainFreeSuggestion: { offsetHours: -2, time: '15:00' } }), '15:00로 옮기면 피할 수 있어요');
  assert.equal(widgetSuggestionLine({ rainFreeSuggestion: { date: '2026-12-07', offsetHours: 24, time: '17:00' } }), '하루 미루면 피할 수 있어요');
  assert.equal(widgetSuggestionLine({}), '');
});

test('background follows weather and night, region keeps only the last word', () => {
  assert.equal(widgetBackground('clear', 13), 'clear');
  assert.equal(widgetBackground('clear', 22), 'night');
  assert.equal(widgetBackground('rain', 22), 'rain');
  assert.equal(widgetBackground('thunder', 9), 'rain');
  assert.equal(widgetBackground('wind', 9), 'cloudy');
  assert.equal(shortRegionLabel('부산 대신동'), '대신동');
});

test('icons follow weather, night, and the risk reason', () => {
  assert.equal(widgetWeatherIcon('clear', 'night'), 'night');
  assert.equal(widgetWeatherIcon('rain', 'rain'), 'rain');
  assert.equal(widgetWeatherIcon('wind', 'cloudy'), 'cloudy');
  assert.equal(widgetRiskIcon({ level: 'bad', rainProbability: 60 }), 'umbrella');
  assert.equal(widgetRiskIcon({ level: 'good', rainProbability: 10 }), 'ok');
  assert.equal(widgetRiskIcon({ level: 'adjust', pm10: 120 }), 'alert');
});

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// 앱 코드는 확장자 없이 import하므로, 테스트에서만 상대 경로를 .ts로 이어 줍니다.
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

const { buildHomeMetricSlides, humidityStatus, rainStatus, temperatureStatus, todayRangeText, windStatus } = await import('./homeMetricPresenter.ts');

test('날씨 값은 좋음·나쁨 대신 체감 낱말로 보여 준다', () => {
  assert.equal(temperatureStatus(16).status, '선선함');
  assert.equal(temperatureStatus(-3).status, '매우 추움');
  assert.equal(temperatureStatus(33).status, '매우 더움');
  assert.equal(rainStatus(0).status, '비 없음');
  assert.equal(rainStatus(7).status, '많은 비');
  assert.equal(windStatus(2).status, '잔잔함');
  assert.equal(humidityStatus(85).status, '습함');
  assert.equal(humidityStatus(50).status, '쾌적');
  assert.equal(temperatureStatus(undefined).status, '확인 중');
});

test('오늘 최저·최고를 보여 주고, 미세먼지는 가장 높은 시각을 붙인다', () => {
  assert.equal(todayRangeText([{ value: 14.2 }, { value: 19.6 }, { value: 16 }], '°'), '오늘 최저 14° · 최고 20°');
  assert.equal(todayRangeText([{ value: 3 }], '°'), undefined);
  const slides = buildHomeMetricSlides({
    gaugeSize: 120,
    pastItems: [],
    todayDateLabel: '2026-12-06',
    todayDustItems: [
      { date: '2026-12-06', hour: '09:00', pm10Value: 12, pm25Value: 5 },
      { date: '2026-12-06', hour: '15:00', pm10Value: '41', pm25Value: 18 },
      { date: '2026-12-06', hour: '15:00', pm10Value: 99, phase: 'forecast' },
      { date: '2026-12-07', hour: '10:00', pm10Value: 150 },
    ],
    todayTemperatures: [14, 20],
  });
  assert.equal(slides.find((slide) => slide.label === '기온').todayRange, '오늘 최저 14° · 최고 20°');
  assert.equal(slides.find((slide) => slide.label === 'PM10').todayRange, '오늘 최저 12 · 최고 41 (15시)');
  assert.equal(slides.find((slide) => slide.label === '습도').todayRange, undefined);
});

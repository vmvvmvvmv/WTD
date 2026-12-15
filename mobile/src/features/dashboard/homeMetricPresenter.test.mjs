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

const { temperatureRangeText, buildHomeMetricSlides, humidityStatus, rainOutlookText, rainStatus, temperatureStatus, todayRangeText, windStatus } = await import('./homeMetricPresenter.ts');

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

test('rainOutlookText says when rain or snow starts or stops within the next 24 hours', () => {
  const now = new Date(2026, 11, 11, 13, 20);
  const pad = (value) => String(value).padStart(2, '0');
  // 오늘 14시부터 내일 13시까지 24칸. rainyAt(시)가 참이면 비·눈 칸입니다.
  const hours = (rainyAt = () => false, label = '비') => Array.from({ length: 24 }, (_, index) => {
    const at = new Date(2026, 11, 11, 14 + index);
    const isRainy = rainyAt(at.getHours());
    return { date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`, hour: `${pad(at.getHours())}:00`, isRainy, label: isRainy ? label : '흐림' };
  });
  assert.equal(rainOutlookText(hours(), now), '내일 오후 1시까지 비·눈 소식이 없어요');
  assert.equal(rainOutlookText(hours((hour) => hour >= 15 && hour < 18), now), '오후 3시쯤부터 비가 와요');
  assert.equal(rainOutlookText(hours((hour) => hour >= 22 || hour < 3, '눈'), now), '밤 10시쯤부터 눈이 와요');
  // 0시는 오늘 '밤 12시'로 말합니다.
  assert.equal(rainOutlookText(hours((hour) => hour < 6), now), '밤 12시쯤부터 비가 와요');
  assert.equal(rainOutlookText(hours((hour) => hour >= 14 && hour < 20), now, { label: '비', rainMm: 1.2 }), '비는 저녁 8시쯤 그쳐요');
  assert.equal(rainOutlookText(hours((hour) => hour !== 7, '진눈깨비'), now, { label: '진눈깨비', rainMm: 0.5 }), '비·눈은 내일 아침 7시쯤 그쳐요');
  // 강수량이 아직 0이어도 지금 날씨가 비면 오는 중으로 봅니다.
  assert.equal(rainOutlookText(hours(() => true), now, { label: '비', rainMm: 0 }), '내일 오후 1시까지 비가 계속 와요');
  assert.equal(rainOutlookText(hours().slice(0, 2), now), undefined);
});

test('buildHomeMetricSlides uses the rain outlook line for the rain slide', () => {
  const slides = buildHomeMetricSlides({ gaugeSize: 120, pastItems: [], rainOutlook: '오후 3시쯤부터 비가 와요', todayDateLabel: '2026-12-11', todayDustItems: [], weather: { label: '흐림', rainMm: 0 } });
  assert.equal(slides.find((slide) => slide.label === '강수량').comparison, '오후 3시쯤부터 비가 와요');
});

test('WHO 기준이면 홈 게이지 등급과 꽉 차는 값이 WHO 표를 따른다', () => {
  const pm10Slide = (whoDust) => buildHomeMetricSlides({ currentPm10: 60, currentPm25: 30, gaugeSize: 120, pastItems: [], todayDateLabel: '2026-12-06', whoDust })
    .find((slide) => slide.label === 'PM10');
  assert.equal(pm10Slide(false).status, '보통');
  assert.equal(pm10Slide(true).status, '나쁨');
  assert.equal(pm10Slide(false).progress, 60 / 150);
  assert.equal(pm10Slide(true).progress, 60 / 100);
});

test('반 넘게 지난 지금 시각의 비는 앞으로의 비로 치지 않음(배너·가이드·옷차림 같은 기준)', async () => {
  const { firstOpenHour } = await import('./bestOutingWindow.ts');
  assert.equal(firstOpenHour(new Date(2026, 11, 15, 3, 59)), 4);
  assert.equal(firstOpenHour(new Date(2026, 11, 15, 3, 10)), 3);
  const items = Array.from({ length: 6 }, (_, i) => ({ date: '2026-12-15', hour: `0${3 + i}:00`, isRainy: i === 0 || i === 3, label: '비' }));
  assert.equal(rainOutlookText(items, new Date(2026, 11, 15, 3, 59)), '아침 6시쯤부터 비가 와요');
  assert.equal(rainOutlookText(items, new Date(2026, 11, 15, 3, 10)), '새벽 3시쯤부터 비가 와요');
});

test('기온 칸 아래 줄: 내일 예보가 있으면 오늘과 나란히', () => {
  assert.equal(temperatureRangeText([6.2, 9.6, 8], [4.6, 11]), '오늘 6~10° · 내일 5~11°');
  assert.equal(temperatureRangeText([7], [4.6, 11]), '내일 5~11°');
  assert.equal(temperatureRangeText([14, 20], []), '오늘 최저 14° · 최고 20°');
});

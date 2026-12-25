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

const { evaluateCalendarEventRisk, rainFreeSuggestionText } = await import('./calendarRiskEvaluator.ts');

const event = {
  activityType: 'outdoor',
  date: '2026-10-12',
  endTime: '12:00',
  id: 'event-1',
  sensitive: false,
  time: '10:00',
  title: '약속',
};

test('uses the worst weather inside the event window and summarizes rain timing', () => {
  const result = evaluateCalendarEventRisk(event, {
    todayDateLabel: '2026-10-09',
    weatherItems: [
      { date: '2026-10-12', hour: '10:00', label: '맑음', rain_mm: 0, rain_probability: 20, temperature: 18, wind_speed: 2 },
      { date: '2026-10-12', hour: '11:00', label: '비', rain_mm: 4, rain_probability: 80, temperature: 17, wind_speed: 3 },
    ],
  });

  assert.equal(result.level, 'bad');
  assert.equal(result.rainProbability, 80);
  assert.equal(result.rainMm, 4);
  assert.equal(result.rainTimeRange, '11:00~12:00');
  assert.match(result.desc, /우산을 챙기면 좋아요/);
  // 구체적인 조언(우산)이 있으면 '비 때문에 … 준비물' 같은 이유 문장은 겹쳐서 넣지 않는다.
  assert.doesNotMatch(result.desc, /준비물/);
  // 접힌 카드에 보이는 한 줄은 가장 중요한 조언.
  assert.equal(result.summary, '우산을 챙기면 좋아요.');
});

test('does not reuse a far-away observation or current weather for a later schedule today', () => {
  const evening = { ...event, date: '2026-10-10', endTime: '19:00', time: '18:00' };
  const result = evaluateCalendarEventRisk(evening, {
    now: new Date(2026, 9, 10, 14, 0),
    todayDateLabel: '2026-10-10',
    weather: { label: '맑음', temperature: 22 },
    weatherItems: [
      { date: '2026-10-10', hour: '14:00', label: '맑음', rain_mm: 0, rain_probability: 10, temperature: 22, wind_speed: 1 },
    ],
  });

  assert.equal(result.weatherLabel, undefined);
  assert.equal(result.temperature, undefined);
});

test('uses the 18:00 rain forecast once it is loaded', () => {
  const evening = { ...event, date: '2026-10-10', endTime: '19:00', time: '18:00' };
  const result = evaluateCalendarEventRisk(evening, {
    now: new Date(2026, 9, 10, 14, 0),
    todayDateLabel: '2026-10-10',
    weather: { label: '맑음', temperature: 22 },
    weatherItems: [
      { date: '2026-10-10', hour: '14:00', label: '맑음', rain_mm: 0, rain_probability: 10, temperature: 22, wind_speed: 1 },
      { date: '2026-10-10', hour: '18:00', label: '비', rain_mm: 2, rain_probability: 80, temperature: 19, wind_speed: 2 },
    ],
  });

  assert.equal(result.weatherLabel, '비');
  assert.equal(result.rainTimeRange, '18:00~19:00');
});

test('still uses current weather for a schedule starting soon', () => {
  const soon = { ...event, date: '2026-10-10', endTime: '16:00', time: '15:00' };
  const result = evaluateCalendarEventRisk(soon, {
    now: new Date(2026, 9, 10, 14, 0),
    todayDateLabel: '2026-10-10',
    weather: { label: '맑음', temperature: 22 },
    weatherItems: [],
  });

  assert.equal(result.weatherLabel, '맑음');
});

test('suggests the nearest rain-free time that is not in the past', () => {
  const weatherItems = [7, 8, 9, 10, 11, 12, 13, 14].map((hour) => ({
    date: '2026-10-12',
    hour: `${String(hour).padStart(2, '0')}:00`,
    label: hour === 10 || hour === 11 ? '비' : '맑음',
    rain_probability: hour === 10 || hour === 11 ? 80 : 10,
    temperature: 18,
  }));
  const earlier = evaluateCalendarEventRisk(event, { now: new Date(2026, 9, 9, 12, 0), todayDateLabel: '2026-10-09', weatherItems });
  assert.deepEqual(earlier.rainFreeSuggestion, { endTime: '10:00', offsetHours: -2, reason: 'rain', time: '08:00' });
  assert.match(earlier.desc, /2시간 앞당기면 비를 피할 수 있어요 \(08:00~10:00\)/);

  const later = evaluateCalendarEventRisk(event, { now: new Date(2026, 9, 12, 8, 30), todayDateLabel: '2026-10-12', weatherItems });
  assert.equal(rainFreeSuggestionText(later.rainFreeSuggestion), '2시간 미루면 비를 피할 수 있어요 (12:00~14:00)');
});

test('does not suggest a shift when every nearby hour is rainy', () => {
  const weatherItems = [7, 8, 9, 10, 11, 12, 13, 14, 15].map((hour) => ({ date: '2026-10-12', hour: `${String(hour).padStart(2, '0')}:00`, label: '비', rain_probability: 80 }));
  const result = evaluateCalendarEventRisk(event, { now: new Date(2026, 9, 9, 12, 0), todayDateLabel: '2026-10-09', weatherItems });
  assert.equal(result.rainFreeSuggestion, undefined);
});

test('suggests the same time next day when the whole day is rainy', () => {
  const day = (date, label) => [7, 8, 9, 10, 11, 12, 13, 14, 15].map((hour) => ({ date, hour: `${String(hour).padStart(2, '0')}:00`, label, rain_probability: label === '비' ? 80 : 10 }));
  const context = { now: new Date(2026, 9, 9, 12, 0), todayDateLabel: '2026-10-09', weatherItems: [...day('2026-10-12', '비'), ...day('2026-10-13', '맑음')] };
  const result = evaluateCalendarEventRisk(event, context);
  assert.deepEqual(result.rainFreeSuggestion, { date: '2026-10-13', endTime: '12:00', offsetHours: 24, reason: 'rain', time: '10:00' });
  assert.equal(rainFreeSuggestionText(result.rainFreeSuggestion), '하루 미루면 비를 피할 수 있어요 (10-13 10:00~12:00)');

  // 반복 일정은 다음 날 회차와 겹칠 수 있어 제안하지 않는다.
  assert.equal(evaluateCalendarEventRisk({ ...event, repeatGroupId: 'g1' }, context).rainFreeSuggestion, undefined);
});

test('여러 날 일정에서 비가 다른 날에 오면 시간대에 날짜를 붙인다', () => {
  const hours = (date) => Array.from({ length: 24 }, (_, h) => ({ date, hour: `${String(h).padStart(2, '0')}:00`, label: '흐림', rain_mm: 0, rain_probability: 10, temperature: 18 }));
  const weatherItems = [...hours('2026-10-24'), ...hours('2026-10-25'), ...hours('2026-10-26')]
    .map((item) => (item.date === '2026-10-26' && ['14:00', '15:00'].includes(item.hour) ? { ...item, label: '비', rain_mm: 3, rain_probability: 80 } : item));
  const trip = { activityType: 'outdoor', date: '2026-10-24', endDate: '2026-10-26', id: 'trip', sensitive: false, time: '09:00', endTime: '18:00', title: '출장' };
  const result = evaluateCalendarEventRisk(trip, { now: new Date('2026-10-24T10:00:00'), todayDateLabel: '2026-10-24', weatherItems });
  assert.equal(result.rainTimeRange, '10-26 14:00~16:00');
});

test('여러 날 일정은 시간별 예보가 없는 뒷날의 중기예보 비도 반영한다', () => {
  const event = { activityType: 'outdoor', date: '2026-10-26', endDate: '2026-10-30', endTime: '18:00', id: 'trip', sensitive: false, time: '09:00', title: '여행' };
  const weatherItems = Array.from({ length: 24 }, (_, h) => ({ date: '2026-10-26', hour: `${String(h).padStart(2, '0')}:00`, label: '맑음', rain_mm: 0, rain_probability: 0, temperature: 20, wind_speed: 2 }));
  const weatherMidTermItems = [
    { date: '2026-10-26', rainProbabilityAm: 10, rainProbabilityPm: 10, weatherAm: '맑음', weatherPm: '맑음', minTemperature: 12, maxTemperature: 22 },
    { date: '2026-10-29', rainProbabilityAm: 80, rainProbabilityPm: 80, weatherAm: '흐리고 비', weatherPm: '흐리고 비', minTemperature: 12, maxTemperature: 18 },
  ];
  const result = evaluateCalendarEventRisk(event, { now: new Date('2026-10-25T10:00:00'), todayDateLabel: '2026-10-25', weatherItems, weatherMidTermItems });
  assert.equal(result.rainProbability, 80);
  assert.equal(result.weatherLabel, '흐리고 비');
  assert.equal(result.level, 'bad');
});

test('중기예보 기온은 일정 시각에 맞춘다(이른 아침은 최저, 한낮은 최고)', () => {
  const day = { date: '2026-11-02', rainProbabilityAm: 10, rainProbabilityPm: 10, weatherAm: '맑음', weatherPm: '맑음', minTemperature: 2, maxTemperature: 16 };
  const at = (time) => evaluateCalendarEventRisk(
    { activityType: 'outdoor', date: '2026-11-02', endDate: '2026-11-02', endTime: time, id: time, sensitive: false, time, title: '산책' },
    { now: new Date('2026-10-25T10:00:00'), todayDateLabel: '2026-10-25', weatherItems: [], weatherMidTermItems: [day] },
  ).temperature;
  assert.equal(at('07:00'), 2);
  assert.equal(at('14:00'), 16);
  assert.equal(at('10:00'), 9);
});

test('skips a rain-free shift that would land on thunder', () => {
  // 08~09시는 비는 없지만 천둥·번개라 2시간 앞당기기(08:00~10:00)는 건너뛰고 2시간 미루기를 고릅니다.
  const weatherItems = [7, 8, 9, 10, 11, 12, 13, 14].map((hour) => ({
    date: '2026-10-12',
    hour: `${String(hour).padStart(2, '0')}:00`,
    label: hour === 10 || hour === 11 ? '비' : hour === 8 || hour === 9 ? '천둥번개' : '맑음',
    rain_probability: hour === 10 || hour === 11 ? 80 : 10,
    temperature: 18,
  }));
  const result = evaluateCalendarEventRisk(event, { now: new Date(2026, 9, 9, 12, 0), todayDateLabel: '2026-10-09', weatherItems });
  assert.deepEqual(result.rainFreeSuggestion, { endTime: '14:00', offsetHours: 2, reason: 'rain', time: '12:00' });
});

test('suggests moving away from a heat peak and names the reason', () => {
  // 10~13시만 33도 이상이라 1시간 옮기기는 모두 더운 시간과 겹치고, 2시간 앞당긴 08:00~10:00을 고릅니다.
  const weatherItems = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((hour) => ({
    date: '2026-10-12', hour: `${String(hour).padStart(2, '0')}:00`, label: '맑음', rain_probability: 0,
    temperature: hour >= 10 && hour <= 13 ? 34 : 28,
  }));
  const result = evaluateCalendarEventRisk(event, { now: new Date(2026, 9, 9, 12, 0), todayDateLabel: '2026-10-09', weatherItems });
  assert.deepEqual(result.rainFreeSuggestion, { endTime: '10:00', offsetHours: -2, reason: 'heat', time: '08:00' });
  assert.match(result.desc, /2시간 앞당기면 더운 시간을 피할 수 있어요/);
});

test('moves away from bad dust only when the new time has a dust forecast', () => {
  const weatherItems = [7, 8, 9, 10, 11, 12, 13, 14].map((hour) => ({ date: '2026-10-12', hour: `${String(hour).padStart(2, '0')}:00`, label: '맑음', rain_probability: 0, temperature: 20 }));
  const dust = (hours, pm10At) => hours.map((hour) => ({ date: '2026-10-12', hour: `${String(hour).padStart(2, '0')}:00`, pm10Value: String(pm10At(hour)) }));
  const context = { now: new Date(2026, 9, 9, 12, 0), todayDateLabel: '2026-10-09', weatherItems };
  const withForecast = evaluateCalendarEventRisk(event, { ...context, dustItems: dust([8, 9, 10, 11], (hour) => (hour >= 10 ? 120 : 40)) });
  assert.deepEqual(withForecast.rainFreeSuggestion, { endTime: '10:00', offsetHours: -2, reason: 'dust', time: '08:00' });
  // 옮길 시간(08~09시)의 미세먼지 예보가 없으면 제안하지 않습니다.
  const noForecast = evaluateCalendarEventRisk(event, { ...context, dustItems: dust([10, 11], () => 120) });
  assert.equal(noForecast.rainFreeSuggestion, undefined);
});

test('WHO 기준을 고르면 미세먼지 60부터 조정, 100을 넘으면 나쁨', () => {
  const weatherItems = [9, 10, 11, 12].map((hour) => ({ date: '2026-10-12', hour: `${String(hour).padStart(2, '0')}:00`, label: '맑음', rain_probability: 0, temperature: 20 }));
  const dustAt = (pm10) => [10, 11].map((hour) => ({ date: '2026-10-12', hour: `${hour}:00`, pm10Value: String(pm10) }));
  const context = { now: new Date(2026, 9, 9, 12, 0), todayDateLabel: '2026-10-09', weatherItems };
  assert.equal(evaluateCalendarEventRisk(event, { ...context, dustItems: dustAt(60) }).level, 'good');
  assert.equal(evaluateCalendarEventRisk(event, { ...context, dustItems: dustAt(60), whoDust: true }).level, 'adjust');
  assert.equal(evaluateCalendarEventRisk(event, { ...context, dustItems: dustAt(110) }).level, 'adjust');
  assert.equal(evaluateCalendarEventRisk(event, { ...context, dustItems: dustAt(110), whoDust: true }).level, 'bad');
});

test('진행 중인 일정엔 반 넘게 지난 시간 칸의 비를 말하지 않고, 10시 10분 일정엔 10시 칸을 씀', () => {
  const day = '2026-12-15';
  const items = [8, 9, 10, 11].map((h) => ({ date: day, hour: `${String(h).padStart(2, '0')}:00`, label: h === 8 ? '비' : '흐림', rain_mm: h === 8 ? 2 : 0, rain_probability: h === 8 ? 80 : 20, temperature: 8, wind_speed: 1 }));
  const ongoing = evaluateCalendarEventRisk({ ...event, date: day, endTime: '11:00', time: '08:00' }, { now: new Date(2026, 11, 15, 9, 40), todayDateLabel: day, weatherItems: items });
  assert.equal(ongoing.rainTimeRange, undefined);
  const later = evaluateCalendarEventRisk({ ...event, date: day, endTime: '12:00', time: '10:10' }, { now: new Date(2026, 11, 15, 7, 0), todayDateLabel: day, weatherItems: items.map((i) => (i.hour === '10:00' ? { ...i, label: '비', rain_mm: 1, rain_probability: 70 } : { ...i, label: '흐림', rain_mm: 0, rain_probability: 20 })) });
  assert.equal(later.rainTimeRange, '10:00~11:00');
});

test('이미 시작한 일정엔 미루기를 권하지 않고, 아직 안 한 일정엔 권함', () => {
  const day = '2026-12-15';
  const items = [15, 16, 17, 18, 19, 20, 21].map((h) => ({ date: day, hour: `${h}:00`, label: h === 17 ? '비' : '흐림', rain_mm: h === 17 ? 1 : 0, rain_probability: h === 17 ? 80 : 20, temperature: 8, wind_speed: 1 }));
  const now = new Date(2026, 11, 15, 16, 42);
  const ongoing = evaluateCalendarEventRisk({ ...event, date: day, endTime: '19:00', time: '15:00' }, { now, todayDateLabel: day, weatherItems: items });
  assert.equal(ongoing.rainTimeRange, '17:00~18:00');
  assert.equal(ongoing.rainFreeSuggestion, undefined);
  assert.doesNotMatch(ongoing.desc, /미루면/);
  const later = evaluateCalendarEventRisk({ ...event, date: day, endTime: '18:30', time: '17:10' }, { now, todayDateLabel: day, weatherItems: items });
  assert.equal(later.rainFreeSuggestion?.offsetHours, 1);
});

test('이번 시각은 확률만 높으면 비로 보지 않고, 실제 비나 다음 시각 확률은 비로 본다', () => {
  const now = new Date('2026-10-12T10:10:00');
  const rangeWith = (first, second) => evaluateCalendarEventRisk(event, {
    now,
    todayDateLabel: '2026-10-12',
    weatherItems: [
      { date: '2026-10-12', hour: '10:00', label: '흐림', rain_mm: 0, rain_probability: 60, temperature: 18, wind_speed: 2, ...first },
      { date: '2026-10-12', hour: '11:00', label: '흐림', rain_mm: 0, rain_probability: 20, temperature: 18, wind_speed: 2, ...second },
    ],
  });
  const dry = rangeWith({}, {});
  assert.equal(dry.rainTimeRange, undefined);
  assert.equal(dry.level, 'good');
  assert.equal(rangeWith({}, { rain_probability: 60 }).rainTimeRange, '11:00~12:00');
  assert.equal(rangeWith({ label: '비', rain_mm: 1 }, {}).rainTimeRange, '10:00~11:00');
});

test('지난 일정: 끝난 뒤부터, 끝 시각이 없으면 시작 1시간 뒤부터, 여러 날이면 마지막 날까지는 아님', async () => {
  const { isPastEvent } = await import('./calendarRiskEvaluator.ts');
  const at = (time) => new Date(`2026-12-26T${time}:00`);
  const past = (event, time) => isPastEvent({ date: '2026-12-26', ...event }, '2026-12-26', at(time));
  assert.equal(past({ time: '09:00', endTime: '10:00' }, '09:59'), false);
  assert.equal(past({ time: '09:00', endTime: '10:00' }, '10:00'), true);
  assert.equal(past({ time: '09:00' }, '09:30'), false);
  assert.equal(past({ time: '09:00' }, '10:00'), true);
  assert.equal(past({ date: '2026-12-24', endDate: '2026-12-26', time: '09:00', endTime: '18:00' }, '12:00'), false);
  assert.equal(past({ date: '2026-12-25', time: '09:00' }, '00:10'), true);
});

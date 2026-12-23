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

const { buildCalendarRiskByEvent, buildSelectedCalendarForecast } = await import('./calendarForecast.ts');
const { closestToNoon } = await import('../../utils/weather.ts');
const { calendarEventLocationKey } = await import('./calendarLocation.ts');

const event = {
  activityType: 'outdoor', date: '2026-10-25', endTime: '16:00', id: 'busan', location: '부산 대신동',
  locationCity: '부산', locationRegion: '대신동', locationLat: 35.1, locationLng: 129.0, sensitive: false, time: '15:00', title: '축구',
};
const busanWeather = [{ date: '2026-10-25', hour: '15:00', label: '맑음', rain_mm: 0, rain_probability: 10, temperature: 18, wind_speed: 2 }];

test('선택 장소 미세먼지가 없으면 홈 지역 미세먼지로 채우지 않는다', () => {
  const key = calendarEventLocationKey(event);
  const risk = buildCalendarRiskByEvent([event], {
    currentPm10: 170,
    eventLocationForecasts: { [key]: { dustItems: [], weatherHourlyItems: busanWeather } },
    todayDateLabel: '2026-10-25',
  }).busan;
  assert.notEqual(risk.pm10, 170);
  assert.equal(risk.temperature, 18);
});

test('다른 날의 날짜 창은 0시가 아니라 낮 날씨와 최고기온을 말하고, 오늘은 지금 값을 말한다', () => {
  const items = Array.from({ length: 24 }, (_, hour) => ({
    date: '2026-12-24', hour: `${String(hour).padStart(2, '0')}:00`, label: hour === 0 ? '맑음' : '흐림', temperature: hour === 14 ? 6 : 1,
  }));
  const on = (todayDateLabel) => buildSelectedCalendarForecast('2026-12-24', { todayDateLabel, weatherHourlyItems: items });
  assert.equal(on('2026-12-23').weatherLabel, '흐림');
  assert.equal(on('2026-12-23').temperature, 6);
  assert.equal(on('2026-12-24').weatherLabel, '맑음');
  assert.equal(on('2026-12-24').temperature, 1);
});

test('하루를 대표하는 칸은 낮 12시에 가장 가까운 것', () => {
  assert.equal(closestToNoon([0, 9, 11, 14, 20], (hour) => hour), 11);
  assert.equal(closestToNoon([18, 19, 23], (hour) => hour), 18);
  assert.equal(closestToNoon([], (hour) => hour), undefined);
});

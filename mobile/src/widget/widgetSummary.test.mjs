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
  assert.equal(widgetRiskLine({ badge: '나쁨', rainProbability: 60 }), '나쁨 · 비 60%');
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 120 }), '조정 · 먼지 나쁨');
  assert.equal(widgetRiskLine({ badge: '좋음', rainProbability: 10 }), '좋음');
  assert.equal(widgetSuggestionLine({ rainFreeSuggestion: { offsetHours: -2, time: '15:00' } }), '15:00로 옮기면 피할 수 있어요');
  assert.equal(widgetSuggestionLine({ rainFreeSuggestion: { date: '2026-12-07', offsetHours: 24, time: '17:00' } }), '하루 미루면 피할 수 있어요');
  assert.equal(widgetSuggestionLine({}), '');
});

test('background follows weather and night, region keeps only the last word', () => {
  assert.equal(widgetBackground('clear', 13), 'clear');
  assert.equal(widgetBackground('clear', 22), 'night');
  assert.equal(widgetBackground('cloudy', 22), 'nightCloudy');
  assert.equal(widgetBackground('partlyCloudy', 3), 'night');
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

test('month widget: two events per day, +N, umbrella only for outdoor events on wet days', async () => {
  const { buildWidgetMonth } = await import('./widgetSummary.ts');
  const day = (id, date, extra = {}) => ({ activityType: 'indoor', date, endDate: date, id, time: '09:00', title: id, ...extra });
  const events = [day('a', '2026-12-08', { activityType: 'outdoor' }), day('b', '2026-12-08'), day('c', '2026-12-08'), day('trip', '2026-12-30', { endDate: '2027-01-02' })];
  const month = buildWidgetMonth(events, { '2026-12-08': { kind: 'rain' } }, new Date(2026, 11, 7, 10));
  assert.equal(month.title, '2026년 12월');
  assert.equal(month.today, '2026-12-07');
  assert.equal(month.cells[0], null); // 12월 1일은 화요일이라 앞 두 칸이 빈다.
  const eighth = month.cells.find((cell) => cell?.date === '2026-12-08');
  assert.deepEqual(eighth.events.map((event) => [event.title, event.rainy]), [['a', true], ['b', false]]);
  assert.equal(eighth.more, 1);
  assert.equal(eighth.weather, 'rain');
  assert.equal(month.cells.find((cell) => cell?.date === '2026-12-31').events[0].title, 'trip');
  assert.equal(month.cells.find((cell) => cell?.date === '2026-12-09').weather, undefined);
});

test('month widget: offset moves the month and holidays are attached', async () => {
  const { buildWidgetMonth } = await import('./widgetSummary.ts');
  const events = [{ activityType: 'indoor', date: '2027-01-02', endDate: '2027-01-02', id: 'x', time: '09:00', title: 'x' }];
  const month = buildWidgetMonth(events, {}, new Date(2026, 11, 7), { holidays: { '2026-12-25': '기독탄신일', '2027-01-01': '1월1일' }, offset: 1 });
  assert.equal(month.title, '2027년 1월');
  assert.equal(month.today, '2026-12-07');
  assert.equal(month.cells.find((cell) => cell?.date === '2027-01-01').holiday, '1월1일');
  assert.equal(month.cells.find((cell) => cell?.date === '2027-01-02').events[0].title, 'x');
  assert.equal(buildWidgetMonth([], {}, new Date(2026, 0, 15), { offset: -1 }).title, '2025년 12월');
  // 앱 달력처럼 칸에 맞는 짧은 이름을 쓴다.
  assert.equal(buildWidgetMonth([], {}, new Date(2026, 11, 7), { holidays: { '2026-12-25': '기독탄신일' } }).cells.find((cell) => cell?.date === '2026-12-25').holiday, '성탄절');
});

test('날씨를 못 받으면 같은 동네의 3시간 안 마지막 값을 그대로 쓴다', async () => {
  const { keepLastWeather, KEEP_LAST_WEATHER_MS } = await import('./widgetSummary.ts');
  const fresh = { base: { background: 'cloudy', dustLabel: '정보 없음', regionLabel: '대신동', temperature: undefined, weatherIcon: 'cloud', weatherLabel: '' }, daily: {} };
  const last = { base: { background: 'clear', dustLabel: '좋음', regionLabel: '대신동', temperature: 14, weatherIcon: 'sun', weatherLabel: '맑음', weatherTime: '14:30' }, daily: { a: 1 }, savedAt: 1000 };
  const kept = keepLastWeather(fresh, { dust: true, weather: true }, last, 2000);
  assert.equal(kept.base.temperature, 14);
  assert.equal(kept.base.weatherLabel, '맑음');
  assert.equal(kept.base.weatherTime, '14:30');
  assert.equal(kept.base.dustLabel, '좋음');
  assert.deepEqual(kept.daily, { a: 1 });
  // 다른 동네거나 3시간이 지났으면 옛 값을 쓰지 않는다.
  assert.equal(keepLastWeather(fresh, { dust: true, weather: true }, { ...last, base: { ...last.base, regionLabel: '서면' } }, 2000), fresh);
  assert.equal(keepLastWeather(fresh, { dust: true, weather: true }, last, 1000 + KEEP_LAST_WEATHER_MS), fresh);
  // 날씨는 받았고 먼지만 못 받았으면 먼지만 옛 값.
  const ok = { ...fresh, base: { ...fresh.base, temperature: 9, weatherLabel: '흐림' } };
  const mixed = keepLastWeather(ok, { dust: true, weather: false }, last, 2000);
  assert.equal(mixed.base.temperature, 9);
  assert.equal(mixed.base.dustLabel, '좋음');
});

test('WHO 기준이면 먼지 60도 위젯에 나쁨으로 적는다', () => {
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 60 }), '조정');
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 60 }, true), '조정 · 먼지 나쁨');
});

test('민감군이면 먼지 보통도 위젯 이유로 적는다', () => {
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 50 }), '조정');
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 50 }, false, true), '조정 · 먼지 보통');
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 120 }, false, true), '조정 · 먼지 나쁨');
  assert.equal(widgetRiskLine({ badge: '좋음', pm10: 30 }, false, true), '좋음');
  assert.equal(widgetRiskLine({ badge: '조정', pm10: 40 }, true, true), '조정 · 먼지 보통');
});

test('알림창 날씨는 제목에 기온·날씨·먼지, 본문에 다음 일정, 머리글에 동네를 쓴다', async () => {
  const { statusBarWeatherContent } = await import('./widgetSummary.ts');
  const event = { riskIcon: 'good', riskLine: '조정 · 비 60%', suggestionLine: '', time: '15:00', title: '테니스' };
  assert.deepEqual(
    statusBarWeatherContent({ dustLabel: '좋음', nextEvent: event, regionLabel: '역삼동', temperature: 12.6, weatherLabel: '맑음', weatherTime: '14:30' }),
    { body: '오후 3:00 테니스 · 조정 · 비 60%', subtitle: '역삼동', title: '13° 맑음 · 미세먼지 좋음' },
  );
  // 날씨를 못 받았거나 일정이 없어도 빈 칸·'-' 없이 쓴다.
  assert.deepEqual(
    statusBarWeatherContent({ dustLabel: '보통', regionLabel: '역삼동', weatherLabel: '' }),
    { body: '오늘 일정이 없어요', subtitle: '역삼동', title: '미세먼지 보통' },
  );
  // 있던 일정이 모두 끝났으면 '없어요'라고 하지 않는다.
  assert.equal(statusBarWeatherContent({ dustLabel: '보통', eventsDone: true, regionLabel: '역삼동', weatherLabel: '' }).body, '오늘 일정이 끝났어요');
});

test('알림 시각은 오전·오후로 쓰고 같은 쪽이면 한 번만 쓴다', async () => {
  const { clockText } = await import('../components/calendar/calendarUtils.ts');
  assert.equal(clockText('14:00~16:00'), '오후 2:00~4:00');
  assert.equal(clockText('11:00~13:00'), '오전 11:00~오후 1:00');
  assert.equal(clockText('12-25 09:30~11:00'), '12-25 오전 9:30~11:00');
  assert.equal(clockText('일정 시간대'), '일정 시간대');
});

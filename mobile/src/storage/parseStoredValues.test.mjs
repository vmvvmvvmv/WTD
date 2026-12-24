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

const { parseDayFrame, parseStoredFavoriteRegions, parseStoredMapRecentSearches, parseStoredNotificationSettings } = await import('./parseStoredValues.ts');

test('즐겨찾기·최근 검색은 깨진 항목만 건너뛰고 나머지는 남긴다', () => {
  const favorites = parseStoredFavoriteRegions(JSON.stringify([null, 1, 'x', { city: '부산', region: '대신동' }]));
  assert.deepEqual(favorites.map((item) => item.region), ['대신동']);
  const recent = parseStoredMapRecentSearches(JSON.stringify([null, { sido: '부산', name: '대신동', lat: 35.1, lng: 129 }]));
  assert.deepEqual(recent.map((item) => item.name), ['대신동']);
});

test('알림 지역 고정 값은 올바른 지역만 되살리고, 없거나 틀리면 현재 위치 따라가기(null)', () => {
  assert.deepEqual(parseStoredNotificationSettings(JSON.stringify({ fixedRegion: { city: '부산', region: '대신동', name: '서구' } })).fixedRegion, { city: '부산', label: undefined, name: '서구', region: '대신동' });
  assert.equal(parseStoredNotificationSettings(JSON.stringify({ fixedRegion: { city: '', region: 1 } })).fixedRegion, null);
  assert.equal(parseStoredNotificationSettings(JSON.stringify({ enabled: false })).fixedRegion, null);
  assert.equal(parseStoredNotificationSettings(null).fixedRegion, null);
});

test('알림창 날씨는 켠 적이 없으면 꺼져 있다', () => {
  // 다른 알림은 저장값에 없으면 켜짐이지만, 늘 떠 있는 알림은 직접 켠 사람만 받는다.
  assert.equal(parseStoredNotificationSettings(JSON.stringify({ enabled: true })).statusBarWeather, false);
  assert.equal(parseStoredNotificationSettings(null).statusBarWeather, false);
  assert.equal(parseStoredNotificationSettings(JSON.stringify({ statusBarWeather: true })).statusBarWeather, true);
});

test('서버 알림 셋은 처음엔 꺼져 있고, 쓰던 사람의 저장값은 그대로다', () => {
  const keys = ['weatherMorningAlerts', 'dustSpikeAlerts', 'weatherWarningAlerts'];
  const fresh = parseStoredNotificationSettings(null);
  assert.deepEqual(keys.map((key) => fresh[key]), [false, false, false]);
  assert.equal(fresh.calendarReminders, true);
  const kept = parseStoredNotificationSettings(JSON.stringify({ dustSpikeAlerts: false, weatherMorningAlerts: true }));
  assert.deepEqual(keys.map((key) => kept[key]), [true, false, true]);
});

test('기상·수면 시각은 바꾼 것만 되살리고, 없거나 틀리면 07:00·23:00', () => {
  const fallback = { sleep: '23:00', wake: '07:00' };
  assert.deepEqual(['', null, '{', 'null', '{"sleep":"25:00","wake":7}'].map(parseDayFrame), Array(5).fill(fallback));
  assert.deepEqual(parseDayFrame('{"sleep":"01:30"}'), { sleep: '01:30', wake: '07:00' });
});

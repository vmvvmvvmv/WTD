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

const { parseStoredFavoriteRegions, parseStoredMapRecentSearches, parseStoredNotificationSettings } = await import('./parseStoredValues.ts');

test('즐겨찾기·최근 검색은 깨진 항목만 건너뛰고 나머지는 남긴다', () => {
  const favorites = parseStoredFavoriteRegions(JSON.stringify([null, 1, 'x', { city: '부산', region: '대신동' }]));
  assert.deepEqual(favorites.map((item) => item.region), ['대신동']);
  const recent = parseStoredMapRecentSearches(JSON.stringify([null, { sido: '부산', name: '대신동', lat: 35.1, lng: 129 }]));
  assert.deepEqual(recent.map((item) => item.name), ['대신동']);
});

test('알림 지역 고정 값은 올바른 지역만 되살리고, 없거나 틀리면 현재 위치 따라가기(null)', () => {
  assert.deepEqual(parseStoredNotificationSettings(JSON.stringify({ fixedRegion: { city: '부산', region: '대신동' } })).fixedRegion, { city: '부산', label: undefined, region: '대신동' });
  assert.equal(parseStoredNotificationSettings(JSON.stringify({ fixedRegion: { city: '', region: 1 } })).fixedRegion, null);
  assert.equal(parseStoredNotificationSettings(JSON.stringify({ enabled: false })).fixedRegion, null);
  assert.equal(parseStoredNotificationSettings(null).fixedRegion, null);
});

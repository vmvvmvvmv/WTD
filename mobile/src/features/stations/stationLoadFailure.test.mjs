import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// 서버가 측정소 목록을 못 줄 때 지도·현재 위치가 오류를 던지지 않고 안내하는지 봅니다.
// react·expo·서버 호출을 가짜로 바꿔 훅을 화면 없이 함수처럼 부릅니다(setState 값은 __sets에 쌓임).
globalThis.__sets = [];
const fakes = {
  react: `
export function useState(initial) { return [typeof initial === 'function' ? initial() : initial, (value) => globalThis.__sets.push(value)]; }
export function useMemo(fn) { return fn(); }
export function useRef(current) { return { current }; }
export function useEffect() {}`,
  'expo-file-system/legacy': `export const documentDirectory = 'file:///app/';`,
  'expo-location': `
export const Accuracy = { Balanced: 3 };
export async function getForegroundPermissionsAsync() { return { granted: true, status: 'granted' }; }
export async function requestForegroundPermissionsAsync() { return { granted: true, status: 'granted' }; }
export async function hasServicesEnabledAsync() { return true; }
export async function getLastKnownPositionAsync() { return { coords: { latitude: 37.5, longitude: 127.0 } }; }
export async function getCurrentPositionAsync() { return null; }`,
  stationCache: `
export async function loadStationCache() { return globalThis.__cachedStations ?? null; }
export function saveStationCache() {}`,
  dustEndpoints: `export async function getKoreaStations() { if (globalThis.__serverDown) throw new TypeError('Network request failed'); return { items: [] }; }`,
  appStorage: `export async function saveFavoriteRegions() {} export async function saveGpsRegion() {} export async function saveSelectedRegion() {}`,
};
const fakeUrl = (source) => ({ shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` });
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (fakes[specifier]) return fakeUrl(fakes[specifier]);
    const name = specifier.split('/').pop();
    if (specifier.startsWith('.') && ['stationCache', 'dustEndpoints', 'appStorage'].includes(name)) return fakeUrl(fakes[name]);
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.')) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { useStations } = await import('./useStations.ts');
const { useRegions } = await import('../region/useRegions.ts');

const station = { city: '송파구', lat: 37.5, lng: 127.0, name: '송파구', sido: '서울' };

test('서버가 안 되고 저장된 목록도 없으면 loadStations는 던지지 않고 false', async () => {
  globalThis.__serverDown = true;
  globalThis.__cachedStations = null;
  assert.equal(await useStations().loadStations(), false);
});

test('서버가 안 돼도 저장된 목록을 보여 주고 있으면 true', async () => {
  globalThis.__serverDown = true;
  globalThis.__cachedStations = [station];
  assert.equal(await useStations().loadStations(), true);
});

test('현재 위치 찾기: 측정소 목록을 못 받으면 영어 오류 대신 안내 문구', async () => {
  globalThis.__sets = [];
  const result = await useRegions(true, () => undefined).locateNearestRegion({
    ensureMapStations: async () => { throw new TypeError('Network request failed'); },
  });
  assert.equal(result, null);
  const messages = globalThis.__sets.filter((value) => typeof value === 'string');
  assert.ok(messages.some((message) => message.startsWith('측정소 목록을 불러오지 못했어요.')), messages.join(' | '));
  assert.ok(!messages.some((message) => message.includes('Network request failed')));
});

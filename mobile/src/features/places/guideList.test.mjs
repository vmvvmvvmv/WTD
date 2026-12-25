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

const { filterPlaces, placeKinds, placeThemes } = await import('./guideList.ts');
const place = (id, extra = {}) => ({ address: '서울특별시 종로구 사직로 1', district_name: '종로구', id, image: 'https://x/a.jpg', indoor: false, kind: '궁', lat: 37.57, lng: 126.98, rank: 1, theme: '전통·역사', title: `곳${id}`, visits: 0, ...extra });
const none = { gu: '전체', kind: '전체', query: '', theme: null };
const ids = (places, filter = {}, center = null) => filterPlaces(places, { ...none, ...filter }, center).map((item) => item.id);

test('검색은 이름과 주소에서 띄어쓰기를 무시한다', () => {
  const places = [place('1', { title: '국립 고궁 박물관' }), place('2', { address: '서울특별시 송파구 올림픽로 25' })];
  assert.deepEqual(ids(places, { query: '고궁박물관' }), ['1']);
  assert.deepEqual(ids(places, { query: '송파구올림픽' }), ['2']);
});

test('비 와도 OK는 실내만, 구와 종류로 좁힌다', () => {
  const places = [place('1'), place('2', { indoor: true, theme: '카페' }), place('3', { district_name: '송파구' })];
  assert.deepEqual(ids(places, { theme: '비 와도 OK' }), ['2']);
  assert.deepEqual(ids(places, { gu: '송파구' }), ['3']);
  assert.deepEqual(ids(places, { kind: '카페' }), ['2']);
});

test('가까운 곳은 거리순, 기준 위치가 없으면 서버 순서 그대로', () => {
  const places = [place('1', { lat: 37.7 }), place('2', { lat: 37.571 })];
  assert.deepEqual(ids(places, { theme: '가까운 곳' }, { lat: 37.57, lng: 126.98 }), ['2', '1']);
  assert.deepEqual(ids(places, { theme: '가까운 곳' }), ['1', '2']);
});

test('사진 없는 곳은 빠지고 종류는 있는 것만 나온다', () => {
  const places = [place('1', { image: '', theme: '산' }), place('2'), place('3', { theme: '카페' })];
  assert.deepEqual(ids(places), ['2', '3']);
  assert.deepEqual(placeKinds(filterPlaces(places, none, null)), ['전체', '전통·역사', '카페']);
});

test('테마는 쓸 수 있는 것만 나온다', () => {
  assert.deepEqual(placeThemes('spot', true, true), ['찜', '비 와도 OK', '가까운 곳']);
  assert.deepEqual(placeThemes('spot', false, false), ['비 와도 OK']);
  assert.deepEqual(placeThemes('food', false, true), ['가까운 곳']);
});

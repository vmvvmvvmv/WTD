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

const { hotPlaceEvent, hotPlaceKinds, hotPlaceSlot, pickHotPlaces, placeArea } = await import('./hotPlaces.ts');

const near = { lat: 35.11, lng: 129.02 };
const at = (label, km = 0) => ({ label, lat: near.lat + km / 111, lng: near.lng });

test('날씨 좋은 시간이 있으면 핫플·놀거리, 없으면 실내 놀 곳을 찾는다', () => {
  assert.deepEqual(hotPlaceKinds(true), ['핫플', '놀거리', '맛집']);
  assert.deepEqual(hotPlaceKinds(false), ['카페', '실내 놀거리', '맛집']);
});

test('종류를 번갈아 고르고, 겹치거나 먼 곳은 뺀다', () => {
  const cafes = [at('카페1'), at('카페2'), at('먼카페', 40)];
  const shows = [at('카페1'), at('전시1'), at('전시2')];
  assert.deepEqual(pickHotPlaces([[at('해운대', 15)]], near).map((p) => p.label), ['해운대']);
  assert.deepEqual(pickHotPlaces([cafes, shows], near).map((p) => p.label), ['카페1', '카페2', '전시1']);
  assert.deepEqual(pickHotPlaces([[at('먼카페', 40)]], near), []);
  assert.deepEqual(pickHotPlaces([[{ ...at('대신공원한신휴플러스'), category: '부동산>주거시설>아파트' }, at('대신공원')]], near).map((p) => p.label), ['대신공원']);
});

test('시간: 산책 시간 > 지금부터 2시간(10시부터) > 밤엔 내일 오후', () => {
  assert.deepEqual(hotPlaceSlot({ endHour: 8, startHour: 6 }, 3, '2026-12-17'), { date: '2026-12-17', endTime: '08:00', time: '06:00' });
  assert.deepEqual(hotPlaceSlot(null, 7, '2026-12-17'), { date: '2026-12-17', endTime: '12:00', time: '10:00' });
  assert.deepEqual(hotPlaceSlot(null, 15, '2026-12-17'), { date: '2026-12-17', endTime: '17:00', time: '15:00' });
  assert.deepEqual(hotPlaceSlot(null, 22, '2026-12-31'), { date: '2027-01-01', endTime: '16:00', time: '14:00' });
});

test('일정에는 장소 이름·좌표·실내외가 들어간다', () => {
  const event = hotPlaceEvent({ address: '부산광역시 서구 구덕로 1', label: '카페1', lat: 35.1, lng: 129 }, { date: '2026-12-17', endTime: '17:00', time: '15:00' }, false, 'x1', { city: '부산', region: '대신동' });
  assert.equal(event.activityType, 'indoor');
  assert.equal(event.location, '카페1');
  assert.equal(event.locationLat, 35.1);
  assert.equal(event.locationCity, '부산');
  assert.equal(event.locationRegion, '서구');
  assert.deepEqual(placeArea('부산광역시 중구 민주공원길 19'), { city: '부산', region: '중구' });
  assert.equal(placeArea(''), undefined);
  assert.equal(hotPlaceEvent({ label: '카페2', lat: 35.1, lng: 129 }, { date: '2026-12-17', endTime: '17:00', time: '15:00' }, false, 'x2', { city: '부산', region: '대신동' }).locationRegion, '대신동');
});

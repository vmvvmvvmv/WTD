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

const { hotPlaceEvent, hotPlaceKinds, hotPlaceSlot, isOutsidePlace, pickHotPlaces, placeArea } = await import('./hotPlaces.ts');

const near = { lat: 35.11, lng: 129.02 };
const at = (label, km = 0) => ({ label, lat: near.lat + km / 111, lng: near.lng });

test('날씨 좋은 시간이 있으면 핫플·놀거리, 없으면 실내 놀 곳을 찾는다', () => {
  assert.deepEqual(hotPlaceKinds(true), ['핫플', '맛집', '데이트 코스']);
  assert.deepEqual(hotPlaceKinds(false), ['실내 놀거리', '맛집', '카페']);
  // 날마다 묶음마다 다른 검색어, 같은 날은 같은 검색어, 검색은 늘 3번
  assert.deepEqual(hotPlaceKinds(true, '2026-12-17'), hotPlaceKinds(true, '2026-12-17'));
  assert.notDeepEqual(hotPlaceKinds(true, '2026-12-17'), hotPlaceKinds(true, '2026-12-18'));
  assert.equal(hotPlaceKinds(false, '2026-12-18').length, 3);
  const week = new Set(Array.from({ length: 7 }, (_, i) => hotPlaceKinds(true, `2026-12-${10 + i}`).join()));
  assert.equal(week.size, 7);
});

test('종류를 번갈아 고르고, 겹치거나 먼 곳은 뺀다', () => {
  const cafes = [at('카페1'), at('카페2'), at('먼카페', 40)];
  const shows = [at('카페1'), at('전시1'), at('전시2')];
  assert.deepEqual(pickHotPlaces([[at('해운대', 15)]], near).map((p) => p.label), ['해운대']);
  assert.deepEqual(pickHotPlaces([cafes, shows], near).map((p) => p.label), ['카페1', '카페2', '전시1']);
  assert.deepEqual(pickHotPlaces([[at('먼카페', 40)]], near), []);
  const five = [[at('a'), at('b'), at('c'), at('d'), at('e')]];
  const first = (day) => pickHotPlaces(five, near, 1, day)[0].label;
  assert.equal(first('2026-12-17'), first('2026-12-17'));
  assert.notEqual(first('2026-12-17'), first('2026-12-18'));
  assert.equal(first('2026-12-17'), first('2026-12-22'));
  assert.deepEqual(pickHotPlaces([[{ ...at('대신공원한신휴플러스'), category: '부동산>주거시설>아파트' }, at('대신공원')]], near).map((p) => p.label), ['대신공원']);
});

test('시간은 장소 종류에 맞춘다: 음식점은 끼니, 바깥은 산책 시간(9시부터), 나머지는 오후', () => {
  const day = '2026-12-17';
  const food = { category: '음식점>조개요리', label: '조개대표' };
  const beach = { category: '여행,명소>해수욕장,해변', label: '광안리' };
  const aqua = { category: '여행,명소>아쿠아리움', label: '씨라이프' };
  const slot = (time, endTime, date = day) => ({ date, endTime, time });
  assert.deepEqual(hotPlaceSlot(food, { endHour: 8, startHour: 6 }, 3, day), slot('12:00', '14:00'));
  assert.deepEqual(hotPlaceSlot(food, null, 15, day), slot('18:00', '20:00'));
  assert.deepEqual(hotPlaceSlot(food, null, 19, '2026-12-31'), slot('12:00', '14:00', '2027-01-01'));
  assert.deepEqual(hotPlaceSlot(beach, { endHour: 8, startHour: 6 }, 3, day).date, day);
  assert.deepEqual(hotPlaceSlot(beach, { endHour: 12, startHour: 6 }, 3, day), slot('09:00', '12:00'));
  assert.deepEqual(hotPlaceSlot(beach, { endHour: 8, startHour: 6 }, 3, day), slot('14:00', '16:00'));
  assert.deepEqual(hotPlaceSlot(aqua, { endHour: 12, startHour: 6 }, 3, day), slot('14:00', '16:00'));
  assert.deepEqual(hotPlaceSlot(aqua, null, 16, day), slot('16:00', '18:00'));
  assert.deepEqual(hotPlaceSlot(aqua, null, 22, '2026-12-31'), slot('14:00', '16:00', '2027-01-01'));
  assert.equal(isOutsidePlace(beach), true);
  assert.equal(isOutsidePlace(aqua), false);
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

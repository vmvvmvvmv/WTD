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

const { hotPlaceEvent, hotPlaceKinds, hotPlaceLists, hotPlaceSlot, isOutsidePlace, placeArea } = await import('./hotPlaces.ts');

const near = { lat: 35.11, lng: 129.02 };
const at = (label, km = 0) => ({ label, lat: near.lat + km / 111, lng: near.lng });

test('날씨 좋은 시간이 있으면 핫플·놀거리, 없으면 실내 놀 곳을 찾는다', () => {
  assert.deepEqual(hotPlaceKinds(true), ['핫플', '맛집', '공원']);
  assert.deepEqual(hotPlaceKinds(false), ['실내 놀거리', '맛집', '카페']);
  // 날마다 묶음마다 다른 검색어, 같은 날은 같은 검색어, 검색은 늘 3번
  assert.deepEqual(hotPlaceKinds(true, '2026-12-17'), hotPlaceKinds(true, '2026-12-17'));
  assert.notDeepEqual(hotPlaceKinds(true, '2026-12-17'), hotPlaceKinds(true, '2026-12-18'));
  assert.equal(hotPlaceKinds(false, '2026-12-18').length, 3);
  const week = new Set(Array.from({ length: 7 }, (_, i) => hotPlaceKinds(true, `2026-12-${10 + i}`).join()));
  assert.equal(week.size, 7);
});

test('종류마다 순위 그대로 두고, 겹치거나 먼 곳·주거는 뺀다', () => {
  const cafes = [at('카페1'), at('카페2'), at('먼카페', 40)];
  const shows = [at('카페1'), at('전시1'), at('전시2')];
  const labels = (lists) => lists.map((list) => list.map((p) => p.label));
  assert.deepEqual(labels(hotPlaceLists([cafes, shows], near)), [['카페1', '카페2'], ['전시1', '전시2']]);
  assert.deepEqual(labels(hotPlaceLists([[at('해운대', 15)]], near)), [['해운대']]);
  assert.deepEqual(labels(hotPlaceLists([[at('먼카페', 40)]], null)), [['먼카페']]);
  assert.deepEqual(labels(hotPlaceLists([[{ ...at('대신공원한신휴플러스'), category: '부동산>주거시설>아파트' }, at('대신공원')]], near)), [['대신공원']]);
  // 먹을 곳 묶음(두 번째)이 아니면 식당은 빼고 카페는 둠
  const meal = { ...at('진양호횟집'), category: '음식점>생선회' };
  const cafe = { ...at('바다카페'), category: '음식점>카페,디저트' };
  assert.deepEqual(labels(hotPlaceLists([[], [meal], [{ ...meal, label: '횟집2' }, cafe, at('송도공원')]], near)), [[], ['진양호횟집'], ['바다카페', '송도공원']]);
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

test('행사 일정은 열리는 첫날 저녁, 오늘 저녁이 지났으면 내일', async () => {
  const { bestOutingDay, festivalEvent } = await import('./hotPlaces.ts');
  assert.equal(bestOutingDay([{ day: 'a', rainy: true, temperature: 9 }, { day: 'b', rainy: false, temperature: 3 }, { day: 'c', rainy: false, temperature: 5 }, { day: 'd', rainy: false, temperature: 5 }]), 'c');
  assert.equal(bestOutingDay([{ day: 'a', rainy: true }]), null);
  const item = { address: '부산광역시 동래구 온천천로', end: '2027-02-10', lat: 35.2, lng: 129.08, start: '2026-12-18', title: '온천천 빛축제' };
  assert.equal(festivalEvent(item, '2026-12-17', 10).date, '2026-12-18');
  const ongoing = festivalEvent({ ...item, start: '2026-12-01' }, '2026-12-17', 10);
  assert.deepEqual([ongoing.date, ongoing.time, ongoing.endTime, ongoing.locationCity, ongoing.locationRegion], ['2026-12-17', '18:00', '20:00', '부산', '동래구']);
  assert.equal(festivalEvent({ ...item, start: '2026-12-01' }, '2026-12-17', 21).date, '2026-12-18');
  assert.equal(festivalEvent({ ...item, start: '2026-12-01', end: '2026-12-17' }, '2026-12-17', 21).date, '2026-12-17');
  assert.equal(festivalEvent(item, '2026-12-17', 10, undefined, '2026-12-20').date, '2026-12-20');
  const spot = festivalEvent({ ...item, end: '', kind: '스키장', start: '' }, '2026-12-17', 17);
  assert.deepEqual([spot.date, spot.time, spot.endTime], ['2026-12-18', '10:00', '16:00']);
  const timed = festivalEvent(item, '2026-12-17', 10, '17:00~23:00');
  assert.deepEqual([timed.date, timed.time, timed.endTime], ['2026-12-18', '17:00', '23:00']);
  assert.deepEqual([festivalEvent(item, '2026-12-17', 10, '상시').time, festivalEvent(item, '2026-12-17', 10, '9:30~8:00').time], ['18:00', '18:00']);
  const show = festivalEvent({ ...item, kind: '공연', place: '어댑터씨어터' }, '2026-12-17', 10);
  assert.deepEqual([show.activityType, show.location, show.title], ['indoor', '어댑터씨어터', '온천천 빛축제']);
});

test('일정 추천 자동 테마', async () => {
  const { inFestivalTheme } = await import('./hotPlaces.ts');
  const ev = (title, start, end, kind = '축제') => ({ address: '', end, kind, lat: null, lng: null, start, title });
  // 2026-12-17은 목요일 → 이번 주말은 12/19~20
  assert.equal(inFestivalTheme('이번 주말', ev('a', '2026-12-20', '2026-12-20'), '2026-12-17'), true);
  assert.equal(inFestivalTheme('이번 주말', ev('a', '2026-12-17', '2026-12-18'), '2026-12-17'), false);
  // 일요일이면 오늘만
  assert.equal(inFestivalTheme('이번 주말', ev('a', '2026-12-20', '2026-12-20'), '2026-12-20'), true);
  assert.equal(inFestivalTheme('이번 주말', ev('a', '2026-12-21', '2026-12-26'), '2026-12-20'), false);
  assert.equal(inFestivalTheme('비 와도 OK', ev('공연', 'x', 'y', '공연'), 'x'), true);
  assert.equal(inFestivalTheme('연말·크리스마스', ev('크리스마스 빌리지 부산', 'x', 'y'), 'x'), true);
  assert.equal(inFestivalTheme('빛축제', ev('온천천 빛축제', 'x', 'y'), 'x'), true);
  assert.equal(inFestivalTheme('빛축제', ev('알아차림 : 마음공부', 'x', 'y', '전시'), 'x'), false);
});

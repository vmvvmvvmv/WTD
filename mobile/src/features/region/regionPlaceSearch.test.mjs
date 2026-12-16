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

const { addrDistricts, formatDistanceKm, placesWithNearestStation, regionKeywordSuggestions, regionPhraseStation, stationResults } = await import('./regionPlaceSearch.ts');
const { nearestStation, stationForRegion } = await import('../stations/stationUtils.ts');
const { localAreaNames, mergePlaces, needsLocalSearch, sortByDistanceFrom } = await import('../places/naverPlaces.ts');

const daesin = { city: '서구', lat: 35.1106, lng: 129.0176, name: '대신동', sido: '부산' };
const jeonpo = { city: '부산진구', lat: 35.1546, lng: 129.0663, name: '전포동', sido: '부산' };
const noCoords = { city: '어딘가', name: '좌표 없음', sido: '부산' };

test('장소 좌표에서 가장 가까운 측정소를 고르고 좌표 없는 측정소는 건너뛴다', () => {
  assert.equal(nearestStation([noCoords, jeonpo, daesin], 35.112, 129.019).station, daesin);
  assert.equal(nearestStation([noCoords], 35.1, 129.0), null);
});

test('검색한 장소마다 근처 측정소와 거리를 붙인다', () => {
  const [result] = placesWithNearestStation([{ address: '부산 서구 대신동', label: '동아대 구덕캠퍼스', lat: 35.1157, lng: 129.0176 }], [jeonpo, daesin]);
  assert.equal(result.title, '동아대 구덕캠퍼스');
  assert.equal(result.station, daesin);
  assert.ok(result.distanceKm > 0.4 && result.distanceKm < 0.7);
  assert.equal(placesWithNearestStation([{ label: '어디', lat: 35, lng: 129 }], []).length, 0);
});

test('측정소 이름으로 찾은 결과는 거리 없이 지역 이름으로 보인다', () => {
  assert.deepEqual(stationResults([daesin]).map(({ distanceKm, title }) => ({ distanceKm, title })), [{ distanceKm: null, title: '부산 서구' }]);
  assert.equal(formatDistanceKm(0.42), '420m');
  assert.equal(formatDistanceKm(3.25), '3.3km');
});

test('기준 좌표에서 가까운 장소부터, 주소 결과는 맨 앞, 좌표 없는 결과는 맨 뒤', () => {
  const origin = { lat: 35.11, lng: 129.02 }; // 부산 대신동 근처
  const seoul = { label: '서울 은행', lat: 37.5, lng: 127.0 };
  const busan = { label: '부산 은행', lat: 35.12, lng: 129.03 };
  const address = { label: '영동대로 513', lat: 37.51, lng: 127.06, source: 'naver_geocode' };
  const noCoords = { label: '좌표 없음' };
  assert.deepEqual(sortByDistanceFrom([seoul, noCoords, busan, address], origin).map((item) => item.label), ['영동대로 513', '부산 은행', '서울 은행', '좌표 없음']);
  assert.deepEqual(sortByDistanceFrom([seoul, busan], null).map((item) => item.label), ['서울 은행', '부산 은행']);
});

test('지역에 맞는 측정소를 찾는다', () => {
  assert.equal(stationForRegion([jeonpo, daesin], { city: '부산', region: '서구' }), daesin);
  assert.equal(stationForRegion([jeonpo], null), undefined);
});

test('결과가 모두 30km 넘게 멀 때만 지역 이름을 붙여 다시 찾고, 같은 장소는 한 번만 합친다', () => {
  const busan = { lat: 35.11, lng: 129.02 };
  const seoulCgv = { label: 'CGV 명동', lat: 37.56, lng: 126.98 };
  const busanCgv = { label: 'CGV 서면', lat: 35.16, lng: 129.06 };
  const address = { label: '부산 서구 대신동', lat: 35.11, lng: 129.02, source: 'naver_geocode' };
  assert.equal(needsLocalSearch([seoulCgv], busan), true);
  assert.equal(needsLocalSearch([seoulCgv, busanCgv], busan), false);
  assert.equal(needsLocalSearch([address], busan), true); // 주소 결과는 장소로 치지 않음
  assert.equal(needsLocalSearch([], busan), true);
  assert.deepEqual(mergePlaces([seoulCgv, busanCgv], [busanCgv, { ...busanCgv, label: 'CGV 센텀' }]).map((place) => place.label), ['CGV 명동', 'CGV 서면', 'CGV 센텀']);
});

test('다시 찾을 지역 이름은 좁은 것부터 시·도까지', () => {
  assert.deepEqual(localAreaNames('부산 대신동'), ['부산 대신동', '부산']);
  assert.deepEqual(localAreaNames('부산'), ['부산']);
  assert.deepEqual(localAreaNames(undefined), []);
});

test('이름이 검색어와 똑같은 먼 장소는 주변의 비슷한 이름보다 앞에 둔다', () => {
  const busan = { lat: 35.11, lng: 129.02 };
  const coex = { label: '코엑스', lat: 37.51, lng: 127.06 };
  const callVan = { label: '부산코엑스콜밴', lat: 35.16, lng: 129.06 };
  assert.deepEqual(sortByDistanceFrom([callVan, coex], busan, '코엑스').map((item) => item.label), ['코엑스', '부산코엑스콜밴']);
  assert.deepEqual(sortByDistanceFrom([coex, callVan], busan, '스타벅스').map((item) => item.label), ['부산코엑스콜밴', '코엑스']);
});

test('지역 검색은 가게·ATM은 빼고 랜드마크·주소만 남긴다', async () => {
  const { isLandmarkPlace } = await import('./regionPlaceSearch.ts');
  assert.equal(isLandmarkPlace({ category: '생활,편의>편의점' }), false);
  assert.equal(isLandmarkPlace({ category: '금융,보험>현금인출기' }), false);
  assert.equal(isLandmarkPlace({ category: '음식점>한식' }), false);
  // 폰에서 본 실제 업종: 음식 종류가 대분류로 옴
  assert.equal(isLandmarkPlace({ category: '한식>국밥' }), false);
  assert.equal(isLandmarkPlace({ category: '분식>종합분식' }), false);
  assert.equal(isLandmarkPlace({ category: '카페,디저트>베이커리' }), false);
  assert.equal(isLandmarkPlace({ category: '부동산>부동산중개' }), false);
  assert.equal(isLandmarkPlace({ category: '여행,명소>산' }), true);
  assert.equal(isLandmarkPlace({ category: '문화,예술>박람회,전시회' }), true);
  assert.equal(isLandmarkPlace({ category: '교통,수송>지하철,전철' }), true);
  assert.equal(isLandmarkPlace({ category: '여행,명소>공원' }), true);
  assert.equal(isLandmarkPlace({ category: '쇼핑,유통>백화점' }), true);
  assert.equal(isLandmarkPlace({ category: '의료>종합병원' }), true);
  assert.equal(isLandmarkPlace({ category: '주소', source: 'naver_geocode' }), true);
});

test('서울역처럼 콕 집어 찾으면 멀어도 그 장소가 맨 앞에 오고 다시 찾지 않는다', () => {
  const busan = { lat: 35.11, lng: 129.02 };
  const places = [
    { label: '부산역', lat: 35.115, lng: 129.04 },
    { label: '서울역 1호선', lat: 37.555, lng: 126.972 },
    { label: '서울역', lat: 37.554, lng: 126.97 },
  ];
  assert.deepEqual(sortByDistanceFrom(places, busan, '서울역').map((p) => p.label), ['서울역', '서울역 1호선', '부산역']);
  assert.equal(needsLocalSearch(places.slice(1), busan, '서울역'), false);
  assert.equal(needsLocalSearch(places.slice(1), busan, 'cgv'), true);
  assert.equal(needsLocalSearch([{ label: '서울역 (고속철도)', lat: 37.554, lng: 126.97 }], busan, '서울역'), false);
  // 이름이 검색어로 시작만 하는 서울 지점들(부산에서 'CGV')은 가까운 곳을 다시 찾는다
  assert.equal(needsLocalSearch([{ label: 'CGV 명동입구', lat: 37.563, lng: 126.985 }, { label: '포토하임 CGV명동점', lat: 37.563, lng: 126.985 }], busan, 'CGV'), true);
});

test('추천 검색어: 시·군·구(주소에서 읽음)를 동네보다 먼저, 앞이 맞는 것을 뒷말이 맞는 것보다 먼저, 똑같은 이름은 빼고 낸다', () => {
  // 실제 서버처럼 city는 측정소 이름 그대로, 구 이름은 주소에만 있다.
  const stations = [
    { addr: '부산광역시 서구 대신공원로 32', city: '대신동', name: '대신동', sido: '부산' },
    { addr: '부산광역시 해운대구 좌동순환로 46', city: '좌동', name: '좌동', sido: '부산' },
    { addr: '서울 강남구 학동로 426', city: '강남구', name: '강남구', sido: '서울' },
    { addr: '서울 강남구 도곡로 1', city: '도곡동', name: '도곡동', sido: '서울' },
    { addr: '경기도 수원시 장안구 경수대로 1', city: '광교동', name: '광교동', sido: '경기' },
  ];
  assert.deepEqual(regionKeywordSuggestions(stations, '부산'), ['부산 서구', '부산 해운대구', '부산 대신동']);
  assert.deepEqual(regionKeywordSuggestions(stations, '해운대'), ['부산 해운대구']);
  assert.deepEqual(regionKeywordSuggestions(stations, '서울'), ['서울 강남구', '서울 도곡동']);
  assert.deepEqual(regionKeywordSuggestions(stations, '장안'), ['경기 장안구']);
  assert.deepEqual(regionKeywordSuggestions(stations, '부산 대신'), ['부산 대신동']);
  assert.deepEqual(regionKeywordSuggestions(stations, '서울 강남구'), []);
  assert.deepEqual(regionKeywordSuggestions(stations, ' '), []);
});

test('주소에서 시·군·구 이름을 읽는다', () => {
  assert.deepEqual(addrDistricts('경기도 수원시 장안구 경수대로 1'), ['수원시', '장안구']);
  assert.deepEqual(addrDistricts('부산광역시 해운대구 좌동순환로 46'), ['해운대구']);
  assert.deepEqual(addrDistricts('세종특별자치시 한누리대로 2130'), []);
  assert.deepEqual(addrDistricts(undefined), []);
});

test('장소 결과에 업종 마지막 칸을 붙인다', () => {
  const [result] = placesWithNearestStation([{ category: '교통,수송>지하철,전철', label: '서울역', lat: 35.11, lng: 129.02 }], [daesin]);
  assert.equal(result.category, '지하철,전철');
});

test('추천 검색어 모양의 검색어는 그 지역 측정소를 찾는다', () => {
  assert.equal(regionPhraseStation([jeonpo, daesin], '부산 대신동'), daesin);
  assert.equal(regionPhraseStation([jeonpo, daesin], ' 부산  서구 '), daesin);
  assert.equal(regionPhraseStation([jeonpo, daesin], '서울 대신동'), undefined);
  assert.equal(regionPhraseStation([jeonpo, daesin], '대신동'), undefined);
  const jwa = { addr: '부산광역시 해운대구 좌동순환로 46', name: '좌동', sido: '부산' };
  assert.equal(regionPhraseStation([daesin, jwa], '부산 해운대구'), jwa);
});

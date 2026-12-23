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

const { addrDistricts, districtResults, regionPicks, formatDistanceKm, placesWithNearestStation, regionKeywordSuggestions, regionPhraseStation, stationRegionName, stationResults } = await import('./regionPlaceSearch.ts');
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

test('시·군 이름을 치면 군청이 아니라 그 지역이 나오고, 같은 이름은 시·도마다 나온다', () => {
  const dmz = { addr: '강원특별자치도 고성군 수동면 신탄리', lat: 38.39, lng: 128.25, name: '인제(DMZ)', sido: '강원' };
  const ganseong = { addr: '강원특별자치도 고성군 간성읍 흘리', lat: 38.285, lng: 128.39, name: '간성읍', sido: '강원' };
  const sangri = { addr: '강원특별자치도 고성군 간성읍 수성로 160', lat: 38.3807, lng: 128.4635, name: '상리', sido: '강원' };
  const goseong = { addr: '경남 고성군 고성읍 중앙로 35', lat: 34.97, lng: 128.32, name: '고성읍', sido: '경남' };
  const all = [dmz, ganseong, sangri, goseong];
  const office = { address: '강원특별자치도 고성군 간성읍 고성중앙길 9', label: '고성군청', lat: 38.38, lng: 128.468 };
  const show = (query, places, near) => districtResults(all, query, places, near).map((item) => [item.title, item.regionName, item.station.name]);
  assert.deepEqual(show('고성군', [office]), [['강원 고성군', '고성군 상리', '상리'], ['경남 고성군', '고성군 고성읍', '고성읍']]);
  assert.deepEqual(show('고성', [office], { lat: 35.1, lng: 129 }).map(([title]) => title), ['경남 고성군', '강원 고성군']); // 부산에서는 경남 먼저
  assert.deepEqual(show('강원도 고성군', [office]), [['강원 고성군', '고성군 상리', '상리']]);
  assert.deepEqual(show('경상남도 고성', []), [['경남 고성군', '고성군 고성읍', '고성읍']]);
  assert.notEqual(show('강원 고성군', [])[0][2], '인제(DMZ)'); // 검색이 안 돼도 휴전선 측정소는 피함
  assert.deepEqual(show('상리', []), []);
  // 군청을 고르면 군청 주소의 읍까지
  assert.equal(placesWithNearestStation([office], all)[0].regionName, '고성군 간성읍');
  assert.equal(placesWithNearestStation([{ address: '부산 서구 대신동', label: '구덕운동장', lat: 35.1157, lng: 129.0176 }], [daesin])[0].regionName, undefined);
});

test('시·도 칸이 주소와 다른 측정소는 지역 이름 결과에서 뺀다', () => {
  const port = { addr: '부산광역시 강서구 성북동', lat: 35.07, lng: 128.8, name: '부산항', sido: '경남' };
  const boseong = (sido) => ({ addr: '전남광주통합특별시 보성군 보성읍', lat: 34.77, lng: 127.08, name: '보성읍', sido });
  const gwangju = { addr: '경기도 광주시 경안동', lat: 37.41, lng: 127.26, name: '경안동', sido: '경기' };
  assert.deepEqual(districtResults([port], '강서구'), []);
  assert.deepEqual(districtResults([boseong('광주'), boseong('전남')], '보성군').map((item) => item.title), ['전남 보성군']);
  assert.deepEqual(districtResults([gwangju, boseong('광주')], '광주'), []); // '광주'는 광주광역시
  assert.deepEqual(districtResults([gwangju, boseong('광주')], '경기 광주시').map((item) => item.title), ['경기 광주시']);
});

test('위쪽 지역 이름은 시·군·구와 동·읍·면·리까지', () => {
  const name = (sido, station, addr, placeAddr) => stationRegionName({ addr, name: station, sido, city: sido === '서울' ? station : undefined }, placeAddr);
  assert.equal(name('강원', '상리', '강원특별자치도 고성군 간성읍 수성로 160'), '고성군 상리');
  assert.equal(name('강원', '동해항', '강원특별자치도 동해시 대동로 210 (송정동)'), '동해시 송정동');
  assert.equal(name('강원', '남양동1', '강원특별자치도 삼척시 남양길 11(남양동 331-9) 남양동주민센터'), '삼척시 남양동');
  assert.equal(name('충남', '외연도', '충남 보령시 오천면 외연도리 산64'), '보령시 외연도리');
  assert.equal(name('경기', '가평', '경기도 가평군 가평읍 석봉로 181 가평군청 의회동'), '가평군 가평읍');
  assert.equal(name('서울', '강남구', '서울특별시 강남구 학동로 426 (삼성동) 강남구청 별관 1동'), '강남구 삼성동');
  assert.equal(name('강원', '중앙로', '강원특별자치도 춘천시 중앙로길 135(중앙로 3가 67-1)'), '춘천시 중앙로3가'); // 주소에 동이 없는 측정소
  assert.equal(name('서울', '성동구', '서울 성동구 뚝섬로3길 18 성수1가1동주민센터'), '성동구 성수1가1동');
  assert.equal(name('부산', '대신동', '부산 서구 대신로 150'), undefined); // '부산 대신동' 그대로
  assert.equal(name('강원', '옥천동', '강원특별자치도 강릉시 옥천로 1', '강원특별자치도 강릉시 강문동 산1'), '강릉시 강문동'); // 고른 장소의 동
  assert.equal(name('경남', '내일동', '경남 밀양시 내일로 1', '경상북도 청도군 청도읍 1'), '밀양시 내일동'); // 다른 시·도 장소
});

test('일정 추천 지역 줄: 지역 이름이면 시·도와 시·군·구로', () => {
  const all = [
    { addr: '서울특별시 강남구 학동로 426 (삼성동)', city: '강남구', lat: 37.5, lng: 127, name: '강남구', sido: '서울' },
    { addr: '부산 서구 대신로 150', lat: 35.1, lng: 129, name: '대신동', sido: '부산' },
    { addr: '경기도 성남시 분당구 1', lat: 37.3, lng: 127.1, name: '정자동', sido: '경기' },
  ];
  const picks = (query) => regionPicks(all, query, ['서울', '부산', '경기']);
  assert.deepEqual(picks('강남구'), [{ gu: '강남구', label: '서울 강남구', sido: '서울' }]);
  assert.deepEqual(picks('강남'), picks('강남구'));
  assert.deepEqual(picks('서울 강남구'), picks('강남구'));
  assert.deepEqual(picks('대신동'), [{ gu: '서구', label: '부산 대신동', sido: '부산' }]);
  assert.deepEqual(picks('분당구')[0], { gu: '성남시', label: '경기 분당구', sido: '경기' }); // 행사 주소는 시까지로 거름
  assert.deepEqual(picks('부산')[0], { label: '부산', sido: '부산' });
  assert.deepEqual(picks('부산시')[0], { label: '부산', sido: '부산' });
  assert.deepEqual(picks('뮤지컬'), []);
});

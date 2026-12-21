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

const { cleanReview, closesEarly, dailyThree, placeInfoLine, tidyInfo, hasSea, hotAreaName, hotPlaceEvent, hotThemes, interleave, nextThemeQuery, hotPlaceLists, isOutsidePlace, placeArea, rainFirstOrder, themeCandidates } = await import('./hotPlaces.ts');

const near = { lat: 35.11, lng: 129.02 };
const at = (label, km = 0) => ({ label, lat: near.lat + km / 111, lng: near.lng });

test('날씨·지역에 맞는 테마: 실내 날은 늘 실내 놀거리부터, 바다 없는 곳엔 바다 테마 없음', () => {
  const titles = (...args) => hotThemes(...args).map((theme) => theme.title);
  assert.deepEqual(titles(false, true), ['실내 놀거리', '레트로 감성', '전시·미술관', '야경']);
  assert.deepEqual(titles(true, true), ['오션뷰', '바닷가 산책', '전통·역사', '야경']);
  assert.deepEqual(titles(true, false), ['분위기 좋은 카페', '공원 산책', '전통·역사', '야경']);
  assert.ok([['부산', '서구'], ['인천광역시', '남동구'], ['강원', '강릉시'], ['경남', '창원시']].every((area) => hasSea(...area)));
  assert.ok([['서울', '강남구'], ['대전', '서구'], ['경기', '수원시'], ['광주', '남구'], [undefined, undefined]].every((area) => !hasSea(...area)));
  // 구로 나뉜 도시는 시 전체, 도는 시·군까지 넣어 검색
  assert.deepEqual([hotAreaName('서울', '강남구'), hotAreaName('강원', '강릉시'), hotAreaName('인천', '강화군'), hotAreaName('세종', undefined)], ['서울', '강원 강릉시', '인천 강화군', '세종']);
  // 날마다 검색어와 보여 줄 3곳이 바뀜
  assert.notEqual(hotThemes(true, true, '2026-12-21')[0].queries[0], hotThemes(true, true, '2026-12-22')[0].queries[0]);
  const five = ['a', 'b', 'c', 'd', 'e'];
  assert.equal(dailyThree(five, '2026-12-21').length, 3);
  assert.notDeepEqual(dailyThree(five, '2026-12-21'), dailyThree(five, '2026-12-22'));
  assert.deepEqual(dailyThree(['a', 'b'], '2026-12-21'), ['a', 'b']);
  // 실내 놀거리는 아이용·어른용 검색어를 같이 써서 번갈아 섞음
  const indoorPlay = hotThemes(false, false, '2026-12-21')[0];
  assert.ok(indoorPlay.mix && ['방탈출', '실내 클라이밍', '볼링장', '공방'].includes(indoorPlay.queries[1]));
  // 다음 검색어: 첫 검색은 꼭, 사진 확인 중이면 기다림, 5곳 미만이면 두 번째, 3곳 미만이면 세 번째
  const next = (done, photos, mix = false) => nextThemeQuery({ mix, queries: ['a', 'b', 'c'] }, (query) => done.includes(query), photos);
  assert.deepEqual([next(''), next('a'), next('a', 4), next('a', 5), next('ab', 3), next('ab', 2), next('abc', 0), next('a', undefined, true)], ['a', undefined, 'b', undefined, undefined, 'c', undefined, 'b']);
  assert.deepEqual(interleave(['아1', '아2', '아3'], ['어1']), ['아1', '어1', '아2', '아3']);
});

test('종류마다 순위 그대로 두고, 겹치거나 먼 곳·주거는 뺀다', () => {
  const cafes = [at('카페1'), at('카페2'), at('먼카페', 40)];
  const shows = [at('카페1'), at('전시1'), at('전시2')];
  const labels = (lists) => lists.map((list) => list.map((p) => p.label));
  assert.deepEqual(labels(hotPlaceLists([cafes, shows], near)), [['카페1', '카페2'], ['전시1', '전시2']]);
  assert.deepEqual(labels(hotPlaceLists([[at('해운대', 15)]], near)), [['해운대']]);
  assert.deepEqual(labels(hotPlaceLists([[at('먼카페', 40)]], null)), [['먼카페']]);
  assert.deepEqual(labels(hotPlaceLists([[{ ...at('대신공원한신휴플러스'), category: '부동산>주거시설>아파트' }, at('대신공원')]], near)), [['대신공원']]);
  assert.deepEqual(labels(hotPlaceLists([[{ ...at('비비디자인'), category: '기업>옥외,전시광고' }, at('흰여울마을')]], near)), [['흰여울마을']]);
  // 식당은 빼고 카페는 둠
  const meal = { ...at('진양호횟집'), category: '음식점>생선회' };
  const cafe = { ...at('바다카페'), category: '음식점>카페,디저트' };
  assert.deepEqual(labels(hotPlaceLists([[meal, cafe, at('송도공원')]], near)), [['바다카페', '송도공원']]);
});

test('칩마다 3곳: 모자라면 검색어를 더 쓰고, 60km까지 넓히고, 도 이름으로도 찾는다', () => {
  const theme = { mix: false, queries: ['군1', '군2'], wide: ['도1'] };
  const run = (lists, photo = () => true) => { const { next, places, ready } = themeCandidates(theme, (query) => lists[query], near, photo); return [next, places.map((place) => place.label).join(), ready]; };
  assert.deepEqual(run({}), ['군1', '', false]);
  assert.deepEqual(run({ 군1: [at('가', 1)] }, () => undefined), [undefined, '가', false]);
  assert.deepEqual(run({ 군1: [at('가', 1)] }), ['군2', '가', false]);
  // 이미 찾은 것 중 25~60km 곳으로 채워지면 더 안 찾음(가까운 순)
  assert.deepEqual(run({ 군1: [at('라', 50), at('가', 1), at('바', 90)], 군2: [at('다', 40)] }), [undefined, '가,다,라', true]);
  // 그래도 모자라면 도 이름으로, 다 써도 모자라면 끝(칩은 안 보임)
  assert.deepEqual(run({ 군1: [at('가', 1)], 군2: [] }), ['도1', '가', false]);
  assert.deepEqual(run({ 군1: [at('가', 1)], 군2: [], 도1: [at('나', 30)] }), [undefined, '가,나', true]);
  // 가까운 곳만으로 3곳이면 먼 곳은 안 섞음
  assert.deepEqual(run({ 군1: [at('가', 1), at('나', 2), at('다', 3), at('라', 50)], 군2: [] }), [undefined, '가,나,다', true]);
});

test('숙소·매표소·닫힌 곳은 뺀다', () => {
  const list = [{ ...at('오아시스휴양펜션'), category: '숙박>펜션' }, { ...at('대한다원매표소'), category: '시설물>관리,안내' }, { ...at('낙강물길공원(임시폐쇄)'), category: '여행,명소>근린공원' }, { ...at('탈춤공원'), category: '여행,명소>테마공원' }];
  assert.deepEqual(hotPlaceLists([list], near)[0].map((place) => place.label), ['탈춤공원']);
});

test('전시 테마엔 전시하는 곳만 남긴다', () => {
  const { only } = hotThemes(false, false)[2];
  const kind = (label, category) => ({ ...at(label), category });
  const list = [kind('국립중앙박물관', '여행,명소>박물관'), kind('롯데월드', '여행,명소>테마파크'), kind('아이파크몰', '쇼핑,유통>쇼핑센터,할인매장'), kind('빛의 시어터', '여행,명소>관람,체험')];
  assert.deepEqual(hotPlaceLists([list], near, only)[0].map((place) => place.label), ['국립중앙박물관', '빛의 시어터']);
});

test('이름 앞부분이 같고 가까운 곳은 하나만(멀면 다른 곳)', () => {
  const labels = (lists) => lists.map((list) => list.map((p) => p.label));
  assert.deepEqual(labels(hotPlaceLists([[at('해운대', 1), at('광안리'), at('해운대해수욕장', 1.5)]], near)), [['해운대', '광안리']]);
  assert.deepEqual(labels(hotPlaceLists([[at('해운대'), at('해운대해수욕장', 5)]], near)), [['해운대', '해운대해수욕장']]);
});

test('관광공사 이용 정보를 목록 한 줄과 정보 창용으로 다듬는다', () => {
  const aquarium = { fee: '- 대인(14세 이상) 32,000원- 소인(36개월~초등학생) 27,500원※ 무료 36개월 미만', hours: '[평일]- 10:00~19:00 (입장 마감 18:00)[주말·공휴일]- 10:00~20:00', rest: '연중무휴' };
  assert.equal(placeInfoLine(aquarium), '10:00~19:00 · 연중무휴 · 입장료 32,000원~');
  assert.equal(placeInfoLine({ hours: '11:00~23:00 (마지막 주문 22:30)', menu: '달보드레 상자', rest: '연중무휴' }), '11:00~23:00 · 연중무휴 · 대표 메뉴 달보드레 상자');
  assert.equal(placeInfoLine({ hours: '상시 개방', rest: '연중무휴' }), '상시 개방 · 연중무휴');
  assert.equal(placeInfoLine({ hours: '10:30~18:00', rest: '매주 수요일' }), '10:30~18:00 · 매주 수요일 휴무');
  assert.equal(placeInfoLine({ rest: '월요일 휴관' }), '월요일 휴관');
  assert.equal(placeInfoLine({ overview: '소개만 있음' }), undefined);
  assert.equal(placeInfoLine({ hours: '공연별로 상이함', rest: '연중무휴' }), '연중무휴');
  assert.equal(tidyInfo(aquarium.fee), '대인(14세 이상) 32,000원 · 소인(36개월~초등학생) 27,500원 ※ 무료 36개월 미만');
});

test('장소 소개가 아닌 블로그 요약은 숨긴다', () => {
  assert.equal(cleanReview('애도의 마음을 전하는 해운대 장례식장 근조화환'), undefined);
  assert.equal(cleanReview('장소: 부산 광안리해수욕장 해변 일원 일정 구분: 부대행사'), undefined);
  assert.equal(cleanReview('광안대교 야경이 멋진 해변'), '광안대교 야경이 멋진 해변');
  assert.equal(cleanReview('장소| 부산 뮤지엄 원 온라인 결제| 할인 적용 불가'), undefined);
  assert.equal(cleanReview('#감천문화마을 #부산가볼만한곳 #부산여행'), undefined);
  assert.equal(cleanReview('① 뚝섬역 1번 출구 → ② 블루보틀 성수 카페'), undefined);
  assert.equal(cleanReview('키리쉬 케이크 포장 서울특별시 중구 퇴계로49길 24'), undefined);
  assert.equal(cleanReview('매일 08:00 오픈하는 카페'), undefined);
  assert.equal(cleanReview('부산역에서 도보로 5분, 바로 앞이 바다예요'), '부산역에서 도보로 5분, 바로 앞이 바다예요');
  assert.equal(cleanReview('부산 해운대 시장 맛집 다루동', '여행,명소>지역명소'), undefined);
  assert.equal(cleanReview('성수 브런치 맛집', '음식점>카페,디저트'), '성수 브런치 맛집');
  assert.equal(cleanReview(undefined), undefined);
  // 그 장소 이름이 없는 글은 다른 곳 이야기
  assert.equal(cleanReview('고성군 토성면 천진리에 자리 잡은 파파스튜의 다채로운 스튜', '호수', '송지호'), undefined);
  assert.equal(cleanReview('바다 바로 앞에 있는 스위밍터틀에 다녀왔어요', '카페,디저트', '스위밍 터틀'), '바다 바로 앞에 있는 스위밍터틀에 다녀왔어요');
  assert.equal(cleanReview('송지호관망타워는 강원도 고성군 죽왕면 동해대로에 위치하고 있으며 2007년 7월 5일 개관하였다.... 30) 청초호 피노디아 엑스포타워', '전망대', '피노디아 엑스포 타워'), undefined);
  assert.equal(cleanReview('조용한 카페에 다녀왔어요', '카페,디저트', '카페 다솜'), undefined);
});

test('야경 테마는 저녁 6시 전에 닫는 곳을 뺀다', () => {
  assert.deepEqual(['09:00~17:00', '10:00 ~ 22:00', '18:00~02:00', '09:00~18:00', '상시 개방', undefined].map((hours) => closesEarly({ hours })), [true, false, false, true, false, false]);
  assert.ok([true, false].every((outdoor) => hotThemes(outdoor, true).at(-1).night));
});

test('비 오면 실내가 먼저, 같은 쪽끼리는 순위 그대로', () => {
  const beach = { category: '여행,명소>해수욕장,해변', label: '광안리' };
  const aqua = { category: '여행,명소>아쿠아리움', label: '씨라이프' };
  const tower = { category: '여행,명소>타워', label: '부산타워' };
  assert.equal(isOutsidePlace({ category: '여행,명소>지역명소', label: '해운대' }), true);
  assert.equal(isOutsidePlace({ category: '여행,명소>체험마을', label: '감천문화마을' }), true);
  assert.deepEqual(rainFirstOrder([beach, aqua, tower], true).map((p) => p.label), ['씨라이프', '부산타워', '광안리']);
  assert.deepEqual(rainFirstOrder([beach, aqua], false).map((p) => p.label), ['광안리', '씨라이프']);
});

test('바깥 명소만 바깥 일정(음식점·실내는 아님)', () => {
  const food = { category: '음식점>조개요리', label: '조개대표' };
  const beach = { category: '여행,명소>해수욕장,해변', label: '광안리' };
  const aqua = { category: '여행,명소>아쿠아리움', label: '씨라이프' };
  assert.equal(isOutsidePlace(beach), true);
  assert.equal(isOutsidePlace(aqua), false);
  assert.equal(isOutsidePlace(food), false);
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
  assert.equal(inFestivalTheme('빛축제', ev('빛의 화가 모네', 'x', 'y', '전시'), 'x'), false);
  assert.equal(inFestivalTheme('빛축제', ev('겨울밤 트리오 축제', 'x', 'y', '축제'), 'x'), false);
  // 계절·축제 테마는 제목 낱말
  assert.equal(inFestivalTheme('봄꽃', ev('진해군항제 벚꽃축제', 'x', 'y'), 'x'), true);
  assert.equal(inFestivalTheme('가을 단풍', ev('내장산 단풍 축제', 'x', 'y'), 'x'), true);
  assert.equal(inFestivalTheme('겨울 눈·얼음', ev('화천 산천어 얼음나라', 'x', 'y'), 'x'), true);
  assert.equal(inFestivalTheme('먹거리', ev('영덕 대게 축제', 'x', 'y'), 'x'), true);
  assert.equal(inFestivalTheme('전통·역사', ev('경복궁 별빛야행', 'x', 'y'), 'x'), true);
  // '동굴'은 굴 축제가 아니고, '궁금'은 궁궐이 아님
  assert.equal(inFestivalTheme('먹거리', ev('광명동굴 빛축제', 'x', 'y'), 'x'), false);
  assert.equal(inFestivalTheme('전통·역사', ev('궁금한 과학 체험', 'x', 'y'), 'x'), false);
  assert.equal(inFestivalTheme('전통·역사', ev('[마포문화재단] 모닝 콘서트', 'x', 'y', '공연'), 'x'), false);
  assert.equal(inFestivalTheme('봄꽃', ev('크리스마스 빌리지 부산', 'x', 'y'), 'x'), false);
  assert.equal(inFestivalTheme('겨울 눈·얼음', ev('더 가든 음악회, 겨울밤을 물들이는 따뜻한 목소리', 'x', 'y', '공연'), 'x'), false);
  assert.equal(inFestivalTheme('겨울 눈·얼음', ev('광복로 겨울빛 트리축제', 'x', 'y'), 'x'), false);
  assert.equal(inFestivalTheme('가을 단풍', ev('가을 음악회', 'x', 'y', '공연'), 'x'), false);
  assert.equal(inFestivalTheme('빛축제', ev('광복로 겨울빛 트리축제', 'x', 'y', '축제'), 'x'), true);
});

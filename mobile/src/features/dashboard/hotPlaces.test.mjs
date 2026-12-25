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

const { bannerThemes, guideThemes, hotPlaceEvent, isClosedToday, naverMoreUrl, openSlot, placeArea, placeInfoLine, placeOpenText, tidyInfo } = await import('./hotPlaces.ts');

const day = '2026-12-21';
const center = { lat: 35.11, lng: 129.02 };
const place = (theme, rank, extra = {}) => ({ address: '부산 서구', id: `${theme}${rank}`, image: 'https://x/a.jpg', indoor: false, kind: theme, lat: center.lat + rank / 1000, lng: center.lng, rank, theme, title: `${theme}${rank}`, visits: 0, ...extra });
const cafe = (visits) => place('카페', visits, { indoor: true, rank: null, visits });
const many = (theme, from, count, extra) => Array.from({ length: count }, (_, index) => place(theme, from + index, extra));
const themes = (list, options = {}) => guideThemes(list, { center, day, home: false, outdoor: true, raining: false, ...options });
const shape = (list, options) => themes(list, options).map((theme) => `${theme.kind}:${theme.places.map((item) => item.label).join()}`);

test('테마는 지역에 많은 것부터 넷까지, 1곳뿐인 테마는 숨긴다', () => {
  const list = [...many('바닷가', 1, 3), ...many('산', 90, 2), place('전망 명소', 2), ...many('항구·시장', 20, 3), cafe(5), cafe(9), cafe(1)];
  // 3곳 넘는 테마가 먼저, 모자란 자리만 2곳짜리. 카페는 함께 간 횟수 순
  assert.deepEqual(shape(list), ['바닷가:바닷가1,바닷가2,바닷가3', '항구·시장:항구·시장20,항구·시장21,항구·시장22', '산:산90,산91', '카페:카페9,카페5,카페1']);
  assert.deepEqual(themes([]), []);
});

test('테마가 많으면 순위 높은 둘은 그대로, 셋째는 날마다 바뀐다', () => {
  const list = [...many('바닷가', 1, 3), ...many('산', 10, 3), ...many('숲·공원', 20, 3), ...many('놀거리', 30, 3), cafe(1), cafe(2), cafe(3)];
  const kinds = (on) => themes(list, { day: on }).map((theme) => theme.kind);
  const [today, tomorrow] = [kinds(day), kinds('2026-12-22')];
  for (const found of [today, tomorrow]) assert.deepEqual([found[0], found[1], found[3], found.length], ['바닷가', '산', '카페', 4]);
  assert.notEqual(today[2], tomorrow[2]);
});

test('내 지역은 가까운 곳, 검색한 지역은 방문 순위 먼저', () => {
  const list = [place('바닷가', 1, { lat: center.lat + 0.1 }), place('바닷가', 50, { lat: center.lat }), place('바닷가', 30, { lat: center.lat + 0.05 })];
  assert.deepEqual(shape(list), ['바닷가:바닷가1,바닷가30,바닷가50']);
  assert.deepEqual(shape(list, { home: true }), ['바닷가:바닷가50,바닷가30,바닷가1']);
});

test('날마다 앞순위 12곳 안에서 다른 3곳', () => {
  const list = many('바닷가', 1, 30);
  const days = Array.from({ length: 4 }, (_, index) => themes(list, { day: `2026-12-2${index}` })[0].places.slice(0, 3).map((item) => Number(item.label.slice(3))));
  assert.ok(days.every((found) => found.length === 3 && Math.max(...found) <= 12));
  assert.equal(new Set(days.flat()).size, 12);
  // 나머지도 빠짐없이 뒤에 이어짐
  assert.equal(new Set(themes(list)[0].places.map((item) => item.id)).size, 30);
});

test('비 오면 실내만, 비가 아닌데 실내가 없으면 바깥도', () => {
  const list = [...many('바닷가', 1, 3), ...many('전시·박물관', 40, 3, { indoor: true })];
  assert.deepEqual(themes(list, { outdoor: false }).map((theme) => theme.kind), ['전시·박물관']);
  assert.deepEqual(themes(many('바닷가', 1, 3), { outdoor: false, raining: true }), []);
  assert.deepEqual(themes(many('바닷가', 1, 3), { outdoor: false }).map((theme) => theme.kind), ['바닷가']);
});

test('네이버에서 더 보기는 지역과 테마로 지도 검색을 연다', () => {
  const query = (...args) => decodeURIComponent(naverMoreUrl(...args).split('/search/')[1]);
  assert.equal(query('카페', { city: '부산', name: '대신동', region: '서구' }), '부산 대신동 카페');
  assert.equal(query('바닷가', { city: '부산', name: '대신동', region: '서구' }), '부산 해수욕장');
  assert.equal(query('항구·시장', { city: '강원', name: '고성군 상리', region: '간성읍' }), '강원 고성군 시장');
  assert.equal(query('놀거리', undefined), '놀거리');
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
  assert.equal(placeOpenText({ hours: '05:00~20:00' }, '14:00'), '20:00까지');
  assert.equal(placeOpenText({ hours: '15:00 ~ 21:00' }, '14:00'), '15:00부터');
  assert.equal(placeOpenText({ hours: '상시 개방' }, '14:00'), '상시 개방');
  assert.equal(placeOpenText({ rest: '점포별로 상이함' }, '14:00'), '쉬는 날 다름');
  assert.equal(placeOpenText(undefined, '14:00'), undefined);
  assert.equal(tidyInfo(aquarium.fee), '대인(14세 이상) 32,000원 · 소인(36개월~초등학생) 27,500원 ※ 무료 36개월 미만');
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

test('옆으로 넘기면 테마를 돌아가며 모든 곳이 나오고 첫 장소는 날마다 바뀐다', () => {
  const list = [{ kind: '바닷가', places: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }, { kind: '카페', places: [{ id: 'd' }, { id: 'e' }] }];
  const ids = (day) => bannerThemes(list, day).map((theme) => theme.places.map((place) => place.id).join());
  assert.deepEqual(bannerThemes(list, day).map((theme) => theme.kind), ['바닷가', '카페', '바닷가', '카페', '바닷가']);
  assert.deepEqual(ids(day).sort(), ['a', 'b', 'c', 'd', 'e']);
  const days = ['2026-12-21', '2026-12-22', '2026-12-23'].map(ids);
  assert.deepEqual([...new Set(days.map(([sea]) => sea))].sort(), ['a', 'b', 'c']);
  assert.notEqual(days[0][1], days[1][1]);
});

test('오늘 문 닫은 곳은 같은 테마의 다음 장소로 바꾸고, 다 닫았으면 테마를 뺀다', () => {
  const list = themes([...many('산', 1, 3), ...many('바닷가', 11, 3)]);
  const first = bannerThemes(list, day)[0].places[0].id;
  const swapped = bannerThemes(list, day, (item) => item.id === first);
  assert.equal(swapped.length, 5);
  assert.ok(!swapped.some((theme) => theme.places[0].id === first));
  assert.notEqual(swapped[0].places[0].id, first);
  assert.deepEqual(bannerThemes(list, day, (item) => item.category === '산').map((theme) => theme.kind), ['바닷가', '바닷가', '바닷가']);
  assert.deepEqual(bannerThemes([], day), []);
});

test('운영 시간과 쉬는 요일로 오늘 갈 수 있는지 본다', () => {
  const museum = { hours: '10:00~18:00', rest: '매주 월요일(공휴일이면 다음 날)' };
  // 2026-12-21은 월요일, 22일은 화요일
  assert.equal(isClosedToday(museum, '2026-12-21', '11:00'), true);
  assert.equal(isClosedToday(museum, '2026-12-22', '17:00'), false);
  assert.equal(isClosedToday(museum, '2026-12-22', '18:00'), true);
  // 산책하기 좋은 13~15시에 갈 곳: 15시에 여는 곳은 빼고 14시에 여는 곳은 둠
  assert.equal(isClosedToday({ hours: '15:00~16:50' }, '2026-12-22', '13:00', '15:00'), true);
  assert.equal(isClosedToday({ hours: '14:00~20:00' }, '2026-12-22', '13:00', '15:00'), false);
  // 모르거나 늘 여는 곳, 쉬는 날을 단정할 수 없는 글은 빼지 않음
  for (const info of [undefined, {}, { hours: '상시 개방' }, { hours: '24시간 (매점 09:00~18:00)' }, { rest: '연중무휴' }, { rest: '첫째 주 월요일' }]) assert.equal(isClosedToday(info, '2026-12-21', '23:00'), false);
  // 자정을 넘기는 가게, 여름·겨울 시간이 다른 곳
  assert.equal(isClosedToday({ hours: '18:00~02:00' }, '2026-12-21', '23:00'), false);
  assert.equal(isClosedToday({ hours: '동절기 09:00~17:00 / 하절기 09:00~19:00' }, '2026-12-21', '18:00'), false);
});

test('추천 장소 일정은 여는 시간에 맞춘다', () => {
  const museum = { hours: '10:00~18:00', rest: '매주 월요일' };
  assert.deepEqual(openSlot(museum, { date: '2026-12-22', time: '09:00' }), { date: '2026-12-22', endTime: '11:00', time: '10:00' });
  assert.deepEqual(openSlot(museum, { date: '2026-12-22', time: '14:00' }), { date: '2026-12-22', endTime: '15:00', time: '14:00' });
  // 일요일 저녁이면 월요일(휴무)을 건너뛰고 화요일
  assert.deepEqual(openSlot(museum, { date: '2026-12-20', time: '19:00' }), { date: '2026-12-22', endTime: '11:00', time: '10:00' });
  assert.deepEqual(openSlot({ hours: '09:00~17:30' }, { date: '2026-12-22', time: '17:00' }), { date: '2026-12-22', endTime: '17:30', time: '17:00' });
  assert.deepEqual(openSlot(undefined, { date: '2026-12-22', time: '22:00' }), { date: '2026-12-22', endTime: '23:00', time: '22:00' });
});

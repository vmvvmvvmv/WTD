import assert from 'node:assert/strict';
import test from 'node:test';

const { dayPart, dueReminder, planBrief, spokenTime } = await import('./toduBrief.ts');

const at = (h, m = 0) => new Date(2026, 11, 14, h, m);
const plan = (o) => ({ canMove: false, done: false, id: o.title, weather: 'clear', ...o });

test('시간 읽기', () => {
  assert.equal(spokenTime('08:00'), '8시');
  assert.equal(spokenTime('14:30'), '오후 2시 30분');
  assert.equal(spokenTime('12:00'), '오후 12시');
  assert.equal(spokenTime('00:10'), '12시 10분');
});

test('일정 전 알림: 30분 안의 안 한 일정만, 한 번만', () => {
  const plans = [plan({ start: '08:00', title: '러닝', weather: 'rain' }), plan({ start: '09:00', title: '회의' })];
  assert.equal(dueReminder(plans, at(7, 20), new Set()), null);
  assert.deepEqual(dueReminder(plans, at(7, 40), new Set()), { id: '러닝', line: '20분 뒤 러닝이에요. 비 와요. 우산 챙기자냥!' });
  assert.equal(dueReminder(plans, at(7, 40), new Set(['러닝'])), null);
  assert.equal(dueReminder(plans, at(8, 1), new Set()), null);
  assert.equal(dueReminder([plan({ done: true, start: '08:00', title: '러닝' })], at(7, 50), new Set()), null);
  assert.equal(dueReminder(plans, at(8, 59), new Set(['러닝'])).line, '지금 회의예요. 잘 다녀오라냥!');
});

test('하루 요약: 다음 일정과 그때 날씨', () => {
  const plans = [plan({ start: '08:00', title: '러닝', weather: 'rain', canMove: true }), plan({ start: '15:00', title: '장보기' })];
  assert.equal(planBrief(plans, at(7)), '8시 러닝 때 비 와요. 시간 옮겨 볼래요?');
  assert.equal(planBrief(plans, at(9)), '오후 3시 장보기, 날씨 괜찮아요!');
  assert.equal(planBrief(plans, at(16)), null);
  assert.equal(planBrief([plan({ start: '10:00', title: '산책', weather: 'wind' })], at(7)), '10시 산책 때 바람 세요. 단단히 입자냥!');
});

test('하루 리듬', () => {
  assert.equal(dayPart(3), 'asleep');
  assert.equal(dayPart(7), 'morning');
  assert.equal(dayPart(13), 'day');
  assert.equal(dayPart(23), 'night');
  assert.equal(dayPart(0), 'night');
});

const { nyang } = await import('./toduBrief.ts');

test('고양이 말투', () => {
  assert.equal(nyang('20분 뒤 러닝이에요. 비 와요. 우산 챙겨요!'), '20분 뒤 러닝이야. 비 와. 우산 챙겨냥!');
  assert.equal(nyang('지금 회의예요. 잘 다녀오라냥!'), '지금 회의야. 잘 다녀오라냥!');
  assert.equal(nyang('골골… 더 해 줘요'), '골골… 더 해 달라냥');
  assert.equal(nyang('폴짝폴짝!'), '폴짝폴짝!');
  assert.equal(nyang('요리 좋아요~'), '요리 좋다냥~');
});

const { justFinished, outdoorWarning, praiseLine } = await import('./toduBrief.ts');

test('끝난 일정 칭찬: 보는 동안 끝난 것만, 한 번', () => {
  const seen = new Map();
  // 처음 볼 때 이미 끝난 일정은 칭찬 안 함
  assert.equal(justFinished([plan({ done: true, start: '08:00', title: '러닝' }), plan({ start: '15:00', title: '회의' })], seen), null);
  const done = justFinished([plan({ done: true, start: '08:00', title: '러닝' }), plan({ done: true, start: '15:00', title: '회의' })], seen);
  assert.equal(done?.title, '회의');
  assert.equal(justFinished([plan({ done: true, start: '15:00', title: '회의' })], seen), null);
  assert.equal(praiseLine(done, () => 0), '회의 끝! 수고했어요');
});

test('궂은 날 실외 일정: 3시간 안(30분 알림 전), 실외만, 한 번', () => {
  const plans = [
    plan({ kind: 'outdoor', start: '15:00', title: '러닝', weather: 'rain' }),
    plan({ kind: 'indoor', start: '14:00', title: '회의', weather: 'rain' }),
  ];
  assert.equal(outdoorWarning(plans, at(11, 30), new Set()), null);
  assert.deepEqual(outdoorWarning(plans, at(13, 0), new Set()), { id: '러닝', line: '오후 3시 러닝 때 비 와요. 실내에서 해 볼래요?' });
  assert.equal(outdoorWarning(plans, at(14, 45), new Set()), null);
  assert.equal(outdoorWarning(plans, at(13, 0), new Set(['러닝'])), null);
  const movable = [plan({ canMove: true, kind: 'outdoor', start: '15:00', title: '러닝', weather: 'snow' })];
  assert.equal(outdoorWarning(movable, at(13, 0), new Set())?.line, '오후 3시 러닝 때 눈 와요. 실내에서 하거나 시간 옮겨 볼래요?');
});

const { withClock } = await import('./toduBrief.ts');

test('끝나는 시각이 지나면 끝난 것으로', () => {
  const plans = [plan({ end: '22:43', start: '22:00', title: '낮잠' }), plan({ start: '23:00', title: '산책' })];
  assert.equal(withClock(plans, at(22, 42))[0].done, false);
  assert.equal(withClock(plans, at(22, 43))[0].done, true);
  assert.equal(withClock(plans, at(22, 43))[1].done, false);
});

test('고양이 말투: 반말 + 냥, 문장 끝만', () => {
  const cases = [
    ['끝났어요. 잠깐 쉬어요', '끝났어. 잠깐 쉬어냥'],
    ['점심은 먹었어요?', '점심은 먹었냥?'],
    ['안녕하세요! 저는 토두예요', '안녕! 나는 토두다냥'],
    ['배고파요… 그거 주면 안 돼요?', '배고파… 그거 주면 안 되냥?'],
    ['아직 깜깜해요. 조금 더 자도 돼요', '아직 깜깜해. 조금 더 자도 된다냥'],
    ['천둥이 쳐요! 오늘은 안에 있어요', '천둥이 쳐! 오늘은 안에 있다냥'],
    ['흐린 날엔 차 한 잔 어때요?', '흐린 날엔 차 한 잔 어떠냥?'],
    ['구름 낀 밤이에요. 담요 덮고 쉬어요', '구름 낀 밤이야. 담요 덮고 쉬어냥'],
    ['지금 회의예요. 다녀와요!', '지금 회의야. 다녀와냥!'],
    ['목도리 챙겨요. 제 귀도 시려요', '목도리 챙겨. 내 귀도 시려냥'],
    ['저도 좋아해요', '나도 좋아해냥'],
    ['저녁이에요. 수고 많았어요', '저녁이야. 수고 많았다냥'],
    ['비 와요! 저는 창가에서 빗소리 들을래요', '비 와! 나는 창가에서 빗소리 들을래냥'],
    ['산책하기 좋은 날이에요. 같이 나가자냥!', '산책하기 좋은 날이야. 같이 나가자냥!'],
    ['오후 3시 등산 때 비 와요. 오후 5시로 옮겨 볼래요?', '오후 3시 등산 때 비 와. 오후 5시로 옮겨 볼래냥?'],
    ['내일 9시 출근 때 눈 와요', '내일 9시 출근 때 눈 온다냥'],
    ['같이 놀자냥!', '같이 놀자냥!'],
  ];
  for (const [input, want] of cases) assert.equal(nyang(input), want);
});

test('오늘 한 알림·경고·완료 기억은 저장했다 그대로 돌아오고, 다른 날이거나 깨진 값이면 비어 있음', async () => {
  const { parseToduMemory, toduMemoryJson } = await import('./toduBrief.ts');
  const m = { reminded: new Set(['a']), seen: new Map([['a', false], ['b', true]]), warned: new Set(['b']) };
  const back = parseToduMemory(toduMemoryJson(m, '2026-12-15'), '2026-12-15');
  assert.deepEqual([...back.reminded], ['a']);
  assert.deepEqual([...back.warned], ['b']);
  assert.equal(back.seen.get('a'), false);
  assert.equal(parseToduMemory(toduMemoryJson(m, '2026-12-14'), '2026-12-15').reminded.size, 0);
  assert.equal(parseToduMemory('{깨짐', '2026-12-15').seen.size, 0);
  assert.equal(parseToduMemory(null, '2026-12-15').warned.size, 0);
});

const { packList, tomorrowBrief } = await import('./toduBrief.ts');

test('챙길 것: 그때 날씨로 우산·마스크·외투·물, 일정 전 알림에 붙음', () => {
  assert.deepEqual(packList(plan({ dust: true, temp: 3, weather: 'rain' })), ['우산', '마스크', '따뜻한 외투']);
  assert.deepEqual(packList(plan({ temp: 31 })), ['물']);
  assert.deepEqual(packList(plan({ temp: 15 })), []);
  const due = (o) => dueReminder([plan({ start: '08:00', title: '러닝', ...o })], at(7, 40), new Set()).line;
  assert.equal(due({ dust: true, weather: 'rain' }), '20분 뒤 러닝이에요. 비 와요. 우산이랑 마스크 챙기자냥!');
  assert.equal(due({ dust: true }), '20분 뒤 러닝이에요. 미세먼지 나빠요. 마스크 챙기자냥!');
  assert.equal(due({ temp: 2 }), '20분 뒤 러닝이에요. 따뜻한 외투 챙기자냥!');
  assert.equal(due({ temp: 2, weather: 'thunder' }), '20분 뒤 러닝이에요. 천둥 쳐요. 밖은 피하자냥!');
});

test('궂은 날 경고: 미세먼지도 보고, 괜찮은 시각이 있으면 그리로', () => {
  const warn = (o) => outdoorWarning([plan({ kind: 'outdoor', start: '15:00', title: '러닝', ...o })], at(13, 0), new Set())?.line;
  assert.equal(warn({ dust: true }), '오후 3시 러닝 때 미세먼지 나빠요. 마스크 챙기거나 실내에서 해 볼래요?');
  assert.equal(warn({ canMove: true, moveTo: '17:00', weather: 'rain' }), '오후 3시 러닝 때 비 와요. 오후 5시로 옮겨 볼래요?');
  assert.equal(warn({ canMove: true, moveTo: '17:30', dust: true, weather: 'rain' }), '오후 3시 러닝 때 비 와요. 오후 5시 30분으로 옮겨 볼래요?');
  assert.equal(planBrief([plan({ canMove: true, moveTo: '17:00', start: '15:00', title: '러닝', weather: 'rain' })], at(9)), '오후 3시 러닝 때 비 와요. 오후 5시로 옮겨 볼래요?');
});

test('내일 예고: 내일 첫 일정과 그때 날씨', () => {
  assert.equal(tomorrowBrief([]), null);
  assert.equal(tomorrowBrief([plan({ start: '14:00', title: '장보기' }), plan({ start: '09:00', title: '출근', weather: 'rain' })]), '내일 9시 출근 때 비 와요. 우산 챙기자냥!');
  assert.equal(tomorrowBrief([plan({ start: '09:00', title: '출근' })]), '내일 9시 출근, 날씨 괜찮아요!');
});

test('저녁 예고를 했는지도 오늘 기억에 남음', async () => {
  const { parseToduMemory, toduMemoryJson } = await import('./toduBrief.ts');
  const m = parseToduMemory(null, '2026-12-18');
  assert.equal(m.previewed, false);
  m.previewed = true;
  assert.equal(parseToduMemory(toduMemoryJson(m, '2026-12-18'), '2026-12-18').previewed, true);
  assert.equal(parseToduMemory(toduMemoryJson(m, '2026-12-18'), '2026-12-19').previewed, false);
});

test('혼잣말 예절: 말풍선 뒤 45초 안엔 안 하고, 하루 8번까지(날 바뀌면 0부터)', async () => {
  const { CHAT_GAP_MS, CHAT_PER_DAY, mayChat, parseToduMemory, toduMemoryJson } = await import('./toduBrief.ts');
  assert.equal(mayChat(0, 100000 - CHAT_GAP_MS + 1, 100000), false);
  assert.equal(mayChat(0, 100000 - CHAT_GAP_MS, 100000), true);
  assert.equal(mayChat(CHAT_PER_DAY, 0, 1e9), false);
  const m = parseToduMemory(null, '2026-12-18');
  m.chats = 3;
  assert.equal(parseToduMemory(toduMemoryJson(m, '2026-12-18'), '2026-12-18').chats, 3);
  assert.equal(parseToduMemory(toduMemoryJson(m, '2026-12-18'), '2026-12-19').chats, 0);
  m.briefs = 2;
  assert.equal(parseToduMemory(toduMemoryJson(m, '2026-12-18'), '2026-12-18').briefs, 2);
  assert.equal(parseToduMemory(toduMemoryJson(m, '2026-12-18'), '2026-12-19').briefs, 0);
});

test('실내 일정은 외투·물 대신 가는 길 챙길 것만, 숫자로 끝나는 이름도 조사가 맞는다', () => {
  assert.deepEqual(packList(plan({ dust: true, kind: 'indoor', temp: 3, weather: 'rain' })), ['우산', '마스크']);
  assert.deepEqual(packList(plan({ kind: 'indoor', temp: 33, weather: 'clear' })), []);
  const at = (h, m) => new Date(2026, 11, 19, h, m);
  const line = (title) => dueReminder([plan({ kind: 'indoor', start: '21:43', temp: 4, title, weather: 'cloudy' })], at(21, 13), new Set()).line;
  assert.equal(line('test8'), '30분 뒤 test8이에요. 잘 다녀오라냥!');
  assert.equal(line('회의2'), '30분 뒤 회의2예요. 잘 다녀오라냥!');
  assert.equal(line('모임10'), '30분 뒤 모임10이에요. 잘 다녀오라냥!');
});

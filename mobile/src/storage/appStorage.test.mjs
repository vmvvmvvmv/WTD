import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// 앱 저장소가 쓰는 expo 모듈을 메모리 가짜로 바꿔 끼웁니다.
globalThis.__files = new Map();
globalThis.__secure = new Map();
const fakeFileSystem = `
const files = globalThis.__files;
export const documentDirectory = 'file:///app/';
export async function getInfoAsync(path) { return { exists: files.has(path) || [...files.keys()].some((key) => key.startsWith(path + '/')) }; }
export async function makeDirectoryAsync() {}
export async function readAsStringAsync(path) { if (globalThis.__failRead?.has(path)) throw new Error('unreadable ' + path); await new Promise((resolve) => setTimeout(resolve, Math.random() * 5)); if (!files.has(path)) throw new Error('missing ' + path); return files.get(path); }
export async function writeAsStringAsync(path, value) { if (globalThis.__failWrite) throw new Error('disk full'); await new Promise((resolve) => setTimeout(resolve, Math.random() * 5)); files.set(path, value); }
export async function deleteAsync(path) { files.delete(path); }
export async function moveAsync({ from, to }) { if (files.has(to)) throw new Error('exists'); files.set(to, files.get(from)); files.delete(from); }
`;
const fakeSecureStore = `
const store = globalThis.__secure;
export async function getItemAsync(key) { return store.has(key) ? store.get(key) : null; }
export async function setItemAsync(key, value) { if (value.length > 2048) throw new Error('too large'); store.set(key, value); }
export async function deleteItemAsync(key) { store.delete(key); }
`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'expo-file-system/legacy') return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(fakeFileSystem)}` };
    if (specifier === 'expo-secure-store') return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(fakeSecureStore)}` };
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.')) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const storage = await import('./appStorage.ts');
const eventsFile = 'file:///app/app-storage/dust.calendar-events.json';
const event = (id) => ({ activityType: 'outdoor', date: '2026-10-11', id, sensitive: false, time: '10:00', title: `일정 ${id}` });

test('예전 SecureStore 일정을 처음 읽을 때 파일로 옮기고, 옮긴 뒤에 지운다', async () => {
  globalThis.__secure.set('dust.calendar-events', JSON.stringify([event('a')]));
  const state = await storage.loadStoredAppState();
  assert.deepEqual(state.calendarEvents.map((item) => item.id), ['a']);
  assert.ok(globalThis.__files.has(eventsFile));
  assert.equal(globalThis.__secure.has('dust.calendar-events'), false);
});

test('2KB가 넘는 일정도 저장되고, 빠르게 여러 번 저장하면 마지막 값이 남는다', async () => {
  const many = Array.from({ length: 60 }, (_, index) => event(`e${index}`));
  assert.ok(JSON.stringify(many).length > 2048);
  await Promise.all([storage.saveCalendarEvents([event('old')]), storage.saveCalendarEvents(many)]);
  const state = await storage.loadStoredAppState();
  assert.equal(state.calendarEvents.length, 60);
});

test('바꿔 끼우는 도중 꺼져 임시 파일만 남아도 값을 되살린다', async () => {
  globalThis.__files.delete(eventsFile);
  globalThis.__files.set(`${eventsFile}.tmp`, JSON.stringify([event('tmp')]));
  const state = await storage.loadStoredAppState();
  assert.deepEqual(state.calendarEvents.map((item) => item.id), ['tmp']);
});

test('튜토리얼은 처음 설치한 사람에게만 띄우고, 다 보면 다시 띄우지 않는다', async () => {
  globalThis.__files.clear();
  globalThis.__secure.clear();
  assert.equal((await storage.loadStoredAppState()).tutorialSeen, false);

  // 튜토리얼 중간에 앱을 꺼도(그 사이 지역은 자동 저장됨) 다음 실행 때 다시 띄운다.
  await storage.saveSelectedRegion({ city: '서울', region: '종로구' });
  assert.equal((await storage.loadStoredAppState()).tutorialSeen, false);

  await storage.saveTutorialSeen();
  assert.equal((await storage.loadStoredAppState()).tutorialSeen, true);

  // 튜토리얼이 생기기 전부터 쓰던 사람(저장된 지역이 있음)은 이미 본 것으로 친다.
  globalThis.__files.clear();
  await storage.saveSelectedRegion({ city: '서울', region: '종로구' });
  assert.equal((await storage.loadStoredAppState()).tutorialSeen, true);
});

test('캘린더 첫 방문 말풍선은 새로 설치한 사람에게 한 번만 띄운다', async () => {
  globalThis.__files.clear();
  globalThis.__secure.clear();
  assert.equal((await storage.loadStoredAppState()).calendarTipSeen, false);
  await storage.saveCalendarTipSeen();
  assert.equal((await storage.loadStoredAppState()).calendarTipSeen, true);

  // 튜토리얼이 생기기 전부터 쓰던 사람에게는 띄우지 않는다.
  globalThis.__files.clear();
  await storage.saveSelectedRegion({ city: '서울', region: '종로구' });
  assert.equal((await storage.loadStoredAppState()).calendarTipSeen, true);
});

test('푸시 토큰은 계속 SecureStore에 둔다', async () => {
  await storage.saveNotificationToken('ExponentPushToken[test]');
  assert.equal(globalThis.__secure.get('dust.notification-token'), 'ExponentPushToken[test]');
  assert.equal([...globalThis.__files.keys()].some((key) => key.includes('notification-token')), false);
});

test('작은 위젯 색·투명도는 크기마다 따로 저장하고, 이상한 값은 기본(자동·0%)으로', async () => {
  globalThis.__files.clear();
  globalThis.__secure.clear();
  assert.deepEqual(await storage.loadWidgetLooks(), {});
  await storage.saveWidgetLook('TodaySmallWidget', { opacity: 20, theme: 'dark' });
  await storage.saveWidgetLook('TodayLineWidget', { opacity: 33, theme: 'purple' });
  const looks = await storage.loadWidgetLooks();
  assert.deepEqual(looks.TodaySmallWidget, { opacity: 20, theme: 'dark' });
  assert.deepEqual(looks.TodayLineWidget, { opacity: 0, theme: 'weather' });
  assert.equal(looks.TodayWidget, undefined);
});

test('4×4 달력에서 넘긴 달은 그날만 유지하고, 날이 바뀌면 이번 달로 돌아온다', async () => {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await storage.saveWidgetMonthPrefs({ offset: -1, offsetDate: iso, opacity: 0, theme: 'light' });
  assert.equal((await storage.loadWidgetMonthPrefs()).offset, -1);
  await storage.saveWidgetMonthPrefs({ offset: -1, offsetDate: '2000-01-01', opacity: 0, theme: 'light' });
  assert.equal((await storage.loadWidgetMonthPrefs()).offset, 0);
  await storage.saveWidgetMonthPrefs({ offset: 2, opacity: 0, theme: 'light' });
  assert.equal((await storage.loadWidgetMonthPrefs()).offset, 0);
});

test('앱을 켤 때 일정 파일을 못 읽었으면, 새 일정을 넣을 때 다시 읽어 기존 일정과 합쳐 저장한다', async () => {
  globalThis.__files.set(eventsFile, JSON.stringify([event('kept')]));
  globalThis.__failRead = new Set([eventsFile]);
  const state = await storage.loadStoredAppState();
  assert.deepEqual(state.calendarEvents, []);
  // 백그라운드·앱은 이 표시를 보고 빈 목록으로 알림을 정리하거나 저장하지 않는다.
  assert.equal(state.calendarEventsUnreadable, true);
  // 아직 못 읽으면 저장하지 않고 기존 파일을 지킨다.
  assert.deepEqual(await storage.saveCalendarEvents([event('new')], true), { blocked: true });
  assert.deepEqual(JSON.parse(globalThis.__files.get(eventsFile)).map((item) => item.id), ['kept']);
  // 읽히게 되면 합쳐서 저장하고, 화면도 그 목록으로 바꾸게 알려 준다.
  globalThis.__failRead = new Set();
  const result = await storage.saveCalendarEvents([event('new')], true);
  assert.deepEqual(result.recovered.map((item) => item.id), ['kept', 'new']);
  assert.deepEqual(JSON.parse(globalThis.__files.get(eventsFile)).map((item) => item.id), ['kept', 'new']);
  assert.equal((await storage.loadStoredAppState()).calendarEventsUnreadable, false);
});

test('위젯·백그라운드가 일정 파일을 못 읽은 뒤에도, 앱에서 지운 일정은 되살아나지 않는다', async () => {
  globalThis.__files.set(eventsFile, JSON.stringify([event('a'), event('b')]));
  globalThis.__failRead = new Set();
  assert.equal((await storage.loadStoredAppState()).calendarEventsUnreadable, false);
  globalThis.__failRead = new Set([eventsFile]);
  await storage.loadStoredAppState();
  globalThis.__failRead = new Set();
  // 앱에서 b를 지움, 마지막 하나까지 지움
  assert.deepEqual(await storage.saveCalendarEvents([event('a')]), {});
  assert.deepEqual(JSON.parse(globalThis.__files.get(eventsFile)).map((item) => item.id), ['a']);
  await storage.saveCalendarEvents([]);
  assert.deepEqual(JSON.parse(globalThis.__files.get(eventsFile)), []);
});

test('저장 공간이 없어 일정을 못 쓰면 실패를 알리고, 알림 목록 저장은 오류를 던진다', async () => {
  globalThis.__failRead = new Set();
  globalThis.__files.set(eventsFile, JSON.stringify([event('a')]));
  globalThis.__failWrite = true;
  try {
    assert.deepEqual(await storage.saveCalendarEvents([event('a'), event('b')]), { failed: true });
    assert.deepEqual(await storage.saveCalendarEvents([event('b')], true), { failed: true });
    await assert.rejects(storage.saveCalendarNotificationIds(['n1']));
  } finally {
    globalThis.__failWrite = false;
  }
  // 기존 파일은 그대로, 다음 저장은 다시 된다.
  assert.deepEqual(JSON.parse(globalThis.__files.get(eventsFile)).map((item) => item.id), ['a']);
  assert.deepEqual(await storage.saveCalendarEvents([event('a'), event('b')]), {});
  await storage.saveCalendarNotificationIds(['n1']);
  assert.deepEqual(await storage.loadCalendarNotificationIds(), ['n1']);
});

test('화면에 못 올린 일정은 저장할 때 지우지 않고, 깨진 일정 파일은 덮어쓰기 전에 백업한다', async () => {
  globalThis.__failRead = new Set();
  const odd = { id: 'odd', title: '옛 일정', date: '2026-10-11', time: '10:00' }; // activityType 없음
  globalThis.__files.set(eventsFile, JSON.stringify([event('a'), odd]));
  assert.deepEqual((await storage.loadStoredAppState()).calendarEvents.map((item) => item.id), ['a']);
  assert.deepEqual(await storage.saveCalendarEvents([event('a'), event('b')]), {});
  assert.deepEqual(JSON.parse(globalThis.__files.get(eventsFile)), [event('a'), event('b'), odd]);

  const brokenFile = 'file:///app/app-storage/dust.calendar-events.broken.json';
  globalThis.__files.delete(brokenFile);
  globalThis.__files.set(eventsFile, '[{"id":"a",');
  assert.deepEqual(await storage.saveCalendarEvents([event('c')]), {});
  assert.equal(globalThis.__files.get(brokenFile), '[{"id":"a",');
  // 다음에 또 깨져도 처음 백업을 덮지 않는다.
  globalThis.__files.set(eventsFile, 'garbage');
  await storage.saveCalendarEvents([event('c')]);
  assert.equal(globalThis.__files.get(brokenFile), '[{"id":"a",');
  assert.deepEqual(JSON.parse(globalThis.__files.get(eventsFile)).map((item) => item.id), ['c']);
});

test('일정을 연달아 바꾸면 마지막에 바꾼 목록이 남는다(저장 전 읽기가 늦게 끝나도)', async () => {
  globalThis.__failRead = new Set();
  globalThis.__files.set(eventsFile, '[]');
  const lists = Array.from({ length: 12 }, (_, i) => Array.from({ length: i + 1 }, (_, j) => event('e' + j)));
  await Promise.all(lists.map((list) => storage.saveCalendarEvents(list)));
  assert.equal(JSON.parse(globalThis.__files.get(eventsFile)).length, 12);
});

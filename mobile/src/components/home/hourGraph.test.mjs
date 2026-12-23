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

const { clockText, hourGraphSummary, nightIconKind, skyBand, skyBandName, sunHours } = await import('./hourGraph.ts');

const at = (hour, isRainy = false, temperature = 7, label = isRainy ? '비' : '흐림') => ({ hour: `${String(hour).padStart(2, '0')}:00`, isRainy, label, temperature });

test('해 뜨고 지는 시각: 한국 겨울·여름', () => {
  const winter = sunHours('2026-12-19');
  assert.ok(winter.sunrise > 7.3 && winter.sunrise < 7.8, String(winter.sunrise));
  assert.ok(winter.sunset > 17.1 && winter.sunset < 17.5, String(winter.sunset));
  const summer = sunHours('2026-06-21');
  assert.ok(summer.sunrise > 5.0 && summer.sunrise < 5.4, String(summer.sunrise));
  assert.ok(summer.sunset > 19.7 && summer.sunset < 20.0, String(summer.sunset));
});

test('해 시각 글자: 지역 좌표를 따르고 60분이 나오지 않는다', () => {
  const text = (lat, lng) => { const sun = sunHours('2026-12-24', lat, lng); return `${clockText(sun.sunrise)}~${clockText(sun.sunset)}`; };
  assert.equal(text(35.11, 129.02), '7:29~17:17');
  assert.equal(text(33.5, 126.53), '7:35~17:31');
  assert.equal(clockText(7.999), '8:00');
});

test('하늘 띠: 비 > 해 뜰·질 녘(해 뜨고 지는 칸) > 밤 > 낮', () => {
  const winter = sunHours('2026-12-19');
  assert.equal(skyBand(at(13), winter), 'day');
  assert.equal(skyBand(at(13, true), winter), 'rain');
  assert.equal(skyBand(at(7), winter), 'dusk');
  assert.equal(skyBand(at(6), winter), 'night');
  assert.equal(skyBand(at(17), winter), 'dusk');
  assert.equal(skyBandName('dusk', 7, { sunrise: 7.5, sunset: 17.25 }), '일출 7:30');
  assert.equal(skyBandName('rain', 17, { sunrise: 7.5, sunset: 17.25 }), '일몰 17:15'); // 비가 와도 시각은 보임
  assert.equal(skyBandName('rain', 18, winter), '비');
  assert.equal(skyBand(at(18), winter), 'night');
  assert.equal(skyBand(at(21, true), winter), 'rain');
  const summer = sunHours('2026-06-21');
  assert.equal(skyBand(at(5), summer), 'dusk');
  assert.equal(skyBand(at(18), summer), 'day');
  assert.equal(skyBand(at(19), summer), 'dusk');
});

test('요약: 비 오는 구간과 최저·최고', () => {
  const points = [at(9, false, 7), at(12, false, 9), at(15, true, 8), at(17, true, 7), at(19, false, 5)];
  assert.deepEqual(hourGraphSummary(points), { headline: '15시~19시 비', kind: 'rain', range: '최저 5° · 최고 9°', rainy: true });
});

test('요약: 끝까지 오면 "부터", 지금 오면 "현재"', () => {
  assert.equal(hourGraphSummary([at(9), at(10, true), at(11, true)]).headline, '10시부터 비');
  assert.equal(hourGraphSummary([{ ...at(9, true), isCurrent: true }, at(10), at(11)]).headline, '현재~10시 비');
  assert.equal(hourGraphSummary([at(0, true), at(1), at(2)]).headline, '0시~1시 비'); // 다른 날 첫 칸은 지금이 아님
  assert.equal(hourGraphSummary([at(9), at(10, true, 0, '눈'), at(11)]).headline, '10시~11시 눈');
});

test('요약: 비 없고 기온 없으면 빈 범위', () => {
  assert.deepEqual(hourGraphSummary([{ hour: '09:00', isRainy: false, label: '맑음' }]), { headline: '', kind: null, range: '', rainy: false });
});

const { dateAtScroll, dayChangeMark, dayStartIndex } = await import('./hourGraph.ts');
// 오늘 22·23시 + 다음 날 0~5시.
const days = [['2026-12-20', 22], ['2026-12-20', 23], ...[0, 1, 2, 3, 4, 5].map((hour) => ['2026-12-21', hour])].map(([date]) => ({ date }));

test('여러 날 줄: 날을 고르면 그날 첫 칸으로, 없는 날은 맨 앞', () => {
  assert.equal(dayStartIndex(days, '2026-12-20'), 0);
  assert.equal(dayStartIndex(days, '2026-12-21'), 2);
  assert.equal(dayStartIndex(days, '2026-12-25'), 0);
});

test('여러 날 줄: 오늘 칸이 조금이라도 보이면 오늘, 다 넘어가면 다음 날', () => {
  // 칸 폭 60: 오늘은 0·1번 칸(22·23시), 다음 날 0시는 2번 칸(120부터).
  assert.equal(dateAtScroll(days, 0, 60), '2026-12-20');
  assert.equal(dateAtScroll(days, 119, 60), '2026-12-20'); // 23시 칸이 1px 남음
  assert.equal(dateAtScroll(days, 120, 60), '2026-12-21');
  assert.equal(dateAtScroll(days, 9999, 60), '2026-12-21');
  assert.equal(dateAtScroll([], 0, 60), undefined);
});

test('여러 날 줄: 날짜가 바뀌는 칸에만 날짜 글자', () => {
  assert.deepEqual(days.map((_, position) => dayChangeMark(days, position)), [null, null, '21일(월)', null, null, null, null, null]);
});

test('요약: 비가 그날 끝까지 오면 다음 날 그치는 시각까지', () => {
  const today = [{ ...at(22, true), isCurrent: true }, at(23, true)];
  const next = [0, 1, 2].map((hour) => ({ ...at(hour, true), dayPrefix: '내일 ' })).concat({ ...at(3), dayPrefix: '내일 ' });
  assert.equal(hourGraphSummary(today, next).headline, '현재~내일 3시 비');
  assert.equal(hourGraphSummary(today, next.slice(0, 3)).headline, '현재부터 비'); // 끝까지 안 그침
  assert.equal(hourGraphSummary(today).headline, '현재부터 비');
});

test('밤 시각의 맑음만 달로 바꾸고 계절마다 밤이 다르다', () => {
  const at = (hour, date = '2026-12-22', kind = 'clear') => nightIconKind(kind, date, hour);
  assert.deepEqual([0, 6, 7, 12, 17, 18, 20.5].map((hour) => at(hour)), ['clearNight', 'clearNight', 'clear', 'clear', 'clear', 'clearNight', 'clearNight']);
  assert.equal(at(18, '2026-06-21'), 'clear');
  assert.equal(at(21, '2026-06-21'), 'clearNight');
  assert.equal(at(22, '2026-12-22', 'cloudy'), 'cloudy');
});

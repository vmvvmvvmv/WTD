import assert from 'node:assert/strict';
import test from 'node:test';

const { parseNewsCache } = await import('./newsCache.ts');

test('저장한 뉴스는 그대로 돌아오고, 깨졌거나 모양이 다른 값은 버림', () => {
  const item = { description: '', link: 'https://a', publishedAt: '2026-12-15T09:00:00+09:00', source: 'KBS', title: '비' };
  const back = parseNewsCache(JSON.stringify({ at: 5, city: '부산', items: [item, { title: 1 }] }));
  assert.deepEqual(back, { at: 5, city: '부산', items: [item] });
  assert.equal(parseNewsCache('{깨짐'), null);
  assert.equal(parseNewsCache(JSON.stringify({ items: [] })), null);
  assert.equal(parseNewsCache(null), null);
});

import assert from 'node:assert/strict';
import test from 'node:test';

const { pickProps } = await import('./toduProps.ts');

test('날씨로 소품 고르기', () => {
  assert.deepEqual(pickProps({ dusty: false, rain: false, temperature: 15 }), []);
  assert.deepEqual(pickProps({ dusty: false, rain: true, temperature: 3 }), ['umbrella', 'scarf']);
  assert.deepEqual(pickProps({ dusty: true, rain: false, temperature: 15 }), ['mask']);
  assert.deepEqual(pickProps({ dusty: false, rain: false, temperature: 31 }), ['fan', 'tongue']);
  // 마스크를 쓰면 혀는 뺌
  assert.deepEqual(pickProps({ dusty: true, rain: false, temperature: 31 }), ['mask', 'fan']);
  // 기온을 모르면 목도리·부채 없음
  assert.deepEqual(pickProps({ dusty: false, rain: false }), []);
});

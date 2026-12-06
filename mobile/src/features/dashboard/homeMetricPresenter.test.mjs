import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// 앱 코드는 확장자 없이 import하므로, 테스트에서만 상대 경로를 .ts로 이어 줍니다.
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

const { humidityStatus, rainStatus, temperatureStatus, windStatus } = await import('./homeMetricPresenter.ts');

test('날씨 값은 좋음·나쁨 대신 체감 낱말로 보여 준다', () => {
  assert.equal(temperatureStatus(16).status, '선선함');
  assert.equal(temperatureStatus(-3).status, '매우 추움');
  assert.equal(temperatureStatus(33).status, '매우 더움');
  assert.equal(rainStatus(0).status, '비 없음');
  assert.equal(rainStatus(7).status, '많은 비');
  assert.equal(windStatus(2).status, '잔잔함');
  assert.equal(humidityStatus(85).status, '습함');
  assert.equal(humidityStatus(50).status, '쾌적');
  assert.equal(temperatureStatus(undefined).status, '확인 중');
});

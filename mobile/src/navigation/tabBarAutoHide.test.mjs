import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// react-native는 node에서 못 불러오므로 빈 것으로 바꿔 끼움(nextHidden만 시험)
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react-native') return { shortCircuit: true, url: 'data:text/javascript,export {}' };
    return nextResolve(specifier, context);
  },
});
const { contentBehind, contentBehindNow: readBehind, nextHidden, setContentBehind, tabBarOnContentSize, tabBarOnLayout } = await import('./tabBarAutoHide.ts');

test('토두 뒤에 글이 있는지: 맨 아래 빈 여백까지 내려가면 없음', () => {
  assert.equal(contentBehind(0, 800, 2000), true);
  assert.equal(contentBehind(1200, 800, 2000), false);
  assert.equal(contentBehind(0, 800, 700), false);
});

test('아래로 스크롤하면 숨고, 위로 올리면 보임', () => {
  assert.equal(nextHidden(false, 200, 100), true);
  assert.equal(nextHidden(true, 150, 200), false);
});

test('작은 움직임은 그대로, 맨 위 근처는 언제나 보임', () => {
  assert.equal(nextHidden(true, 204, 200), true);
  assert.equal(nextHidden(false, 196, 200), false);
  assert.equal(nextHidden(true, 5, 40), false);
  assert.equal(nextHidden(false, 10, 0), false);
});

test('스크롤 안 해도 화면·글 크기만으로 토두 뒤 글 있음을 앎', () => {
  setContentBehind(false);
  tabBarOnLayout({ nativeEvent: { layout: { height: 800 } } });
  tabBarOnContentSize(0, 2000);
  assert.equal(readBehind(), true);
  tabBarOnContentSize(0, 810);
  assert.equal(readBehind(), false);
});

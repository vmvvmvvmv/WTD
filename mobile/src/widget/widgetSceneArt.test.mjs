import assert from 'node:assert/strict';
import test from 'node:test';

const { widgetSceneArt } = await import('./widgetSceneArt.ts');

const radii = (svg) => [...svg.matchAll(/ r="([\d.]+)"/g)].map((match) => Number(match[1]));

test('좁은 위젯(2×2)도 구름 혹 크기는 넓은 위젯(4×2)과 같고 개수만 적다(옆으로 눌리지 않게)', () => {
  const narrow = radii(widgetSceneArt('cloudy', 175, 228, 22));
  const wide = radii(widgetSceneArt('cloudy', 368, 228, 22));
  assert.ok(narrow.length < wide.length);
  assert.ok(narrow.every((r) => wide.includes(r)));
});

test('그림은 위젯 크기 그대로 그리고, 같은 크기면 늘 같은 그림이다', () => {
  for (const scene of ['clear', 'cloudy', 'night', 'nightCloudy', 'rain', 'snow']) {
    const svg = widgetSceneArt(scene, 175, 354, 22);
    assert.match(svg, /^<svg [^>]*viewBox="0 0 175 354"/);
    assert.ok(svg.endsWith('</svg>'));
    assert.equal(svg, widgetSceneArt(scene, 175, 354, 22));
  }
});

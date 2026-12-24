// 전국 지도 페이지(WebView 안에서 도는 HTML). 시·군·구 모양을 캔버스에 그리고 손가락 이동·확대를 처리한다.
// 앱과 주고받는 약속: 앱 → window.setRegionValues(값), window.setMapMode, window.setForecast(고른 시각의 날씨, 현재면 null), window.focusStation, window.setSheetHeight(상세 창 높이) / 페이지 → 'station-selected', 바다 등 빈 곳을 누르면 'map-tapped'.
// 구를 누르면 아래에서 올라오는 창의 높이. 지도는 누른 곳이 그 위에 보이게 비켜 줌.
// 둥근 탭 바 아래로 들어간 24(TAB_BAR_CORNER)를 더한 값.
export const MAP_SHEET_HEIGHT = 286;

// 기온·미세먼지 색과 섞이지 않게 채도를 낮춘 바다색
export const MAP_SEA = '#A3B5CC';

export type RegionMapPageRegion = {
  box: number[];
  name: string;
  // 화면 좌표(약 km 단위) 고리들
  rings: number[][];
  // 글자 자리 [x, y, 반지름]
  spot: number[];
};
export type RegionMapPageCity = { dx: number; dy: number; name: string; region: number };
export type RegionMapPageValue = { color: string; icon?: string; text?: string; wet?: 'rain' | 'snow' };
export type RegionMapPageValues = {
  dust: (RegionMapPageValue | null)[];
  // 내 지역과 그 안에서 가운데 둘 자리
  me: { region: number; spot: number[] } | null;
  mode: 'dust' | 'weather';
  // 구마다 누르면 앱으로 보낼 자료
  stations: unknown[];
  weather: (RegionMapPageValue | null)[];
};

// 색 설명(왼쪽 아래): 칸마다 색(낮은 쪽·높은 쪽 끝)과 말, 다음 칸과의 경계 값
export type RegionMapPageLegend = { colors: [string, string]; edge?: string; label: string }[];
export type RegionMapPageNeighbor = { rings: number[][] };

// REGIONS·BORDERS·NEIGHBORS·LEGENDS·CITIES·ICONS·MAINLAND·PROJECT는 buildRegionMapPage가 앞에 넣어 준다.
const PAGE_SCRIPT = `
(function () {
  var MAX_SCALE = 45, CITY_SCALE = 1.7, NAVY = '#24477D', INK = '#1D2B4A', EMPTY = '#E6E9EE';
  var canvas = document.getElementById('map'), ctx = canvas.getContext('2d'), legend = document.getElementById('legend'), scale = document.getElementById('scale'), modeButtons = [].slice.call(legend.querySelectorAll('button'));
  var width = 1, height = 1, ratio = 1, legendLift = 0, minScale = 0.5, homeScale = 0.5;
  var view = { x: 0, y: 0, k: 1 }, values = null, mode = 'weather', selected = -1, placed = false, queued = false, motion = 0;
  var moving = false, settle = 0, sketch = null, SKETCH = { left: -300, top: -340, width: 600, height: 700, scale: 3.4 };
  // 이웃 나라는 꼭짓점이 성겨서 모서리만 둥글림
  NEIGHBORS.forEach(function (land) {
    land.path = new Path2D();
    land.rings.forEach(function (ring) {
      var n = ring.length;
      for (var i = 0; i < n; i += 2) {
        var x = ring[i], y = ring[i + 1], a = (i + n - 2) % n, b = (i + 2) % n;
        land.path[i ? 'lineTo' : 'moveTo'](x + (ring[a] - x) * 0.35, y + (ring[a + 1] - y) * 0.35);
        land.path.quadraticCurveTo(x, y, x + (ring[b] - x) * 0.35, y + (ring[b + 1] - y) * 0.35);
      }
      land.path.closePath();
    });
  });
  REGIONS.forEach(function (region) {
    var path = new Path2D();
    region.rings.forEach(function (ring) {
      path.moveTo(ring[0], ring[1]);
      for (var i = 2; i < ring.length; i += 2) path.lineTo(ring[i], ring[i + 1]);
      path.closePath();
    });
    region.path = path;
  });
  // 멀리서는 작은 섬(6km 안쪽)이 점처럼 뭉개져 테두리를 뺌
  var borders = new Path2D(), farBorders = new Path2D();
  BORDERS.forEach(function (line) {
    var path = new Path2D(), xs = line.filter(function (_, i) { return i % 2 === 0; }), ys = line.filter(function (_, i) { return i % 2 === 1; });
    path.moveTo(line[0], line[1]);
    for (var i = 2; i < line.length; i += 2) path.lineTo(line[i], line[i + 1]);
    borders.addPath(path);
    var closed = xs[0] === xs[xs.length - 1] && ys[0] === ys[ys.length - 1];
    if (!closed || Math.max(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys)) > 6) farBorders.addPath(path);
  });
  var icons = {};
  Object.keys(ICONS).forEach(function (kind) {
    var image = new Image();
    image.onload = redraw;
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ICONS[kind]);
    icons[kind] = image;
  });

  function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
  function limit(next) {
    var k = clamp(next.k, minScale, MAX_SCALE);
    // 축소할수록 나라가 화면 가운데로 모이게(끝까지 줄이면 정가운데)
    var room = Math.max(0, 1 - Math.pow(homeScale / k, 2)), roomX = 300 * room + 500 * Math.max(0, 1 - k / homeScale), roomY = 340 * room + (selected >= 0 ? SHEET / k : 0);
    return { x: clamp(next.x, MAINLAND[0] - roomX, MAINLAND[0] + roomX), y: clamp(next.y, MAINLAND[1] - roomY, MAINLAND[1] + roomY), k: k };
  }
  function redraw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; draw(); });
  }
  var forecast = null;
  function shown() { return !values ? [] : mode === 'weather' && forecast ? forecast : values[mode]; }
  function valueOf(index) { return shown()[index] || null; }
  function myRegion() { return values && values.me ? values.me.region : -1; }

  // 비·눈이 오는 구에 까는 빗줄기·눈송이. 기온 색이 비치게 가늘게, 전국이 보일 때는 작고 촘촘하게.
  var wetTiles = {};
  function wetPattern(kind, dark, k) {
    var far = k < CITY_SCALE, key = kind + dark + far + ratio, side = far ? 24 : 52;
    if (!wetTiles[key]) {
      var tile = document.createElement('canvas'), size = Math.round(side * ratio), pen = tile.getContext('2d'), gap = side / 4;
      tile.width = tile.height = size;
      pen.scale(size / side, size / side);
      pen.lineCap = 'round';
      for (var row = 0; row < 4; row += 1) for (var column = 0; column < 4; column += 1) {
        // 줄마다 엇갈리고 조금씩 흩어지게. 가장자리에 걸친 것은 반대쪽에도 그려 타일이 이어지게 함
        var jitter = ((column * 37 + row * 53) % 10) / 10 * gap * 0.5, x = column * gap + (row % 2 ? gap / 2 : 0) + jitter, y = row * gap + jitter;
        [-side, 0, side].forEach(function (dx) {
          [-side, 0, side].forEach(function (dy) {
            pen.beginPath();
            if (kind === 'rain') {
              var fall = far ? 4 : 9;
              pen.moveTo(x + dx + fall * 0.3, y + dy);
              pen.lineTo(x + dx, y + dy + fall);
              pen.strokeStyle = dark ? '#FFFFFF' : '#2F78D0';
              pen.lineWidth = far ? 1.2 : 1.6;
            } else {
              pen.arc(x + dx, y + dy, far ? 1.5 : 1.6 + (column + row) % 3 * 0.5, 0, Math.PI * 2);
              pen.fillStyle = '#FFFFFF';
              pen.fill();
              pen.strokeStyle = far ? '#5F7FB0' : '#7F9CC6';
              pen.lineWidth = 0.7;
            }
            pen.stroke();
          });
        });
      }
      wetTiles[key] = { pattern: ctx.createPattern(tile, 'repeat'), scale: side / size };
    }
    wetTiles[key].pattern.setTransform(new DOMMatrix().scale(wetTiles[key].scale / k));
    return wetTiles[key].pattern;
  }
  function paintRegions(target, indexes, k) {
    var me = myRegion();
    indexes.forEach(function (index) {
      var value = valueOf(index), path = REGIONS[index].path;
      target.fillStyle = index === me ? NAVY : value ? value.color : EMPTY;
      target.fill(path);
      if (value && value.wet) { target.fillStyle = wetPattern(value.wet, index === me, k); target.fill(path); }
      target.stroke(path);
    });
    // 시·도 경계와 해안선
    target.strokeStyle = '#5A7096';
    target.lineWidth = (k < CITY_SCALE ? 1.1 : 1.8) / k;
    target.stroke(k < CITY_SCALE ? farBorders : borders);
  }
  // 전국이 보일 때는 256곳을 매번 그리면 느려서, 움직이는 동안만 미리 그려 둔 그림을 늘였다 줄였다 한다(멈추면 다시 또렷하게).
  function sketchCanvas() {
    if (sketch) return sketch;
    sketch = document.createElement('canvas');
    sketch.width = SKETCH.width * SKETCH.scale;
    sketch.height = SKETCH.height * SKETCH.scale;
    var target = sketch.getContext('2d');
    target.setTransform(SKETCH.scale, 0, 0, SKETCH.scale, -SKETCH.left * SKETCH.scale, -SKETCH.top * SKETCH.scale);
    target.lineJoin = 'round';
    target.strokeStyle = '#FFFFFF';
    target.lineWidth = 0.4;
    paintRegions(target, REGIONS.map(function (_, index) { return index; }), homeScale);
    return sketch;
  }
  function keepMoving() {
    moving = true;
    clearTimeout(settle);
    settle = setTimeout(function () { moving = false; redraw(); }, 140);
  }

  function draw() {
    var k = view.k, left = view.x - width / 2 / k, top = view.y - height / 2 / k, right = left + width / k, bottom = top + height / k;
    var me = myRegion(), visible = [];
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(ratio * k, 0, 0, ratio * k, -left * k * ratio, -top * k * ratio);
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#DDE2E9';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1 / k;
    NEIGHBORS.forEach(function (land) { ctx.fill(land.path); ctx.stroke(land.path); });
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = (k < CITY_SCALE ? 0.5 : 1) / k;
    REGIONS.forEach(function (region, index) {
      var box = region.box;
      if (box[2] < left || box[0] > right || box[3] < top || box[1] > bottom) return;
      visible.push(index);
    });
    if (moving && k < CITY_SCALE) ctx.drawImage(sketchCanvas(), SKETCH.left, SKETCH.top, SKETCH.width, SKETCH.height);
    else paintRegions(ctx, visible, k);
    if (selected >= 0 && selected !== me) {
      ctx.strokeStyle = NAVY;
      ctx.lineWidth = 2.5 / k;
      ctx.stroke(REGIONS[selected].path);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.textAlign = 'center';
    var taken = [[45, height - 90 - legendLift, 45, 56], [66, height - 165 - legendLift, 66, 20]]; // 색 설명과 그 위 기온·미세먼지 자리
    // tries: 다른 글자와 겹치면 차례로 옮겨 볼 거리
    var put = function (index, name, x, y, strong, halo, tries) {
      var value = valueOf(index), text = value && value.text, icon = value && value.icon && icons[value.icon];
      var half = Math.max(16, name.length * (strong ? 13 : 11.5) / 2) + 1, tall = strong ? 20 : 15;
      if (!strong) {
        var free = (tries || [[0, 0]]).find(function (move) {
          return !taken.some(function (other) { return Math.abs(other[0] - x - move[0]) < other[2] + half && Math.abs(other[1] - y - move[1]) < other[3] + tall; });
        });
        if (!free) return;
        x += free[0]; y += free[1];
      }
      taken.push([x, y, half, tall]);
      var write = function (words, font, wx, wy) {
        ctx.font = font + ' sans-serif';
        // 무늬 위에서도 읽히게 글자 둘레를 두름
        if (halo || (value && value.wet)) { ctx.strokeStyle = strong ? NAVY : 'rgba(255,255,255,.9)'; ctx.lineWidth = strong ? 5 : 3; ctx.strokeText(words, wx, wy); }
        ctx.fillStyle = strong ? '#FFFFFF' : INK;
        ctx.fillText(words, wx, wy);
      };
      write(name, '600 ' + (strong ? 13 : 11.5) + 'px', x, text ? y - 3 : y + 4);
      if (!text) return;
      write(text, '700 ' + (strong ? 17 : 13.5) + 'px', x + (icon ? -6 : mode === 'weather' ? 2 : 0), y + (strong ? 14 : 11));
      if (icon && icon.complete && icon.naturalWidth) ctx.drawImage(icon, x + (strong ? 9 : 5), y + (strong ? 1 : -1), 14, 14);
    };
    var toX = function (x) { return (x - left) * k; }, toY = function (y) { return (y - top) * k; };
    if (k < CITY_SCALE) {
      // 내 위치 점
      if (values && values.me) {
        var dotX = toX(values.me.spot[0]), dotY = toY(values.me.spot[1]);
        ctx.beginPath();
        ctx.arc(dotX, dotY, 6, 0, Math.PI * 2);
        ctx.fillStyle = NAVY;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        taken.push([dotX, dotY, 7, 7]);
      }
      CITIES.forEach(function (city) {
        var spot = REGIONS[city.region].spot;
        put(city.region, city.name, toX(spot[0]) + city.dx, toY(spot[1]) + city.dy, false, true, [[0, 0], [0, -20], [24, 0], [-24, 0], [0, 20]]);
      });
      return;
    }
    if (me >= 0 && visible.indexOf(me) >= 0) {
      var mine = values.me.spot, name = REGIONS[me].name, mineX = toX(mine[0]), mineY = toY(mine[1]);
      if (mine[2] * k >= Math.max(13, name.length * 4.4)) put(me, name, mineX, mineY, true, false);
      else {
        // 글자가 안 들어갈 만큼 작으면 옆 구를 가리지 않게 핀만
        ctx.beginPath();
        ctx.moveTo(mineX, mineY);
        ctx.bezierCurveTo(mineX - 3, mineY - 7, mineX - 8, mineY - 10, mineX - 8, mineY - 16);
        ctx.arc(mineX, mineY - 16, 8, Math.PI, 0);
        ctx.bezierCurveTo(mineX + 8, mineY - 10, mineX + 3, mineY - 7, mineX, mineY);
        ctx.fillStyle = NAVY;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(mineX, mineY - 16, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        taken.push([mineX, mineY - 12, 9, 13]);
      }
    }
    // 글자 자리가 화면 밖인 넓은 지역은 보이는 부분의 가운데쯤에 적는다.
    var onScreen = function (region) {
      var sx = toX(region.spot[0]), sy = toY(region.spot[1]);
      if (sx > 24 && sx < width - 24 && sy > 150 && sy < height - 40) return [sx, sy];
      var box = region.box, x0 = Math.max(32, toX(box[0])), x1 = Math.min(width - 32, toX(box[2])), y0 = Math.max(165, toY(box[1])), y1 = Math.min(height - 60, toY(box[3]));
      var hits = [], sumX = 0, sumY = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (var x = x0; x <= x1; x += 22) for (var y = y0; y <= y1; y += 22) {
        if (ctx.isPointInPath(region.path, left + x / k, top + y / k)) { hits.push([x, y]); sumX += x; sumY += y; }
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (hits.length < 8) return null;
      sumX /= hits.length; sumY /= hits.length;
      return hits.reduce(function (a, b) { return Math.hypot(b[0] - sumX, b[1] - sumY) < Math.hypot(a[0] - sumX, a[1] - sumY) ? b : a; });
    };
    visible.filter(function (index) { return index !== me && REGIONS[index].spot[2] * k >= 9.5; })
      .sort(function (a, b) { return (b === selected) - (a === selected) || REGIONS[b].spot[2] - REGIONS[a].spot[2]; })
      .forEach(function (index) {
        var at = onScreen(REGIONS[index]);
        if (at) put(index, REGIONS[index].name, at[0], at[1], false, false);
      });
  }

  function resize() {
    width = window.innerWidth || 1;
    height = window.innerHeight || 1;
    ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    // 가장 멀리: 울릉도·백령도를 뺀 본토와 제주가 다 보이는 정도
    homeScale = Math.min(width * 0.94 / 330, height * 0.72 / 620);
    // 더 줄이면 이웃 나라까지
    minScale = homeScale * 0.42;
    if (placed) view = limit(view); else place();
    redraw();
  }
  // 그 지역 글자가 들어갈 만큼의 배율
  function closeUp(spot) {
    return clamp(15 / spot[2], CITY_SCALE + 0.1, 14);
  }
  function place() {
    if (width < 2 || height < 2) return;
    if (values && values.me) {
      var spot = values.me.spot;
      view = limit({ x: spot[0], y: spot[1], k: closeUp(spot) });
      placed = true;
    } else {
      view = { x: MAINLAND[0], y: MAINLAND[1], k: homeScale };
    }
  }
  function animate(target) {
    cancelAnimationFrame(motion);
    placed = true;
    var from = view, to = limit(target), begin = performance.now();
    var step = function (now) {
      var t = clamp((now - begin) / 320, 0, 1), e = 1 - Math.pow(1 - t, 3);
      keepMoving();
      view = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k * Math.pow(to.k / from.k, e) };
      draw();
      if (t < 1) motion = requestAnimationFrame(step);
    };
    motion = requestAnimationFrame(step);
  }
  // reach: 해안선 바깥 몇 km까지 그 구로 볼지
  function regionAt(x, y, reach) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var best = -1, near = Infinity;
    for (var i = 0; i < REGIONS.length; i += 1) {
      var region = REGIONS[i], box = region.box;
      if (x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3] && ctx.isPointInPath(region.path, x, y)) return i;
      var distance = Math.hypot(region.spot[0] - x, region.spot[1] - y) - region.spot[2];
      if (distance < near) { near = distance; best = i; }
    }
    return near < reach ? best : -1;
  }
  var lastPick = { index: -1, time: 0 };
  // 아래 창이 올라와도 보이는 자리의 가운데 높이
  function clearMiddle() { return (170 + height - SHEET) / 2; }
  function pick(index) {
    var now = Date.now();
    if (lastPick.index === index && now - lastPick.time < 1000) return;
    lastPick = { index: index, time: now };
    selected = index;
    redraw();
    if (values && values.stations[index] && window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'station-selected', station: values.stations[index] }));
  }

  window.setMapMode = function (next) {
    mode = next; sketch = null;
    modeButtons.forEach(function (button) { button.setAttribute('aria-pressed', String(button.value === next)); });
    showLegend(); redraw();
  };
  modeButtons.forEach(function (button) {
    button.addEventListener('click', function () { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map-mode', mode: button.value })); });
  });
  // 높은 값이 위로 가게 쌓고, 비·눈이 오는 곳이 있으면 그 색도 밑에
  function showLegend() {
    var parts = LEGENDS[mode], wet = shown().map(function (value) { return value && value.wet; });
    scale.innerHTML = '<section>' + parts.map(function (part, index) {
      var from = index ? parts[index - 1].edge : '';
      return '<div><i style="background:linear-gradient(0deg,' + part.colors.join(',') + ')"></i>' + part.label + (from ? ' <b>' + from + '~</b>' : '') + '</div>';
    }).reverse().join('') + '</section>' + [['rain', '비'], ['snow', '눈']].filter(function (kind) { return wet.indexOf(kind[0]) >= 0; })
      .map(function (kind) { return '<div class="wet"><i class="' + kind[0] + '"></i>' + kind[1] + '</div>'; }).join('');
  }
  // 상세 창이 올라오면 범례도 그 위로. 작은 화면에서는 검색창(아래 끝 80) 뒤로 들어가지 않는 데까지만
  window.setSheetHeight = function (sheet) {
    legendLift = Math.max(0, Math.min(sheet - 26, legend.offsetTop - 80));
    legend.style.transform = 'translateY(' + -legendLift + 'px)';
    redraw();
  };
  window.clearRegionSelection = function () {
    lastPick.index = -1;
    if (selected < 0) return;
    selected = -1;
    animate(view); // 창 때문에 밀려 있던 지도를 제자리로
  };
  window.setForecast = function (next) { forecast = next; sketch = null; showLegend(); redraw(); };
  window.setRegionValues = function (next) {
    values = next;
    window.setMapMode(next.mode);
    if (!placed) place();
    if (window.__pendingFocusStation) { var waiting = window.__pendingFocusStation; window.__pendingFocusStation = null; window.focusStation(waiting); }
    redraw();
  };
  window.focusStation = function (target) {
    if (!values) { window.__pendingFocusStation = target; return; }
    var point = PROJECT(target.lng, target.lat), index = regionAt(point[0], point[1], 5);
    if (index < 0) return;
    if (lastPick.index === index && Date.now() - lastPick.time < 1000) return;
    var spot = index === myRegion() ? values.me.spot : REGIONS[index].spot;
    var k = closeUp(spot);
    pick(index);
    animate({ x: spot[0], y: spot[1] + (height / 2 - clearMiddle()) / k, k: k });
  };

  // 손가락: 하나는 이동(놓으면 조금 미끄러짐), 둘은 확대·축소, 가만히 떼면 고르기, 두 번 두드리면 확대
  var fingers = null, moved = false, speed = { x: 0, y: 0, time: 0 }, lastTap = { time: 0, x: 0, y: 0 }, tapTimer = 0;
  function read(event) {
    var a = event.touches[0], b = event.touches[1];
    return b ? { n: 2, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) } : { n: 1, x: a.clientX, y: a.clientY, d: 1 };
  }
  function worldAt(x, y) { return [view.x + (x - width / 2) / view.k, view.y + (y - height / 2) / view.k]; }
  function zoomAt(x, y, k, dx, dy) {
    var at = worldAt(x - dx, y - dy), next = clamp(k, minScale, MAX_SCALE);
    return limit({ x: at[0] - (x - width / 2) / next, y: at[1] - (y - height / 2) / next, k: next });
  }
  canvas.addEventListener('touchstart', function (event) {
    event.preventDefault();
    cancelAnimationFrame(motion);
    if (event.touches.length === 1) { moved = false; speed = { x: 0, y: 0, time: performance.now() }; } else moved = true;
    fingers = read(event);
  }, { passive: false });
  canvas.addEventListener('touchmove', function (event) {
    event.preventDefault();
    if (!fingers) return;
    var next = read(event), now = performance.now();
    if (next.n !== fingers.n) { fingers = next; return; }
    var dx = next.x - fingers.x, dy = next.y - fingers.y;
    if (!moved && Math.hypot(dx, dy) < 8) return;
    if (!moved) { moved = true; fingers = next; return; }
    placed = true;
    keepMoving();
    view = zoomAt(next.x, next.y, view.k * next.d / fingers.d, dx, dy);
    var gap = Math.max(1, now - speed.time);
    speed = { x: speed.x * 0.4 + dx / gap * 0.6, y: speed.y * 0.4 + dy / gap * 0.6, time: now };
    fingers = next;
    redraw();
  }, { passive: false });
  function end(event) {
    event.preventDefault();
    if (event.touches.length) { fingers = read(event); speed = { x: 0, y: 0, time: performance.now() }; return; }
    var last = fingers;
    fingers = null;
    if (!last || event.type === 'touchcancel') return;
    var now = performance.now();
    if (moved) {
      if (now - speed.time < 60 && Math.hypot(speed.x, speed.y) > 0.15) glide(speed.x, speed.y);
      return;
    }
    clearTimeout(tapTimer);
    if (now - lastTap.time < 280 && Math.hypot(last.x - lastTap.x, last.y - lastTap.y) < 30) {
      lastTap.time = 0;
      animate(zoomAt(last.x, last.y, view.k * 2, 0, 0));
      return;
    }
    lastTap = { time: now, x: last.x, y: last.y };
    var at = worldAt(last.x, last.y);
    tapTimer = setTimeout(function () {
      var index = regionAt(at[0], at[1], Math.min(5, 14 / view.k));
      if (index < 0) {
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map-tapped' }));
        return;
      }
      pick(index);
      if (last.y > height - SHEET - 40) animate({ x: view.x, y: view.y + (last.y - clearMiddle()) / view.k, k: view.k });
    }, 280);
  }
  canvas.addEventListener('touchend', end, { passive: false });
  canvas.addEventListener('touchcancel', end, { passive: false });
  function glide(vx, vy) {
    var before = performance.now();
    var step = function (now) {
      var gap = Math.min(40, now - before);
      before = now;
      keepMoving();
      view = limit({ x: view.x - vx * gap / view.k, y: view.y - vy * gap / view.k, k: view.k });
      var slow = Math.pow(0.995, gap);
      vx *= slow; vy *= slow;
      draw();
      if (Math.hypot(vx, vy) > 0.02) motion = requestAnimationFrame(step);
    };
    motion = requestAnimationFrame(step);
  }

  window.addEventListener('resize', resize);
  resize();
  if (window.__regionValues) window.setRegionValues(window.__regionValues);
  if (window.__forecast) window.setForecast(window.__forecast);
})();
`;

// 고른 쪽 밑줄은 탭 바와 같은 물결
const MODE_BUTTONS = [['weather', '기온'], ['dust', '미세먼지']].map(([mode, name]) => `<button type="button" value="${mode}" aria-label="${name} 지도 보기">${name}<svg width="26" height="6" viewBox="0 0 26 6"><path d="M2 3.6Q8 1.6 13 3T24 2.6" fill="none" stroke="#304F80" stroke-linecap="round" stroke-width="2.6"/></svg></button>`).join('');

export function buildRegionMapPage({ borders, cities, icons, legends, mainland, neighbors, project, regions }: {
  // 시·도 테두리(경계선과 해안선)
  borders: number[][];
  cities: RegionMapPageCity[];
  icons: Record<string, string>;
  legends: Record<'dust' | 'weather', RegionMapPageLegend>;
  mainland: number[];
  neighbors: RegionMapPageNeighbor[];
  // 경위도 → 화면 좌표 식(페이지 안에서도 같은 식을 쓰게 문자열로)
  project: string;
  regions: RegionMapPageRegion[];
}) {
  const data = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>
html,body{margin:0;height:100%;overflow:hidden;background:${MAP_SEA};-webkit-tap-highlight-color:transparent;user-select:none}
canvas{display:block;touch-action:none}
#legend{transition:transform .2s ease-out;position:fixed;left:12px;bottom:36px;color:#1D2B4A;font:600 9.5px/13px sans-serif;pointer-events:none;white-space:nowrap;text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff}
#legend button{position:relative;height:40px;margin:0 0 2px;padding:0 8px;border:0;background:none;color:#3E4A63;font:600 13px sans-serif;text-shadow:inherit;pointer-events:auto;-webkit-tap-highlight-color:transparent}
#legend button:first-child{margin-left:-8px}
#legend button[aria-pressed=true]{color:#304F80;font-weight:700}
#legend button svg{display:none;position:absolute;left:50%;bottom:3px;margin-left:-13px}
#legend button[aria-pressed=true] svg{display:block}
/* 기온(일곱 줄)·미세먼지(네 줄)를 바꾸거나 비 표시가 생겨도 위 글자가 제자리에 있게 */
#scale{min-height:109px}
/* 지도와 같은 색 칸이 묻히지 않게 띠 둘레에 흰 선 */
#scale section{position:relative}
#scale section::before{content:'';position:absolute;left:-1.5px;top:-1.5px;bottom:-1.5px;width:12px;border-radius:3px;background:#fff;box-shadow:0 0 2px rgba(20,40,79,.33)}
#scale div{display:flex;align-items:center;height:13px}
#legend b{margin-left:3px;font-weight:500}
#legend i{position:relative;width:9px;height:13px;margin-right:6px}
#legend section div:first-child i{border-radius:2px 2px 0 0}#legend section div:last-child i{border-radius:0 0 2px 2px}
#legend .wet{margin-top:5px}
#legend .wet i{height:9px;border-radius:1px;box-shadow:0 0 0 1.5px #fff,0 0 2px 1.5px rgba(20,40,79,.33)}
#legend .rain{background:repeating-linear-gradient(107deg,#2F78D0 0 1.3px,#fff 1.3px 3.4px)}#legend .snow{background:radial-gradient(circle at 2.2px 2.2px,#fff 1.4px,transparent 1.6px) 0 0/4.5px 4.5px #7F9CC6}
</style></head><body><canvas id="map"></canvas><div id="legend">${MODE_BUTTONS}<div id="scale"></div></div><script>
var PROJECT=${project},SHEET=${MAP_SHEET_HEIGHT},SEA='${MAP_SEA}',NEIGHBORS=${data(neighbors)},BORDERS=${data(borders)},LEGENDS=${data(legends)},REGIONS=${data(regions)},CITIES=${data(cities)},ICONS=${data(icons)},MAINLAND=${data(mainland)};${PAGE_SCRIPT}</script></body></html>`;
}

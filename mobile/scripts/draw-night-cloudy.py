# 흐린 밤 그림: 밤 그림(별·달)에서 별과 달을 지우고 하늘을 조금 잿빛으로, 위쪽에 짙은 구름을 더 깐다.
# 실행: python scripts/draw-night-cloudy.py  (mobile 폴더에서)
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

def clean(path_in, path_out, clouds):
    im = Image.open(path_in).convert('RGB'); a = np.asarray(im).astype(float); H, W, _ = a.shape
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    yellow = (r > 120) & (r > b * 0.9)  # 별·달(노랑)
    mask = yellow.copy()
    ys, xs = np.nonzero(yellow)
    # 달: 노란 점이 가장 많이 모인 곳 둘레의 짙은 원(달 그림자)까지 지운다.
    if len(xs):
        hist = np.zeros((H // 20 + 1, W // 20 + 1)); np.add.at(hist, (ys // 20, xs // 20), 1)
        cy, cx = np.unravel_index(hist.argmax(), hist.shape); cy, cx = cy * 20 + 10, cx * 20 + 10
        R = int(H * 0.27); yy, xx = np.mgrid[0:H, 0:W]
        mask |= ((yy - cy) ** 2 + (xx - cx) ** 2 < R * R) & (b < 200) & (yy < cy + R)
    mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
    out = a.copy()
    for y in range(H):
        row = a[y][~mask[y]]
        if len(row) == 0: continue
        sky = np.median(row, axis=0)
        # 구름 줄(아래쪽)은 그 줄의 중앙값이 구름색이라 잘못 칠할 수 있어, 왼쪽 끝 색(하늘)을 쓴다.
        out[y][mask[y]] = a[y][0] if y > H * 0.45 else sky
    gray = np.array([58, 70, 92], float)
    out = out * 0.82 + gray * 0.18  # 흐린 밤은 조금 잿빛
    o = Image.fromarray(out.clip(0, 255).astype(np.uint8)).convert('RGBA')
    L = Image.new('RGBA', o.size, (0, 0, 0, 0)); d = ImageDraw.Draw(L)
    for (fx, fy, fs, col) in clouds:
        x, y, s = fx * W, fy * H, fs * H
        for dx, dy, rr in [(0, 0, 1), (0.9, -0.35, 1.25), (1.9, 0, 0.95), (0.95, 0.25, 1.0), (2.7, 0.15, 0.8)]:
            rr *= s; d.ellipse([x + dx * s - rr, y + dy * s - rr, x + dx * s + rr, y + dy * s + rr], fill=col)
    o.alpha_composite(L)
    o.convert('RGB').save(path_out, optimize=True)

C1, C2 = (44, 66, 104, 255), (52, 76, 116, 255)
clouds = [(0.05, 0.18, 0.09, C1), (0.55, 0.12, 0.08, C1), (0.30, 0.33, 0.10, C2), (0.75, 0.38, 0.09, C2)]
clean('assets/home-banner-night.png', 'assets/home-banner-night-cloudy.png', clouds)
clean('assets/widget/widget-bg-night.png', 'assets/widget/widget-bg-night-cloudy.png', clouds)
print('done')

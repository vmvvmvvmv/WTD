# 작은 위젯 바탕 그림(widget-bg-*.png)에서 하늘 단색을 빼 '그림만' 남긴 투명 PNG(widget-art-*.png)를 만든다.
# 위젯은 하늘색 판(투명도 적용) 위에 이 그림을 올린다. 투명도 0%면 원래 그림과 똑같이 보인다(색을 알파로 바꾸는 방식).
import sys
import numpy as np
from PIL import Image

SCENES = {'clear': '#BFDDB0', 'cloudy': '#5A9BE0', 'night': '#0E2A57', 'night-cloudy': '#152F57', 'rain': '#214385', 'snow': '#A9C6E3'}
root = sys.argv[1] if len(sys.argv) > 1 else 'assets/widget'
for scene, hex_color in SCENES.items():
    c = np.asarray(Image.open(f'{root}/widget-bg-{scene}.png').convert('RGB'), dtype=np.float64)
    b = np.array([int(hex_color[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)
    up = np.where(c > b, (c - b) / np.maximum(255 - b, 1e-6), 0)
    down = np.where(c < b, (b - c) / np.maximum(b, 1e-6), 0)
    alpha = np.clip(np.max(np.maximum(up, down), axis=2), 0, 1)
    safe = np.where(alpha > 0, alpha, 1)[..., None]
    fg = np.clip(b + (c - b) / safe, 0, 255)
    out = np.dstack([fg, alpha * 255]).round().astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(f'{root}/widget-art-{scene}.png', optimize=True)
    # 검산: 하늘색 위에 다시 얹으면 원래 그림과 같아야 한다.
    back = (out[..., :3] * (out[..., 3:] / 255) + b * (1 - out[..., 3:] / 255))
    err = np.abs(back - c).max()
    assert err <= 2, (scene, err)
    print(scene, 'max error', round(err, 2))

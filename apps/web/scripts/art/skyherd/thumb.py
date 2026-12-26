"""The picture on the home page: the great bird with her shepherd, banking.

  node thumb.mjs <bird.json> && python thumb.py <bird.json> <bird-colour-2k.webp> <out.webp>
"""

import json
import sys

import numpy as np
from PIL import Image

MODEL, COLOUR, OUT = sys.argv[1:4]
d = json.load(open(MODEL))
v = np.array(d["o"]).reshape(-1, 3)
uv = np.array(d["uv"]).reshape(-1, 2)
shade = np.array(d["col"]).reshape(-1, 3)
t = np.array(d["idx"]).reshape(-1, 3)
tex = (np.asarray(Image.open(COLOUR).convert("RGB")) / 255.0) ** 2.2
W, H, S = 320, 240, 4


def turn(p, axis, deg):
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    i, j = [(1, 2), (2, 0), (0, 1)][axis]
    q = p.copy()
    q[:, i], q[:, j] = c * p[:, i] - s * p[:, j], s * p[:, i] + c * p[:, j]
    return q


# Wings lifted in a glide, tips most.
out = np.maximum(np.abs(v[:, 0]) - 0.4, 0)
v = v + np.stack([-np.sign(v[:, 0]) * 0.012 * out**2, 0.055 * out**1.7, np.zeros(len(v))], 1)
# She flies towards -z: turned to come past us, banked, seen from a little above.
v = turn(turn(turn(v, 2, 20), 1, 148), 0, 24)
n = np.zeros_like(v)
f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
for k in range(3):
    np.add.at(n, t[:, k], f)
n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
lo, hi = v[:, :2].min(0), v[:, :2].max(0)
k = min(W * 0.96 / (hi[0] - lo[0]), H * 0.92 / (hi[1] - lo[1])) * S
xy = (v[:, :2] - (lo + hi) / 2) * k * (1, -1) + (W * S / 2, H * S / 2)

deep = np.full((H * S, W * S), -1e9)
img = np.zeros((H * S, W * S, 4))
sun = np.array([-0.45, 0.75, 0.5]) / np.linalg.norm([-0.45, 0.75, 0.5])
for tri in t:
    a, b, c = xy[tri]
    x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0)
    x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, (W * S, H * S))
    area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if x1 <= x0 or y1 <= y0 or abs(area) < 1e-9:
        continue
    X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
    w1 = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / area
    w2 = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / area
    w = np.stack([1 - w1 - w2, w1, w2], -1)
    z = w @ v[tri, 2]
    on = (w.min(-1) >= -1e-6) & (z > deep[y0:y1, x0:x1])
    if not on.any():
        continue
    w = w[on]
    m = w @ n[tri]
    m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
    # Feathers are thin: lit from whichever side we see.
    m *= np.where(m[:, 2:] < 0, -1, 1)
    q = w @ uv[tri]
    c4 = tex[(q[:, 1] % 1 * tex.shape[0]).astype(int) % tex.shape[0], (q[:, 0] % 1 * tex.shape[1]).astype(int) % tex.shape[1]]
    lit = 1.75 * np.maximum(m @ sun, 0)[:, None] * (1, 0.95, 0.86) + 0.62 * (0.6 + 0.4 * m[:, 1:2]) * (0.86, 0.95, 1.08)
    deep[y0:y1, x0:x1][on] = z[on]
    img[y0:y1, x0:x1][on] = np.concatenate([c4 * lit * (w @ shade[tri])[:, :1] ** 0.6, np.ones((len(w), 1))], 1)
small = img.reshape(H, S, W, S, 4).mean((1, 3))
a = small[..., 3:]
rgb = np.clip(small[..., :3] / np.maximum(a, 1e-6), 0, 1) ** (1 / 2.2)
Image.fromarray((np.concatenate([rgb, a], -1) * 255).round().astype("uint8")).save(OUT, quality=88)

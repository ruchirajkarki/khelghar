"""The sand and skin close up: small tiling pictures.

  run.sh textures.py <raw folder> <photo folder>

ripple: wind ripples, from Poly Haven's photo-scan aerial_beach_01 (CC0).
grain:  uneven tone of real sand, from dense_sand and aerial_beach_02 (CC0).
fur:    short hair combed along x, light on the tips, ours.
hide:   the finest wrinkles of old skin, ours.
"""

import sys

import numpy as np
from kit import *
from scipy.ndimage import gaussian_filter

RAW, PHOTOS = sys.argv[1:3]


def load(name, size):
    im = Image.open(f"{PHOTOS}/{name}.jpg").convert("RGB").resize((size, size), Image.LANCZOS)
    return np.asarray(im, F) / 255


def put(x, name):
    Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{RAW}/{name}.png")


n = load("aerial_beach_01_n", 512)
x, y = n[..., 0] * 2 - 1, n[..., 1] * 2 - 1
# Take the broad tilt out, so only ripples are left and nothing repeats.
x, y = x - gaussian_filter(x, 45, mode="wrap"), y - gaussian_filter(y, 45, mode="wrap")
k = 0.5 / np.percentile(np.hypot(x, y), 97)
put(np.stack([x * k * 0.5 + 0.5] * 3 + [y * k * 0.5 + 0.5], -1), "ripple")

g = load("dense_sand_c", 512).mean(-1)
h = load("aerial_beach_02_c", 512).mean(-1)
out = 0
for t, w in ((g, 0.6), (h, 0.4)):
    t = t - gaussian_filter(t, 40, mode="wrap")
    out = out + w * t / t.std()
put(np.stack([out * 0.13 + 0.5] * 3, -1), "grain")

N = 512
u = np.arange(N) / N * 2 * np.pi
U, V = np.meshgrid(u, u)
# A flat picture wound round a doughnut in four dimensions would tile; two noises crossfaded do as well.
grid = np.stack([U.ravel(), V.ravel(), np.zeros(N * N)], 1).astype(F)


def tiled(f):
    a = f(grid).reshape(N, N)
    b = np.roll(f(grid + A(40, 17, 3)).reshape(N, N), (N // 2, N // 2), (0, 1))
    e = np.minimum(np.minimum(U, 2 * np.pi - U), np.minimum(V, 2 * np.pi - V))
    t = smooth(0.1, 0.9, e)
    return a * t + b * (1 - t)


def pebbles(p):
    a, b, w = cells(p, 5.0, 3)
    c, d, _ = cells(p, 13.0, 9)
    return smooth(0.02, 0.3, b - a) * (0.7 + 0.3 * w) + 0.35 * smooth(0.02, 0.35, d - c) + 0.25 * ridged(p, (3, 9, 3), 3, 5)


z = tiled(pebbles)
gx, gy = np.roll(z, -1, 1) - np.roll(z, 1, 1), np.roll(z, -1, 0) - np.roll(z, 1, 0)
k = 0.42 / np.percentile(np.hypot(gx, gy), 95)
put(np.stack([-gx * k * 0.5 + 0.5] * 3 + [-gy * k * 0.5 + 0.5], -1), "hide")


def strands(p):
    # Hairs lie along x and clump into locks.
    q = p.copy()
    q[:, 1] += 0.10 * fbm(p, (1.3, 2.2, 1), 3, 21)
    lock = fbm(q, (0.7, 4.5, 1), 3, 22)
    hair = ridged(q, (2.2, 26, 1), 3, 23)
    return 0.55 * hair + 0.6 * lock


z = tiled(strands)
z = (z - z.mean()) / z.std()
put(np.stack([z * 0.17 + 0.5] * 3, -1), "fur")

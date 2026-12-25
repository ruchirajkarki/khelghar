#!/usr/bin/env python3
"""Trims the flipbooks from flames.py and saves them for the game.

  uv run --with numpy --with pillow python fxpack.py <raw folder> <public/textures/high-pressure>
"""

import pathlib
import sys

import numpy as np
from PIL import Image

raw, out = map(pathlib.Path, sys.argv[1:3])
out.mkdir(parents=True, exist_ok=True)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cells(im, cols, rows):
    h, w = im.shape[0] // rows, im.shape[1] // cols
    y = (np.arange(im.shape[0]) % h + 0.5) / h
    x = (np.arange(im.shape[1]) % w + 0.5) / w
    return x[None, :], y[:, None]


def save(name, a, lossless=False):
    p = out / f"{name}.webp"
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(p, quality=86, method=6, lossless=lossless, exact=True)
    print(p.name, p.stat().st_size)


a = np.asarray(Image.open(raw / "flame.png").convert("RGB"), float) / 255
x, y = cells(a, 8, 4)
up = 1 - y
# Tongues thin out as they climb, and don't stand on a ruled line.
a[..., 1] *= (1 - ss(0.42, 0.97, up) * 0.98) * ss(0.0, 0.1, up) * (1 - ss(0.3, 0.5, np.abs(x - 0.5)))
a[..., 0] *= 1.0 - 0.42 * ss(0.1, 0.9, up)
a[..., 0] = np.clip(a[..., 0], 0, 1) ** 1.25
save("flame", a)

s = np.asarray(Image.open(raw / "smoke.png"), float) / 255
x, y = cells(s, 6, 6)
s[..., 3] *= 1 - ss(0.27, 0.47, np.hypot(x - 0.5, (y - 0.5) * 0.98))
save("smoke", s)

p = np.asarray(Image.open(raw / "splash.png"), float) / 255
save("splash", p)
w = np.asarray(Image.open(raw / "water.png").convert("RGB"), float) / 255
save("water", w)

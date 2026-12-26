#!/usr/bin/env python3
"""The tiling surfaces of the valley and its buildings, thirteen in a stack.

  python ground.py <raw folder>

Photographs are CC0 from Poly Haven (fetched if missing); the canvas is drawn here.
ground-colour.png: colour, the broad light and dark taken out so repeats don't show.
ground-relief.png: normal x, normal y, roughness. Both SIZE wide, layers stacked down.
"""

import json
import pathlib
import sys
import time
import urllib.request

from kit import *

OUT = pathlib.Path(sys.argv[1])
SIZE = 512
LAYERS = [
    # name, how much of its own colour to keep, brightness, contrast, relief
    ("mud_cracked_dry_riverbed_002", 0.9, 0.34, 1.0, 1.2),
    ("dry_ground_rocks", 0.85, 0.30, 0.9, 1.1),
    ("leafy_grass", 1.0, 0.105, 0.9, 0.9),
    ("cliff_side", 0.55, 0.27, 1.0, 1.35),
    ("snow_02", 0.35, 0.80, 0.5, 0.9),
    ("forest_ground_04", 0.9, 0.11, 0.9, 1.0),
    ("ganges_river_pebbles", 0.6, 0.24, 0.9, 1.1),
    ("old_planks_02", 0.8, 0.20, 1.0, 1.0),
    ("clay_plaster", 0.6, 0.52, 0.7, 0.9),
    ("stacked_stone_wall", 0.7, 0.26, 1.0, 1.2),
    ("grey_roof_01", 0.6, 0.17, 1.0, 1.1),
    ("canvas", 1, 1, 1, 1),
    ("pine_bark", 0.9, 0.16, 1.0, 1.1),
]


def fetch(url, to=None):
    q = urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"})
    for go in range(6):
        try:
            data = urllib.request.urlopen(q, timeout=120).read()
            break
        except OSError:
            if go == 5:
                raise
            time.sleep(3 + go * 5)
    return data if to is None else to.write_bytes(data)


def photo(name, kind):
    f = OUT / f"{name}-{kind}.jpg"
    if not f.exists():
        files = json.loads(fetch(f"https://api.polyhaven.com/files/{name}"))
        key = {"c": ("Diffuse", "diff", "Color"), "n": ("nor_gl",), "r": ("Rough", "rough")}[kind]
        k = next(k for k in key if k in files)
        fetch(files[k]["1k"]["jpg"]["url"], f)
    return np.asarray(Image.open(f).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS), F) / 255


def blur(x, s):
    from scipy.ndimage import gaussian_filter

    return gaussian_filter(x, s, mode="wrap")


def canvas():
    """Sailcloth, mended many times: squares of other cloth, stitched on."""
    r = np.random.default_rng(3)
    y, x = np.mgrid[0:SIZE, 0:SIZE] / SIZE
    c = np.tile(lin("#b8a07c"), (SIZE, SIZE, 1)).astype(F)
    h = np.zeros((SIZE, SIZE), F)
    for i, col in enumerate(("#8d4a34", "#6f7a6a", "#c9b48c", "#4f5f70", "#a7754a", "#d0c2a2")):
        cx, cy, w, t = (i % 3 + 0.5) / 3 + r.normal(0, 0.03), (i // 3 + 0.5) / 2 + r.normal(0, 0.05), r.uniform(0.10, 0.145, 2), r.normal(0, 0.12)
        dx, dy = (x - cx + 0.5) % 1 - 0.5, (y - cy + 0.5) % 1 - 0.5
        u, v = dx * np.cos(t) + dy * np.sin(t), dy * np.cos(t) - dx * np.sin(t)
        d = np.maximum(np.abs(u) - w[0], np.abs(v) - w[1])
        c = mix(c, lin(col), smooth(0.002, -0.002, d))
        h += smooth(0.004, -0.004, d) * 0.5
        seam = smooth(0.0035, 0.0015, np.abs(d + 0.011)) * (np.sin((u + v) * 420) > 0)
        c = mix(c, lin("#2e251d"), seam * 0.8)
    for k in (0.0, 0.5):
        s = np.abs((x - k + 0.5) % 1 - 0.5)
        h -= smooth(0.006, 0, s) * 0.5
        c = c * (1 - 0.35 * smooth(0.005, 0, s))[..., None]
    p = np.stack([np.cos(2 * np.pi * x), np.sin(2 * np.pi * x), np.cos(2 * np.pi * y), np.sin(2 * np.pi * y)], -1).reshape(-1, 4)
    dirt = fbm(np.stack([p[:, 0] + p[:, 2], p[:, 1] - p[:, 3], p[:, 0] * 0.7], 1), 1.6, 5, 9).reshape(SIZE, SIZE)
    weave = np.sin(x * SIZE * np.pi / 2) * np.sin(y * SIZE * np.pi / 2)
    c = c * (1 + 0.28 * dirt + 0.07 * weave)[..., None]
    h = blur(h, 0.8) + 0.04 * weave + 0.25 * blur(dirt, 3)
    gx, gy = np.roll(h, 1, 1) - np.roll(h, -1, 1), np.roll(h, 1, 0) - np.roll(h, -1, 0)
    n = np.stack([0.5 + gx * 0.7, 0.5 - gy * 0.7], -1)
    return c, np.concatenate([n, np.full((SIZE, SIZE, 1), 0.9)], -1)


cs, rs = [], []
for name, keep, level, contrast, relief in LAYERS:
    if name == "canvas":
        c, n = canvas()
        cs.append(srgb(c)), rs.append(n)
        continue
    c = photo(name, "c")
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    l = c.mean(-1)
    wide = np.stack([blur(c[..., k], SIZE / 9) for k in range(3)], -1)
    c = c * (0.75 * wide.mean((0, 1)) / np.maximum(wide, 1e-3) + 0.25)
    l = c.mean(-1, keepdims=True)
    c = l * (1 - keep) + c * keep
    c = c / c.mean() * level
    c = np.clip(level + (c - level) * contrast, 0.004, 1)
    n = photo(name, "n")[..., :2] * 2 - 1
    n = np.clip(n * relief, -1, 1) * 0.5 + 0.5
    r = photo(name, "r")[..., :1]
    cs.append(srgb(c)), rs.append(np.concatenate([n, r], -1))
    print(name, "mean", c.mean((0, 1)).round(3))
for tag, ls in (("colour", cs), ("relief", rs)):
    im = (np.clip(np.concatenate(ls), 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(im).save(OUT / f"ground-{tag}.png")

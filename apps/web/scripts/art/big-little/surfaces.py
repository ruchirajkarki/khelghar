"""The layers of the one texture everything stands on, from scans and a few made here.

  python surfaces.py <downloads> <out>

<out>/<n>_a.png: colour and height. <out>/<n>_b.png: normal x, y, roughness, shade.
"""

import sys

import numpy as np
from field import smooth
from kit import NAMES
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

SRC, OUT = sys.argv[1:3]
S = 1024
# name: scan, how much of its own colour stays, mean brightness (0.5 when a tint does the colouring), relief
SCAN = dict(
    setts=("cobblestone_floor_08", 0.75, 0.24, 1.1), slab=("seaworn_sandstone_brick", 0.55, 0.36, 1), brick=("brick_wall_006", 0.85, 0.3, 1.1),
    plaster=("white_rough_plaster", 0.25, 0.84, 1.3), rubble=("stone_wall", 0.7, 0.36, 1.1), board=("white_planks_clean", 0.2, 0.8, 1.2),
    plank=("weathered_planks", 0.7, 0.24, 1.1), wood=("oak_wood_planks", 0.9, 0.32, 1), slate=("roof_slates_02", 0.35, 0.2, 1.2),
    clay=("clay_roof_tiles_02", 0.8, 0.26, 1), grass=("leafy_grass", 0.9, 0.17, 1.2), sand=("coast_sand_01", 0.8, 0.46, 1),
    rock=("rock_face_03", 0.4, 0.3, 1.1), iron=("rust_coarse_01", 0.15, 0.7, 1.2), linen=("rough_linen", 0.0, 0.85, 1.2),
    gravel=("low_tide_rocks", 0.7, 0.2, 1.1), knit=("knitted_fleece", 0.0, 0.8, 1.5), leaf=("dry_decay_leaves", 0.12, 0.6, 1.2),
    rope=("thatch_roof_angled", 0.4, 0.55, 1.2), moss=("sparse_grass", 0.7, 0.14, 1.3), floor=("marble_01", 0.75, 0.5, 1), rough=("rough_wood", 0.6, 0.32, 1.1), stone=("plaster_grey_04", 0.3, 0.62, 1.5), leather=("brown_leather", 0.1, 0.6, 1.2),
)
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def load(p, mode="RGB"):
    im = Image.open(p)
    if im.mode.startswith("I"):
        im = Image.fromarray((np.asarray(im, np.float32) / 256).astype(np.uint8))
    return np.asarray(im.convert(mode).resize((S, S), Image.LANCZOS), np.float32) / 255


def save(i, c, h, n, r, o):
    a = np.concatenate([srgb(np.clip(c, 0, 1)), np.clip(h, 0, 1)[..., None]], -1)
    b = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, r, o], -1)
    for tag, m in (("a", a), ("b", b)):
        Image.fromarray((np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/{i}_{tag}.png")


def relief(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k * S / 1024
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k * S / 1024
    return np.stack([-gx, gy], -1) / np.sqrt(1 + gx**2 + gy**2)[..., None]


def tiling(scale, seed, octaves=5, kind="fbm"):
    """Noise that repeats at the edges."""
    n = max(2, int(round(scale)))
    u, v = np.meshgrid(np.arange(S) / S, np.arange(S) / S)
    rng = np.random.default_rng(seed)
    if kind == "cells":
        p = rng.random((n, n, 2))
        x, y = u * n, v * n
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        a, b = np.full((S, S), 9.0), np.full((S, S), 9.0)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                q = p[(j + dy) % n, (i + dx) % n]
                d = np.hypot(i + dx + q[..., 0] - x, j + dy + q[..., 1] - y)
                b = np.where(d < a, a, np.minimum(b, d))
                a = np.minimum(a, d)
        return b - a
    out, amp = np.zeros((S, S)), 1.0
    for _ in range(octaves):
        g = rng.uniform(-1, 1, (n, n))
        x, y = u * n, v * n
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = x - i, y - j
        fx, fy = fx**3 * (fx * (fx * 6 - 15) + 10), fy**3 * (fy * (fy * 6 - 15) + 10)
        at = lambda a, b: g[(j + b) % n, (i + a) % n]
        out += amp * ((at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy)
        amp *= 0.5
        n = min(n * 2, S // 2)
    return out


ONLY = sys.argv[3].split(",") if len(sys.argv) > 3 else NAMES
for i, name in enumerate(NAMES):
    if name not in ONLY:
        continue
    if name in SCAN:
        f, keep, level, rel = SCAN[name]
        c = lin(load(f"{SRC}/{f}_c.jpg"))
        lum = c.mean(-1)
        wide = gaussian_filter(lum, S / 7, mode="wrap")
        c = c * (0.7 * wide.mean() / np.maximum(wide, 1e-3) + 0.3)[..., None]
        lum = c.mean(-1, keepdims=True)
        c = lum * (1 - keep) + c * keep
        c = c / c.mean() * level
        hot = np.maximum(c - 0.85, 0)
        c = c - hot * 0.7
        h = load(f"{SRC}/{f}_h.jpg", "L")
        lo, hi = np.percentile(h, 1), np.percentile(h, 99)
        h = (h - lo) / (hi - lo) if hi - lo > 0.02 else h * 0 + 0.5
        n = np.clip((load(f"{SRC}/{f}_n.jpg")[..., :2] * 2 - 1) * rel, -1, 1)
        r = load(f"{SRC}/{f}_r.jpg", "L")
        if name == "iron":
            r = r * 0.7
        save(i, c, h, n, r, load(f"{SRC}/{f}_o.jpg", "L"))
    elif name == "crust":
        # Baked dough: blisters, fine cracks and flour.
        blis = tiling(9, 3, 4)
        crack = 1 - (1 - smooth(0.0, 0.05, tiling(9, 5, kind="cells"))) * smooth(-0.1, 0.5, tiling(3, 77, 3))
        fine = tiling(60, 8, 3)
        h = 0.5 + blis * 0.25 + fine * 0.06 - (1 - crack) * 0.22
        brown = smooth(-0.5, 0.7, blis + tiling(3, 11, 3) * 0.6)[..., None]
        c = np.array([0.72, 0.42, 0.17]) * (1 - brown) + np.array([0.36, 0.13, 0.035]) * brown
        c = c * (0.55 + 0.45 * crack[..., None]) + (1 - crack[..., None]) * np.array([0.5, 0.36, 0.2]) * 0.6
        dust = smooth(0.25, 0.8, tiling(14, 21, 4) + 0.1)[..., None] * 0.35
        c = c * (1 - dust) + 0.85 * dust
        save(i, c, h, relief(gaussian_filter(h, 1, mode="wrap"), 9), 0.62 + 0.25 * dust[..., 0] - 0.15 * brown[..., 0], 0.75 + 0.25 * crack)
    elif name == "skin":
        # Pores and faint blotches.
        a, b = tiling(90, 5, kind="cells"), tiling(6, 9, 5)
        h = 0.5 + 0.18 * smooth(0, 0.3, a) + b * 0.05
        c = np.full((S, S, 3), 0.86) * (1 + b[..., None] * np.array([0.05, 0.09, 0.09])) * (0.93 + 0.07 * smooth(0, 0.25, a))[..., None]
        save(i, c, h, relief(h, 2.2), 0.5 + 0.1 * b, 0.9 + 0.1 * smooth(0, 0.2, a))
    elif name in ("tin", "rubber"):
        # Painted tin with chips in the paint; rubber with a mould's bloom.
        w = tiling(7, 31, 6)
        chip = smooth(0.62, 0.72, w + tiling(40, 6, 3) * 0.25) if name == "tin" else np.zeros((S, S))
        f = tiling(120, 7, 2) * 0.03
        c = np.full((S, S, 3), 0.86) * (1 + tiling(4, 3, 4)[..., None] * 0.05)
        c = c * (1 - chip[..., None]) + np.array([0.2, 0.15, 0.11]) * chip[..., None]
        h = 0.5 + tiling(5, 12, 3) * 0.06 + f - chip * 0.12
        save(i, c, h, relief(h, 5 if name == "tin" else 3), (0.26 if name == "tin" else 0.42) + 0.4 * chip + 0.08 * tiling(9, 44, 4), np.ones((S, S)))
    elif name in ("smooth", "metal"):
        # Glaze, paint, tin and rubber: nearly nothing, but never quite nothing.
        rng = np.random.default_rng(4)
        im = Image.new("L", (S, S), 0)
        d = ImageDraw.Draw(im)
        for _ in range(420):
            x, y, a, l = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(0, 6.28), rng.uniform(10, 150)
            d.line([x, y, x + np.cos(a) * l, y + np.sin(a) * l], fill=int(rng.uniform(20, 120)), width=1)
        scr = np.asarray(im, np.float32) / 255
        wob = tiling(5, 2, 4)
        h = 0.5 + wob * 0.05 - scr * 0.05
        c = np.full((S, S, 3), 0.86) * (1 + wob[..., None] * 0.03 - scr[..., None] * 0.12)
        save(i, c, h, relief(h, 6), (0.32 if name == "smooth" else 0.24) + wob * 0.06 + scr * 0.3, np.ones((S, S)))
    elif name == "glass":
        wob = tiling(3, 7, 3)
        save(i, np.full((S, S, 3), 0.5) * (1 + 0.1 * wob[..., None]), 0.5 + wob * 0.1, relief(wob, 5), 0.07 + 0.05 * np.abs(wob), np.ones((S, S)))
    elif name == "sign":
        # Hand-painted boards, one strip each: see SIGNS in houses.py.
        from signs import draw

        c = lin(draw(S))
        g = tiling(30, 9, 4)[..., None]
        wear = smooth(0.35, 0.8, tiling(16, 13, 5))[..., None]
        c = c * (1 + g * 0.08) * (1 - wear * 0.45) + np.array([0.3, 0.24, 0.17]) * wear * 0.45
        lum = c.mean(-1)
        save(i, c, 0.5 + lum * 0.1, relief(gaussian_filter(lum, 1.2) * 0.4 + tiling(50, 3, 3) * 0.03, 4), np.full((S, S), 0.55), np.ones((S, S)))
    print(i, name, flush=True)

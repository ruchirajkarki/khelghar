"""The ground's textures: CC0 photo scans turned into two stacks the game paints with.

  uv run --with numpy --with pillow --with scipy ground.py <folder of downloads> <output folder>

One layer per kind of ground, in the order of MAT in packages/burrowbound, then lava, bark and planks.
<i>_a.png: colour with shade worked in, height in alpha.  <i>_b.png: slope x in rgb, slope y in alpha.
Sources (1k JPG): Poly Haven excavated_soil_wall, cliff_side, sand_01, dark_rock_02,
rock_face_03, dark_rock, rocks_ground_08, sandstone_cracks, cobblestone_floor_01,
leafy_grass, snow_02, rusty_metal_02, bark_brown_02, brown_planks_09; ambientCG Ice003, Rock058, Lava004.
"""

import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SRC, OUT = sys.argv[1:3]
N = 1024
F = np.float32


def ph(n):
    return {k: f"{SRC}/{n}_{v}.jpg" for k, v in dict(c="Diffuse", n="nor_gl", o="AO", h="Displacement").items()}


def acg(n):
    p = f"{SRC}/{n}/{n}_1K-JPG_"
    return dict(c=p + "Color.jpg", n=p + "NormalGL.jpg", o=p + "AmbientOcclusion.jpg", h=p + "Displacement.jpg")


# source, how much of its own colour to keep, tint (linear), brightness, contrast, relief
LAYERS = [
    ("loam", ph("excavated_soil_wall"), 0.85, (1.0, 0.8, 0.6), 0.17, 1.15, 1.2),
    ("sandstone", ph("cliff_side"), 0.8, (1.0, 0.72, 0.48), 0.3, 0.95, 1.2),
    ("sand", ph("sand_01"), 0.45, (1.0, 0.8, 0.5), 0.42, 0.8, 0.9),
    ("ice", acg("Ice003"), 0.35, (0.62, 0.86, 1.0), 0.42, 0.8, 1.0),
    ("slate", ph("dark_rock_02"), 0.6, (0.82, 0.92, 1.0), 0.13, 1.1, 1.3),
    ("crystal", acg("Rock058"), 0.15, (1.0, 0.95, 0.86), 0.5, 0.75, 1.3),
    ("iron", ph("rock_face_03"), 0.35, (1.0, 0.5, 0.34), 0.13, 1.3, 1.3),
    ("basalt", ph("dark_rock"), 0.5, (1.0, 0.93, 0.88), 0.07, 1.2, 1.3),
    ("rubble", ph("rocks_ground_08"), 0.8, (1.0, 0.86, 0.7), 0.24, 1.1, 1.3),
    ("cast", ph("sandstone_cracks"), 0.15, (0.72, 1.0, 0.66), 0.3, 1.2, 1.3),
    ("brick", ph("cobblestone_floor_01"), 0.75, (1.0, 0.88, 0.7), 0.27, 1.0, 1.2),
    ("bone", ph("sandstone_cracks"), 0.25, (1.0, 0.92, 0.76), 0.5, 0.9, 0.9),
    ("turf", ph("leafy_grass"), 0.9, (0.86, 1.0, 0.5), 0.13, 1.1, 1.0),
    ("snow", ph("snow_02"), 0.3, (0.9, 0.96, 1.0), 0.75, 0.6, 1.0),
    ("plate", ph("rusty_metal_02"), 0.8, (1.0, 0.8, 0.55), 0.1, 1.2, 1.0),
    ("lava", acg("Lava004"), 1.0, (1.0, 0.4, 0.1), 0.3, 1.2, 1.0),
    ("bark", ph("bark_brown_02"), 0.8, (1.0, 0.84, 0.66), 0.14, 1.1, 1.2),
    ("planks", ph("brown_planks_09"), 0.75, (1.0, 0.8, 0.58), 0.12, 1.1, 1.1),
]


def load(p, mode="RGB"):
    im = Image.open(p)
    if im.mode.startswith("I"):
        a = np.asarray(im, F) / 65535
        return np.asarray(Image.fromarray(a).resize((N, N), Image.LANCZOS))
    return np.asarray(im.convert(mode).resize((N, N), Image.LANCZOS), F) / 255


for i, (name, f, keep, tint, bright, contrast, relief) in enumerate(LAYERS):
    c = load(f["c"])
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    lum = c.mean(-1)
    # Broad light and dark is what shows as a repeat: take most of it out.
    wide = gaussian_filter(lum, N / 7, mode="wrap")
    c = c * (0.75 * wide.mean() / np.maximum(wide, 1e-3) + 0.25)[..., None]
    lum = c.mean(-1, keepdims=True)
    c = lum * (1 - keep) * (np.asarray(tint, F) / np.mean(tint)) + c * keep
    c = c / c.mean()
    c = np.maximum(1 + (c - 1) * contrast, 0.02) * bright
    try:
        ao = load(f["o"], "L")
    except FileNotFoundError:
        ao = np.ones((N, N), F)
    c = np.clip(c * (0.35 + 0.65 * ao[..., None]), 0, 1)
    h = load(f["h"], "L")
    h = np.clip((h - np.percentile(h, 1)) / (np.percentile(h, 99) - np.percentile(h, 1)), 0, 1)
    if name == "plate":
        # Bolted plates, a metre and a bit across.
        y, x = np.mgrid[0:N, 0:N] / N
        u, v = (x * 2 + 0.5 * (np.floor(y * 2) % 2)) % 1, (y * 2) % 1
        edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
        seam = np.clip(edge / 0.02, 0, 1)
        rivets = np.zeros((N, N), F)
        for k in np.arange(0.125, 1, 0.25):
            for d in (((u - k) ** 2 + (np.minimum(v, 1 - v) - 0.06) ** 2), ((v - k) ** 2 + (np.minimum(u, 1 - u) - 0.06) ** 2)):
                rivets = np.maximum(rivets, np.clip(1 - np.sqrt(d) / 0.022, 0, 1) ** 0.5)
        h = 0.35 + 0.1 * h + 0.25 * seam + 0.3 * rivets
        gy, gx = np.gradient(gaussian_filter(h, 1.2, mode="wrap"))
        n = np.stack([-gx, gy], -1) * 14
        c = c * (0.35 + 0.65 * seam)[..., None] * (1 + 0.7 * rivets)[..., None]
    else:
        n = load(f["n"])[..., :2] * 2 - 1
    n = np.clip(n * relief, -1, 1)
    srgb = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
    a = np.concatenate([np.clip(srgb, 0, 1), h[..., None]], -1)
    b = np.stack([n[..., 0], n[..., 0], n[..., 0], n[..., 1]], -1) * 0.5 + 0.5
    for tag, m in (("a", a), ("b", b)):
        im = (np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8)
        for size in (512, 1024):
            # Each channel on its own: alpha is height here, not see-through.
            ch = [Image.fromarray(im[..., k]).resize((size, size), Image.BOX) for k in range(4)]
            Image.merge("RGBA", ch).save(f"{OUT}/{size}_{i:02d}_{tag}.png")
    print(i, name, "mean", c.mean().round(3), flush=True)

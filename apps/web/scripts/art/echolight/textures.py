"""The rock itself: photographed, tiling, CC0 materials turned into the layers
the cave is painted with.

  python textures.py <output folder> <folder of downloads>

Layers: 0 pitted limestone, 1 bedded rock, 2 flowstone, 3 gravel, 4 moss,
5 dark fractured rock. Sources: Poly Haven (rock_boulder_dry, cliff_side,
marble_cliff_01, rocks_ground_01, dark_rock) and ambientCG (Moss002).

rock_<n>_a.png: colour, height. rock_<n>_b.png: normal x, normal y, roughness, shade.
"""

import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

OUT, SRC = sys.argv[1:3]
SIZE = 1024
PH = lambda n: {k: f"{SRC}/{n}_{v}.jpg" for k, v in dict(c="Diffuse", n="nor_gl", r="Rough", o="AO", h="Displacement").items()}
M = f"{SRC}/moss/Moss002_2K-JPG_"
LAYERS = [
    PH("rock_boulder_dry"), PH("cliff_side"), PH("marble_cliff_01"), PH("rocks_ground_01"),
    dict(c=M + "Color.jpg", n=M + "NormalGL.jpg", r=M + "Roughness.jpg", o=M + "AmbientOcclusion.jpg", h=M + "Displacement.jpg"),
    PH("dark_rock"),
]
# How much of the photo's own colour to keep, and its brightness: the cave's
# kind of rock tints it in the game.
KEEP = [0.55, 0.22, 0.45, 0.65, 0.72, 0.5]
LEVEL = [0.46, 0.42, 0.5, 0.4, 0.105, 0.34]
# Flowstone is smooth and pale: its photo is of cracked marble, so calm it down.
CONTRAST = [0.85, 0.85, 0.38, 1, 1, 0.8]
RELIEF = [1.25, 1.1, 0.75, 1.0, 1.0, 1.2]


def load(p, mode="RGB"):
    im = Image.open(p)
    if im.mode.startswith("I"):
        a = np.asarray(im, np.float32) / 65535
        return np.asarray(Image.fromarray(a).resize((SIZE, SIZE), Image.LANCZOS))
    return np.asarray(im.convert(mode).resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255


for i, f in enumerate(LAYERS):
    c = load(f["c"])
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    # Take out broad light and dark, which is what shows as a repeat.
    lum = c.mean(-1)
    wide = gaussian_filter(lum, SIZE / 7, mode="wrap")
    c = c * (0.65 * wide.mean() / np.maximum(wide, 1e-3) + 0.35)[..., None]
    lum = c.mean(-1, keepdims=True)
    mean = c.mean((0, 1))
    c = lum * (1 - KEEP[i]) * mean / mean.mean() ** 1.0 * 0 + lum * (1 - KEEP[i]) + c * KEEP[i]
    c = c / c.mean()
    c = np.clip((1 + (c - 1) * CONTRAST[i]) * LEVEL[i], 0.01, 1)
    h = load(f["h"], "L")
    h = (h - np.percentile(h, 1)) / (np.percentile(h, 99) - np.percentile(h, 1))
    n = load(f["n"])[..., :2] * 2 - 1
    n = np.clip(n * RELIEF[i], -1, 1)
    h = 0.5 + (np.clip(h, 0, 1) - 0.5) * (0.55 if i == 2 else 1)
    a = np.concatenate([np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055), np.clip(h, 0, 1)[..., None]], -1)
    b = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, load(f["r"], "L"), load(f["o"], "L")], -1)
    for tag, m in (("a", a), ("b", b)):
        Image.fromarray((np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/rock_{i}_{tag}.png")
    print(i, f["c"].split("/")[-1], "mean", c.mean().round(3))

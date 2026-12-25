"""Rearrange the layers for the game: colour with roughness, and the two halves of the relief kept apart."""

import glob
import sys

import numpy as np
from PIL import Image

SRC, OUT, SIZE = sys.argv[1], sys.argv[2], int(sys.argv[3])
for i in range(len(glob.glob(f"{SRC}/*_a.png"))):
    load = lambda k: [np.asarray(c.resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255 for c in Image.open(f"{SRC}/{i}_{k}.png").split()]
    r, g, b, _ = load("a")
    nx, ny, rough, shade = load("b")
    # Shade is linear, colour isn't.
    k = (0.45 + 0.55 * shade) ** (1 / 2.2)
    for tag, m in (("c", (r * k, g * k, b * k, rough)), ("r", (nx, nx, nx, ny))):
        Image.fromarray((np.clip(np.stack(m, -1), 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/{tag}_{i}.png")

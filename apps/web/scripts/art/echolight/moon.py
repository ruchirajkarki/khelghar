"""The moon's near side as we see it, from NASA's map of its colours.

  python moon.py lroc_color_poles_1k.jpg out.webp

Map: NASA's Scientific Visualization Studio, CGI Moon Kit (public domain).
"""

import sys

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

src = np.asarray(Image.open(sys.argv[1]).convert("RGB"), np.float32)
h, w, _ = src.shape
n = 512
Y, X = np.mgrid[0:n, 0:n]
x, y = (X + 0.5) / n * 2 - 1, 1 - (Y + 0.5) / n * 2
r = np.minimum(np.hypot(x, y), 0.9999)
z = np.sqrt(1 - r * r)
lat, lon = np.arcsin(np.clip(y * (r < 1), -1, 1)), np.arctan2(x, z)
u, v = (lon / (2 * np.pi) + 0.5) * w - 0.5, (0.5 - lat / np.pi) * h - 0.5
out = np.stack([map_coordinates(src[..., k], [v, u], order=1, mode="wrap") for k in range(3)], -1)
mean = out[r < 0.98].mean()
out = np.clip((out - mean) * 1.35 + 168, 0, 255)
Image.fromarray(out.astype(np.uint8)).save(sys.argv[2], quality=82, method=6)

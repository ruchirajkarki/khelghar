"""Clouds, smoke and spray, drawn by marching light through lumps of noise.

  python clouds.py <out.png>   A 4 x 2 sheet: six clouds and two puffs. Red is
light from the upper left, green is light from the upper right, blue is light
from below, and the fourth channel is how thick it is.
"""

import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

rng = np.random.default_rng(12)
N = 144


def field(n, beta):
    """Tiling noise with a natural mix of sizes."""
    k = np.fft.fftfreq(n)
    r = np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + k[None, None, :] ** 2)
    r[0, 0, 0] = 1
    f = np.fft.fftn(rng.standard_normal((n, n, n))) / r**beta
    f[0, 0, 0] = 0
    x = np.fft.ifftn(f).real
    return x / x.std()


g = np.linspace(-1, 1, N)
X, Y, Z = np.meshgrid(g, g, g, indexing="ij")
tiles = []
for i in range(8):
    puff = i >= 6
    a = field(N, 1.75)
    d = np.full((N, N, N), -9.0)
    for _ in range(9 if not puff else 4):
        if puff:
            c, r = rng.uniform(-0.25, 0.25, 3), rng.uniform(0.35, 0.55)
        else:
            r = rng.uniform(0.18, 0.42)
            c = np.array([rng.uniform(-0.62, 0.62), -0.42 + r * 0.85, rng.uniform(-0.35, 0.35)])
            c[1] += 0.35 * (1 - abs(c[0]) / 0.62) * rng.random()
        d = np.maximum(d, 1 - np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2) / r)
    edge = 1 - np.maximum(np.maximum(np.abs(X), np.abs(Y)), np.abs(Z))
    flat = np.clip((Y + 0.5) * 7, 0, 1) if not puff else 1
    rho = np.clip((d + 0.3 * a - 0.02) * 3.2, 0, 1) * np.clip(edge * 6, 0, 1) * flat
    step = 2 / N
    sig = 11.0 if not puff else 6.0
    # Light reaching each spot, along each axis pair, by adding up what is in the way.
    down = np.cumsum(rho[:, ::-1], 1)[:, ::-1] * step
    left = np.cumsum(rho, 0) * step
    right = np.cumsum(rho[::-1], 0)[::-1] * step
    up = np.cumsum(rho, 1) * step
    lit = lambda t: 0.72 * np.exp(-sig * 0.55 * t) + 0.28 * np.exp(-sig * 0.12 * t)
    L = [lit(0.6 * down + 0.5 * left), lit(0.6 * down + 0.5 * right), lit(up)]
    T = np.exp(-sig * 1.6 * np.cumsum(rho, 2) * step)
    w = T * (1 - np.exp(-sig * 1.6 * rho * step))
    alpha = w.sum(2)
    rgb = [(w * q).sum(2) / np.maximum(alpha, 1e-3) for q in L]
    im = np.stack([*rgb, np.clip(alpha * 1.03, 0, 1)], -1).transpose(1, 0, 2)[::-1]
    # Carry colour out past the edge so it doesn't fringe.
    for c in range(3):
        m = gaussian_filter(im[..., 3], 3) + 1e-3
        im[..., c] = np.where(im[..., 3] > 0.06, im[..., c], gaussian_filter(im[..., c] * im[..., 3], 3) / m)
    tiles.append(np.asarray(Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS)))
    print(i, flush=True)
sheet = np.concatenate([np.concatenate(tiles[:4], 1), np.concatenate(tiles[4:], 1)], 0)
Image.fromarray(sheet).save(sys.argv[1])

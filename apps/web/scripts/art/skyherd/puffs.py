#!/usr/bin/env python3
"""Sixteen puffs of smoke, each a real little volume lit from several sides.

  python puffs.py <public/models/skyherd folder>

Left half: thickness, light from the right, light from above. Right half: light
from the front. The shader mixes them by where the sun is, so flat cards shade
like solid billows. Rows: 0-1 billows, 2 wisps, 3 flames.
"""

import sys

from kit import *

N, C = 128, 4
lin_ = np.linspace(-1, 1, N, dtype=F)
D = 44
sheet = np.zeros((N * C, N * C, 4), F)
for k in range(C * C):
    row = k // C
    z = np.linspace(-1, 1, D, dtype=F)
    Y, X, Z = np.meshgrid(-lin_, lin_, z, indexing="ij")
    p = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)
    r = np.linalg.norm(p, axis=1)
    if row < 2:
        n = fbm(p, 2.1, 5, 100 + k * 7)
        b = np.abs(noise(p, 3.1, 300 + k)) * 0.5
        d = smooth(0.0, 0.32, 0.66 - r + n * 0.34 - b * 0.22)
    elif row == 2:
        q = p * V(1, 2.4, 1.6)
        d = smooth(0.0, 0.4, 0.60 - np.linalg.norm(q * V(1, 0.9, 1), axis=1) + fbm(q, 2.4, 5, 100 + k * 7) * 0.5) * 0.6
    else:
        # Tongues, narrow at the top.
        w = 0.55 * np.clip(1 - (Y.ravel() + 0.9) / 1.75, 0, 1) ** 0.7 + 0.02
        bend = 0.16 * np.sin(Y.ravel() * 4 + k) * (Y.ravel() + 1)
        side = np.hypot(X.ravel() - bend, Z.ravel()) / w
        d = smooth(0.0, 0.5, 0.85 - side + fbm(p * V(1, 0.45, 1), 3.6, 4, 100 + k * 7) * 0.62) * (Y.ravel() > -0.92)
    d = d.reshape(N, N, D) * smooth(1.0, 0.86, r).reshape(N, N, D)
    s = 7.0
    dz, dx = 2 / D, 2 / N
    from_left = np.exp(-np.cumsum(d[:, ::-1], 1)[:, ::-1] * dx * s * 0.75)
    from_top = np.exp(-np.cumsum(d, 0) * dx * s * 0.75)
    front = np.exp(-np.cumsum(d[:, :, ::-1], 2)[:, :, ::-1] * dz * s * 0.75)
    seen = np.exp(-np.cumsum(d[:, :, ::-1], 2)[:, :, ::-1] * dz * s)
    take = d * seen * dz * s
    a = 1 - np.exp(-d.sum(2) * dz * s)
    t = np.maximum(take.sum(2), 1e-4)
    cell = np.stack([a, (take * from_left).sum(2) / t, (take * from_top).sum(2) / t, (take * front).sum(2) / t], -1)
    y, x = (k // C) * N, (k % C) * N
    sheet[y : y + N, x : x + N] = cell
    print(k, "thick", round(float(a.mean()), 3))
im = (np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8)
left, right = im[..., :3], np.repeat(im[..., 3:], 3, -1)
Image.fromarray(np.concatenate([left, right], 1)).save(f"{sys.argv[1]}/puffs.webp", quality=90)

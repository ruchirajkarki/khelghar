#!/usr/bin/env python3
"""The tiling noise clouds are made of: 48 x 48 x 48, two channels (deflated).

  python noise.py <public/models/skyherd folder>

red: billows (upside-down cell noise in three sizes). green: finer curls.
"""

import sys
import zlib

import numpy as np
from scipy.spatial import cKDTree

N = 48
g = (np.stack(np.meshgrid(*[np.arange(N)] * 3, indexing="ij"), -1).reshape(-1, 3) + 0.5) / N


def cells(k, seed):
    """Distance to the nearest of k^3 scattered points, wrapping round."""
    r = np.random.default_rng(seed)
    c = np.stack(np.meshgrid(*[np.arange(k)] * 3, indexing="ij"), -1).reshape(-1, 3)
    d, _ = cKDTree((c + r.random(c.shape)) / k % 1.0, boxsize=1.0).query(g)
    return np.clip(1 - d * k * 1.05, 0, 1)


def level(x):
    # Evenly spread, so 0.5 is always the middle.
    lo, hi = np.percentile(x, [1, 99])
    return np.clip((x - lo) / (hi - lo), 0, 1)


big = level(cells(3, 1) * 0.6 + cells(6, 2) * 0.28 + cells(12, 3) * 0.14)
fine = level(cells(7, 4) * 0.55 + cells(14, 5) * 0.3 + cells(21, 6) * 0.15)
out = (np.stack([big, fine], -1).reshape(N, N, N, 2) * 255 + 0.5).astype(np.uint8)
raw = out[..., 0].tobytes() + out[..., 1].tobytes()
c = zlib.compressobj(9, zlib.DEFLATED, -15)
data = c.compress(raw) + c.flush()
open(f"{sys.argv[1]}/noise.bin", "wb").write(data)
print("noise.bin", len(data) // 1024, "KB")

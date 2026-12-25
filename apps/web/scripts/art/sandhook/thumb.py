"""The picture on the home page: Kesh in the middle of a leap, iron and all.

  run.sh thumb.py <raw folder> <out.webp>
"""

import sys

import numpy as np
from kit import *
from view import shoot

RAW, OUT = sys.argv[1:3]
d = np.load(f"{RAW}/kesh.npz")
g = np.load(f"{RAW}/spike.npz")


def arc(p, r=24.0, mid=-13.0):
    """Bend the straight model over a hoop, head going down."""
    a = (p[:, 0] - mid) / r
    q = p.copy()
    q[:, 0] = np.sin(a) * (r + p[:, 1])
    q[:, 1] = np.cos(a) * (r + p[:, 1]) - r
    return q


def bent(p, n):
    e = 0.01
    return arc(p), (lambda k: k / np.maximum(np.linalg.norm(k, axis=1, keepdims=True), 1e-9))(arc(p + n * e) - arc(p))


v, n = bent(d["v"], d["n"])
fish = Mesh(v, d["t"], d["uv"], n, None, d["shade"])
irons = []
for s, a, top in ((14.6, -0.17, 2.45), (11, 0.23, 2.5), (7.0, 0, 2.25)):
    p = g["v"] * 1.25 + A(0, -1.5, 0)
    c, k = np.cos(a), np.sin(a)
    p = np.stack([p[:, 0], p[:, 1] * c - p[:, 2] * k, p[:, 1] * k + p[:, 2] * c], 1) + A(-s, top * c, top * k)
    q, m = bent(p, g["n"])
    irons.append(Mesh(q, g["t"], g["uv"], m, None, g["shade"]))
# Two pictures side by side make one sheet for both.
size = 1024
sheets = []
for kind in "ab":
    big = Image.new("RGBA", (size * 2, size * 2))
    big.paste(Image.open(f"{RAW}/kesh_{kind}.png").convert("RGBA").resize((size, size)), (0, size))
    big.paste(Image.open(f"{RAW}/gear_{kind}.png").convert("RGBA").resize((size, size)), (size, size))
    big.save(f"{RAW}/thumb_{kind}.png")
    sheets.append(f"{RAW}/thumb_{kind}.png")
fish.uv = fish.uv * 0.5
for i in irons:
    i.uv = i.uv * 0.5 + A(0.5, 0)
whole = join(fish, *irons)
shoot(whole, *sheets, f"{RAW}/thumb.png", [(62, 12, 1.42, 0.7, -2.2, 0)], size=(1280, 960), clear=True, sun=(0.5, 0.7, 0.5))
im = Image.open(f"{RAW}/thumb.png").resize((320, 240), Image.LANCZOS)
im.save(OUT, quality=88, method=6)
print(OUT, im.size)

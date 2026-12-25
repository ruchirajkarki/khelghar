"""The moth: plump, pale and furry, after the silk moth.

  python moth.py <output folder>
"""

import sys

import numpy as np
from matplotlib.path import Path as Poly
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import Delaunay
from sculpt import *

OUT = sys.argv[1]
SIZE = 512
A = lambda *v: np.array(v, F)
C = {k: lin(v) for k, v in dict(fur="#d9c7a0", fur2="#a98d63", wing="#e2d2ad", wing2="#b0935f", band="#6f5535", eye="#120c09", leg="#7d6343").items()}
BONES = [("body", None, (0, 0, 0)), ("belly", "body", (-0.07, 0, 0))]
for tag, s in (("r", 1), ("l", -1)):
    BONES += [(f"fore.{tag}", "body", (0.045, 0.035, 0.045 * s)), (f"hind.{tag}", "body", (-0.03, 0.028, 0.045 * s)), (f"horn.{tag}", "body", (0.145, 0.03, 0.02 * s))]
NAMES = [b[0] for b in BONES]

b = Body()
b.add(ellipsoid((0.02, 0.0, 0), (0.105, 0.075, 0.07)), "body")
b.add(ellipsoid((0.125, 0.0, 0), (0.042, 0.04, 0.043)), "body", 0.02)
b.add(ellipsoid((0.137, 0.004, 0.032), (0.026, 0.028, 0.019)), "body", 0.004, True)
for i in range(7):
    u = i / 6
    b.add(ellipsoid((-0.085 - 0.17 * u, -0.012 - 0.03 * u, 0), (0.027, 0.056 * (1 - 0.55 * u**1.6), 0.058 * (1 - 0.55 * u**1.6))), "belly", 0.009)
b.detail = lambda p: ridged(p, (14, 70, 70), 3, 4) * 0.0022


def paint(p, n):
    x, z = p[:, 0], np.abs(p[:, 2])
    rgb = mix(C["fur"], C["fur2"], np.clip(0.4 + ridged(p, (10, 60, 60), 3, 2) * 0.4 + smooth(-0.05, -0.2, x) * 0.2, 0, 1))
    ring = np.clip(sum(np.exp(-(((x + 0.099 + 0.0283 * i) / 0.005) ** 2)) for i in range(6)), 0, 1)
    rgb = mix(rgb, C["band"], ring * 0.6)
    eye = np.linalg.norm(np.stack([(x - 0.137) / 1.25, p[:, 1] - 0.004, z - 0.034], 1), axis=1)
    e = smooth(0.027, 0.023, eye)
    return {"rgb": mix(rgb, C["eye"], e), "rough": 0.9 - 0.75 * e, "thin": 0.1}


at = Atlas(SIZE)
body = sculpt_mesh(b, (-0.32, -0.12, -0.1), (0.2, 0.1, 0.1), 0.0045, 900, NAMES, 256, 0.02)
at.add(body, (0, 0.5, 0.5, 1.0), field=b.field, paint=paint, reach=0.03)
parts = [body]

FORE = [(0.075, 0.03), (0.13, 0.12), (0.185, 0.24), (0.225, 0.36), (0.222, 0.405), (0.17, 0.405), (0.1, 0.375), (0.04, 0.345), (-0.02, 0.305), (-0.035, 0.24), (-0.035, 0.12), (-0.03, 0.03)]
HIND = [(0.0, 0.03), (0.012, 0.13), (0.002, 0.24), (-0.05, 0.31), (-0.115, 0.32), (-0.175, 0.28), (-0.205, 0.2), (-0.19, 0.11), (-0.13, 0.05), (-0.07, 0.028)]


def round_off(o, k=2):
    o = np.array(o, float)
    for _ in range(k):
        n = np.roll(o, -1, 0)
        o = np.stack([o * 0.75 + n * 0.25, o * 0.25 + n * 0.75], 1).reshape(-1, 2)
    return o


def wing_paint(o, root, seed, w, h):
    """Scales in rows, veins from the root, wavy bands, a fringe."""
    lo, hi = o.min(0) - 0.004, o.max(0) + 0.004
    X, Y = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    z = lo[1] + X * (hi[1] - lo[1])
    x = hi[0] - Y * (hi[0] - lo[0])
    q = np.stack([x.ravel(), z.ravel(), np.full(w * h, seed)], 1).astype(F)
    dist = np.hypot(x - root[0], z - root[1])
    img = Image.new("L", (w * 2, h * 2), 0)
    d = ImageDraw.Draw(img)
    px = lambda p: ((p[1] - lo[1]) / (hi[1] - lo[1]) * w * 2, (hi[0] - p[0]) / (hi[0] - lo[0]) * h * 2)
    for t in np.linspace(0.06, 0.62, 9):
        end = o[int(t * len(o))]
        mid = (np.array(root) + end) / 2 + np.array([0.012, 0]) * np.sin(t * 9)
        d.line([px(root), px(mid), px(end)], fill=255, width=3)
    vein = np.asarray(img.filter(ImageFilter.GaussianBlur(1.6)).resize((w, h), Image.LANCZOS), F) / 255
    f = lambda s, k, sd: fbm(q, s, k, sd).reshape(h, w)
    wave = dist + f(14, 3, 3) * 0.018
    reach = 0.42 if seed == 1 else 0.33
    band = np.exp(-(((wave - reach * 0.52) / 0.007) ** 2)) + np.exp(-(((wave - reach * 0.76) / 0.01) ** 2)) + 0.5 * np.exp(-(((wave - reach * 0.88) / 0.02) ** 2))
    scales = ridged(np.stack([dist.ravel() * 260, np.arctan2(q[:, 0] - root[0], q[:, 1] - root[1]) * 40, q[:, 2]], 1), 1.0, 2, 4).reshape(h, w)
    rgb = mix(np.broadcast_to(C["wing"], (h, w, 3)), C["wing2"], np.clip(0.25 + f(9, 4, 7) * 0.4 + smooth(0.1, 0.0, dist) * 0.3, 0, 1))
    rgb = mix(rgb, C["band"], np.clip(band, 0, 1) * 0.55)
    rgb = mix(rgb, C["wing2"] * 0.8, vein * 0.6) * (0.88 + 0.16 * scales[..., None])
    hgt = vein * 0.0028 + scales * 0.00035 + f(30, 2, 3) * 0.0006
    gy, gx = np.gradient(hgt, (hi[1] - lo[1]) / w)
    l_ = np.sqrt(gx**2 + gy**2 + 1)
    a = np.concatenate([rgb, np.clip(0.75 - vein * 0.4 - band * 0.25, 0.1, 1)[..., None]], -1)
    return a, np.stack([-gx / l_ * 0.5 + 0.5, gy / l_ * 0.5 + 0.5, np.full((h, w), 0.8), np.ones((h, w))], -1), lo, hi


H = SIZE // 2
for outline, root, seed, x0, bone in ((FORE, (0.045, 0.03), 1, 0, "fore"), (HIND, (-0.03, 0.03), 2, H, "hind")):
    o = round_off(outline)
    a, s_, lo, hi = wing_paint(o, root, seed, H, H)
    at.a[:H, x0 : x0 + H], at.b[:H, x0 : x0 + H] = a, s_
    at.done[:H, x0 : x0 + H] = True
    g_ = np.stack(np.meshgrid(np.arange(-0.22, 0.24, 0.042), np.arange(0.02, 0.42, 0.042), indexing="ij"), -1).reshape(-1, 2)
    poly = Poly(o)
    pts = np.concatenate([o[::2], g_[poly.contains_points(g_, radius=-0.012)]])
    t = Delaunay(pts).simplices
    t = t[poly.contains_points(pts[t].mean(1))]
    for tag, s in (("r", 1), ("l", -1)):
        y = (0.035 if bone == "fore" else 0.028) + 0.02 * np.sin(pts[:, 1] * 6) - 0.012 * np.cos(pts[:, 0] * 14)
        v = np.stack([pts[:, 0], y, pts[:, 1] * s], 1)
        m = Mesh(v, t)
        if m.n[:, 1].mean() < 0:
            m.t, m.n = m.t[:, ::-1], -m.n
        u = (pts - lo) / (hi - lo)
        m.uv = np.stack([x0 / SIZE + 0.003 + u[:, 1] * 0.494, 0.5 + 0.003 + u[:, 0] * 0.494], 1).astype(F)
        parts.append(skin(m, NAMES, f"{bone}.{tag}"))

leg_uv = at.flat((0.52, 0.52, 0.6, 0.6), C["leg"], 0.6, 0.1)
fur_uv = at.flat((0.62, 0.52, 0.7, 0.6), C["fur"], 0.95, 0.35)
for tag, s in (("r", 1), ("l", -1)):
    # Feathered horns.
    stem = np.array([(0.15 + 0.12 * u - 0.03 * u * u, 0.03 + 0.085 * u - 0.05 * u * u, (0.02 + 0.13 * u**0.8) * s) for u in np.linspace(0, 1, 9)])
    h = tube(stem, np.linspace(0.004, 0.0015, 9), 4)
    h.uv[:] = leg_uv
    parts.append(skin(h, NAMES, f"horn.{tag}"))
    V, T = [], []
    for k, u in enumerate(np.linspace(0.08, 0.98, 20)):
        p = np.array([np.interp(u, np.linspace(0, 1, 9), stem[:, c]) for c in range(3)])
        L = 0.04 * np.sin(np.pi * (0.15 + 0.8 * u)) + 0.006
        for d in (1, -1):
            dirn = np.array([0.45, -0.25, 0.0]) * 1.0 + np.array([0.6 * d, 0.35 * d, -0.55 * d * s])
            tip = p + dirn / np.linalg.norm(dirn) * L
            n0 = len(V)
            V += [p + (0.0028, 0, 0), p - (0.0028, 0, 0), tip]
            T.append((n0, n0 + 1, n0 + 2))
    f = Mesh(np.array(V), T)
    f.uv = np.tile(np.array(fur_uv, F), (len(V), 1))
    parts.append(skin(f, NAMES, f"horn.{tag}"))
    for i, x in enumerate((0.075, 0.03, -0.02)):
        out_ = (0.06, 0.07, 0.075)[i]
        l_ = tube([(x, -0.05, 0.03 * s), (x + (0.03, 0.0, -0.03)[i], -0.075, (0.03 + out_ * 0.6) * s), (x + (0.055, 0.0, -0.06)[i], -0.12, (0.03 + out_) * s), (x + (0.075, 0.0, -0.09)[i], -0.135, (0.035 + out_) * s)], [0.0075, 0.0055, 0.0035, 0.002], 4)
        l_.uv[:] = leg_uv
        parts.append(skin(l_, NAMES, "body"))
tree = cKDTree(body.v)
for count, L, W, where in ((1300, 0.034, 0.0032, lambda p: 1.0 - (p[:, 0] > 0.105) * (np.abs(p[:, 2]) > 0.017)),):
    h, roots = hairs(body.v, body.n, body.t, body.w, count, L, W, lambda p, n: np.tile(A(-1, 0.1, 0), (len(p), 1)), 2, where, 0.55, fine=True)
    h.uv = body.uv[tree.query(roots)[1]]
    parts.append(h)
m = join(*parts)
print("moth tris", len(m.t), "verts", len(m.v))
g = Gltf()
g.mesh("moth", [(m, "moth")], BONES)
at.save(OUT, "moth")
g.save(f"{OUT}/moth.glb")

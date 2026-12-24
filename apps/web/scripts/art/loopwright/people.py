"""The six riders of Half a Coaster: python people.py <out folder> [name ...]

Each is sculpted as a distance field (muscle, cloth and hair melted together),
meshed, thinned to a light mesh and unwrapped; colour, relief and roughness are
then baked from the field, so folds and wrinkles finer than the mesh still
catch the light. Weights come from the same field. They sit facing -z with the
seat at y = 0. Hats and other hard things are kit parts on their own bone.
"""

import json
import struct
import sys

import fast_simplification
import numpy as np
import xatlas
from kit import Part, ball, bar, box, drum, fbm, join, made, noise, pipe, prism, rgb, ring, sheet, split_long, shade, turned
from PIL import Image
from scipy.ndimage import distance_transform_edt
from skimage.measure import marching_cubes

F = np.float32
A = lambda *p: np.array(p, F)
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def egg(c, r):
    c, r = A(*c), A(*r)

    def f(p):
        q = p - c
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)

    return f


def rod(a, b, ra, rb=None, flat=1.0):
    a, b, rb = A(*a), A(*b), ra if rb is None else rb

    def f(p):
        ab = b - a
        t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
        q = p - (a + t[:, None] * ab)
        if flat != 1.0:
            q = q * A(1, 1, 1 / flat)
        return np.linalg.norm(q, axis=1) - (ra + (rb - ra) * t)

    return f


def chain(points, radii):
    fs = [rod(a, b, x, y) for a, b, x, y in zip(points, points[1:], radii, radii[1:])]
    return lambda p: np.min([f(p) for f in fs], axis=0)


def melt(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def carve(a, b, k):
    h = np.maximum(k - np.abs(a + b), 0) / k
    return np.maximum(a, -b) + h * h * k * 0.25


class Clay:
    """Shapes melted together. Each has a look (what it's painted as) and a bone."""

    def __init__(self):
        self.add_, self.cut_ = [], []
        self.fine = {}

    def add(self, f, look, bone, k=0.03, both=False):
        if both:
            for s in (1, -1):
                self.add_.append((lambda p, s=s: f(p * A(s, 1, 1)), look, bone.replace("*", "R" if s > 0 else "L"), k))
        else:
            self.add_.append((f, look, bone, k))
        return self

    def cut(self, f, k=0.01, both=False):
        g = (lambda p: f(np.abs(p * A(1, 0, 0)) + p * A(0, 1, 1))) if both else f
        self.cut_.append((g, k))
        return self

    def field(self, p, fine=True):
        d = None
        by = {}
        for f, look, _, k in self.add_:
            e = f(p)
            by[look] = np.minimum(by.get(look, 9), e)
            d = e if d is None else melt(d, e, k)
        for f, k in self.cut_:
            d = carve(d, f(p), k)
        if fine and self.fine:
            keys = list(by)
            near = np.argmin([by[q] for q in keys], axis=0)
            for i, q in enumerate(keys):
                if q in self.fine:
                    m = near == i
                    if m.any():
                        d[m] = d[m] - self.fine[q](p[m])
        return d

    def look(self, p):
        by = {}
        for f, look, _, _ in self.add_:
            by[look] = np.minimum(by.get(look, 9), f(p))
        keys = list(by)
        return keys, np.stack([by[q] for q in keys], 1)

    def weights(self, p, bones, spread):
        W = np.zeros((len(p), len(bones)), F)
        for f, _, bone, _ in self.add_:
            W[:, bones.index(bone)] = np.maximum(W[:, bones.index(bone)], np.exp(-np.maximum(f(p) + 0.004, 0) / spread) * (1 + np.clip(-f(p), 0, 0.05) * 20))
        return W


def runs(f, p, n=250_000):
    return np.concatenate([f(p[i : i + n]) for i in range(0, len(p), n)])


def slope(f, p, e=0.0015):
    g = np.stack([f(p + d) - f(p - d) for d in np.eye(3, dtype=F) * e], 1)
    return unit(g)


def mesh(clay, lo, hi, cell, faces):
    lo, hi = A(*lo), A(*hi)
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i], dtype=F) * cell for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    d = runs(lambda p: clay.field(p, False), g).reshape(n)
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(cell,) * 3)
    v = (v + lo).astype(F)
    # Only the real body, not crumbs.
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    e = np.concatenate([t[:, :2], t[:, 1:]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2))
    size = np.bincount(lab[t[:, 0]])
    keep = size[lab] > size.max() * 0.04
    m = np.cumsum(keep) - 1
    v, t = v[keep], m[t[keep[t[:, 0]]]]
    if len(t) > faces:
        v, t = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - faces / len(t), agg=3)
    v = v.astype(F)
    s = lambda p: clay.field(p, False)
    for _ in range(2):
        v = v - slope(s, v) * np.clip(s(v), -cell, cell)[:, None]
    c = v[t].mean(1)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if np.einsum("ij,ij->i", fn, slope(s, c)).sum() < 0:
        t = t[:, ::-1]
    return v, t.astype(np.int64)


def unwrap(v, t, size):
    at = xatlas.Atlas()
    at.add_mesh(v.astype(np.float32), t.astype(np.uint32))
    co = xatlas.ChartOptions()
    co.max_iterations = 3
    po = xatlas.PackOptions()
    po.resolution, po.padding, po.bilinear = size, 3, True
    at.generate(co, po)
    vm, idx, uv = at[0]
    return vm.astype(int), idx.astype(np.int64), uv.astype(F)


def bake(clay, v, n, uv, t, size, paint, reach):
    tri = np.full((size, size), -1, np.int32)
    bc = np.zeros((size, size, 3), F)
    P = uv * size - 0.5
    for k, (a, b, c) in enumerate(P[t]):
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, size - 1)
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w = np.stack([w0, w1, 1 - w0 - w1], -1)
        ok = (w > -0.02).all(-1)
        tri[Y[ok], X[ok]] = k
        bc[Y[ok], X[ok]] = w[ok]
    mask = tri >= 0
    T, B = t[tri[mask]], bc[mask][..., None]
    p = (v[T] * B).sum(1).astype(F)
    n0 = unit((n[T] * B).sum(1)).astype(F)
    for _ in range(3):
        p = p - n0 * np.clip(runs(clay.field, p), -0.012, 0.012)[:, None]
    nb = runs(lambda q: slope(clay.field, q, 0.0012), p)
    nb = np.where((nb * n0).sum(1, keepdims=True) < 0.1, n0, nb)
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    d1, d2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-12, 1e-12, r)[:, None]
    tt = ((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / r)[tri[mask]]
    bb = ((e2 * d1[:, :1] - e1 * d2[:, :1]) / r)[tri[mask]]
    tt = unit(tt - n0 * (tt * n0).sum(1, keepdims=True))
    hand = np.sign((np.cross(n0, tt) * bb).sum(1, keepdims=True))
    b_ = np.cross(n0, tt) * np.where(hand == 0, 1, hand)
    # v runs down the picture, so the second half flips.
    nx, ny = (nb * tt).sum(1), -(nb * b_).sum(1)
    occ = np.zeros(len(p), F)
    for h, w in ((0.012, 0.5), (0.03, 0.4), (0.07, 0.35), (0.14, 0.25)):
        h = h * reach
        occ += np.clip(h - runs(lambda q: clay.field(q, False), p + nb * h), 0, None) / h * w
    ao = np.clip(1 - occ * 0.75, 0.15, 1)
    col, rough = paint(p, nb)
    a = np.zeros((size, size, 4), F)
    m = np.tile(A(0.5, 0.5, 0.5, 0.5), (size, size, 1))
    a[mask] = np.concatenate([col * ao[:, None], rough[:, None]], 1)
    m[mask] = np.stack([nx * 0.5 + 0.5] * 3 + [ny * 0.5 + 0.5], 1)
    i = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return a[tuple(i)], m[tuple(i)]


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
hexl = lambda h: lin(rgb(h))

BONES = [
    ("hips", None, (0, 0.12, 0.02)), ("chest", "hips", (0, 0.3, 0.05)), ("neck", "chest", (0, 0.57, 0.04)), ("head", "neck", (0, 0.645, 0.015)),
    ("jaw", "head", (0, 0.69, 0.01)), ("brow", "head", (0, 0.78, -0.08)), ("mouth", "head", (0, 0.685, -0.085)),
    ("eyeR", "head", (0.033, 0.757, -0.0685)), ("eyeL", "head", (-0.033, 0.757, -0.0685)), ("lidR", "head", (0.033, 0.757, -0.0685)), ("lidL", "head", (-0.033, 0.757, -0.0685)),
    ("armR", "chest", (0.165, 0.49, 0.04)), ("foreR", "armR", (0.295, 0.29, 0.0)), ("handR", "foreR", (0.21, 0.275, -0.23)),
    ("armL", "chest", (-0.165, 0.49, 0.04)), ("foreL", "armL", (-0.295, 0.29, 0.0)), ("handL", "foreL", (-0.21, 0.275, -0.23)),
    ("hat", "head", (0, 0.83, 0.01)),
]
NAMES = [b[0] for b in BONES]


def raised(p):
    c = A(0, 0.64, 0.02)
    return (np.asarray(p, F) - c) * 1.15 + c + A(0, -0.05, 0)


BONES = [(n, p, tuple(raised(h)) if n in ("neck", "head", "jaw", "brow", "mouth", "eyeR", "eyeL", "lidR", "lidL", "hat") else h) for n, p, h in BONES]


def person(o):
    """The sculpture: head and body as two clays that meet inside the collar."""
    w, belly, bust = o.get("wide", 1), o.get("belly", 0), o.get("bust", 0)
    old = o.get("old", 0)
    # --- Head ---
    h = Clay()
    jw, ch = o.get("jaw", 1), o.get("chin", 0)
    h.add(egg((0, 0.79, 0.012), (0.078, 0.092, 0.097)), "skin", "head")
    h.add(egg((0, 0.735, -0.024), (0.066 * jw, 0.075, 0.066)), "skin", "head", 0.03)
    h.add(egg((0, 0.683, -0.036), (0.05 * jw, 0.034, 0.05)), "skin", "jaw", 0.035)
    h.add(egg((0, 0.664 - ch, -0.066), (0.021, 0.016, 0.018)), "skin", "jaw", 0.025)
    h.add(rod((0, 0.5, 0.05), (0, 0.69, 0.022), 0.052 * (0.8 + 0.2 * w), 0.047), "skin", "neck", 0.03)
    # Cheeks, brow ridge, nose, ears.
    h.add(egg((0.042, 0.722, -0.062), (0.024, 0.02, 0.018)), "skin", "head", 0.022, True)
    h.add(rod((0.012, 0.781, -0.083), (0.05, 0.783, -0.066), 0.0095, 0.0075), "skin", "brow", 0.018, True)
    nl, nw = o.get("nose", 1), o.get("nosew", 1)
    h.add(rod((0, 0.772, -0.083), (0, 0.732, -0.097 - 0.011 * nl), 0.0078, 0.0098 * nw), "skin", "head", 0.016)
    h.add(egg((0, 0.7295, -0.0995 - 0.011 * nl), (0.0108 * nw, 0.0095, 0.0105)), "skin", "head", 0.01)
    h.add(egg((0.0112 * nw, 0.7255, -0.093 - 0.007 * nl), (0.0066, 0.0062, 0.0085)), "skin", "head", 0.007, True)
    h.cut(egg((0.0066 * nw, 0.7195, -0.099 - 0.008 * nl), (0.0035, 0.003, 0.0045)), 0.002, True)
    h.add(egg((0.08, 0.748, 0.014), (0.0085, 0.028, 0.017)), "skin", "head", 0.008, True)
    h.cut(egg((0.0885, 0.75, 0.01), (0.0045, 0.017, 0.009)), 0.005, True)
    # Eye sockets, then lids and lips.
    h.cut(egg((0.033, 0.757, -0.093), (0.0215, 0.0145, 0.018)), 0.014, True)
    h.add(chain([(0.014, 0.7535, -0.0855), (0.033, 0.743, -0.0885), (0.052, 0.7545, -0.0775)], [0.0028, 0.0038, 0.0028]), "skin", "head", 0.006, True)
    full = o.get("lips", 1)
    h.add(chain([(-0.026, 0.6975, -0.083), (-0.008, 0.7025, -0.0955), (0, 0.701, -0.0965), (0.008, 0.7025, -0.0955), (0.026, 0.6975, -0.083)], [0.003, 0.0052 * full, 0.0047 * full, 0.0052 * full, 0.003]), "lip", "mouth", 0.006)
    h.add(chain([(-0.024, 0.6925, -0.081), (0, 0.688, -0.0925), (0.024, 0.6925, -0.081)], [0.003, 0.0062 * full, 0.003]), "lip", "jaw", 0.006)
    # The mouth itself: a slit that the jaw pulls open.
    h.cut(egg((0, 0.6955, -0.074), (0.023, 0.0024, 0.026)), 0.0015)
    h.cut(egg((0, 0.6955, -0.055), (0.024, 0.0075, 0.022)), 0.002)
    if o.get("jowl"):
        h.add(egg((0.045, 0.69, -0.04), (0.026, 0.022, 0.03)), "skin", "jaw", 0.02, True)
        h.add(egg((0, 0.655, -0.025), (0.045, 0.02, 0.04)), "skin", "jaw", 0.02)
    o["hair"](h)

    # --- Body ---
    b = Clay()
    shirt, legs = "shirt", "legs"
    b.add(egg((0, 0.13, 0.03), (0.155 * w, 0.12, 0.125 * (0.9 + 0.1 * w))), shirt, "hips")
    b.add(egg((0, 0.27, 0.045), (0.14 * w, 0.14, 0.1 * (0.85 + 0.15 * w))), shirt, "hips", 0.06)
    b.add(egg((0, 0.42, 0.05), (0.158 * (0.7 + 0.3 * w), 0.13, 0.105 * (0.85 + 0.15 * w))), shirt, "chest", 0.06)
    b.add(rod((0.05, 0.505, 0.05), (0.155, 0.487, 0.045), 0.052, 0.056), shirt, "chest", 0.05, True)
    if belly:
        b.add(egg((0, 0.21, -0.035 - 0.05 * belly), (0.13 * w, 0.13, 0.1 + 0.03 * belly)), shirt, "hips", 0.06)
    if bust:
        b.add(egg((0.062, 0.39, -0.045 - 0.02 * bust), (0.062, 0.06, 0.055 * bust)), shirt, "chest", 0.04, True)
    aw = o.get("arm", 1)
    b.add(rod((0.175, 0.485, 0.04), (0.295, 0.29, 0.0), 0.054 * aw, 0.044 * aw), "sleeve", "arm*", 0.022, True)
    b.add(rod((0.295, 0.29, 0.0), (0.2135, 0.276, -0.205), 0.043 * aw, 0.034 * aw), "fore", "fore*", 0.03, True)
    if o.get("cuffs", True):
        b.add(rod((0.221, 0.277, -0.185), (0.2135, 0.276, -0.212), 0.039 * aw, 0.0385 * aw), "fore", "fore*", 0.006, True)
    # Thighs along the seat, shins down.
    b.add(rod((0.085 * w, 0.09, 0.0), (0.1, 0.1, -0.4), 0.085 * (0.8 + 0.2 * w), 0.06), legs, "hips", 0.05, True)
    b.add(rod((0.1, 0.1, -0.4), (0.1, -0.24, -0.44), 0.058, 0.043), legs, "hips", 0.03, True)
    b.add(rod((0.1, -0.28, -0.43), (0.105, -0.3, -0.56), 0.04, 0.036), "shoe", "hips", 0.02, True)
    if o.get("skirt"):
        b.add(egg((0, 0.06, -0.2), (0.2, 0.12, 0.27)), legs, "hips", 0.06)
        b.add(egg((0, -0.08, -0.4), (0.19, 0.2, 0.13)), legs, "hips", 0.07)
    o["dress"](b)

    # --- Right hand, mirrored for the left ---
    g = Clay()
    m = o.get("hand", 1)
    c = A(0.21, 0.275, -0.23)
    q = lambda x, y, z: tuple(c + A(x, y, z) * m)
    g.add(rod(q(0.002, 0, 0.045), q(0, 0, 0.0), 0.0255 * m, 0.026 * m), "skin", "handR", 0.01)
    g.add(egg(q(0, 0, -0.04), tuple(A(0.041, 0.0165, 0.046) * m)), "skin", "handR", 0.02)
    for i in range(4):
        x = -0.03 + 0.02 * i
        L = (0.052, 0.062, 0.058, 0.045)[i]
        g.add(chain([q(x * 0.9, 0.003, -0.07), q(x * 1.1, 0.001, -0.075 - L * 0.55), q(x * 1.16, -0.018, -0.075 - L)], [0.0108 * m, 0.0095 * m, 0.0078 * m]), "skin", "handR", 0.007)
    g.add(chain([q(-0.03, -0.004, -0.02), q(-0.058, -0.012, -0.052), q(-0.06, -0.018, -0.085)], [0.014 * m, 0.0115 * m, 0.0088 * m]), "skin", "handR", 0.012)

    # Wrinkles, pores, cloth.
    tex = lambda p, s, a, seed=0: a * fbm(p, s, 3, seed)
    crow = lambda p: old * 0.0004 * np.sin((p[:, 1] - 0.757 + np.abs(p[:, 0]) * 0.4) * 900) * step(0.046, 0.058, np.abs(p[:, 0])) * step(0.09, 0.07, np.abs(p[:, 0])) * step(0.03, 0.01, np.abs(p[:, 1] - 0.757)) * step(0, -0.03, p[:, 2])
    fore = lambda p: old * 0.00045 * np.sin(p[:, 1] * 620 + 2 * noise(p, 30)) * step(0.797, 0.807, p[:, 1]) * step(0.845, 0.828, p[:, 1]) * step(-0.03, -0.06, p[:, 2])
    fold = lambda p: -old * 0.0017 * np.exp(-(((np.abs(p[:, 0]) - 0.03 - (0.72 - p[:, 1]) * 0.35) / 0.0028) ** 2)) * step(0.683, 0.695, p[:, 1]) * step(0.728, 0.715, p[:, 1]) * step(-0.04, -0.06, p[:, 2])
    h.fine["skin"] = lambda p: tex(p, 160, 0.00035) + crow(p) + fore(p) + fold(p) + tex(p, 45, 0.0006 * old, 3)
    h.fine["lip"] = lambda p: 0.00025 * np.sin(p[:, 0] * 2200)
    g.fine["skin"] = lambda p: tex(p, 140, 0.0004) + 0.0009 * old * np.sin(p[:, 0] * 420 + 3 * noise(p, 30)) * step(0.265, 0.28, p[:, 1])
    cloth = o.get("weave", 0.0009)

    def folds(p):
        # Creases gather at elbows, waist and hips.
        el = np.exp(-(np.linalg.norm(p * A(0, 1, 1) - A(0, 0.29, 0.0), axis=1) / 0.07) ** 2) * step(0.15, 0.2, np.abs(p[:, 0]))
        wa = np.exp(-(((p[:, 1] - 0.2) / 0.07) ** 2)) * step(0.17 * w, 0.12, np.abs(p[:, 0]))
        a = noise(p, (18, 60, 22), 3) * (0.0016 + 0.005 * el + 0.0045 * wa)
        return a + 0.0025 * fbm(p, (12, 24, 12), 3, 8) + cloth * noise(p, 330, 1)

    for k in ("shirt", "sleeve", "fore", "legs"):
        b.fine[k] = folds
    b.fine["shoe"] = lambda p: 0 * p[:, 0]
    if o.get("knit"):
        b.fine["shirt"] = b.fine["sleeve"] = b.fine["fore"] = lambda p: folds(p) + 0.0016 * np.abs(np.sin(p[:, 0] * 330 + 1.5 * np.sin(p[:, 1] * 420))) + 0.0008 * np.sin(p[:, 1] * 420)
    b.fine["skin"] = h.fine["skin"]
    for c_, k in ((h, "hair"), (h, "beard")):
        c_.fine[k] = o.get("strand", lambda p: 0.0035 * np.abs(noise(p, (130, 22, 60), 4)) + 0.003 * noise(p, (45, 14, 30), 6))
    return h, b, g


def painter(o, clay):
    skin, look = hexl(o["skin"]), {k: hexl(v) for k, v in o["looks"].items()}
    lip = hexl(o.get("lip", "#a8584c"))
    pat = o.get("pattern")
    soft = {"skin": 0.46, "lip": 0.34, "hair": 0.5, "beard": 0.62, "shoe": 0.35}

    def paint(p, n):
        keys, D = clay.look(p)
        D = D.copy()
        if "lip" in keys:
            D[:, keys.index("lip")] += 0.0021
        W = np.exp(-np.maximum(D - D.min(1, keepdims=True), 0) / 0.0005)
        W /= W.sum(1, keepdims=True)
        col, rough = np.zeros((len(p), 3), F), np.zeros(len(p), F)
        for i, k in enumerate(keys):
            c = np.tile(skin if k == "skin" else lip if k == "lip" else look.get(k, look.get("shirt")), (len(p), 1))
            if k == "skin":
                x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
                warm = np.exp(-((x - 0.043) ** 2 + (y - 0.722) ** 2) / 0.0006) * step(-0.02, -0.05, z) + 0.7 * np.exp(-(x**2 + (y - 0.727) ** 2) / 0.00022) * step(-0.08, -0.1, z) + 0.8 * step(0.074, 0.084, x) * (y > 0.7)
                warm = warm * o.get("blush", 0.5) + 0.25 * (y < 0.4)
                c = c * (1 - warm[:, None] * A(0.02, 0.33, 0.36))
                c = c * (1 + 0.09 * fbm(p, 55, 3, 2)[:, None])
                # Eyebrows, shadow of a beard, freckles, the dark inside the mouth.
                bw = np.exp(-(((y - 0.7885 + (x - 0.03) ** 2 * 5 - 0.0) / (0.0042 * o.get("browy", 1))) ** 2)) * step(0.008, 0.014, x) * step(0.062, 0.05, x) * step(-0.03, -0.055, z)
                bw = bw * (0.75 + 0.35 * noise(p, (420, 130, 200), 5))
                c = c * (1 - np.clip(bw, 0, 1)[:, None]) + hexl(o["browc"]) * np.clip(bw, 0, 1)[:, None]
                if o.get("stubble"):
                    s = step(0.722, 0.7, y) * step(0.64, 0.66, y) * step(0.03, -0.01, z) * o["stubble"]
                    c = c * (1 - 0.5 * s[:, None])
                if o.get("freckles"):
                    s = (noise(p, 260, 9) > 0.62) * np.exp(-((y - 0.727) / 0.014) ** 2) * step(-0.05, -0.07, z)
                    c = c * (1 - 0.4 * s[:, None] * A(0.5, 1, 1.2))
                if o.get("shadow"):
                    s = np.exp(-(((x - 0.034) / 0.02) ** 2) - (((y - 0.77) / 0.0085) ** 2)) * step(-0.05, -0.07, z)
                    c = c * (1 - s[:, None]) + hexl(o["shadow"]) * s[:, None]
                inside = np.clip((-0.077 - (-0.0)) * 0 + step(-0.0815, -0.074, z), 0, 1) * np.exp(-(((y - 0.6955) / 0.011) ** 4)) * step(0.028, 0.02, x) * (n[:, 1] * (p[:, 1] - 0.6955) < 0.002)
                c = c * (1 - inside[:, None]) + hexl("#3a0f10") * inside[:, None]
            elif k == "lip":
                x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
                deep = np.clip(step(-0.0845, -0.0775, z) * np.exp(-(((y - 0.6955) / 0.012) ** 4)), 0, 1)
                c = c * (1 - deep[:, None]) + hexl("#3a0f10") * deep[:, None]
            elif pat and k in pat[0]:
                c = pat[1](p, c, k)
            if k in ("hair", "beard"):
                c = c * (1 + 0.35 * noise(p, (170, 26, 80), 4)[:, None])
            elif k != "skin":
                c = c * (1 + 0.1 * fbm(p, 40, 3, 5)[:, None])
            col += c * W[:, i : i + 1]
            rough += W[:, i] * soft.get(k, o.get("sheen", {}).get(k, 0.82))
        return np.clip(col, 0.002, 1), np.clip(rough, 0.05, 1)

    return paint


def eyes(iris):
    """Eyeballs and lids, painted in one corner of the picture."""
    out = []
    for s, b, l in ((1, "eyeR", "lidR"), (-1, "eyeL", "lidL")):
        out.append((s, b, l))
    return out


def dome(r, a0, a1, n=12, m=6):
    """Part of a ball round the -z axis, from angle a0 to a1 (degrees)."""
    th = np.radians(np.linspace(a0, a1, m + 1))
    ph = np.linspace(0, 2 * np.pi, n + 1)
    V = np.stack([np.outer(np.sin(th), np.cos(ph)), np.outer(np.sin(th), np.sin(ph)), -np.outer(np.cos(th), np.ones_like(ph))], -1).reshape(-1, 3)
    T = []
    k = n + 1
    for i in range(m):
        for j in range(n):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            T += [(a, b, c), (a, c, d)]
    T = np.array(T)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if (fn * V[T[:, 0]]).sum() < 0:
        T = T[:, ::-1]
    return (V * r).astype(F), T, V.astype(F), th


def build(name, o, out):
    h, b, g = person(o)
    size = 1024
    A_ = np.zeros((size, size, 4), F)
    N_ = np.tile(A(0.5, 0.5, 0.5, 0.5), (size, size, 1))
    V, T, NN, U, W = [], [], [], [], []

    def put(v, t, n, uv, w, rect):
        x, y, s = rect
        base = sum(len(q) for q in V)
        V.append(v)
        T.append(t + base)
        NN.append(n)
        U.append(np.stack([(x + uv[:, 0] * s) / size, (y + uv[:, 1] * s) / size], 1))
        W.append(w)

    def part(clay, lo, hi, cell, faces, rect, spread, reach, fix=None):
        v, t = mesh(clay, lo, hi, cell, faces)
        src, t2, uv = unwrap(v, t, rect[2])
        n = slope(lambda p: clay.field(p, False), v, 0.004)
        a, m = bake(clay, v[src], n[src], uv, t2, rect[2], painter(o, clay), reach)
        x, y, s = rect
        A_[y : y + s, x : x + s] = a
        N_[y : y + s, x : x + s] = m
        if clay is h:
            # Nothing grows across the mouth: behind it are teeth and a dark pouch.
            q = v[src][t2]
            c = q.mean(1)
            across = (q[:, :, 1].min(1) < 0.6958) & (q[:, :, 1].max(1) > 0.6952)
            t2 = t2[~((across | (np.abs(c[:, 1] - 0.6955) < 0.003)) & (np.abs(c[:, 0]) < 0.0225) & (c[:, 2] < -0.07))]
        w = clay.weights(v[src], NAMES, spread)
        if fix:
            w = fix(v[src], w)
        return v[src], t2, n[src], uv, w

    I = {k: i for i, k in enumerate(NAMES)}

    def face(p, w):
        # Above the slit goes with the head, below with the jaw, even where they touch.
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        front = step(0.02, -0.03, z)
        below = step(0.6975, 0.6935, y + 6 * np.maximum(x - 0.02, 0) ** 1.0 * 0.25) * front * step(0.61, 0.645, y)
        lipz = np.exp(-(((y - 0.7) / 0.02) ** 2)) * step(0.045, 0.028, x) * step(-0.05, -0.07, z)
        w = w.copy()
        total = w[:, I["head"]] + w[:, I["jaw"]] + w[:, I["mouth"]]
        w[:, I["jaw"]] = total * below
        rest = total * (1 - below)
        # Corners of the mouth can smile or droop.
        corner = np.exp(-(((x - 0.027) / 0.014) ** 2) - (((y - 0.7) / 0.018) ** 2)) * step(-0.04, -0.06, z)
        w[:, I["mouth"]] = total * np.clip(corner * 0.8 + lipz * 0.12, 0, 0.85)
        w[:, I["head"]] = rest * (1 - np.clip(corner * 0.8, 0, 0.8))
        br = np.exp(-(((y - 0.79) / 0.013) ** 2)) * step(0.075, 0.05, x) * step(-0.02, -0.05, z)
        w[:, I["brow"]] = total * br * 0.85
        w[:, I["head"]] *= 1 - br * 0.85
        w[:, I["neck"]] *= step(0.7, 0.66, y)
        return w

    hs = 1
    P = part(h, (-0.17, 0.5, -0.17), (0.17, 1.02, 0.2), 0.0052, o.get("htris", 3400), (0, 0, 640), 0.012, 1, face)
    put(*P, (0, 0, 640))
    P = part(b, (-0.36, -0.36, -0.62), (0.36, 0.6, 0.3), 0.012, o.get("btris", 2600), (640, 0, 384), 0.03, 2.5)
    put(*P, (640, 0, 384))
    P = part(g, (0.11, 0.2, -0.42), (0.29, 0.34, -0.14), 0.005, 620, (640, 384, 256), 0.02, 0.5)
    put(*P, (640, 384, 256))
    v, t, n, uv, w = P
    wl = w.copy()
    wl[:, I["handL"]], wl[:, I["handR"]] = w[:, I["handR"]], 0
    put(v * A(-1, 1, 1), t[:, ::-1], n * A(-1, 1, 1), uv, wl, (640, 384, 256))

    # Eyes: white, iris, pupil and a dark rim, seen straight on.
    e = 128
    yy, xx = np.mgrid[0:e, 0:e]
    r = np.hypot(xx - e / 2 + 0.5, yy - e / 2 + 0.5) / (e / 2)
    ang = np.arctan2(yy - e / 2, xx - e / 2)
    ir = hexl(o["iris"])
    q = np.tile(hexl("#e9e3da"), (e, e, 1)) * (1 - 0.35 * step(0.55, 1, r))[..., None]
    streak = 0.75 + 0.5 * (0.5 + 0.5 * np.sin(ang * 23 + 3 * np.sin(ang * 5)))
    q = np.where((r < 0.4)[..., None], ir * (streak * (0.6 + r * 1.6))[..., None], q)
    q = np.where(((r > 0.36) & (r < 0.42))[..., None], q * 0.25, q)
    q = np.where((r < 0.17)[..., None], 0.004, q)
    glint = np.exp(-(((xx - e * 0.42) ** 2 + (yy - e * 0.38) ** 2) / 14))
    q = q + glint[..., None] * 0.7
    A_[640 : 640 + e, 0:e] = np.concatenate([np.clip(q, 0, 1), np.full((e, e, 1), 0.06)], -1)
    A_[640 : 640 + e, e : 2 * e] = np.concatenate([np.tile(hexl(o["skin"]) * A(0.86, 0.72, 0.7) if not o.get("shadow") else hexl(o["shadow"]), (e, e, 1)), np.full((e, e, 1), 0.5)], -1)
    # Teeth: a strip, with gaps.
    tx = np.arange(e) / e
    tt = np.tile(hexl("#e8dfcd"), (e, e, 1)) * (1 - 0.55 * np.exp(-((np.abs((tx * 8) % 1 - 0.5) - 0.5) / 0.07) ** 2))[None, :, None]
    A_[640 : 640 + e, 2 * e : 3 * e] = np.concatenate([tt, np.full((e, e, 1), 0.2)], -1)
    R = 0.0148
    for s, eb, lb in ((1, "eyeR", "lidR"), (-1, "eyeL", "lidL")):
        c = A(s * 0.033, 0.757, -0.0685)  # before the head is raised
        v, t, n, th = dome(R, 0, 100, 14, 7)
        u = np.stack([0.5 - v[:, 0] / R / 2 * 0.96, 0.5 - v[:, 1] / R / 2 * 0.96], 1)
        put(v + c, t, n, u, np.eye(len(NAMES), dtype=F)[[I[eb]]].repeat(len(v), 0), (3, 643, 122))
        # Lid: half a slightly bigger ball, resting back over the top of the eye.
        v, t, n, th = dome(R * 1.09, 0, 88, 14, 5)
        k = np.radians(117 - o.get("lid", 22))
        m = np.array([[1, 0, 0], [0, np.cos(k), -np.sin(k)], [0, np.sin(k), np.cos(k)]], F)
        v, n = v @ m.T, n @ m.T
        put(v + c, t, n, np.full((len(v), 2), 0.5, F), np.eye(len(NAMES), dtype=F)[[I[lb]]].repeat(len(v), 0), (131, 643, 122))
    for bone, y, d in (("head", 0.7005, -1), ("jaw", 0.6885, 1)):
        a = np.linspace(-0.95, 0.95, 9)
        x, z = np.sin(a) * 0.0195, -0.0835 + (1 - np.cos(a)) * 0.02
        lo, hi = (y - 0.0025, y + 0.006) if d < 0 else (y - 0.006, y + 0.002)
        v = np.concatenate([np.stack([x, np.full(9, lo), z], 1), np.stack([x, np.full(9, hi), z], 1)]).astype(F)
        t = np.array([q for i in range(8) for q in ((i, 9 + i, i + 1), (i + 1, 9 + i, 10 + i))])
        n = np.tile(np.stack([np.sin(a), 0 * a, -np.cos(a)], 1), (2, 1)).astype(F)
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        if (fn * n[t[:, 0]]).sum() < 0:
            t = t[:, ::-1]
        u = np.concatenate([np.stack([np.linspace(0, 1, 9), np.full(9, 0.9)], 1), np.stack([np.linspace(0, 1, 9), np.full(9, 0.1)], 1)])
        put(v, t, n, u, np.eye(len(NAMES), dtype=F)[[I[bone]]].repeat(18, 0), (259, 643, 122))

    # The pouch.
    A_[640 : 640 + e, 3 * e : 4 * e] = np.concatenate([np.tile(hexl("#3d1113"), (e, e, 1)), np.full((e, e, 1), 0.6)], -1)
    gu, gv = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(0, 1, 7), indexing="ij")
    gu, gv = gu.ravel(), gv.ravel()
    a = gv * np.pi
    side = np.sqrt(1 - 0.75 * gu**2)
    v = np.stack([gu * 0.027, 0.6955 + 0.0125 * np.cos(a) * side, -0.0775 + 0.022 * gu**2 + 0.036 * np.sin(a) * side], 1).astype(F)
    t = np.array([q for i in range(6) for j in range(6) for q in ((i * 7 + j, i * 7 + j + 1, i * 7 + j + 8), (i * 7 + j, i * 7 + j + 8, i * 7 + j + 7))])
    n = unit(A(0, 0.6955, -0.12) - v).astype(F)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (fn * n[t[:, 0]]).sum() < 0:
        t = t[:, ::-1]
    w = np.zeros((len(v), len(NAMES)), F)
    w[:, I["jaw"]] = step(0.35, 0.65, gv)
    w[:, I["head"]] = 1 - w[:, I["jaw"]]
    put(v, t, n, np.full((len(v), 2), 0.5, F), w, (387, 643, 122))

    v, t, n, u, w = np.concatenate(V), np.concatenate(T), np.concatenate(NN), np.concatenate(U), np.concatenate(W)
    # A slightly bigger head on a shorter neck: faces have to read in a small mirror.
    # The pieces went in this order: head, body, two hands, then eyes, lids and teeth.
    part_of = np.repeat(np.arange(len(V)), [len(q) for q in V])
    top = (part_of == 0) | (part_of > 3)
    v = np.where(top[:, None], raised(v), v).astype(F)
    save(f"{out}/{name}.glb", name, v, t, n, u, w)
    c = np.concatenate([srgb(A_[..., :3]), A_[..., 3:]], -1)
    Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{out}/{name}_c.png")
    Image.fromarray((np.clip(N_, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{out}/{name}_n.png")
    print(name, len(v), "vertices", len(t), "triangles", flush=True)


def save(path, name, v, t, n, u, w):
    j = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "skins": [], "accessors": [], "bufferViews": [], "materials": [{"name": "person"}]}
    b = bytearray()

    def acc(a, kind, target=None, norm=False, bounds=False):
        a = np.ascontiguousarray(a)
        while len(b) % 4:
            b.append(0)
        d = {"buffer": 0, "byteOffset": len(b), "byteLength": a.nbytes}
        if target:
            d["target"] = target
        b.extend(a.tobytes())
        j["bufferViews"].append(d)
        q = {"bufferView": len(j["bufferViews"]) - 1, "componentType": {"float32": 5126, "uint32": 5125, "uint8": 5121}[a.dtype.name], "count": a.size if kind == "SCALAR" else len(a), "type": kind}
        if norm:
            q["normalized"] = True
        if bounds:
            q["min"], q["max"] = a.min(0).tolist(), a.max(0).tolist()
        j["accessors"].append(q)
        return len(j["accessors"]) - 1

    k = np.argsort(-w, 1)[:, :4]
    ww = np.take_along_axis(w, k, 1)
    ww[ww < 0.03 * ww.max(1, keepdims=True)] = 0
    ww = ww / np.maximum(ww.sum(1, keepdims=True), 1e-9)
    at = {"POSITION": acc(v.astype(F), "VEC3", 34962, bounds=True), "NORMAL": acc(unit(n).astype(F), "VEC3", 34962), "TEXCOORD_0": acc(u.astype(F), "VEC2", 34962), "JOINTS_0": acc(k.astype(np.uint8), "VEC4", 34962), "WEIGHTS_0": acc(ww.astype(F), "VEC4", 34962)}
    j["meshes"].append({"name": name, "primitives": [{"attributes": at, "indices": acc(t.astype(np.uint32).reshape(-1), "SCALAR", 34963), "material": 0}]})
    head = {q[0]: A(*q[2]) for q in BONES}
    ids = {q[0]: i for i, q in enumerate(BONES)}
    for bone, parent, _ in BONES:
        at = head[bone] - (head[parent] if parent else 0)
        j["nodes"].append({"name": bone, "translation": [float(x) for x in at]})
    for bone, parent, _ in BONES:
        if parent:
            j["nodes"][ids[parent]].setdefault("children", []).append(ids[bone])
        else:
            j["scenes"][0]["nodes"].append(ids[bone])
    inv = np.tile(np.eye(4, dtype=F), (len(BONES), 1, 1))
    for i, q in enumerate(BONES):
        inv[i, 3, :3] = -head[q[0]]
    j["skins"].append({"joints": list(range(len(BONES))), "inverseBindMatrices": acc(inv.reshape(-1, 16), "MAT4")})
    j["nodes"].append({"name": name, "mesh": 0, "skin": 0})
    j["scenes"][0]["nodes"].append(len(j["nodes"]) - 1)
    while len(b) % 4:
        b.append(0)
    j["buffers"] = [{"byteLength": len(b)}]
    js = json.dumps(j).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(b)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(b), 0x004E4942) + b)


# --- Who they are --------------------------------------------------------------------


def hair_nan(h):
    h.add(egg((0, 0.812, 0.016), (0.0865, 0.092, 0.094)), "hair", "head", 0.006)
    h.add(egg((0.068, 0.785, 0.004), (0.022, 0.04, 0.045)), "hair", "head", 0.012, True)
    h.add(egg((0, 0.842, 0.105), (0.043, 0.04, 0.038)), "hair", "head", 0.008)
    h.cut(egg((0, 0.752, -0.11), (0.064, 0.072, 0.06)), 0.008) if False else None


def hair_kid(h):
    h.add(egg((0, 0.812, 0.02), (0.087, 0.085, 0.096)), "hair", "head", 0.006)
    for i in range(7):
        x = -0.054 + 0.018 * i
        h.add(rod((x, 0.836, -0.062), (x * 1.12 + 0.006, 0.803 - 0.004 * (i % 3), -0.09 + abs(x) * 0.25), 0.013, 0.004), "hair", "head", 0.008)


def hair_teen(h):
    h.add(egg((0, 0.812, 0.024), (0.0885, 0.09, 0.097)), "hair", "head", 0.006)
    for i in range(8):
        x = -0.06 + 0.017 * i
        h.add(rod((x + 0.02, 0.862, -0.045), (x - 0.014, 0.785 + 0.018 * (i / 7), -0.094 + abs(x) * 0.35), 0.019, 0.005), "hair", "head", 0.01)
    for s in (-1, 1):
        for k in range(4):
            h.add(rod((s * 0.078, 0.8, 0.0 + 0.022 * k), (s * (0.09 - 0.003 * k), 0.715 + 0.006 * k, 0.012 + 0.028 * k), 0.017, 0.006), "hair", "head", 0.01)


def hair_clerk(h):
    h.add(egg((0, 0.812, 0.018), (0.084, 0.084, 0.092)), "hair", "head", 0.005)
    for s in (-1, 1):
        h.add(chain([(s * 0.002, 0.7115, -0.106), (s * 0.02, 0.709, -0.1), (s * 0.037, 0.7125, -0.084), (s * 0.045, 0.72, -0.077)], [0.0055, 0.0062, 0.0036, 0.0015]), "beard", "mouth", 0.004)


def hair_singer(h):
    h.add(egg((0, 0.818, 0.034), (0.092, 0.095, 0.098)), "hair", "head", 0.006)
    h.add(egg((0, 0.905, 0.05), (0.066, 0.056, 0.064)), "hair", "head", 0.02)
    h.add(egg((0, 0.952, 0.055), (0.04, 0.036, 0.04)), "hair", "head", 0.015)
    for s in (-1, 1):
        h.add(chain([(s * 0.076, 0.8, -0.022), (s * 0.088, 0.75, -0.012), (s * 0.084, 0.705, -0.014), (s * 0.09, 0.675, -0.012)], [0.014, 0.012, 0.009, 0.004]), "hair", "head", 0.008)


def hair_sailor(h):
    h.add(egg((0, 0.8, 0.034), (0.083, 0.08, 0.086)), "hair", "head", 0.005)
    # A full beard, parted by the mouth.
    h.add(egg((0, 0.655, -0.058), (0.062, 0.052, 0.045)), "beard", "jaw", 0.012)
    h.add(egg((0, 0.625, -0.07), (0.04, 0.042, 0.03)), "beard", "jaw", 0.02)
    for s in (-1, 1):
        h.add(chain([(s * 0.078, 0.755, -0.008), (s * 0.075, 0.705, -0.025), (s * 0.055, 0.668, -0.048)], [0.012, 0.018, 0.024]), "beard", "jaw", 0.014)
        h.add(chain([(s * 0.003, 0.711, -0.107), (s * 0.022, 0.707, -0.101), (s * 0.042, 0.693, -0.084)], [0.0075, 0.0085, 0.005]), "beard", "mouth", 0.005)


def dress_nan(b):
    b.add(chain([(-0.075, 0.53, 0.02), (-0.045, 0.49, -0.045), (0, 0.465, -0.062), (0.045, 0.49, -0.045), (0.075, 0.53, 0.02)], [0.014] * 5), "collar", "chest", 0.008)
    b.add(egg((0, 0.535, 0.045), (0.062, 0.03, 0.055)), "collar", "chest", 0.01)


def dress_plain(b):
    b.add(egg((0, 0.532, 0.045), (0.064, 0.026, 0.06)), "shirt", "chest", 0.012)


def dress_teen(b):
    # The hood, thrown back.
    b.add(chain([(-0.07, 0.535, -0.02), (-0.105, 0.55, 0.06), (0, 0.545, 0.135), (0.105, 0.55, 0.06), (0.07, 0.535, -0.02)], [0.026, 0.038, 0.05, 0.038, 0.026]), "shirt", "chest", 0.02)
    b.add(rod((0.03, 0.5, -0.045), (0.034, 0.4, -0.068), 0.005), "cord", "chest", 0.002, True)
    b.add(egg((0, 0.24, -0.06), (0.095, 0.055, 0.03)), "shirt", "hips", 0.01)


def dress_clerk(b):
    b.add(egg((0, 0.53, 0.04), (0.058, 0.034, 0.056)), "collar", "chest", 0.004)
    b.add(egg((0, 0.44, -0.04), (0.042, 0.1, 0.03)), "collar", "chest", 0.004)
    b.add(chain([(0, 0.505, -0.045), (0, 0.44, -0.078), (0, 0.36, -0.078)], [0.012, 0.014, 0.02]), "tie", "chest", 0.003)
    for s in (-1, 1):
        b.add(chain([(s * 0.066, 0.54, 0.01), (s * 0.058, 0.48, -0.055), (s * 0.018, 0.35, -0.082)], [0.014, 0.02, 0.012]), "lapel", "chest", 0.006)


def dress_singer(b):
    b.add(egg((0, 0.53, 0.04), (0.075, 0.055, 0.068)), "skin", "chest", 0.03)
    b.add(egg((0, 0.475, -0.025), (0.118, 0.055, 0.068)), "skin", "chest", 0.03)
    b.add(rod((0.08, 0.512, 0.045), (0.15, 0.497, 0.045), 0.066, 0.066), "skin", "chest", 0.03, True)


def dress_sailor(b):
    b.add(rod((0, 0.51, 0.045), (0, 0.575, 0.035), 0.068, 0.062), "shirt", "chest", 0.01)


def stripes(p, c, k):
    s = np.sin(p[:, 1] * 150 if k == "shirt" else (p[:, 1] - p[:, 2] * 0.2) * 150) > 0
    return np.where(s[:, None], c, hexl("#e9e2d0"))


def flowers(p, c, k):
    m = noise(p, 48, 7) > 0.42
    q = noise(p, 48, 8) > 0.1
    return np.where((m & q)[:, None], hexl("#e6c7d8"), np.where(m[:, None], hexl("#d9a94f"), c))


def pinstripe(p, c, k):
    s = np.abs(np.sin(p[:, 0] * 190)) > 0.985
    return np.where(s[:, None], c * 2.6, c)


def spangles(p, c, k):
    s = noise(p, 300, 7)
    return c * (0.75 + 0.9 * np.clip(s, 0, 1))[:, None]


WHO = {
    "nan": dict(skin="#d9a98c", iris="#5f7f8f", browc="#b9b2a8", old=1, wide=1.18, belly=0.5, bust=0.9, jaw=1.06, jowl=True, nose=0.55, nosew=1.05, lip="#a45a55", blush=0.8, lid=30, hand=0.92, skirt=True, knit=True,
                looks=dict(hair="#c9c6c0", shirt="#8a7bb0", sleeve="#8a7bb0", fore="#8a7bb0", collar="#efe7dc", legs="#4d5b7a", shoe="#3a2c28"), hair=hair_nan, dress=dress_nan, pattern=(("legs",), flowers)),
    "kid": dict(skin="#8a5a3c", iris="#3a2415", browc="#1d1410", jaw=1.06, chin=-0.003, nose=0.3, nosew=1.0, wide=0.82, arm=0.86, blush=0.35, lid=12, lip="#8f4a40", hand=0.86,
                looks=dict(hair="#1b1310", shirt="#c23b2e", sleeve="#c23b2e", fore="#8a5a3c", legs="#3d5a80", shoe="#e6e1d6"), hair=hair_kid, dress=dress_plain, pattern=(("shirt", "sleeve"), stripes), cuffs=False),
    "teen": dict(skin="#e0b592", iris="#4f6b45", browc="#3a2a22", jaw=0.94, chin=0.004, nose=0.9, nosew=0.9, wide=0.9, freckles=True, lid=34, lip="#b06a5f",
                 looks=dict(hair="#3f6f78", shirt="#39503a", sleeve="#39503a", fore="#39503a", cord="#d9d2c0", legs="#2a2d33", shoe="#b5463c"), hair=hair_teen, dress=dress_teen),
    "clerk": dict(skin="#a9724e", iris="#3b2a1c", browc="#17110e", old=0.45, jaw=0.9, chin=0.006, nose=1.5, nosew=0.95, wide=0.88, arm=0.9, stubble=0.5, lid=24, lip="#8a4f42", browy=1.3,
                  looks=dict(hair="#17120f", beard="#17120f", shirt="#4a4f57", sleeve="#4a4f57", fore="#4a4f57", collar="#ece8de", tie="#9c2f2a", lapel="#3c4148", legs="#3c4148", shoe="#1c1512"), sheen=dict(tie=0.4), hair=hair_clerk, dress=dress_clerk, pattern=(("shirt", "sleeve", "fore", "legs"), pinstripe)),
    "singer": dict(skin="#edc6ad", iris="#3f6a8a", browc="#2a1712", old=0.3, jaw=1.08, jowl=True, nose=0.8, nosew=0.95, wide=1.32, belly=0.8, bust=1.25, arm=1.18, lips=1.35, lip="#b3202c", blush=0.9, lid=26, shadow="#4f7a86", skirt=True, cuffs=False,
                   looks=dict(hair="#4a1f16", shirt="#8f1f38", sleeve="#edc6ad", fore="#c9a24a", legs="#8f1f38", shoe="#8f1f38"), sheen=dict(shirt=0.36, legs=0.36, fore=0.4), hair=hair_singer, dress=dress_singer, pattern=(("shirt", "legs"), spangles)),
    "sailor": dict(skin="#c98a6a", iris="#4f7c94", browc="#d8d3c8", old=0.9, jaw=1.05, nose=1.2, nosew=1.35, wide=1.12, belly=0.6, arm=1.1, blush=1.0, lid=30, browy=1.7, hand=1.08, knit=True,
                   looks=dict(hair="#d3cdc1", beard="#dcd7cc", shirt="#26364f", sleeve="#26364f", fore="#26364f", legs="#3a3d45", shoe="#17181a"), hair=hair_sailor, dress=dress_sailor),
}

# --- Hats and things, on the hat bone (its origin is the crown of the head) ---------------


def hats():
    out = {}
    straw = join(
        turned([(0.176, -0.028), (0.18, -0.022), (0.098, -0.008), (0.09, 0.0), (0.083, 0.055), (0.066, 0.074), (0, 0.08)], "canvas", 28, tint="#d8b878", sharp=50),
        turned([(0, -0.012), (0.095, -0.014), (0.176, -0.03)], "canvas", 28, tint="#b8975c"), turned([(0.0935, -0.004), (0.0885, 0.028)], "canvas", 28, tint="#8a7bb0"),
        [join(ball(0.014, "canvas", n=4, tint=t), [ball(0.011, "canvas", np.cos(a) * 0.018, np.sin(a) * 0.018, 0.002, 4, tint=c) for a in np.linspace(0, 6.28, 5, endpoint=False)]).yaw(q).at(np.sin(np.radians(q)) * 0.104, 0.016 + 0.006 * (i % 2), -np.cos(np.radians(q)) * 0.104) for i, (q, t, c) in enumerate(((-52, "#e0b33c", "#efe7d6"), (-34, "#efe7d6", "#b5463c"), (-16, "#e0b33c", "#e6a7b8")))],
    )
    out["hat-nan"] = straw.at(0, 0.028, 0.008).pitch(4)
    cap = []
    for i in range(6):
        cap.append(turned([(0.095, -0.016), (0.0945, 0.012), (0.08, 0.05), (0.045, 0.078), (0, 0.086)], "canvas", 5, tint=["#e0b33c", "#2f6b74", "#b5463c"][i % 3], arc=(60 * i, 60 * i + 60), sharp=80))
    peak_ = sheet(lambda u, v: np.stack([np.sin((u - 0.5) * 2.1) * (0.094 + 0.062 * v * np.cos((u - 0.5) * 2.4)), -0.014 - 0.014 * v, -np.cos((u - 0.5) * 2.1) * (0.094 + 0.062 * v * np.cos((u - 0.5) * 2.4))], 1), 14, 4, "canvas", "#b5463c", both=True)
    out["hat-kid"] = join(cap, peak_, drum(0.008, 0.03, "brass", 0, 0.084, 0, 8), ball(0.011, "brass", 0, 0.118, 0, 6)).at(0, 0.012, 0.006)
    out["propeller"] = join([sheet(lambda u, v, s=s: np.stack([s * (0.012 + u * 0.075), 0.007 * (v - 0.5) * s * 2 + 0 * u, (v - 0.5) * (0.016 + 0.018 * np.sin(u * 3))], 1), 6, 2, "paint", "#b5463c" if s > 0 else "#2f6b74", both=True) for s in (-1, 1)])
    phones = join(
        pipe([(0.098 * np.cos(a), -0.085 + 0.17 * np.sin(a) ** 0.85, 0.012) for a in np.linspace(0, np.pi, 17)], 0.0085, "canvas", 7, "#26282b"),
        [join(drum(0.035, 0.022, "canvas", sides=16, tint="#26282b", bevel=0.006), drum(0.03, 0.02, "paint", y=0.02, sides=16, tint="#d9762f", bevel=0.004)).roll(-90 * s).at(s * 0.086, -0.085, 0.012) for s in (-1, 1)],
    )
    out["hat-teen"] = phones
    out["hat-clerk"] = join(
        turned([(0.0, -0.004), (0.09, -0.004), (0.128, 0.008), (0.133, 0.016), (0.128, 0.013), (0.094, 0.002), (0.0915, 0.03), (0.087, 0.06), (0.066, 0.09), (0.034, 0.103), (0, 0.106)], "canvas", 28, tint="#22242a", sharp=60), turned([(0.0945, 0.002), (0.0935, 0.026)], "smooth_leather", 28, tint="#101114"),
    ).scale(1, 1, 1.13).at(0, 0.02, 0.012)
    tiara = join([pipe([(0.095 * np.cos(a), 0.0, 0.02 - 0.095 * np.sin(a)) for a in np.linspace(0.1, np.pi - 0.1, 13)], 0.0045, "brass", 6)], [ball(0.0075, "glass", 0.095 * np.cos(a), 0.012 + 0.012 * np.sin(a), 0.02 - 0.096 * np.sin(a), 5, tint="#d84a5a") for a in np.linspace(0.5, np.pi - 0.5, 7)])
    plume = []
    for k in range(3):
        n = 13
        t = np.linspace(0, 1, n)
        P = np.stack([0.035 + 0.02 * k + 0.08 * t**1.5 * (0.6 + 0.4 * k), 0.02 + 0.2 * t - 0.09 * t**3, 0.02 + 0.03 * k * t + 0.06 * t**2], 1)
        W_ = 0.028 * np.sin(np.pi * np.clip(t * 0.93 + 0.06, 0, 1)) ** 0.6
        V = np.concatenate([P + np.stack([-W_ * 0.4, 0 * W_, W_], 1), P, P + np.stack([W_ * 0.4, 0 * W_, -W_], 1)])
        T_ = [q for i in range(n - 1) for r in (0, 1) for q in ((r * n + i, r * n + i + 1, (r + 1) * n + i + 1), (r * n + i, (r + 1) * n + i + 1, (r + 1) * n + i))]
        T_ += [q[::-1] for q in T_]
        plume.append(made(V, T_, "canvas", tint=["#efe7d6", "#8f1f38", "#efe7d6"][k]))
    out["hat-singer"] = join(tiara, plume).at(0, 0.02, 0)
    out["hat-sailor"] = join(
        turned([(0.0935, -0.02), (0.0945, 0.018)], "canvas", 26, tint="#17202e"), turned([(0.0945, 0.016), (0.118, 0.045), (0.114, 0.056), (0.06, 0.062), (0, 0.063)], "canvas", 26, tint="#ece8de", sharp=50),
        sheet(lambda u, v: np.stack([np.sin((u - 0.5) * 2.0) * (0.0935 + 0.045 * v * np.cos((u - 0.5) * 2.4)), -0.016 - 0.022 * v, -np.cos((u - 0.5) * 2.0) * (0.0935 + 0.045 * v * np.cos((u - 0.5) * 2.4))], 1), 14, 3, "smooth_leather", "#101114", both=True),
        pipe([(0.096 * np.sin(a), -0.004, -0.096 * np.cos(a)) for a in np.linspace(-1.1, 1.1, 14)], 0.004, "brass", 5), drum(0.014, 0.006, "brass", sides=10).pitch(-90).at(0, 0.018, -0.1), box(0.006, 0.02, 0.004, "brass", 0, 0.012, -0.108, 0), box(0.018, 0.004, 0.004, "brass", 0, 0.022, -0.108, 0),
    ).at(0, 0.018, 0.012)
    # Spectacles and earrings sit on the head bone but share the hat bone's place.
    out["face-nan"] = join([ring(0.0215, 0.0022, "brass", s * 0.034, 0, -0.103, 20, 5) for s in (-1, 1)], pipe([(-0.013, 0.004, -0.104), (0, 0.008, -0.106), (0.013, 0.004, -0.104)], 0.002, "brass", 5), [pipe([(s * 0.055, 0.006, -0.1), (s * 0.078, 0.008, -0.05), (s * 0.086, 0.004, 0.01)], 0.0018, "brass", 5) for s in (-1, 1)], [ball(0.008, "paint", s * 0.082, -0.04, 0.008, 5, tint="#f4efe6") for s in (-1, 1)]).at(0, 0.757 - 0.83, -0.01)
    out["face-singer"] = join([[ball(0.007, "brass", s * 0.088, -0.038, 0.01, 5), turned([(0, 0.0), (0.0085, -0.012), (0, -0.034)][::-1], "glass", 6, s * 0.088, -0.045, 0.01, tint="#d84a5a")] for s in (-1, 1)]).at(0, 0.757 - 0.83, 0)
    return {k: v if k == "propeller" else v.scale(1.15) for k, v in out.items()}


if __name__ == "__main__":
    where = sys.argv[1]
    pick = sys.argv[2:] or list(WHO)
    for k in pick:
        if k in WHO:
            build(k, WHO[k], where)

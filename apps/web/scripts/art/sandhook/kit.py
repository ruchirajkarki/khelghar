"""Sandhook's sculpting kit.

Everything is modelled as a distance field: muscles, bones, plates and folds
melted together, then carved with fine detail. The field is meshed, thinned to
a light game mesh and unwrapped, and the texture is baked straight from the
field, so wrinkles far finer than the mesh still catch the light.

Axes are the game's: x forward, y up, z to the right. Metres.
"""

import json
import os
import struct

import fast_simplification
import numba as nb
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage.measure import marching_cubes

F = np.float32
A = lambda *v: np.array(v, F)

# --- Noise -------------------------------------------------------------------------


@nb.njit(inline="always")
def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    n = ((n ^ (n >> 15)) * 2246822519) & 0xFFFFFFFF
    return (n ^ (n >> 16)) / 2147483648.0 - 1.0


@nb.njit(inline="always")
def _n3(x, y, z, s):
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    u, v, w = x - i, y - j, z - k
    u = u * u * u * (u * (u * 6 - 15) + 10)
    v = v * v * v * (v * (v * 6 - 15) + 10)
    w = w * w * w * (w * (w * 6 - 15) + 10)
    out = 0.0
    for a in range(2):
        for b in range(2):
            for c in range(2):
                out += (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w) * _h(i + a, j + b, k + c, s)
    return out


@nb.njit(parallel=True, cache=True)
def _fbm(p, sx, sy, sz, octaves, seed, gain, mode):
    o = np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        x, y, z = p[q, 0] * sx, p[q, 1] * sy, p[q, 2] * sz
        a, t = 1.0, 0.0
        for k in range(octaves):
            n = _n3(x, y, z, seed + k * 17)
            t += a * (1 - 2 * abs(n) if mode == 1 else n)
            a *= gain
            x, y, z = x * 2.03, y * 2.03, z * 2.03
        o[q] = t
    return o


@nb.njit(parallel=True, cache=True)
def _cells(p, sx, sy, sz, seed):
    a = np.empty(len(p), np.float32)
    b = np.empty(len(p), np.float32)
    c = np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        x, y, z = p[q, 0] * sx, p[q, 1] * sy, p[q, 2] * sz
        i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
        n, m, w = 9.0, 9.0, 0.0
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    ii, jj, kk = i + dx, j + dy, k + dz
                    ox = ii + _h(ii, jj, kk, seed + 1) * 0.42 + 0.5 - x
                    oy = jj + _h(ii, jj, kk, seed + 2) * 0.42 + 0.5 - y
                    oz = kk + _h(ii, jj, kk, seed + 3) * 0.42 + 0.5 - z
                    d = np.sqrt(ox * ox + oy * oy + oz * oz)
                    if d < n:
                        m, n, w = n, d, _h(ii, jj, kk, seed + 4)
                    elif d < m:
                        m = d
        a[q], b[q], c[q] = n, m, w
    return a, b, c


def _s3(s):
    s = np.broadcast_to(np.asarray(s, np.float64), (3,))
    return float(s[0]), float(s[1]), float(s[2])


def fbm(p, scale=1.0, octaves=4, seed=0, gain=0.5):
    return _fbm(np.asarray(p, F), *_s3(scale), octaves, seed, gain, 0)


def ridged(p, scale=1.0, octaves=4, seed=0, gain=0.5):
    return _fbm(np.asarray(p, F), *_s3(scale), octaves, seed, gain, 1)


def cells(p, scale=1.0, seed=0):
    """Nearest and second nearest of a scatter of points, and a number for the cell."""
    return _cells(np.asarray(p, F), *_s3(scale), seed)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """Blend numbers, or colours by a list of numbers."""
    a, b, t = np.asarray(a, F), np.asarray(b, F), np.asarray(t, F)
    if t.ndim == 1 and (a.ndim == 2 or b.ndim == 2 or a.shape == (3,)):
        t = t[:, None]
    return a * (1 - t) + b * t


def lin(h):
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


# --- Shapes ------------------------------------------------------------------------


def turn(rx=0.0, ry=0.0, rz=0.0):
    """Rotation matrix, degrees: about x, then y, then z."""
    x, y, z = np.radians([rx, ry, rz])
    X = np.array([[1, 0, 0], [0, np.cos(x), -np.sin(x)], [0, np.sin(x), np.cos(x)]])
    Y = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
    Z = np.array([[np.cos(z), -np.sin(z), 0], [np.sin(z), np.cos(z), 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F)


def egg(c, r, rot=None):
    c, r = A(*c), A(*r)
    m = None if rot is None else turn(*rot)

    def f(p):
        q = p - c
        if m is not None:
            q = q @ m
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return (k0 * (k0 - 1) / np.maximum(k1, 1e-6)).astype(F)

    f.bound = (c, float(r.max()))
    return f


def box(c, half, round_=0.05, rot=None, taper=None):
    c, half = A(*c), A(*half)
    m = None if rot is None else turn(*rot)

    def f(p):
        q = p - c
        if m is not None:
            q = q @ m
        if taper is not None:
            # Narrows towards the top by this share.
            k = 1 - taper * (q[:, 1] / half[1] * 0.5 + 0.5)
            q = np.stack([q[:, 0] / k, q[:, 1], q[:, 2] / k], 1)
        d = np.abs(q) - half + round_
        return (np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(1), 0) - round_).astype(F)

    f.bound = (c, float(np.linalg.norm(half)))
    return f


def limb(points, radii, flat=None):
    """A tapering tube through points. flat: (x, y, z) squash of the cross section."""
    P = np.asarray(points, F)
    R = np.asarray(radii if np.ndim(radii) else [radii] * len(P), F)
    sq = None if flat is None else 1 / A(*flat)

    def f(p):
        best = np.full(len(p), 1e3, F)
        for a, b, ra, rb in zip(P, P[1:], R, R[1:]):
            ab = b - a
            t = np.clip((p - a) @ ab / max(ab @ ab, 1e-9), 0, 1)
            q = p - (a + t[:, None] * ab)
            if sq is not None:
                q = q * sq
            best = np.minimum(best, np.linalg.norm(q, axis=1) - (ra + (rb - ra) * t))
        return best

    mid = (P.min(0) + P.max(0)) / 2
    f.bound = (mid, float((np.linalg.norm(P - mid, axis=1) + R).max() * (1 if flat is None else max(1, max(flat)))))
    return f


def loft(xs, tops, bottoms, widths, lift=None, square=2.0):
    """A body: at each x a cross section with its own top, belly and width.
    square > 2 makes the section boxier."""
    xs = np.asarray(xs, F)
    order = np.argsort(xs)
    xs, T, B, W = xs[order], np.asarray(tops, F)[order], np.asarray(bottoms, F)[order], np.asarray(widths, F)[order]
    from scipy.interpolate import PchipInterpolator

    ft, fb, fw = (PchipInterpolator(xs, v) for v in (T, B, W))
    x0, x1 = xs[0], xs[-1]

    def f(p):
        x = np.clip(p[:, 0], x0, x1)
        t, b, w = ft(x), fb(x), np.maximum(fw(x), 0.02)
        h = np.maximum(np.where(p[:, 1] > 0, t, b), 0.02)
        u, v = np.abs(p[:, 2]) / w, np.abs(p[:, 1]) / h
        k = (u**square + v**square + 1e-9) ** (1 / square)
        r = np.sqrt(p[:, 2] ** 2 + p[:, 1] ** 2)
        d = np.where(k > 0.05, r * (1 - 1 / np.maximum(k, 0.05)), -np.minimum(w, h))
        d = np.maximum(d, -np.minimum(w, h)) * 0.9
        over = np.maximum(np.maximum(x0 - p[:, 0], p[:, 0] - x1), 0)
        return np.where(over > 0, np.sqrt(np.maximum(d, 0) ** 2 + over**2), d).astype(F)

    return f


def shell(f, thick):
    return lambda p: np.abs(f(p)) - thick


def melt(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


class Body:
    """Shapes melted together, each tied to a bone and a kind of skin."""

    def __init__(self, scale=1.6, crisp=0.05):
        """scale: how far apart shapes must be to be no concern of each other's.
        detail(p, kinds, fine): height added to the skin; fine is False for the mesh, which only needs the big folds."""
        self.parts, self.cuts, self.detail, self.scale, self.crisp = [], [], None, scale, crisp
        self.late = set()

    def add(self, shape, bone, melt=0.3, both=False, skin="hide", late=False):
        """both: mirrored in z; the bone's name then gets .r and .l. late: put on after the cuts, like an eyelid."""
        if late:
            self.late.add(len(self.parts))
        self.parts.append((shape, bone, melt, both, skin))
        return self

    def cut(self, shape, melt=0.05, both=False):
        self.cuts.append((shape, melt, both))
        return self

    @staticmethod
    def _m(shape, both, p):
        return shape(np.stack([p[:, 0], p[:, 1], np.abs(p[:, 2])], 1)) if both else shape(p)

    def _blocks(self, p, work, wide):
        """Run work(points, flipped, parts nearby) block by block, so far off shapes cost nothing."""
        key = np.floor(p / F(self.scale)).astype(np.int64)
        key = (key[:, 0] + 4096) * 67108864 + (key[:, 1] + 4096) * 8192 + key[:, 2] + 4096
        order = np.argsort(key, kind="stable")
        cut = np.flatnonzero(np.diff(key[order])) + 1
        out = None
        for idx in np.split(order, cut):
            q = p[idx]
            lo, hi = q.min(0), q.max(0)
            near = []
            for i, (shape, _, k, both, _) in enumerate(self.parts):
                bound = getattr(shape, "bound", None)
                if bound is not None:
                    c, r = bound
                    d = np.linalg.norm(c - np.clip(c, lo, hi)) - r
                    if both:
                        m = c * A(1, 1, -1)
                        d = min(d, np.linalg.norm(m - np.clip(m, lo, hi)) - r)
                    if d > max(k, wide * self.scale):
                        continue
                near.append(i)
            flip = np.stack([q[:, 0], q[:, 1], np.abs(q[:, 2])], 1)
            r = work(q, flip, near)
            if out is None:
                out = {k: np.zeros((len(p),) + v.shape[1:], F) for k, v in r.items()}
            for k, v in r.items():
                if k not in out:
                    out[k] = np.zeros((len(p),) + v.shape[1:], F)
                out[k][idx] = v
        return out

    def _solid(self, q, flip, near):
        ds = [self.parts[i][0](flip if self.parts[i][3] else q) for i in near]
        d = None
        for e, i in zip(ds, near):
            if i not in self.late:
                d = e if d is None else melt(d, e, self.parts[i][2])
        if d is None:
            d = np.full(len(q), self.scale, F)
        lo, hi = q.min(0), q.max(0)
        for shape, k, both in self.cuts:
            bound = getattr(shape, "bound", None)
            if bound is not None:
                c, r = bound
                w = np.linalg.norm(c - np.clip(c, lo, hi)) - r
                if both:
                    m = c * A(1, 1, -1)
                    w = min(w, np.linalg.norm(m - np.clip(m, lo, hi)) - r)
                if w > k + 0.05 * self.scale:
                    continue
            d = -melt(-d, shape(flip if both else q), k)
        for e, i in zip(ds, near):
            if i in self.late:
                d = melt(d, e, self.parts[i][2])
        return d.astype(F), ds

    def base(self, p):
        return self._blocks(p, lambda q, f, n: {"d": self._solid(q, f, n)[0]}, 0.9)["d"]

    def _skin(self, p, fine):
        def work(q, f, n):
            d, ds = self._solid(q, f, n)
            near = np.abs(d) < 0.75 * self.scale
            if self.detail is not None and near.any():
                d[near] -= self.detail(q[near], self._kind([e[near] for e in ds], n), fine)
            return {"d": d}

        return self._blocks(p, work, 0.35 if fine else 0.6)["d"]

    def field(self, p):
        return self._skin(p, True)

    def bulk(self, p):
        """The big shapes only: what the mesh follows, and what shades it."""
        return self._skin(p, False)

    def _kind(self, ds, near):
        out, tot = {}, 1e-6
        if not ds:
            return out
        least = np.minimum.reduce(ds)
        for e, i in zip(ds, near):
            skin = self.parts[i][4]
            w = np.exp(-(e - least) / (self.crisp * self.scale))
            out[skin] = out.get(skin, 0) + w
            tot = tot + w
        return {k: (v / tot).astype(F) for k, v in out.items()}

    def kind(self, p):
        """How much each spot belongs to each kind of skin."""
        def work(q, f, n):
            return self._kind([self.parts[i][0](f if self.parts[i][3] else q) for i in n], n)

        return self._blocks(p, work, 0.35)

    def weights(self, p, bones, spread=0.3):
        W = np.zeros((len(p), len(bones)), F)
        for shape, bone, _, both, _ in self.parts:
            d = self._m(shape, both, p)
            w = np.exp(-np.maximum(d, 0) / spread) * (1 + np.clip(-d / spread, 0, 3))
            if callable(bone):
                W += bone(p, bones) * w[:, None]
            elif both and f"{bone}.r" in bones:
                right = smooth(-spread * 0.3, spread * 0.3, p[:, 2])
                W[:, bones.index(f"{bone}.r")] += w * right
                W[:, bones.index(f"{bone}.l")] += w * (1 - right)
            else:
                W[:, bones.index(bone)] += w
        return W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def chunks(f, p, n=400_000):
    return np.concatenate([f(p[i : i + n]) for i in range(0, len(p), n)]) if len(p) else np.zeros(0, F)


TETRA = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F)


def gradient(f, p, e):
    """Which way is out, from four samples."""
    g = sum(k * f(p + k * F(e * 0.577))[:, None] for k in TETRA)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def mesh_field(f, lo, hi, step, faces, whole=True, coarse=None):
    """Mesh the zero of f. Works out a coarse grid first and only looks closely near the skin."""
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    K = 4
    m = np.ceil(n / K).astype(int) + 1
    ax = [lo[i] + np.arange(m[i], dtype=F) * step * K for i in range(3)]
    g = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
    c = chunks(coarse or f, g).reshape(m)
    from scipy.ndimage import zoom

    full = np.full(n, 1.0, F)
    # Straight-line guess between the coarse points, then the truth near the skin.
    ii = [np.arange(n[i]) / K for i in range(3)]
    I = [np.minimum(x.astype(int), m[i] - 2) for i, x in enumerate(ii)]
    T = [(x - j).astype(F) for x, j in zip(ii, I)]
    c1 = c[I[0]] * (1 - T[0])[:, None, None] + c[I[0] + 1] * T[0][:, None, None]
    c2 = c1[:, I[1]] * (1 - T[1])[None, :, None] + c1[:, I[1] + 1] * T[1][None, :, None]
    full = c2[:, :, I[2]] * (1 - T[2])[None, None] + c2[:, :, I[2] + 1] * T[2][None, None]
    del c1, c2
    near = np.argwhere(np.abs(full) < step * K * 0.95)
    full[tuple(near.T)] = chunks(lambda q: f(lo + q.astype(F) * F(step)), near)
    v, t, _, _ = marching_cubes(full, 0.0, spacing=(step,) * 3)
    v = (v + lo).astype(F)
    t = t[:, ::-1].astype(np.int64)
    if whole:
        v, t = biggest(v, t)
    if len(t) > faces:
        v, t = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - faces / len(t), agg=5)
        t = t.astype(np.int64)
    v = v.astype(F)
    c = v[t].mean(1)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (np.einsum("ij,ij->i", fn, gradient(f, c[:4000], step)[: len(c)]) if len(c) <= 4000 else np.einsum("ij,ij->i", fn[:4000], gradient(f, c[:4000], step))).mean() < 0:
        t = t[:, ::-1]
    return v, t


def biggest(v, t):
    e = np.concatenate([t[:, :2], t[:, 1:]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2))
    keep = lab == np.bincount(lab[t[:, 0]]).argmax()
    remap = np.cumsum(keep) - 1
    return v[keep], remap[t[keep[t[:, 0]]]]


# --- Meshes ------------------------------------------------------------------------


def normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Mesh:
    def __init__(self, v, t, uv=None, n=None, w=None, shade=None):
        self.v, self.t = np.asarray(v, F), np.asarray(t, np.int64)
        self.uv = np.zeros((len(self.v), 2), F) if uv is None else np.asarray(uv, F)
        self.n = normals(self.v, self.t) if n is None else np.asarray(n, F)
        self.w = w
        self.shade = np.ones((len(self.v), 4), F) if shade is None else np.asarray(shade, F)

    def moved(self, m=None, at=(0, 0, 0)):
        m = np.eye(3) if m is None else np.asarray(m)
        t = self.t[:, ::-1] if np.linalg.det(m) < 0 else self.t
        n = self.n @ np.linalg.inv(m)
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return Mesh(self.v @ m.T + np.asarray(at), t, self.uv.copy(), n, None if self.w is None else self.w.copy(), self.shade.copy())


def join(*ms):
    base, T = 0, []
    for m in ms:
        T.append(m.t + base)
        base += len(m.v)
    cat = lambda k: np.concatenate([getattr(m, k) for m in ms])
    return Mesh(cat("v"), np.concatenate(T), cat("uv"), cat("n"), None if ms[0].w is None else cat("w"), cat("shade"))


def unwrap(v, t, size, pad=3, soft=True):
    atlas = xatlas.Atlas()
    atlas.add_mesh(v.astype(np.float32), t.astype(np.uint32))
    co = xatlas.ChartOptions()
    co.max_iterations = 3 if soft else 1
    if soft:
        co.max_cost = 3.5
        co.normal_deviation_weight = 1.2
    po = xatlas.PackOptions()
    po.resolution, po.padding, po.bilinear = size, pad, True
    atlas.generate(co, po)
    vm, idx, uv = atlas[0]
    return vm.astype(int), idx.astype(np.int64), uv.astype(F)


@nb.njit(cache=True)
def _raster(p, t, size, tri, bary):
    for k in range(len(t)):
        a, b, c = p[t[k, 0]], p[t[k, 1]], p[t[k, 2]]
        x0, x1 = min(a[0], b[0], c[0]), max(a[0], b[0], c[0])
        y0, y1 = min(a[1], b[1], c[1]), max(a[1], b[1], c[1])
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        for y in range(max(int(y0) - 1, 0), min(int(y1) + 2, size - 1) + 1):
            for x in range(max(int(x0) - 1, 0), min(int(x1) + 2, size - 1) + 1):
                w0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
                w1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
                w2 = 1 - w0 - w1
                if w0 > -0.03 and w1 > -0.03 and w2 > -0.03:
                    tri[y, x] = k
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = w0, w1, w2


def bake(m, size, field=None, paint=None, reach=0.6, fine=0.012, bend=None, plain=None):
    """Textures for mesh m. paint(p, n, occ): dict with rgb, rough, ao.
    Returns colour (rgb, rough) and relief (nx, ny, ao, 1), and what's covered."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), F)
    _raster(np.stack([m.uv[:, 0] * size - 0.5, (1 - m.uv[:, 1]) * size - 0.5], 1).astype(np.float64), m.t, size, tri, bary)
    mask = tri >= 0
    T, B = m.t[tri[mask]], bary[mask][..., None]
    p = (m.v[T] * B).sum(1).astype(F)
    n0 = (m.n[T] * B).sum(1)
    n0 = (n0 / np.maximum(np.linalg.norm(n0, axis=1, keepdims=True), 1e-9)).astype(F)
    if field is not None:
        for _ in range(2):
            p = p - n0 * np.clip(chunks(field, p), -reach * 0.3, reach * 0.3)[:, None]
        n = chunks(lambda q: gradient(field, q, fine), p)
        n = np.where((n * n0).sum(1, keepdims=True) < 0.15, n0, n)
        occ = np.zeros(len(p), F)
        for h, k in ((0.1, 0.45), (0.3, 0.35), (0.7, 0.3), (1.4, 0.25)):
            occ += np.clip(h * reach - chunks(plain or field, p + n0 * F(h * reach)), 0, None) / (h * reach) * F(k)
        ao = np.clip(1 - occ, 0.08, 1)
    else:
        n, ao = n0, np.ones(len(p), F)
    if bend is not None:
        g = np.stack([chunks(bend, p + d) - chunks(bend, p - d) for d in np.eye(3, dtype=F) * F(fine)], 1) / (2 * fine)
        g = g - n * (g * n).sum(1, keepdims=True)
        n = n - g
        n = n / np.linalg.norm(n, axis=1, keepdims=True)
    e1, e2 = m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]]
    d1, d2 = m.uv[m.t[:, 1]] - m.uv[m.t[:, 0]], m.uv[m.t[:, 2]] - m.uv[m.t[:, 0]]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-12, 1e-12, r)
    ft = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / r[:, None]
    fb = (e2 * d1[:, :1] - e1 * d2[:, :1]) / r[:, None]
    tt, bb = ft[tri[mask]], fb[tri[mask]]
    tt = tt - n0 * (tt * n0).sum(1, keepdims=True)
    tt = tt / np.maximum(np.linalg.norm(tt, axis=1, keepdims=True), 1e-9)
    hand = np.sign((np.cross(n0, tt) * bb).sum(1, keepdims=True))
    bt = np.cross(n0, tt) * np.where(hand == 0, 1, hand)
    look = paint(p, n, ao)
    full = lambda k, d: np.broadcast_to(np.asarray(look.get(k, d), F), (len(p),))
    a, b = np.zeros((size, size, 4), F), np.zeros((size, size, 4), F)
    a[mask] = np.concatenate([np.broadcast_to(look["rgb"], (len(p), 3)), full("rough", 0.8)[:, None]], 1)
    b[mask] = np.stack([(n * tt).sum(1) * 0.5 + 0.5, (n * bt).sum(1) * 0.5 + 0.5, ao * full("ao", 1), np.ones(len(p))], 1)
    return a, b, mask


def spread_out(img, mask):
    idx = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[tuple(idx)]


class Atlas:
    """One pair of textures shared by the parts of a model."""

    def __init__(self, size):
        self.size = size
        self.a = np.zeros((size, size, 4), F)
        self.b = np.tile(A(0.5, 0.5, 1, 1), (size, size, 1))
        self.done = np.zeros((size, size), bool)

    def add(self, m, rect, **how):
        """Bake m (uvs in 0..1) into a square rect = x, y, side, with y down."""
        x, y, side = rect
        px = int(round(side * self.size))
        X, Y = int(round(x * self.size)), int(round(y * self.size))
        a, b, mask = bake(m, px, **how)
        self.a[Y : Y + px, X : X + px] = spread_out(a, mask)
        self.b[Y : Y + px, X : X + px] = spread_out(b, mask)
        self.done[Y : Y + px, X : X + px] = True
        m.uv = np.stack([x + m.uv[:, 0] * side, 1 - y - side + m.uv[:, 1] * side], 1).astype(F)
        return m

    def save(self, path, name):
        os.makedirs(path, exist_ok=True)
        a = spread_out(self.a, self.done)
        rgb = srgb(a[..., :3])
        put = lambda x, f: Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f)
        put(np.concatenate([rgb, a[..., 3:]], -1), f"{path}/{name}_a.png")
        put(spread_out(self.b, self.done), f"{path}/{name}_b.png")


def sculpt(body, lo, hi, step, faces, names=None, tex=1024, spread=0.3, whole=True):
    """Mesh, unwrap and weigh a Body. Uvs are left in 0..1."""
    v, t = mesh_field(body.bulk, lo, hi, step, faces, whole, coarse=body.base)
    src, t2, uv = unwrap(v, t, tex)
    n = chunks(lambda q: gradient(body.base, q, step), v)
    g = normals(v, t)
    n = np.where((n * g).sum(1, keepdims=True) < 0.3, g, n)
    w = None if names is None else chunks(lambda q: body.weights(q, names, spread), v)
    return Mesh(v[src], t2, uv, n[src], None if w is None else w[src])


# --- Pictures to paint with ----------------------------------------------------------


class Photo:
    """A tiling photograph, laid on from three sides."""

    def __init__(self, path, metres, grey=0.0):
        im = np.asarray(Image.open(path).convert("RGB").resize((1024, 1024), Image.LANCZOS), F) / 255
        im = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
        im = im / im.mean((0, 1))
        self.im = (im * (1 - grey) + im.mean(-1, keepdims=True) * grey).astype(F)
        self.k = 1 / metres

    def __call__(self, p, n):
        w = np.abs(n) ** 4
        w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
        out = 0
        for ax, (i, j) in enumerate(((2, 1), (0, 2), (0, 1))):
            u = (p[:, i] * self.k * 1024).astype(np.int64) & 1023
            v = (-p[:, j] * self.k * 1024).astype(np.int64) & 1023
            out = out + self.im[v, u] * w[:, ax : ax + 1]
        return out


# --- Files -------------------------------------------------------------------------


def top4(w):
    k = np.argsort(-w, 1)[:, :4]
    ww = np.take_along_axis(w, k, 1)
    if ww.shape[1] < 4:
        k = np.pad(k, ((0, 0), (0, 4 - k.shape[1])))
        ww = np.pad(ww, ((0, 0), (0, 4 - ww.shape[1])))
    ww = np.where(ww < 0.03, 0, ww)
    ww[:, 0] = np.maximum(ww[:, 0], 1e-3)
    return np.where(ww > 0, k, 0).astype(np.uint8), (ww / ww.sum(1, keepdims=True)).astype(F)


class Gltf:
    def __init__(self):
        self.j = {"asset": {"version": "2.0", "generator": "sandhook"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "skins": [], "accessors": [], "bufferViews": [], "buffers": [{}], "materials": []}
        self.b = bytearray()

    def acc(self, a, kind, target=None, bounds=False, normalized=False):
        a = np.ascontiguousarray(a)
        while len(self.b) % 4:
            self.b.append(0)
        view = {"buffer": 0, "byteOffset": len(self.b), "byteLength": a.nbytes}
        if target:
            view["target"] = target
        self.b += a.tobytes()
        self.j["bufferViews"].append(view)
        out = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": {"float32": 5126, "uint32": 5125, "uint8": 5121}[a.dtype.name], "count": len(a) if kind != "SCALAR" else a.size, "type": kind}
        if normalized:
            out["normalized"] = True
        if bounds:
            out["min"], out["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.j["accessors"].append(out)
        return len(self.j["accessors"]) - 1

    def material(self, name):
        for i, m in enumerate(self.j["materials"]):
            if m["name"] == name:
                return i
        self.j["materials"].append({"name": name, "pbrMetallicRoughness": {"metallicFactor": 0}})
        return len(self.j["materials"]) - 1

    def mesh(self, name, m, mat, bones=None):
        """bones: [(name, parent, head)]."""
        at = {
            "POSITION": self.acc(m.v.astype(F), "VEC3", 34962, True),
            "NORMAL": self.acc(m.n.astype(F), "VEC3", 34962),
            "TEXCOORD_0": self.acc(np.stack([m.uv[:, 0], 1 - m.uv[:, 1]], 1).astype(F), "VEC2", 34962),
            "COLOR_0": self.acc((np.clip(m.shade, 0, 1) * 255).astype(np.uint8), "VEC4", 34962, normalized=True),
        }
        if bones:
            k, w = top4(m.w)
            at["JOINTS_0"], at["WEIGHTS_0"] = self.acc(k, "VEC4", 34962), self.acc(w, "VEC4", 34962)
        idx = self.acc(m.t.astype(np.uint32).reshape(-1), "SCALAR", 34963)
        self.j["meshes"].append({"name": name, "primitives": [{"attributes": at, "indices": idx, "material": self.material(mat)}]})
        node = {"name": name, "mesh": len(self.j["meshes"]) - 1}
        if bones:
            start = len(self.j["nodes"])
            index = {b[0]: start + i for i, b in enumerate(bones)}
            head = {b[0]: np.asarray(b[2], F) for b in bones}
            for b, parent, _ in bones:
                self.j["nodes"].append({"name": b, "translation": [float(x) for x in head[b] - (head[parent] if parent else 0)]})
            for b, parent, _ in bones:
                (self.j["nodes"][index[parent]].setdefault("children", []) if parent else self.j["scenes"][0]["nodes"]).append(index[b])
            inv = np.tile(np.eye(4, dtype=F), (len(bones), 1, 1))
            for i, b in enumerate(bones):
                inv[i, 3, :3] = -head[b[0]]
            self.j["skins"].append({"name": name, "joints": [index[b[0]] for b in bones], "inverseBindMatrices": self.acc(inv.reshape(-1, 16), "MAT4")})
            node["skin"] = len(self.j["skins"]) - 1
        self.j["nodes"].append(node)
        self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)

    def save(self, path):
        if not self.j["skins"]:
            del self.j["skins"]
        while len(self.b) % 4:
            self.b.append(0)
        self.j["buffers"][0] = {"byteLength": len(self.b)}
        js = json.dumps(self.j).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(self.b)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            f.write(struct.pack("<II", len(self.b), 0x004E4942) + self.b)
        print("saved", path, len(self.b) // 1024, "KB raw")

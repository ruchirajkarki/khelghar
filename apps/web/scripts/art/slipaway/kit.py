"""Slipaway's modelling kit: distance-field sculpting for living things, and
tubes, lathes and bevelled blocks for made ones, baked to light game meshes.

Axes are the game's: x forward, y up, z to the right. Arrays are numpy.
"""

import json
import struct

import fast_simplification
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from skimage.measure import marching_cubes

F = np.float32
A = lambda *v: np.array(v, F)


# --- Noise ---------------------------------------------------------------------


def _hash(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    n = ((n ^ (n >> 15)) * 2246822519) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) / 2147483648.0 - 1.0).astype(F)


def noise(p, scale=1.0, seed=0):
    q = p * np.asarray(scale, F)
    f = np.floor(q)
    i = f.astype(np.int64)
    t = (q - f).astype(F)
    t = t * t * t * (t * (t * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
                out = out + w * _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return out


def fbm(p, scale=1.0, octaves=4, seed=0, gain=0.5):
    out, a, s = 0, 1.0, np.asarray(scale, F)
    for o in range(octaves):
        out = out + a * noise(p, s, seed + o * 17)
        a, s = a * gain, s * 2.03
    return out


def ridged(p, scale=1.0, octaves=3, seed=0, gain=0.5):
    out, a, s = 0, 1.0, np.asarray(scale, F)
    for o in range(octaves):
        out = out + a * (1 - np.abs(noise(p, s, seed + o * 17)) * 2)
        a, s = a * gain, s * 2.03
    return out


def cells(p, scale=1.0, seed=0):
    """Distance to the nearest two of a scatter of points."""
    q = p * np.asarray(scale, F)
    f = np.floor(q).astype(np.int64)
    a = np.full(len(p), 9, F)
    b = np.full(len(p), 9, F)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = f + (dx, dy, dz)
                o = np.stack([_hash(c[:, 0], c[:, 1], c[:, 2], seed + s) * 0.5 + 0.5 for s in (1, 2, 3)], 1)
                d = np.linalg.norm(c + o - q, axis=1).astype(F)
                b = np.where(d < a, a, np.minimum(b, d))
                a = np.minimum(a, d)
    return a, b


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """a to b by t; a and b may be colours."""
    a, b, t = np.asarray(a, F), np.asarray(b, F), np.asarray(t, F)
    if t.ndim and (a.ndim == 2 or b.ndim == 2 or a.shape == (3,) or b.shape == (3,)):
        t = t[:, None]
    return a * (1 - t) + b * t


# --- Shapes --------------------------------------------------------------------


def egg(c, r, tilt=0.0, turn=0.0):
    """An ellipsoid; `tilt` lifts its front, `turn` swings it about y."""
    c, r = np.asarray(c, F), np.asarray(r, F)
    ct, st, cy, sy = np.cos(tilt), np.sin(tilt), np.cos(turn), np.sin(turn)

    def f(p):
        q = p - c
        if turn:
            q = np.stack([q[:, 0] * cy - q[:, 2] * sy, q[:, 1], q[:, 0] * sy + q[:, 2] * cy], 1)
        if tilt:
            q = np.stack([q[:, 0] * ct + q[:, 1] * st, -q[:, 0] * st + q[:, 1] * ct, q[:, 2]], 1)
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)

    return f


def limb(points, radii, squash=(1, 1, 1)):
    """A tapering tube through points; squash < 1 flattens along an axis."""
    P = np.asarray(points, F)
    R = np.asarray(radii if np.ndim(radii) else [radii] * len(P), F)
    S = 1 / np.asarray(squash, F)

    def f(p):
        best = np.full(len(p), 1e3, F)
        for a, b, ra, rb in zip(P, P[1:], R, R[1:]):
            ab = b - a
            t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
            q = (p - (a + t[:, None] * ab)) * S
            best = np.minimum(best, np.linalg.norm(q, axis=1) - (ra + (rb - ra) * t))
        return best

    return f


def block(c, half, r=0.01, turn=0.0):
    c, h = np.asarray(c, F), np.asarray(half, F)
    cy, sy = np.cos(turn), np.sin(turn)

    def f(p):
        q = p - c
        if turn:
            q = np.stack([q[:, 0] * cy - q[:, 2] * sy, q[:, 1], q[:, 0] * sy + q[:, 2] * cy], 1)
        q = np.abs(q) - h + r
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r

    return f


class Body:
    """Shapes melted together, each belonging to a bone."""

    def __init__(self, detail=None):
        self.parts, self.cuts, self.detail = [], [], detail

    def add(self, shape, bone, melt=0.03, both=False):
        self.parts.append((shape, bone, melt, both))
        return self

    def cut(self, shape, melt=0.01, both=False):
        self.cuts.append((shape, melt, both))
        return self

    @staticmethod
    def _two(shape, both):
        return (lambda p: shape(np.stack([p[:, 0], p[:, 1], np.abs(p[:, 2])], 1))) if both else shape

    def base(self, p):
        d = None
        for shape, _, k, both in self.parts:
            e = self._two(shape, both)(p)
            if d is None:
                d = e
                continue
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.minimum(d, e) - h * h * k * 0.25
        for shape, k, both in self.cuts:
            e = -self._two(shape, both)(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.maximum(d, e) + h * h * k * 0.25
        return d

    def field(self, p):
        d = self.base(p)
        return d - self.detail(p) if self.detail else d

    def weights(self, p, bones, spread=0.03):
        W = np.zeros((len(p), len(bones)), F)
        for shape, bone, _, both in self.parts:
            d = self._two(shape, both)(p)
            w = np.exp(-np.maximum(d, 0) / spread) * (1 + np.clip(-d, 0, 1) * 4)
            if both and f"{bone}.r" in bones:
                right = smooth(-0.01, 0.01, p[:, 2])
                W[:, bones.index(f"{bone}.r")] += w * right
                W[:, bones.index(f"{bone}.l")] += w * (1 - right)
            else:
                W[:, bones.index(bone)] += w
        return W


def chunks(f, p, n=300_000):
    return np.concatenate([f(p[i : i + n]) for i in range(0, len(p), n)])


def gradient(f, p, e=0.002):
    g = np.stack([f(p + d) - f(p - d) for d in np.eye(3, dtype=F) * e], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def largest(v, t):
    e = np.concatenate([t[:, :2], t[:, 1:]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2))
    keep = lab == np.bincount(lab[t[:, 0]]).argmax()
    remap = np.cumsum(keep) - 1
    return v[keep], remap[t[keep[t[:, 0]]]]


def polygonise(f, lo, hi, step, faces, whole=True):
    """A light mesh of the field's surface inside the box."""
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    k = 4
    m = np.ceil((hi - lo) / (step * k)).astype(int)
    n = m * k + 1
    # Look coarsely first, then closely only where the surface can be.
    axis = lambda i, q, w: lo[i] + np.arange(q, dtype=F) * w
    mid = np.stack(np.meshgrid(*[axis(i, m[i], step * k) + step * k / 2 for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    rough = chunks(f, mid).reshape(m)
    near = np.abs(rough) < step * k * 1.35
    d = np.repeat(np.repeat(np.repeat(rough, k, 0), k, 1), k, 2)
    d = np.pad(d, ((0, 1),) * 3, mode="edge").astype(F)
    want = np.zeros(n, bool)
    for dx in range(2):
        for dy in range(2):
            for dz in range(2):
                fine = np.repeat(np.repeat(np.repeat(near, k, 0), k, 1), k, 2)
                want[dx : dx + fine.shape[0], dy : dy + fine.shape[1], dz : dz + fine.shape[2]] |= fine
    at = np.argwhere(want)
    d[want] = chunks(f, (lo + at.astype(F) * step).astype(F))
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(step,) * 3)
    v = (v + lo).astype(F)
    if whole:
        v, t = largest(v, t)
    if len(t) > faces:
        v, t = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - faces / len(t), agg=4)
    v = v.astype(F)
    for _ in range(2):
        v = v - gradient(f, v) * np.clip(f(v), -step, step)[:, None]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (np.einsum("ij,ij->i", fn, gradient(f, v[t].mean(1))) > 0).mean() < 0.5:
        t = t[:, ::-1]
    return v, t.astype(np.int64)


# --- Meshes --------------------------------------------------------------------


def normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Mesh:
    def __init__(self, v, t, uv=None, n=None, w=None, c=None):
        self.v = np.asarray(v, F)
        self.t = np.asarray(t, np.int64)
        self.uv = np.zeros((len(self.v), 2), F) if uv is None else np.asarray(uv, F)
        self.n = normals(self.v, self.t) if n is None else np.asarray(n, F)
        self.w = w
        self.c = np.ones((len(self.v), 4), F) if c is None else np.asarray(c, F)

    def moved(self, m=None, at=(0, 0, 0)):
        m = np.eye(3) if m is None else np.asarray(m, float)
        n = self.n @ np.linalg.inv(m)
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        t = self.t if np.linalg.det(m) > 0 else self.t[:, ::-1]
        return Mesh(self.v @ m.T + np.asarray(at), t, self.uv, n, self.w, self.c)


def join(*ms):
    base, T = 0, []
    for m in ms:
        T.append(m.t + base)
        base += len(m.v)
    cat = lambda k: np.concatenate([getattr(m, k) for m in ms])
    return Mesh(cat("v"), np.concatenate(T), cat("uv"), cat("n"), None if ms[0].w is None else cat("w"), cat("c"))


def rot(axis, a):
    c, s = np.cos(a), np.sin(a)
    return {"x": np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), "y": np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]), "z": np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[axis]


def grid(P, N, U, closed_u=False):
    """A sheet of quads from rows of points."""
    r, k = P.shape[:2]
    T = []
    for i in range(r - 1):
        for j in range(k - 1):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            T += [(a, b, c), (a, c, d)]
    m = Mesh(P.reshape(-1, 3), T, U.reshape(-1, 2), N.reshape(-1, 3))
    fn = np.cross(m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]])
    if np.einsum("ij,ij->i", fn, m.n[m.t[:, 0]]).sum() < 0:
        m.t = m.t[:, ::-1]
    return m


def tube(points, radii, sides=8, uv=(0, 0, 1, 1), flat=1.0):
    P = np.asarray(points, F)
    R = np.asarray(radii if np.ndim(radii) else [radii] * len(P), F)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    side = np.cross(T[0], [0, 1, 0] if abs(T[0][1]) < 0.9 else [1, 0, 0])
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    L /= L[-1]
    a = np.linspace(0, 2 * np.pi, sides + 1)
    V, N, U = [], [], []
    for i in range(len(P)):
        side = side - T[i] * (side @ T[i])
        side /= np.linalg.norm(side)
        up = np.cross(side, T[i])
        V.append(P[i] + R[i] * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * up * flat))
        nn = np.cos(a)[:, None] * side * flat + np.sin(a)[:, None] * up
        N.append(nn / np.linalg.norm(nn, axis=1, keepdims=True))
        U.append(np.stack([uv[0] + (uv[2] - uv[0]) * np.linspace(0, 1, sides + 1), np.full(sides + 1, uv[1] + (uv[3] - uv[1]) * L[i])], 1))
    return grid(np.array(V), np.array(N), np.array(U))


def lathe(profile, sides=16, uv=(0, 0, 1, 1)):
    """Turn a line of (radius, height) about y."""
    P = np.asarray(profile, float)
    d = np.gradient(P, axis=0)
    a = np.linspace(0, 2 * np.pi, sides + 1)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    L = L / max(L[-1], 1e-9)
    V = np.stack([P[:, :1] * np.cos(a), np.repeat(P[:, 1:2], sides + 1, 1), P[:, :1] * np.sin(a)], -1)
    n = np.stack([d[:, 1], -d[:, 0]], 1)
    # Whichever way the line was drawn, outside is outside.
    ring = np.vstack([[0, P[0, 1]], P, [0, P[-1, 1]]])
    if (ring[:-1, 0] * ring[1:, 1] - ring[1:, 0] * ring[:-1, 1]).sum() < 0:
        n = -n
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    N = np.stack([n[:, :1] * np.cos(a), np.repeat(n[:, 1:2], sides + 1, 1), n[:, :1] * np.sin(a)], -1)
    U = np.stack(np.broadcast_arrays(uv[0] + (uv[2] - uv[0]) * np.linspace(0, 1, sides + 1)[None], uv[1] + (uv[3] - uv[1]) * L[:, None]), -1)
    m = grid(V.astype(F), N.astype(F), U.astype(F))
    return m


# --- Textures ------------------------------------------------------------------


def unwrap(v, t, size, pad=4):
    atlas = xatlas.Atlas()
    atlas.add_mesh(v.astype(np.float32), t.astype(np.uint32))
    co, po = xatlas.ChartOptions(), xatlas.PackOptions()
    co.max_iterations = 2
    po.resolution, po.padding, po.bilinear = size, pad, True
    atlas.generate(co, po)
    vm, idx, uv = atlas[0]
    return vm.astype(int), idx.astype(np.int64), uv.astype(F)


def raster(uv, t, size):
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), F)
    p = np.stack([uv[:, 0] * size - 0.5, (1 - uv[:, 1]) * size - 0.5], 1)
    for k, (a, b, c) in enumerate(p[t]):
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w = np.stack([w0, w1, 1 - w0 - w1], -1)
        ok = (w > -0.02).all(-1)
        tri[Y[ok], X[ok]] = k
        bary[Y[ok], X[ok]] = w[ok]
    return tri, bary


def fill(img, mask):
    idx = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[tuple(idx)]


def tangents(v, uv, t):
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    d1, d2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-12, 1e-12, r)
    return (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / r[:, None], (e2 * d1[:, :1] - e1 * d2[:, :1]) / r[:, None]


def bake(m, size, field=None, paint=None, bend=None, reach=0.08, slide=0.015):
    """Colour (rgb, spare) and surface (normal x, y, roughness, shade) for mesh m.

    field: the sculpt the texels are pulled onto. bend(p): extra height where
    there is no field. paint(p, n): dict of rgb, rough, spare, ao.
    """
    tri, bary = raster(m.uv, m.t, size)
    mask = tri >= 0
    T, B = m.t[tri[mask]], bary[mask][..., None]
    p = (m.v[T] * B).sum(1).astype(F)
    n0 = (m.n[T] * B).sum(1)
    n0 = (n0 / np.maximum(np.linalg.norm(n0, axis=1, keepdims=True), 1e-9)).astype(F)
    shade = np.ones(len(p), F)
    if field is not None:
        for _ in range(4):
            p = p - n0 * np.clip(chunks(field, p), -slide, slide)[:, None]
        n = chunks(lambda q: gradient(field, q, 0.0014), p)
        n = np.where((n * n0).sum(1, keepdims=True) < 0.1, n0, n)
        occ = np.zeros(len(p), F)
        for h, k in ((0.12, 0.5), (0.3, 0.3), (0.6, 0.25), (1.0, 0.2)):
            occ += np.clip(h * reach - chunks(field, p + n * h * reach), 0, None) / (h * reach) * k
        shade = np.clip(1 - occ, 0.12, 1)
    elif bend is not None:
        e = 0.002
        g = np.stack([chunks(bend, p + d) - chunks(bend, p - d) for d in np.eye(3, dtype=F) * e], 1) / (2 * e)
        n = n0 - (g - n0 * (g * n0).sum(1, keepdims=True))
        n /= np.linalg.norm(n, axis=1, keepdims=True)
    else:
        n = n0
    ft, fb = tangents(m.v, m.uv, m.t)
    tt, bb = ft[tri[mask]], fb[tri[mask]]
    tt = tt - n0 * (tt * n0).sum(1, keepdims=True)
    tt /= np.maximum(np.linalg.norm(tt, axis=1, keepdims=True), 1e-9)
    hand = np.sign((np.cross(n0, tt) * bb).sum(1, keepdims=True))
    bt = np.cross(n0, tt) * np.where(hand == 0, 1, hand)
    look = paint(p, n)
    get = lambda k, d: np.broadcast_to(np.asarray(look.get(k, d), F), (len(p),))
    a, b = np.zeros((size, size, 4), F), np.zeros((size, size, 4), F)
    a[mask] = np.concatenate([np.broadcast_to(look["rgb"], (len(p), 3)), get("spare", 0)[:, None]], 1)
    b[mask] = np.stack([(n * tt).sum(1) * 0.5 + 0.5, (n * bt).sum(1) * 0.5 + 0.5, get("rough", 0.7), shade * get("ao", 1)], 1)
    return fill(a, mask), fill(b, mask), mask


class Atlas:
    """One pair of textures shared by all the parts of a thing."""

    def __init__(self, size):
        self.size = size
        self.a = np.zeros((size, size, 4), F)
        self.b = np.tile(A(0.5, 0.5, 0.7, 1), (size, size, 1))
        self.done = np.zeros((size, size), bool)

    def add(self, m, rect, **how):
        """Bake m (its own uvs 0..1) into rect = x0, y0, x1, y1, y down."""
        x0, y0, x1, y1 = [int(round(r * self.size)) for r in rect]
        a, b, _ = bake(m, max(x1 - x0, y1 - y0), **how)
        fit = lambda im: np.stack([np.asarray(Image.fromarray(im[..., c]).resize((x1 - x0, y1 - y0), Image.BILINEAR)) for c in range(4)], -1)
        self.a[y0:y1, x0:x1], self.b[y0:y1, x0:x1] = fit(a), fit(b)
        self.done[y0:y1, x0:x1] = True
        pad = 2.0 / self.size
        r = (rect[0] + pad, rect[1] + pad, rect[2] - pad, rect[3] - pad)
        m.uv = np.stack([r[0] + m.uv[:, 0] * (r[2] - r[0]), 1 - r[3] + m.uv[:, 1] * (r[3] - r[1])], 1).astype(F)
        return m

    def flat(self, rect, rgb, rough, spare=0.0):
        x0, y0, x1, y1 = [int(round(r * self.size)) for r in rect]
        self.a[y0:y1, x0:x1] = (*rgb, spare)
        self.b[y0:y1, x0:x1] = (0.5, 0.5, rough, 1)
        self.done[y0:y1, x0:x1] = True
        return ((rect[0] + rect[2]) / 2, 1 - (rect[1] + rect[3]) / 2)

    def save(self, path, name):
        a, b = fill(self.a, self.done), fill(self.b, self.done)
        # Colour is stored with its shade, and roughness beside it; the relief keeps both slopes.
        rgb = srgb(a[..., :3] * b[..., 3:])
        put = lambda im, tag: Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{path}/{name}_{tag}.png")
        put(np.concatenate([rgb, b[..., 2:3]], -1), "a")
        put(b[..., :3], "b")


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def lin(h):
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def sculpt(body, lo, hi, step, faces, names=None, tex=512, spread=0.03, whole=True):
    """Mesh, unwrap and weigh a Body; uvs are left in 0..1."""
    v, t = polygonise(body.field, lo, hi, step, faces, whole)
    src, t2, uv = unwrap(v, t, tex, 3)
    n = gradient(body.field, v, 0.005)
    return Mesh(v[src], t2, uv, n[src], body.weights(v[src], names, spread) if names else None)


def skin(m, names, bone):
    m.w = np.eye(len(names), dtype=F)[[names.index(bone)]].repeat(len(m.v), 0)
    return m


# --- Files ---------------------------------------------------------------------


def top4(w):
    k = np.argsort(-w, 1)[:, :4]
    ww = np.take_along_axis(w, k, 1)
    if ww.shape[1] < 4:
        k = np.pad(k, ((0, 0), (0, 4 - k.shape[1])))
        ww = np.pad(ww, ((0, 0), (0, 4 - ww.shape[1])))
    ww[ww < 0.02 * ww.max(1, keepdims=True)] = 0
    return np.where(ww > 0, k, 0).astype(np.uint8), (ww / np.maximum(ww.sum(1, keepdims=True), 1e-9)).astype(F)


class Glb:
    def __init__(self):
        self.j = {"asset": {"version": "2.0", "generator": "slipaway"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "skins": [], "accessors": [], "bufferViews": [], "buffers": [{}], "materials": []}
        self.b = bytearray()
        self.tris = 0

    def acc(self, a, kind, target=None, bounds=False, normalized=False):
        a = np.ascontiguousarray(a)
        while len(self.b) % 4:
            self.b.append(0)
        view = {"buffer": 0, "byteOffset": len(self.b), "byteLength": a.nbytes}
        if target:
            view["target"] = target
        self.b += a.tobytes()
        self.j["bufferViews"].append(view)
        acc = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": {"float32": 5126, "uint32": 5125, "uint8": 5121}[a.dtype.name], "count": len(a) if kind != "SCALAR" else a.size, "type": kind}
        if normalized:
            acc["normalized"] = True
        if bounds:
            acc["min"], acc["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.j["accessors"].append(acc)
        return len(self.j["accessors"]) - 1

    def material(self, name):
        for i, m in enumerate(self.j["materials"]):
            if m["name"] == name:
                return i
        self.j["materials"].append({"name": name, "pbrMetallicRoughness": {"metallicFactor": 0}})
        return len(self.j["materials"]) - 1

    def mesh(self, name, prims, bones=None):
        """prims: [(Mesh, material)]. bones: [(name, parent, place)]."""
        out = []
        for m, mat in prims:
            self.tris += len(m.t)
            at = {
                "POSITION": self.acc(m.v.astype(F), "VEC3", 34962, True),
                "NORMAL": self.acc(m.n.astype(F), "VEC3", 34962),
                "TEXCOORD_0": self.acc(np.stack([m.uv[:, 0], 1 - m.uv[:, 1]], 1).astype(F), "VEC2", 34962),
                "COLOR_0": self.acc((np.clip(m.c, 0, 1) * 255).astype(np.uint8), "VEC4", 34962, normalized=True),
            }
            if bones is not None:
                k, w = top4(m.w)
                at["JOINTS_0"], at["WEIGHTS_0"] = self.acc(k, "VEC4", 34962), self.acc(w, "VEC4", 34962)
            out.append({"attributes": at, "indices": self.acc(m.t.astype(np.uint32).reshape(-1), "SCALAR", 34963), "material": self.material(mat)})
        self.j["meshes"].append({"name": name, "primitives": out})
        node = {"name": name, "mesh": len(self.j["meshes"]) - 1}
        if bones is not None:
            self.bones(name, bones)
            node["skin"] = len(self.j["skins"]) - 1
        self.j["nodes"].append(node)
        self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)

    def bones(self, name, bones):
        start = len(self.j["nodes"])
        index = {b[0]: start + i for i, b in enumerate(bones)}
        place = {b[0]: np.asarray(b[2], F) for b in bones}
        for b, parent, _ in bones:
            at = place[b] - (place[parent] if parent else 0)
            self.j["nodes"].append({"name": b, "translation": [float(x) for x in at]})
        for b, parent, _ in bones:
            if parent:
                self.j["nodes"][index[parent]].setdefault("children", []).append(index[b])
            else:
                self.j["scenes"][0]["nodes"].append(index[b])
        inv = np.tile(np.eye(4, dtype=F), (len(bones), 1, 1))
        for i, b in enumerate(bones):
            inv[i, 3, :3] = -place[b[0]]
        self.j["skins"].append({"name": name, "joints": [index[b[0]] for b in bones], "inverseBindMatrices": self.acc(inv.reshape(-1, 16), "MAT4")})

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
        print("saved", path, len(self.b) // 1024, "KB raw,", self.tris, "triangles")


__all__ = [k for k in dir() if not k.startswith("__")]

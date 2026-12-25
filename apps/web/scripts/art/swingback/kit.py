"""The sculpting kit Swingback's creatures and props are made with (after Echolight's).

Bodies are built as distance fields: muscles, bones and folds of skin melted
together. The field is meshed at high detail, thinned to a light game mesh and
unwrapped; the texture is then baked straight from the field, so wrinkles far
finer than the mesh still catch the light. Every part belongs to a bone, and
skin weights come from the same field.

Axes are the game's: x forward, y up, z to the animal's right.
"""

import json
import struct

import fast_simplification
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

F = np.float32


# --- Noise --------------------------------------------------------------------


@njit(cache=True)
def _h(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    n = ((n ^ (n >> 15)) * 2246822519) & 0xFFFFFFFF
    return (n ^ (n >> 16)) / 2147483648.0 - 1.0


@njit(cache=True)
def _noise(p, sx, sy, sz, seed):
    out = np.empty(len(p), np.float32)
    for m in range(len(p)):
        x, y, z = p[m, 0] * sx, p[m, 1] * sy, p[m, 2] * sz
        i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
        u, v, w = x - i, y - j, z - k
        u = u * u * u * (u * (u * 6 - 15) + 10)
        v = v * v * v * (v * (v * 6 - 15) + 10)
        w = w * w * w * (w * (w * 6 - 15) + 10)
        t = 0.0
        for a in range(2):
            for b in range(2):
                for c in range(2):
                    t += (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w) * _h(i + a, j + b, k + c, seed)
        out[m] = t
    return out


def noise(p, scale=1.0, seed=0):
    """Smooth noise, about -1 to 1. scale may be one number or three."""
    s = np.broadcast_to(np.asarray(scale, np.float64), (3,))
    return _noise(np.ascontiguousarray(p, np.float64), s[0], s[1], s[2], int(seed))


def fbm(p, scale=1.0, octaves=4, seed=0, gain=0.5):
    out, a, s = 0, 1.0, np.asarray(scale, F)
    for o in range(octaves):
        out = out + a * noise(p, s, seed + o * 17)
        a *= gain
        s = s * 2.03
    return out


def ridged(p, scale=1.0, octaves=4, seed=0, gain=0.5):
    out, a, s = 0, 1.0, np.asarray(scale, F)
    for o in range(octaves):
        out = out + a * (1 - np.abs(noise(p, s, seed + o * 17)) * 2)
        a *= gain
        s = s * 2.03
    return out


@njit(cache=True)
def _cells(p, sx, sy, sz, seed):
    A = np.empty(len(p), np.float32)
    B = np.empty(len(p), np.float32)
    for m in range(len(p)):
        x, y, z = p[m, 0] * sx, p[m, 1] * sy, p[m, 2] * sz
        i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
        a = b = 81.0
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    I, J, K = i + dx, j + dy, k + dz
                    X = I + _h(I, J, K, seed + 1) * 0.5 + 0.5 - x
                    Y = J + _h(I, J, K, seed + 2) * 0.5 + 0.5 - y
                    Z = K + _h(I, J, K, seed + 3) * 0.5 + 0.5 - z
                    d = X * X + Y * Y + Z * Z
                    if d < a:
                        a, b = d, a
                    elif d < b:
                        b = d
        A[m], B[m] = np.sqrt(a), np.sqrt(b)
    return A, B


def cells(p, scale=1.0, seed=0):
    """Distance to the nearest two of a scatter of points: (nearest, second)."""
    s = np.broadcast_to(np.asarray(scale, np.float64), (3,))
    return _cells(np.ascontiguousarray(p, np.float64), s[0], s[1], s[2], int(seed))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(a) > np.ndim(t) or np.ndim(b) > np.ndim(t) or np.ndim(a) == 1 and np.size(a) == 3 else t
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


# --- Shapes -------------------------------------------------------------------


@njit(cache=True)
def _shape(px, py, pz, kind, q):
    if kind == 0:
        x, y, z = px - q[0], py - q[1], pz - q[2]
        x, y = x * q[6] + y * q[7], -x * q[7] + y * q[6]
        a = np.sqrt((x / q[3]) ** 2 + (y / q[4]) ** 2 + (z / q[5]) ** 2)
        b = np.sqrt((x / q[3] ** 2) ** 2 + (y / q[4] ** 2) ** 2 + (z / q[5] ** 2) ** 2)
        return a * (a - 1) / max(b, 1e-6)
    best = 1e3
    n = int(q[0])
    flat = q[1]
    for i in range(n - 1):
        o = 2 + i * 4
        ax, ay, az, ra = q[o], q[o + 1], q[o + 2], q[o + 3]
        bx, by, bz, rb = q[o + 4] - ax, q[o + 5] - ay, q[o + 6] - az, q[o + 7]
        x, y, z = px - ax, py - ay, pz - az
        t = (x * bx + y * by + z * bz) / (bx * bx + by * by + bz * bz)
        t = 0.0 if t < 0 else 1.0 if t > 1 else t
        x, y, z = x - t * bx, (y - t * by) / flat, z - t * bz
        d = np.sqrt(x * x + y * y + z * z) - (ra + (rb - ra) * t)
        best = min(best, d)
    return best


@njit(cache=True)
def _one(p, kind, q, both):
    out = np.empty(len(p), np.float32)
    for m in range(len(p)):
        out[m] = _shape(p[m, 0], p[m, 1], abs(p[m, 2]) if both else p[m, 2], kind, q)
    return out


@njit(cache=True)
def _meld(p, d, kinds, starts, Q, melt, both, cut):
    for m in range(len(p)):
        x, y, z = p[m, 0], p[m, 1], p[m, 2]
        a = d[m]
        for s in range(len(kinds)):
            e = _shape(x, y, abs(z) if both[s] else z, kinds[s], Q[starts[s] : starts[s + 1]])
            k = melt[s]
            if cut:
                e = -e
                h = max(k - abs(a - e), 0) / k
                a = max(a, e) + h * h * k * 0.25
            else:
                h = max(k - abs(a - e), 0) / k
                a = min(a, e) - h * h * k * 0.25
        d[m] = a


def _known(kind, q):
    q = np.asarray(q, np.float64)
    f = lambda p: _one(np.ascontiguousarray(p, np.float64), kind, q, False)
    f.spec = (kind, q)
    return f


def ellipsoid(c, r, tilt=0.0):
    """An egg, tilted nose-up by `tilt` radians."""
    return _known(0, [*c, *r, np.cos(tilt), np.sin(tilt)])


def limb(points, radii, flat=1.0):
    """A tapering tube through points. flat < 1 squashes it top to bottom."""
    R = radii if np.ndim(radii) else [radii] * len(points)
    return _known(1, [len(points), flat, *[x for a, r in zip(points, R) for x in (*a, r)]])


class Body:
    """Shapes melted together, each tied to a bone."""

    def __init__(self, detail=None):
        self.parts = []
        self.cuts = []
        self.detail = detail

    def add(self, shape, bone, melt=0.04, both=False):
        """both: mirrored in z; the bone name then gets .r and .l."""
        self.parts.append((shape, bone, melt, both))
        return self

    def cut(self, shape, melt=0.01, both=False):
        self.cuts.append((shape, melt, both))
        return self

    @staticmethod
    def _mirror(shape, both):
        if not both:
            return shape
        return lambda p: shape(np.stack([p[:, 0], p[:, 1], np.abs(p[:, 2])], 1))

    def base(self, p):
        p = np.ascontiguousarray(p, np.float64)
        d = np.full(len(p), 1e3)
        for cut, items in ((False, [(s, k, b) for s, _, k, b in self.parts]), (True, self.cuts)):
            i = 0
            while i < len(items):
                run = []
                while i < len(items) and hasattr(items[i][0], "spec"):
                    run.append(items[i])
                    i += 1
                if run:
                    Q = [r[0].spec[1] for r in run]
                    _meld(p, d, np.array([r[0].spec[0] for r in run]), np.cumsum([0] + [len(q) for q in Q]), np.concatenate(Q), np.array([r[1] for r in run], float), np.array([r[2] for r in run]), cut)
                else:
                    shape, k, both = items[i]
                    i += 1
                    e = self._mirror(shape, both)(p)
                    h = np.maximum(k - np.abs(d - e), 0) / k
                    d = np.minimum(d, e) - h * h * k * 0.25
        return d.astype(F)

    def field(self, p):
        d = self.base(p)
        return d - self.detail(p) if self.detail else d

    def weights(self, p, bones, spread=0.05):
        W = np.zeros((len(p), len(bones)), F)
        for shape, bone, _, both in self.parts:
            d = self._mirror(shape, both)(p)
            w = np.exp(-np.maximum(d, 0) / spread) * (1 + np.clip(-d, 0, 1) * 4)
            if both and f"{bone}.r" in bones:
                right = smooth(-0.012, 0.012, p[:, 2])
                W[:, bones.index(f"{bone}.r")] += w * right
                W[:, bones.index(f"{bone}.l")] += w * (1 - right)
            else:
                W[:, bones.index(bone)] += w
        return W


def gradient(f, p, e=0.002):
    g = np.stack([f(p + d) - f(p - d) for d in np.eye(3, dtype=F) * e], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def chunks(f, p, n=40_000):
    return np.concatenate([f(p[i : i + n]) for i in range(0, len(p), n)])


def mesh_field(f, lo, hi, step, faces, whole=True):
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    # A rough pass first: only what's near the surface is worked out finely.
    k = 4
    from scipy.ndimage import zoom

    m = (n - 1) // k + 2
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(m[i], dtype=F) * step * k for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    rough = chunks(f, g).reshape(m)
    d = zoom(rough, (m * k - k + 1) / m, order=1, grid_mode=False)[: n[0], : n[1], : n[2]]
    near = np.nonzero(np.abs(d) < step * k * 1.4)
    p = np.stack(near, 1).astype(F) * step + lo
    d[near] = chunks(f, p)
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(step,) * 3)
    v = (v + lo).astype(F)
    t = t[:, ::-1].copy()
    # Keep the one real body, not stray crumbs.
    if whole:
        v, t = biggest(v, t)
    if len(t) > faces:
        v, t = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - faces / len(t), agg=4)
    v = v.astype(F)
    for _ in range(2):
        n_ = gradient(f, v)
        v = v - n_ * np.clip(f(v), -step, step)[:, None]
    # Wind them outwards.
    c = v[t].mean(1)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (np.einsum("ij,ij->i", fn, gradient(f, c)) > 0).mean() < 0.5:
        t = t[:, ::-1]
    return v, t.astype(np.int64)


def biggest(v, t):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    e = np.concatenate([t[:, :2], t[:, 1:]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2))
    keep = lab == np.bincount(lab[t[:, 0]]).argmax()
    remap = np.cumsum(keep) - 1
    return v[keep], remap[t[keep[t[:, 0]]]]


# --- Meshes -------------------------------------------------------------------


class Mesh:
    """Vertices, triangles, uvs, normals and weights that can be piled up."""

    def __init__(self, v, t, uv=None, n=None, w=None, shade=None, thin=0.0):
        self.v = np.asarray(v, F)
        self.t = np.asarray(t, np.int64)
        self.uv = np.zeros((len(self.v), 2), F) if uv is None else np.asarray(uv, F)
        self.n = normals(self.v, self.t) if n is None else np.asarray(n, F)
        self.w = w
        self.thin = thin
        # Tiled things only: how much of the second surface shows, and how far the wind moves it.
        self.blend = np.zeros(len(self.v), F)
        self.sway = np.zeros(len(self.v), F)
        self.shade = np.ones(len(self.v), F) if shade is None else np.asarray(shade, F)

    def moved(self, m=None, at=(0, 0, 0), flip=False):
        m = np.eye(3) if m is None else np.asarray(m)
        t = self.t[:, ::-1] if flip else self.t
        ni = np.linalg.inv(m).T
        n = self.n @ ni.T
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        out = Mesh(self.v @ np.asarray(m).T + np.asarray(at), t, self.uv, n, self.w, self.shade)
        out.blend, out.sway = self.blend, self.sway
        return out


def join(*ms):
    base, T = 0, []
    for m in ms:
        T.append(m.t + base)
        base += len(m.v)
    cat = lambda k: np.concatenate([getattr(m, k) for m in ms])
    out = Mesh(cat("v"), np.concatenate(T), cat("uv"), cat("n"), None if ms[0].w is None else cat("w"), cat("shade"))
    out.blend, out.sway = cat("blend"), cat("sway")
    return out


def normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def tube(points, radii, sides=8, flat=1.0, uv=(0, 0, 1, 1), cap=True, roll=None):
    """A tube along points. uv: the rectangle of the texture it uses."""
    P = np.asarray(points, F)
    R = np.asarray(radii if np.ndim(radii) else [radii] * len(P), F)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    side = np.cross(T[0], [0, 1, 0] if abs(T[0][1]) < 0.9 else [1, 0, 0])
    V, N, U = [], [], []
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    length /= length[-1]
    for i in range(len(P)):
        side = side - T[i] * (side @ T[i])
        side /= np.linalg.norm(side)
        up = np.cross(side, T[i])
        a = np.linspace(0, 2 * np.pi, sides + 1) + (0 if roll is None else roll[i])
        ring = np.cos(a)[:, None] * side + np.sin(a)[:, None] * up * flat
        V.append(P[i] + R[i] * ring)
        nn = np.cos(a)[:, None] * side * flat + np.sin(a)[:, None] * up
        N.append(nn / np.linalg.norm(nn, axis=1, keepdims=True))
        U.append(np.stack([uv[0] + (uv[2] - uv[0]) * np.linspace(0, 1, sides + 1), np.full(sides + 1, uv[1] + (uv[3] - uv[1]) * length[i])], 1))
    k = sides + 1
    F_ = []
    for i in range(len(P) - 1):
        for j in range(sides):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            F_ += [(a, b, c), (a, c, d)]
    m = Mesh(np.concatenate(V), F_, np.concatenate(U), np.concatenate(N))
    fn = np.cross(m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]])
    if np.einsum("ij,ij->i", fn, m.n[m.t[:, 0]]).sum() < 0:
        m.t = m.t[:, ::-1]
    return m


def unwrap(v, t, size, pad=4):
    """Fresh uvs. Returns new vertices' source index, triangles and uvs."""
    atlas = xatlas.Atlas()
    atlas.add_mesh(v.astype(np.float32), t.astype(np.uint32))
    co = xatlas.ChartOptions()
    co.max_iterations = 2
    po = xatlas.PackOptions()
    po.resolution, po.padding, po.bilinear = size, pad, True
    atlas.generate(co, po)
    vm, idx, uv = atlas[0]
    return vm.astype(int), idx.astype(np.int64), uv.astype(F)


def raster(uv, t, size):
    """Which triangle covers each texel, and where in it. uv in 0..1, v up."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), F)
    p = np.stack([uv[:, 0] * size - 0.5, (1 - uv[:, 1]) * size - 0.5], 1)
    for k, (a, b, c) in enumerate(p[t]):
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, size - 1), min(y1, size - 1)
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


def spread_out(img, mask):
    """Fill the gaps between uv islands with their nearest colour."""
    idx = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[tuple(idx)]


def tangents(v, uv, t):
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    d1, d2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-12, 1e-12, r)
    T = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / r[:, None]
    B = (e2 * d1[:, :1] - e1 * d2[:, :1]) / r[:, None]
    return T, B


def bake(m, size, field=None, paint=None, ao=True, reach=0.12, bend=None):
    """Textures for mesh m (uvs set).

    field: the sculpted distance field the texels are pulled onto.
    paint(p, n): dict with rgb, rough, thin (how much light shines through).
    bend(p): extra height for relief where there is no field.
    Returns colour (rgb, thin) and surface (normal x, normal y, rough, ao).
    """
    tri, bary = raster(m.uv, m.t, size)
    mask = tri >= 0
    T = m.t[tri[mask]]
    B = bary[mask][..., None]
    p = (m.v[T] * B).sum(1).astype(F)
    n0 = (m.n[T] * B).sum(1)
    n0 = (n0 / np.maximum(np.linalg.norm(n0, axis=1, keepdims=True), 1e-9)).astype(F)
    if field is not None:
        # Slide along the normal onto the sculpt.
        for _ in range(4):
            p = p - n0 * np.clip(chunks(field, p), -0.02, 0.02)[:, None]
        n = chunks(lambda q: gradient(field, q, 0.0016), p)
        n = np.where((n * n0).sum(1, keepdims=True) < 0.1, n0, n)
    elif bend is not None:
        e = 0.0025
        g = np.stack([chunks(bend, p + d) - chunks(bend, p - d) for d in np.eye(3, dtype=F) * e], 1) / (2 * e)
        g = g - n0 * (g * n0).sum(1, keepdims=True)
        n = n0 - g
        n /= np.linalg.norm(n, axis=1, keepdims=True)
    else:
        n = n0
    ft, fb = tangents(m.v, m.uv, m.t)
    tt = ft[tri[mask]]
    bb = fb[tri[mask]]
    tt = tt - n0 * (tt * n0).sum(1, keepdims=True)
    tt /= np.maximum(np.linalg.norm(tt, axis=1, keepdims=True), 1e-9)
    hand = np.sign((np.cross(n0, tt) * bb).sum(1, keepdims=True))
    bt = np.cross(n0, tt) * np.where(hand == 0, 1, hand)
    nx, ny = (n * tt).sum(1), (n * bt).sum(1)
    if ao is True and field is not None:
        occ = np.zeros(len(p), F)
        for k, h in enumerate((0.12, 0.3, 0.6, 1.0)):
            occ += np.clip(h * reach - chunks(field, p + n * h * reach), 0, None) / (h * reach) * (0.5, 0.3, 0.25, 0.2)[k]
        shade = np.clip(1 - occ, 0.12, 1)
    else:
        shade = np.ones(len(p), F)
    bits = [paint(p[i : i + 40_000], n[i : i + 40_000]) for i in range(0, len(p), 40_000)]
    look = {}
    for k in bits[0]:
        rows = [min(40_000, len(p) - i * 40_000) for i in range(len(bits))]
        look[k] = np.concatenate([np.broadcast_to(np.asarray(x[k], F), (r, 3) if k == "rgb" else (r,)) for x, r in zip(bits, rows)])
    rgb = np.broadcast_to(look["rgb"], (len(p), 3))
    get = lambda k, d: np.broadcast_to(np.asarray(look.get(k, d), F), (len(p),))
    a = np.zeros((size, size, 4), F)
    b = np.zeros((size, size, 4), F)
    a[mask] = np.concatenate([rgb, get("thin", 0)[:, None]], 1)
    b[mask] = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, get("rough", 0.8), shade * get("ao", 1)], 1)
    return spread_out(a, mask), spread_out(b, mask), mask


def hairs(v, n, t, w, count, length, width, lay, seed=1, where=None, lift=0.35, curl=0.0, shade=None, fine=False):
    """Fur as slim tapering blades. lay(p, n): which way it is combed.

    fine: one triangle a hair, for the undercoat."""
    rng = np.random.default_rng(seed)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    if where is not None:
        area = area * where((a + b + c) / 3)
    k = rng.choice(len(t), count, p=area / area.sum())
    r = rng.random((count, 2))
    flip = r.sum(1) > 1
    r[flip] = 1 - r[flip]
    B = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)[..., None]
    p = (v[t[k]] * B).sum(1)
    nn = (n[t[k]] * B).sum(1)
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    ww = None if w is None else (w[t[k]] * B).sum(1)
    d = lay(p, nn)
    d = d - nn * (d * nn).sum(1, keepdims=True)
    d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    d = d + rng.normal(0, 0.22, d.shape)
    L = (length(p) if callable(length) else length) * (0.65 + 0.7 * rng.random(count))
    up = nn * lift
    side = np.cross(d, nn)
    side = side + nn * rng.normal(0, 0.5, (count, 1))
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)
    W = (width * (0.7 + 0.6 * rng.random(count)))[:, None]
    root = p - nn * 0.01
    if fine:
        tip = root + (d + up) * L[:, None]
        V = np.stack([root - side * W, root + side * W, tip], 1).reshape(-1, 3)
        T = np.arange(count * 3).reshape(-1, 3)
        N = np.repeat(nn * 0.9 + d * 0.2, 3, 0)
        N /= np.linalg.norm(N, axis=1, keepdims=True)
        s = np.tile([0.62, 0.62, 1.0], count) * np.repeat(0.78 + 0.44 * rng.random(count), 3)
        return Mesh(V, T, None, N, None if ww is None else np.repeat(ww, 3, 0), np.clip(s, 0, 1)), np.repeat(p, 3, 0)
    mid = root + (d * 0.55 + up * 0.75) * L[:, None]
    tip = root + (d * (1.0 + curl) + up * (0.9 - curl)) * L[:, None]
    V = np.stack([root - side * W, root + side * W, mid - side * W * 0.7, mid + side * W * 0.7, tip], 1).reshape(-1, 3)
    base = np.arange(count)[:, None, None] * 5
    T = (np.array([[0, 1, 3], [0, 3, 2], [2, 3, 4]])[None] + base).reshape(-1, 3)
    N = np.repeat(nn * 0.85 + d * 0.25, 5, 0)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    s = np.tile([0.45, 0.45, 0.85, 0.85, 1.1], count) * np.repeat(0.8 + 0.4 * rng.random(count), 5)
    if shade is not None:
        s = s * np.repeat(shade(p), 5)
    return Mesh(V, T, None, N, None if ww is None else np.repeat(ww, 5, 0), np.clip(s, 0, 1)), np.repeat(p, 5, 0)


# --- Files --------------------------------------------------------------------


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def lin(h):
    """A linear colour from '#rrggbb'."""
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def save_maps(path, name, a, b):
    rgb = srgb(a[..., :3])
    Image.fromarray((np.concatenate([rgb, np.clip(a[..., 3:], 0, 1)], -1) * 255 + 0.5).astype(np.uint8)).save(f"{path}/{name}_a.png")
    Image.fromarray((np.clip(b, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{path}/{name}_b.png")


def top4(w):
    k = np.argsort(-w, 1)[:, :4]
    ww = np.take_along_axis(w, k, 1)
    if ww.shape[1] < 4:
        k = np.pad(k, ((0, 0), (0, 4 - k.shape[1])))
        ww = np.pad(ww, ((0, 0), (0, 4 - ww.shape[1])))
    ww[ww < 0.02 * ww.max(1, keepdims=True)] = 0
    s = ww.sum(1, keepdims=True)
    return np.where(ww > 0, k, 0).astype(np.uint8), (ww / np.maximum(s, 1e-9)).astype(F)


class Gltf:
    def __init__(self):
        self.j = {"asset": {"version": "2.0", "generator": "swingback"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "skins": [], "accessors": [], "bufferViews": [], "buffers": [{}], "materials": []}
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
        ct = {"float32": 5126, "uint32": 5125, "uint16": 5123, "uint8": 5121}[a.dtype.name]
        acc = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": ct, "count": len(a) if kind != "SCALAR" else a.size, "type": kind}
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
        self.j["materials"].append({"name": name, "doubleSided": True, "pbrMetallicRoughness": {"metallicFactor": 0}})
        return len(self.j["materials"]) - 1

    def mesh(self, name, prims, bones=None, joints=None):
        """prims: [(Mesh, material name)]. bones: [(name, parent, head)]."""
        out = []
        for m, mat in prims:
            at = {
                "POSITION": self.acc(m.v.astype(F), "VEC3", 34962, True),
                "NORMAL": self.acc(m.n.astype(F), "VEC3", 34962),
                "TEXCOORD_0": self.acc(m.uv.astype(F) * (1, -1) + np.array((0, 1), F), "VEC2", 34962) if False else self.acc(np.stack([m.uv[:, 0], 1 - m.uv[:, 1]], 1).astype(F), "VEC2", 34962),
                "COLOR_0": self.acc((np.clip(np.stack([m.shade, m.blend, m.sway, np.full_like(m.shade, m.thin)], 1), 0, 1) * 255).astype(np.uint8), "VEC4", 34962, normalized=True),
            }
            if bones is not None:
                k, w = top4(m.w)
                at["JOINTS_0"] = self.acc(k, "VEC4", 34962)
                at["WEIGHTS_0"] = self.acc(w, "VEC4", 34962)
            idx = self.acc(m.t.astype(np.uint32).reshape(-1), "SCALAR", 34963)
            out.append({"attributes": at, "indices": idx, "material": self.material(mat)})
        self.j["meshes"].append({"name": name, "primitives": out})
        node = {"name": name, "mesh": len(self.j["meshes"]) - 1}
        if bones is None:
            self.j["nodes"].append(node)
            self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)
            return
        if joints is None:
            joints = self.bones(name, bones)
        node["skin"] = len(self.j["skins"]) - 1
        self.j["nodes"].append(node)
        self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)
        return joints

    def bones(self, name, bones):
        start = len(self.j["nodes"])
        index = {b[0]: start + i for i, b in enumerate(bones)}
        head = {b[0]: np.asarray(b[2], F) for b in bones}
        for b, parent, h in bones:
            at = head[b] - (head[parent] if parent else 0)
            self.j["nodes"].append({"name": f"{name}:{b}", "translation": [float(x) for x in at]})
        for b, parent, _ in bones:
            if parent:
                self.j["nodes"][index[parent]].setdefault("children", []).append(index[b])
            else:
                self.j["scenes"][0]["nodes"].append(index[b])
        inv = np.tile(np.eye(4, dtype=F), (len(bones), 1, 1))
        for i, b in enumerate(bones):
            inv[i, 3, :3] = -head[b[0]]
        self.j["skins"].append({"name": name, "joints": [index[b[0]] for b in bones], "inverseBindMatrices": self.acc(inv.reshape(-1, 16), "MAT4")})
        return True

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




class Atlas:
    """One pair of textures shared by all the parts of a creature."""

    def __init__(self, size):
        self.size = size
        self.a = np.zeros((size, size, 4), F)
        self.b = np.tile(np.array([0.5, 0.5, 0.7, 1], F), (size, size, 1))
        self.done = np.zeros((size, size), bool)

    def add(self, m, rect, **how):
        """Bake m (its own uvs in 0..1) into rect = x0, y0, x1, y1 with y down."""
        x0, y0, x1, y1 = [int(round(r * self.size)) for r in rect]
        big = max(x1 - x0, y1 - y0)
        a, b, _ = bake(m, big, **how)
        fit = lambda im: np.stack([np.asarray(Image.fromarray(im[..., c]).resize((x1 - x0, y1 - y0), Image.BILINEAR)) for c in range(4)], -1)
        self.a[y0:y1, x0:x1], self.b[y0:y1, x0:x1] = fit(a), fit(b)
        self.done[y0:y1, x0:x1] = True
        pad = 2.0 / self.size
        r = (rect[0] + pad, rect[1] + pad, rect[2] - pad, rect[3] - pad)
        m.uv = np.stack([r[0] + m.uv[:, 0] * (r[2] - r[0]), 1 - r[3] + m.uv[:, 1] * (r[3] - r[1])], 1).astype(F)
        return m

    def flat(self, rect, rgb, rough, thin=0.0):
        x0, y0, x1, y1 = [int(round(r * self.size)) for r in rect]
        self.a[y0:y1, x0:x1] = (*rgb, thin)
        self.b[y0:y1, x0:x1] = (0.5, 0.5, rough, 1)
        self.done[y0:y1, x0:x1] = True
        return ((rect[0] + rect[2]) / 2, 1 - (rect[1] + rect[3]) / 2)

    def save(self, path, name):
        save_maps(path, name, spread_out(self.a, self.done), spread_out(self.b, self.done))


def skin(m, names, bone):
    m.w = np.eye(len(names), dtype=F)[[names.index(bone)]].repeat(len(m.v), 0)
    return m


def sculpt_mesh(body, lo, hi, step, faces, names, tex=512, spread=0.05):
    """Mesh, unwrap and weigh a Body. Uvs are left in 0..1."""
    v, t = mesh_field(body.field, lo, hi, step, faces)
    src, t2, uv = unwrap(v, t, tex, 3)
    n = gradient(body.field, v, 0.006)
    return Mesh(v[src], t2, uv, n[src], body.weights(v[src], names, spread))




__all__ = [k for k in dir() if not k.startswith("__")]

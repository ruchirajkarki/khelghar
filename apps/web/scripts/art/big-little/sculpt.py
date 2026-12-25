"""Clay for the living: bodies built from melted shapes, meshed, thinned and tied to bones."""

import fast_simplification
import numba as nb
import numpy as np
from kit import *
from scipy.spatial.transform import Rotation
from skimage.measure import marching_cubes


@nb.njit(cache=True, fastmath=True)
def _eval(P, Q):
    out = np.empty(len(P), np.float32)
    for i in range(len(P)):
        d = 1e3
        for q in Q:
            x, y, z = P[i, 0] - q[3], P[i, 1] - q[4], P[i, 2] - q[5]
            if q[0] == 0:
                a = q[9] * x + q[10] * y + q[11] * z
                b = q[12] * x + q[13] * y + q[14] * z
                c = q[15] * x + q[16] * y + q[17] * z
                k0 = np.sqrt((a / q[6]) ** 2 + (b / q[7]) ** 2 + (c / q[8]) ** 2)
                k1 = np.sqrt((a / q[6] ** 2) ** 2 + (b / q[7] ** 2) ** 2 + (c / q[8] ** 2) ** 2)
                e = k0 * (k0 - 1) / max(k1, 1e-9)
            elif q[0] == 1:
                L = q[6] * q[6] + q[7] * q[7] + q[8] * q[8]
                t = min(1.0, max(0.0, (x * q[6] + y * q[7] + z * q[8]) / max(L, 1e-12)))
                e = np.sqrt((x - t * q[6]) ** 2 + (y - t * q[7]) ** 2 + ((z - t * q[8]) / q[11]) ** 2) - (q[9] + (q[10] - q[9]) * t)
            else:
                a = abs(q[9] * x + q[10] * y + q[11] * z) - q[6] + q[18]
                b = abs(q[12] * x + q[13] * y + q[14] * z) - q[7] + q[18]
                c = abs(q[15] * x + q[16] * y + q[17] * z) - q[8] + q[18]
                e = np.sqrt(max(a, 0) ** 2 + max(b, 0) ** 2 + max(c, 0) ** 2) + min(max(a, b, c), 0) - q[18]
            k = max(q[2], 1e-5)
            if q[1] > 0:
                h = max(k - abs(d - e), 0) / k
                d = min(d, e) - h * h * k * 0.25
            else:
                h = max(k - abs(d + e), 0) / k
                d = max(d, -e) + h * h * k * 0.25
        out[i] = d
    return out


class Clay:
    def __init__(self):
        self.q = []
        self.more = None

    def _add(self, kind, op, k, c, r, R, extra, both):
        for s in (1, -1) if both else (1,):
            c_ = np.array(c, float) * [s, 1, 1]
            m = np.asarray(R, float).copy()
            r_ = np.array(r, float)
            if s < 0:
                if kind == 1:
                    r_[0] = -r_[0]
                else:
                    m = np.diag([-1, 1, 1]) @ m @ np.diag([-1, 1, 1])
            self.q.append([kind, op, k, *c_, *r_, *(m.ravel() if kind != 1 else R + [0] * 6), extra])
        return self

    def egg(self, c, r, turn=(0, 0, 0), k=0.02, cut=False, both=False):
        """An egg; turn is in degrees about x, y, z."""
        return self._add(0, -1 if cut else 1, k, c, r, Rotation.from_euler("xyz", turn, degrees=True).as_matrix().T, 0, both)

    def cone(self, a, b, ra, rb, k=0.02, cut=False, both=False, flat=1.0):
        d = np.subtract(b, a)
        return self._add(1, -1 if cut else 1, k, a, d, [ra, rb, flat], 0, both)

    def slab(self, c, r, turn=(0, 0, 0), k=0.01, soft=0.01, cut=False, both=False):
        return self._add(2, -1 if cut else 1, k, c, r, Rotation.from_euler("xyz", turn, degrees=True).as_matrix().T, soft, both)

    def __call__(self, p):
        d = _eval(np.asarray(p, np.float64), np.array(self.q, np.float64))
        return d - self.more(p) if self.more else d

    def bumps(self, f):
        """Folds, strands, wrinkles: pushed out by f(points)."""
        self.more = f
        return self

    def bounds(self):
        lo, hi = np.full(3, 9e9), np.full(3, -9e9)
        for q in self.q:
            if q[1] < 0:
                continue
            c = np.array(q[3:6])
            if q[0] == 1:
                r = max(q[9], q[10])
                e = c + q[6:9]
                lo, hi = np.minimum(lo, np.minimum(c, e) - r), np.maximum(hi, np.maximum(c, e) + r)
            else:
                r = np.linalg.norm(q[6:9]) if q[0] == 2 else max(q[6:9])
                lo, hi = np.minimum(lo, c - r), np.maximum(hi, c + r)
        return lo, hi


def grad(f, p, e):
    g = np.stack([f(p + d) - f(p - d) for d in np.eye(3) * e], 1)
    return (g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)).astype(F)


def mesh(f, step, tris, lo=None, hi=None, fine=None):
    a, b = f.bounds() if lo is None else (np.asarray(lo, float), np.asarray(hi, float))
    a, b = a - step * 3, b + step * 3
    n = np.ceil((b - a) / step).astype(int) + 1
    ax = [a[i] + np.arange(n[i]) * step for i in range(3)]
    d = np.empty(n, F)
    for i in range(n[0]):
        g = np.stack(np.meshgrid([ax[0][i]], ax[1], ax[2], indexing="ij"), -1).reshape(-1, 3)
        d[i] = f(g).reshape(n[1], n[2])
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(step,) * 3)
    v = (v + a).astype(F)
    if len(t) > tris:
        v, t = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - tris / len(t), agg=3)
        v = v.astype(F)
    for _ in range(3):
        n_ = grad(f, v, step * 0.5)
        v = (v - n_ * np.clip(f(v), -step, step)[:, None] * 0.9).astype(F)
    m = M(v, t.astype(np.int64), grad(f, v, step * 0.7))
    return fix(m)


def shape(f, step, tris, layer, tint=None, tile=None, paint_=None, **kw):
    """Mesh it and lay a surface on. paint_(points, normals) may colour each vertex."""
    m = split_uv(mesh(f, step, tris, **kw), layer, None, tile)
    m.col[:] = (rgb(tint) if isinstance(tint, str) else tint) if tint is not None else PLAIN
    if paint_:
        m.col = np.asarray(paint_(m.v, m.n), F)
    return m


class Rig:
    """Bones, and the skin tied to them."""

    def __init__(self, bones):
        # name: (parent, head, tail)
        self.names = list(bones)
        self.bones = {k: (p, np.array(a, F), np.array(b, F)) for k, (p, a, b) in bones.items()}
        self.parts = []

    def tie(self, m, bones, soft=3.0):
        """Weights from how near each bone runs."""
        W = np.zeros((len(m.v), len(self.names)), F)
        for b in bones:
            _, a, e = self.bones[b]
            d = e - a
            t = np.clip((m.v - a) @ d / max(d @ d, 1e-9), 0, 1)
            q = np.linalg.norm(m.v - (a + t[:, None] * d), axis=1)
            W[:, self.names.index(b)] = 1 / np.maximum(q, 1e-4) ** soft
        W /= W.sum(1, keepdims=True)
        self.parts.append((m, W))
        return m

    def fixed(self, m, bone):
        W = np.zeros((len(m.v), len(self.names)), F)
        W[:, self.names.index(bone)] = 1
        self.parts.append((m, W))
        return m

    def out(self):
        m = join([p for p, _ in self.parts])
        W = np.concatenate([w for p, w in self.parts if len(p.v)])
        j = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, j, 1)
        w[w < 0.03] = 0
        w /= w.sum(1, keepdims=True)
        m.joints, m.weights = j.astype(np.uint8), w
        m.rig = [dict(name=k, parent=self.names.index(p) if p else -1, head=a.tolist(), tail=b.tolist()) for k, (p, a, b) in self.bones.items()]
        return m

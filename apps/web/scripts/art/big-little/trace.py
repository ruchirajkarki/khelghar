"""Rays through triangles, fast enough to bake shade and to look at a model without a graphics card."""

import numba as nb
import numpy as np
from PIL import Image

F = np.float32


@nb.njit(cache=True)
def _build(lo, hi, mid, leaf=4):
    n = len(lo)
    order = np.arange(n)
    cap = max(4, 2 * n)
    nlo = np.empty((cap, 3), np.float32)
    nhi = np.empty((cap, 3), np.float32)
    a = np.empty(cap, np.int32)
    b = np.empty(cap, np.int32)
    count = 1
    stack = [(0, 0, n)]
    while stack:
        node, s, e = stack.pop()
        for k in range(3):
            nlo[node, k] = 1e30
            nhi[node, k] = -1e30
        for i in range(s, e):
            t = order[i]
            for k in range(3):
                nlo[node, k] = min(nlo[node, k], lo[t, k])
                nhi[node, k] = max(nhi[node, k], hi[t, k])
        if e - s <= leaf:
            a[node] = -s - 1
            b[node] = e
            continue
        c0 = np.array([1e30] * 3)
        c1 = np.array([-1e30] * 3)
        for i in range(s, e):
            for k in range(3):
                c0[k] = min(c0[k], mid[order[i], k])
                c1[k] = max(c1[k], mid[order[i], k])
        ax = int(np.argmax(c1 - c0))
        cut = (c0[ax] + c1[ax]) / 2
        i, j = s, e - 1
        while i <= j:
            if mid[order[i], ax] < cut:
                i += 1
            else:
                order[i], order[j] = order[j], order[i]
                j -= 1
        m = i
        if m == s or m == e:
            m = (s + e) // 2
        a[node] = count
        b[node] = count + 1
        stack.append((count, s, m))
        stack.append((count + 1, m, e))
        count += 2
    return nlo[:count], nhi[:count], a[:count], b[:count], order


@nb.njit(cache=True, fastmath=True)
def _hit(o, d, far, V, E1, E2, nlo, nhi, a, b, order, any_):
    inv = np.empty(3)
    for k in range(3):
        inv[k] = 1.0 / d[k] if abs(d[k]) > 1e-12 else 1e12
    best = far
    tri = -1
    bu = bv = 0.0
    stack = np.empty(64, np.int32)
    sp = 1
    stack[0] = 0
    while sp:
        sp -= 1
        n = stack[sp]
        t0, t1 = 0.0, best
        for k in range(3):
            x = (nlo[n, k] - o[k]) * inv[k]
            y = (nhi[n, k] - o[k]) * inv[k]
            if x > y:
                x, y = y, x
            t0 = max(t0, x)
            t1 = min(t1, y)
        if t0 > t1:
            continue
        if a[n] < 0:
            for i in range(-a[n] - 1, b[n]):
                t = order[i]
                px = d[1] * E2[t, 2] - d[2] * E2[t, 1]
                py = d[2] * E2[t, 0] - d[0] * E2[t, 2]
                pz = d[0] * E2[t, 1] - d[1] * E2[t, 0]
                det = E1[t, 0] * px + E1[t, 1] * py + E1[t, 2] * pz
                if abs(det) < 1e-18:
                    continue
                q = 1.0 / det
                sx, sy, sz = o[0] - V[t, 0], o[1] - V[t, 1], o[2] - V[t, 2]
                u = (sx * px + sy * py + sz * pz) * q
                if u < 0 or u > 1:
                    continue
                qx = sy * E1[t, 2] - sz * E1[t, 1]
                qy = sz * E1[t, 0] - sx * E1[t, 2]
                qz = sx * E1[t, 1] - sy * E1[t, 0]
                v = (d[0] * qx + d[1] * qy + d[2] * qz) * q
                if v < 0 or u + v > 1:
                    continue
                s = (E2[t, 0] * qx + E2[t, 1] * qy + E2[t, 2] * qz) * q
                if 1e-6 < s < best:
                    best, tri, bu, bv = s, t, u, v
                    if any_:
                        return tri, best, bu, bv
        else:
            stack[sp] = a[n]
            stack[sp + 1] = b[n]
            sp += 2
    return tri, best, bu, bv


class Tree:
    def __init__(self, v, t):
        p = v[t].astype(np.float64)
        self.V, self.E1, self.E2 = p[:, 0], p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
        self.n = _build(p.min(1).astype(F), p.max(1).astype(F), p.mean(1).astype(F))

    @property
    def args(self):
        return (self.V, self.E1, self.E2, *self.n)


@nb.njit(cache=True, parallel=False, fastmath=True)
def _shade(P, N, rays, far, lift, tree):
    V, E1, E2, nlo, nhi, a, b, order = tree
    out = np.empty(len(P), np.float32)
    for i in range(len(P)):
        n = N[i].astype(np.float64)
        ref = np.array([1.0, 0, 0]) if abs(n[0]) < 0.8 else np.array([0, 1.0, 0])
        t = np.cross(n, ref)
        t /= np.sqrt((t * t).sum())
        bt = np.cross(n, t)
        o = P[i].astype(np.float64) + n * lift
        open_ = 0.0
        for r in range(rays):
            u = (r + 0.5) / rays
            ph = 2.399963 * r + i * 0.7
            s = np.sqrt(u)
            d = t * (np.cos(ph) * s) + bt * (np.sin(ph) * s) + n * np.sqrt(1 - u)
            tri, dist, _, _ = _hit(o, d, far, V, E1, E2, nlo, nhi, a, b, order, False)
            if tri < 0:
                open_ += 1
            else:
                k = dist / far
                open_ += k * k
        out[i] = open_ / rays
    return out


def shade(tree, p, n, rays=40, far=2.0, lift=1e-3):
    """How open to the sky each point is: 1 is out in the open."""
    return _shade(p.astype(F), n.astype(F), rays, far, lift, tree.args)


# --- Looking at things -----------------------------------------------------------


@nb.njit(cache=True, fastmath=True)
def _view(eye, right, up, fwd, fov, w, h, tree, sun, rays, reach):
    V, E1, E2, nlo, nhi, a, b, order = tree
    tri = np.full((h, w), -1, np.int32)
    uv = np.zeros((h, w, 2), np.float32)
    dist = np.full((h, w), 1e9, np.float32)
    lit = np.zeros((h, w), np.float32)
    ao = np.ones((h, w), np.float32)
    for y in range(h):
        for x in range(w):
            sx = (x + 0.5 - w / 2) / h * 2 * fov
            sy = (h / 2 - y - 0.5) / h * 2 * fov
            d = fwd + right * sx + up * sy
            d /= np.sqrt((d * d).sum())
            t, s, u, v = _hit(eye, d, 1e6, V, E1, E2, nlo, nhi, a, b, order, False)
            tri[y, x] = t
            if t < 0:
                continue
            uv[y, x, 0], uv[y, x, 1] = u, v
            dist[y, x] = s
            n = np.cross(E1[t], E2[t])
            n /= np.sqrt((n * n).sum()) + 1e-30
            if (n * d).sum() > 0:
                n = -n
            p = eye + d * s + n * (s * 2e-4)
            j = np.random.random(3) * 0.03
            sd = sun + j
            sd /= np.sqrt((sd * sd).sum())
            if (n * sd).sum() > 0:
                q, _, _, _ = _hit(p, sd, 1e6, V, E1, E2, nlo, nhi, a, b, order, True)
                lit[y, x] = 1.0 if q < 0 else 0.0
            ref = np.array([1.0, 0, 0]) if abs(n[0]) < 0.8 else np.array([0, 1.0, 0])
            tt = np.cross(n, ref)
            tt /= np.sqrt((tt * tt).sum())
            bt = np.cross(n, tt)
            op = 0.0
            for r in range(rays):
                uu = np.random.random()
                ph = np.random.random() * 6.283185
                rr = np.sqrt(uu)
                dd = tt * (np.cos(ph) * rr) + bt * (np.sin(ph) * rr) + n * np.sqrt(1 - uu)
                q, _, _, _ = _hit(p, dd, reach, V, E1, E2, nlo, nhi, a, b, order, True)
                if q < 0:
                    op += 1
            ao[y, x] = op / max(1, rays)
    return tri, uv, dist, lit, ao


def view(tree, eye, at, w=900, h=700, fov=30, sun=(0.5, 0.8, 0.45), rays=10, reach=None):
    eye, at = np.asarray(eye, float), np.asarray(at, float)
    f = at - eye
    size = np.linalg.norm(f)
    f /= size
    r = np.cross(f, [0, 1, 0])
    r /= np.linalg.norm(r)
    u = np.cross(r, f)
    sun = np.asarray(sun, float)
    sun = sun / np.linalg.norm(sun)
    return (*_view(eye, r, u, f, np.tan(np.radians(fov / 2)), w, h, tree.args, sun, rays, reach or size * 0.6), eye, r, u, f, np.tan(np.radians(fov / 2)), sun)


def picture(tree, v, n, t, colour, eye, at, w=900, h=700, fov=30, sun=(0.5, 0.8, 0.45), rays=10, reach=None, sky=(0.62, 0.72, 0.85), warm=(3.2, 2.9, 2.5)):
    """colour(tri ids, barycentric, positions, smooth normals) -> linear rgb, bumped normal, roughness."""
    tri, uv, dist, lit, ao, eye, r, u, f, tf, s = view(tree, eye, at, w, h, fov, sun, rays, reach)
    img = np.zeros((h, w, 3), F)
    yy = np.linspace(0, 1, h)[:, None, None]
    img[:] = np.asarray([0.42, 0.47, 0.53]) * (1 - yy) + np.asarray([0.62, 0.62, 0.6]) * yy
    m = tri >= 0
    k = tri[m]
    b = np.stack([1 - uv[m].sum(1), uv[m][:, 0], uv[m][:, 1]], 1)
    p = np.einsum("ij,ijk->ik", b, v[t[k]])
    nn = np.einsum("ij,ijk->ik", b, n[t[k]])
    nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
    base, nb_, rough = colour(k, b, p, nn)
    V = eye - p
    V /= np.linalg.norm(V, axis=1, keepdims=True)
    back = (nb_ * V).sum(1) < 0
    nb_[back] = nb_[back] - 2 * (nb_[back] * V[back]).sum(1, keepdims=True) * V[back] * 0.5
    H = V + s
    H /= np.linalg.norm(H, axis=1, keepdims=True)
    nl = np.clip((nb_ * s).sum(1), 0, 1)
    nv = np.clip((nb_ * V).sum(1), 0.02, 1)
    nh = np.clip((nb_ * H).sum(1), 0, 1)
    a2 = np.maximum(rough, 0.06) ** 4
    D = a2 / (np.pi * (nh * nh * (a2 - 1) + 1) ** 2)
    spec = D * 0.04 / np.maximum(4 * nv, 0.2)
    up = nb_[:, 1] * 0.5 + 0.5
    amb = np.asarray(sky)[None] * up[:, None] * 0.85 + np.asarray([0.32, 0.28, 0.24])[None] * (1 - up[:, None])
    fres = 0.04 + 0.96 * (1 - nv) ** 5 * (1 - rough) ** 1.5
    L = lit[m][:, None]
    A = ao[m][:, None]
    out = base * (nl[:, None] * L * np.asarray(warm) + amb * A) + (spec * nl)[:, None] * L * np.asarray(warm) + (fres * (1 - 0.7 * rough))[:, None] * np.asarray(sky) * A
    img[m] = out
    img = img * 0.62
    img = np.clip((img * (2.51 * img + 0.03)) / (img * (2.43 * img + 0.59) + 0.14), 0, 1) ** (1 / 2.2)
    return Image.fromarray((img * 255).astype(np.uint8))

"""A small modelling kit for Half a Coaster's places.

Hard things are built from bevelled boxes, turned and extruded parts, pipes
and sheets, each made of one of the shared scanned surfaces (layers) with its
own tint. Shade is traced onto the vertices. Axes are the game's: x right,
y up, z back (things face -z), metres.
"""

import json
import struct

import numpy as np

F = np.float32
# name: (layer, metres a tile covers, metal, tint)
MATS = {
    "plaster": (0, 2.4, 0, "#e9e2d2"),
    "brick": (1, 1.9, 0, "#9c5a43"),
    "slate": (2, 2.2, 0, "#5b626b"),
    "tile": (3, 1.8, 0, "#b4633f"),
    "siding": (4, 1.6, 0, "#e8e6df"),
    "wood": (5, 1.7, 0, "#8a7358"),
    "steel": (6, 2.0, 0.55, "#7f8a90"),
    "rust": (7, 3.0, 0.35, "#8c5a3c"),
    "sheet": (8, 2.0, 0.5, "#9aa3a5"),
    "concrete": (9, 3.0, 0, "#a5a49d"),
    "cobble": (10, 2.4, 0, "#8d8880"),
    "sand": (11, 3.0, 0, "#d9c39a"),
    "grass": (12, 3.0, 0, "#6d7a42"),
    "rock": (13, 7.0, 0, "#a9764f"),
    "searock": (14, 4.0, 0, "#6a6a66"),
    "snow": (15, 4.0, 0, "#eef2f6"),
    "canvas": (16, 0.8, 0, "#efe7d6"),
    "plate": (17, 1.2, 0.7, "#74787a"),
    "asphalt": (18, 3.0, 0, "#4b4c4d"),
    "gravel": (20, 2.0, 0, "#8f8a80"),
    "stone": (21, 2.6, 0, "#a79f8f"),
    "trim": (9, 3.0, 0, "#d8d2c2"),
    "paint": (22, 1.5, 0, "#d9d4c6"),
    "metal": (22, 1.0, 0.9, "#c9ccd0"),
    "brass": (22, 0.6, 1.0, "#c79a4a"),
    "iron": (22, 1.0, 0.6, "#3a3d40"),
    "glass": (23, 1.4, 0.2, "#2f3d47"),
    "smooth_leather": (0, 0.7, 0, "#7a2f26"),
    "lamp": (22, 1.0, 0, "#ffe2ad"),
    "hot": (7, 1.2, 0, "#ff7a2a"),
}


def rgb(h):
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], F) / 255


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


class Part:
    """Triangles with normals, uvs, tint and what they are made of."""

    def __init__(self, v, t, n, uv, col, mat):
        self.v, self.t, self.n, self.uv = np.asarray(v, F), np.asarray(t, np.int64), np.asarray(n, F), np.asarray(uv, F)
        self.col, self.mat = np.asarray(col, F), np.asarray(mat, F)

    def at(self, x=0, y=0, z=0):
        return Part(self.v + np.array([x, y, z], F), self.t, self.n, self.uv, self.col, self.mat)

    def turn(self, m):
        m = np.asarray(m, F)
        flip = np.linalg.det(m) < 0
        n = unit(self.n @ np.linalg.inv(m))
        return Part(self.v @ m.T, self.t[:, ::-1] if flip else self.t, n, self.uv, self.col, self.mat)

    def yaw(self, deg):
        """Turned as the game turns things: the front (-z) swings to the right."""
        a = np.radians(deg)
        c, s = np.cos(a), np.sin(a)
        return self.turn([[c, 0, -s], [0, 1, 0], [s, 0, c]])

    def pitch(self, deg):
        a = np.radians(deg)
        c, s = np.cos(a), np.sin(a)
        return self.turn([[1, 0, 0], [0, c, -s], [0, s, c]])

    def roll(self, deg):
        a = np.radians(deg)
        c, s = np.cos(a), np.sin(a)
        return self.turn([[c, -s, 0], [s, c, 0], [0, 0, 1]])

    def scale(self, x, y=None, z=None):
        y, z = x if y is None else y, x if z is None else z
        return self.turn(np.diag([x, y, z]))

    def mirror(self):
        return self.turn(np.diag([-1, 1, 1]))

    def tint(self, h):
        q = Part(self.v, self.t, self.n, self.uv, self.col.copy(), self.mat)
        q.col[:] = rgb(h)
        return q


def join(*parts):
    flat = []

    def walk(p):
        for q in p:
            if isinstance(q, Part):
                flat.append(q)
            elif q is not None:
                walk(q)

    walk(parts)
    base, T = 0, []
    for p in flat:
        T.append(p.t + base)
        base += len(p.v)
    cat = lambda k: np.concatenate([getattr(p, k) for p in flat])
    return Part(cat("v"), np.concatenate(T), cat("n"), cat("uv"), cat("col"), cat("mat"))


def made(v, t, mat, n=None, uv=None, tint=None, glow=0.0, swirl=0.0):
    """Finish raw triangles: normals if missing, and uvs by looking along the nearest axis."""
    layer, size, metal, colour = MATS[mat]
    v, t = np.asarray(v, F), np.asarray(t, np.int64)
    if n is None:
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        v = v[t].reshape(-1, 3)
        n = np.repeat(unit(fn), 3, 0)
        if uv is not None:
            uv = np.asarray(uv, F)[t].reshape(-1, 2)
        t = np.arange(len(v)).reshape(-1, 3)
    n = np.asarray(n, F)
    if uv is None:
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        axis = np.abs(fn).argmax(1)
        key = t * 3 + axis[:, None]
        uniq, inv = np.unique(key.reshape(-1), return_inverse=True)
        src, ax = uniq // 3, uniq % 3
        p = v[src]
        uv = np.where((ax == 0)[:, None], p[:, [2, 1]], np.where((ax == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]]))
        v, n, t = v[src], n[src], inv.reshape(-1, 3)
    uv = np.asarray(uv, F) / size + swirl
    k = len(v)
    return Part(v, t, n, uv, np.tile(rgb(tint or colour), (k, 1)), np.tile(np.array([layer, metal, glow], F), (k, 1)))


# --- Shapes -------------------------------------------------------------------------


def box(w, h, d, mat, x=0, y=0, z=0, bevel=0.03, tint=None, glow=0.0, foot=True):
    """A box with softened edges, standing on y (or centred there with foot=False)."""
    a = np.array([w, h, d], F) / 2
    # Thin things are never seen close enough for a soft edge.
    b = 0 if a.min() < 0.13 else min(bevel, a.min() * 0.6)
    V, N, T = [], [], []
    idx = {}
    signs = [(i, j, k) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    for c in signs:
        for ax in range(3):
            p = np.array(c, F) * (a - b)
            p[ax] = c[ax] * a[ax]
            idx[c, ax] = len(V)
            V.append(p)
            n = np.zeros(3, F)
            n[ax] = c[ax]
            N.append(n)

    def quad(q):
        p = [V[i] for i in q]
        out = np.cross(p[1] - p[0], p[2] - p[0])
        mid = sum(p) / 4
        if out @ mid < 0:
            q = q[::-1]
        T.extend([(q[0], q[1], q[2]), (q[0], q[2], q[3])])

    for ax in range(3):
        o = [i for i in range(3) if i != ax]
        for s in (-1, 1):
            q = []
            for u, w_ in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                c = [0, 0, 0]
                c[ax], c[o[0]], c[o[1]] = s, u, w_
                q.append(idx[tuple(c), ax])
            quad(q)
    if b > 0:
        for ax in range(3):
            o = [i for i in range(3) if i != ax]
            for u in (-1, 1):
                for w_ in (-1, 1):
                    lo, hi = [0, 0, 0], [0, 0, 0]
                    lo[ax], hi[ax] = -1, 1
                    for c in (lo, hi):
                        c[o[0]], c[o[1]] = u, w_
                    quad([idx[tuple(lo), o[0]], idx[tuple(hi), o[0]], idx[tuple(hi), o[1]], idx[tuple(lo), o[1]]])
        for c in signs:
            q = [idx[c, k] for k in range(3)]
            p = [V[i] for i in q]
            if np.cross(p[1] - p[0], p[2] - p[0]) @ p[0] < 0:
                q = q[::-1]
            T.append(tuple(q))
    v = np.array(V) + np.array([x, y + (a[1] if foot else 0), z], F)
    return made(v, T, mat, np.array(N), None, tint, glow)


def turned(profile, mat, sides=16, x=0, y=0, z=0, tint=None, glow=0.0, sharp=35, arc=(0, 360)):
    """Spin a list of (radius, height) round the upright axis."""
    P = np.array(profile, F)
    d = np.diff(P, axis=0)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(d, axis=1))])
    fn = unit(np.stack([d[:, 1], -d[:, 0]], 1))
    rows = []
    for i in range(len(P) - 1):
        a = fn[i]
        before = fn[i - 1] if i > 0 else a
        after = fn[i + 1] if i < len(fn) - 1 else a
        soft = np.cos(np.radians(sharp))
        n0 = unit(a + before) if a @ before > soft else a
        n1 = unit(a + after) if a @ after > soft else a
        rows.append((P[i], P[i + 1], n0, n1, L[i], L[i + 1]))
    ang = np.radians(np.linspace(arc[0], arc[1], sides + 1))
    co, si = np.cos(ang), np.sin(ang)
    R = max(P[:, 0].max(), 0.01)
    size = MATS[mat][1]
    round_ = 2 * np.pi * R * (arc[1] - arc[0]) / 360
    turns = max(1, round(round_ / size)) * size if arc == (0, 360) else round_
    V, N, U, T = [], [], [], []
    for p, q, n0, n1, l0, l1 in rows:
        k = sum(len(a) for a in V)
        for (r, h), n, l in ((p, n0, l0), (q, n1, l1)):
            V.append(np.stack([co * r, np.full_like(co, h), si * r], 1))
            N.append(np.stack([co * n[0], np.full_like(co, n[1]), si * n[0]], 1))
            U.append(np.stack([np.linspace(0, turns, sides + 1), np.full_like(co, l)], 1))
        m = sides + 1
        for j in range(sides):
            a, b, c, e = k + j, k + j + 1, k + m + j + 1, k + m + j
            if p[0] > 1e-6:
                T.append((a, c, b))
            if q[0] > 1e-6:
                T.append((a, e, c))
    return made(np.concatenate(V) + np.array([x, y, z], F), T, mat, np.concatenate(N), np.concatenate(U), tint, glow)


def drum(r, h, mat, x=0, y=0, z=0, sides=16, top=None, bevel=0.03, **k):
    r1 = r if top is None else top
    return turned([(0, 0), (r - bevel, 0), (r, bevel), (r1, h - bevel), (r1 - bevel, h), (0, h)], mat, sides, x, y, z, **k)


def frames(P):
    T = unit(np.gradient(P, axis=0))
    side = np.cross(T[0], [0, 1, 0] if abs(T[0][1]) < 0.9 else [1, 0, 0])
    S, U = [], []
    for t in T:
        side = unit(side - t * (side @ t))
        S.append(side)
        U.append(np.cross(side, t))
    return T, np.array(S), np.array(U)


def pipe(points, r, mat, sides=8, tint=None, glow=0.0, caps=True, closed=False):
    """A round bar along points."""
    P = np.array(points, F)
    if closed:
        P = np.concatenate([P, P[:1]])
    R = np.broadcast_to(np.asarray(r, F), (len(P),))
    T_, S, U = frames(P)
    if closed:
        t = unit(P[1] - P[-2])
        T_[0] = T_[-1] = t
        S[-1], U[-1] = S[0], U[0]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    a = np.linspace(0, 2 * np.pi, sides + 1)
    V, N, UV, T = [], [], [], []
    for i in range(len(P)):
        ring = np.cos(a)[:, None] * S[i] + np.sin(a)[:, None] * U[i]
        V.append(P[i] + ring * R[i])
        N.append(ring)
        UV.append(np.stack([np.linspace(0, 2 * np.pi * R.max(), sides + 1), np.full(sides + 1, L[i])], 1))
    m = sides + 1
    for i in range(len(P) - 1):
        for j in range(sides):
            p, q, c, d = i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j
            T += [(p, q, c), (p, c, d)]
    V, N, UV = np.concatenate(V), np.concatenate(N), np.concatenate(UV)
    fn = np.cross(V[[t[1] for t in T]] - V[[t[0] for t in T]], V[[t[2] for t in T]] - V[[t[0] for t in T]])
    if np.einsum("ij,ij->i", fn, N[[t[0] for t in T]]).sum() < 0:
        T = [t[::-1] for t in T]
    out = [made(V, T, mat, N, UV, tint, glow)]
    if caps and not closed:
        for i, s in ((0, -1), (len(P) - 1, 1)):
            ring = P[i] + (np.cos(a)[:-1, None] * S[i] + np.sin(a)[:-1, None] * U[i]) * R[i]
            v = np.concatenate([[P[i]], ring])
            t = [(0, 1 + j, 1 + (j + 1) % sides) for j in range(sides)]
            n = np.cross(v[1] - v[0], v[2] - v[0])
            if n @ (T_[i] * s) < 0:
                t = [q[::-1] for q in t]
            out.append(made(v, t, mat, np.tile(T_[i] * s, (len(v), 1)), None, tint, glow))
    return join(out)


def bar(a, b, w, h, mat, tint=None, bevel=0.02, glow=0.0):
    """A beam of w by h from a to b, with h as upright as it can be."""
    a, b = np.array(a, F), np.array(b, F)
    L = np.linalg.norm(b - a)
    t = (b - a) / L
    up = np.array([0, 1, 0], F) if abs(t[1]) < 0.95 else np.array([1, 0, 0], F)
    s = unit(np.cross(t, up))
    u = np.cross(s, t)
    m = np.stack([s, u, -t], 1)
    p = box(w, h, L, mat, bevel=bevel, tint=tint, glow=glow, foot=False)
    return p.turn(m).at(*((a + b) / 2))


def prism(outline, d, mat, tint=None, z=0, glow=0.0):
    """Push a flat outline (x, y, anticlockwise from the front) back by d."""
    P = np.array(outline, F)
    n = len(P)
    tris = ears(P)
    front = np.concatenate([P, np.full((n, 1), z - d / 2)], 1)
    back = np.concatenate([P, np.full((n, 1), z + d / 2)], 1)
    V, T = np.concatenate([front, back]), []
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    for a, b, c in tris:
        T += [(a, c, b), (n + a, n + b, n + c)] if area > 0 else [(a, b, c), (n + a, n + c, n + b)]
    for i in range(n):
        j = (i + 1) % n
        T += [(i, j, n + j), (i, n + j, n + i)] if area > 0 else [(i, n + j, j), (i, n + i, n + j)]
    return made(V, T, mat, None, None, tint, glow)


def ears(P):
    """Cut a flat outline into triangles."""
    idx = list(range(len(P)))
    cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
    if area < 0:
        idx.reverse()
    out = []
    guard = 0
    while len(idx) > 3 and guard < 4000:
        for k in range(len(idx)):
            guard += 1
            a, b, c = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            if cr(P[a], P[b], P[c]) <= 1e-9:
                continue
            inside = False
            for q in idx:
                if q in (a, b, c):
                    continue
                if cr(P[a], P[b], P[q]) >= 0 and cr(P[b], P[c], P[q]) >= 0 and cr(P[c], P[a], P[q]) >= 0:
                    inside = True
                    break
            if not inside:
                out.append((a, b, c))
                idx.pop(k)
                break
        else:
            break
    out.append(tuple(idx[:3]))
    if area < 0:
        out = [(a, c, b) for a, b, c in out]
    return out


def sheet(f, nu, nv, mat, tint=None, smooth=True, uv=None, both=False):
    """A curved surface: f(u, v) gives points for u, v in 0..1 grids."""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
    V = np.asarray(f(u.ravel(), v.ravel()), F)
    T = []
    for i in range(nu):
        for j in range(nv):
            a, b, c, d = i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1
            T += [(a, b, c), (a, c, d)]
    T = np.array(T)
    n = None
    if smooth:
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        n = np.zeros_like(V)
        for k in range(3):
            np.add.at(n, T[:, k], fn)
        # Join the seam of closed shapes.
        key = np.round(V, 3)
        _, inv = np.unique(key, axis=0, return_inverse=True)
        s = np.zeros((inv.max() + 1, 3), F)
        np.add.at(s, inv.ravel(), n)
        n = unit(s[inv.ravel()])
    p = made(V, T, mat, n, None if uv is None else uv(u.ravel(), v.ravel()), tint)
    if both:
        q = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
        p = join(p, q)
    return p


def ball(r, mat, x=0, y=0, z=0, n=12, squash=1.0, **k):
    a = np.linspace(-np.pi / 2, np.pi / 2, n + 1)
    return turned([(max(0, np.cos(q)) * r, np.sin(q) * r * squash) for q in a], mat, n * 2, x, y, z, sharp=80, **k)


def ring(R, r, mat, x=0, y=0, z=0, n=32, sides=8, **k):
    """An upright hoop facing -z."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    P = np.stack([np.cos(a) * R, np.sin(a) * R, np.zeros(n)], 1)
    return pipe(P, r, mat, sides, closed=True, **k).at(x, y, z)


# --- Noise, for rock ------------------------------------------------------------------


def _hash(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    n = ((n ^ (n >> 15)) * 2246822519) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) / 2147483648.0 - 1.0).astype(F)


def noise(p, scale=1.0, seed=0):
    q = np.asarray(p, F) * np.asarray(scale, F)
    f = np.floor(q)
    i = f.astype(np.int64)
    t = q - f
    t = t * t * (3 - 2 * t)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
                out = out + w * _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return out


def fbm(p, scale=1.0, octaves=4, seed=0):
    out, a = 0, 1.0
    for o in range(octaves):
        out = out + a * noise(p, np.asarray(scale) * 2.03**o, seed + 17 * o)
        a *= 0.5
    return out


def crease(p, deg=32):
    """Soften normals over gentle folds and keep sharp ones sharp."""
    key = np.round(p.v * 200).astype(np.int64)
    _, vid = np.unique(key, axis=0, return_inverse=True)
    vid = vid.ravel()
    tri = vid[p.t]
    cr = np.cross(p.v[p.t[:, 1]] - p.v[p.t[:, 0]], p.v[p.t[:, 2]] - p.v[p.t[:, 0]])
    fn = unit(cr)
    order = np.argsort(tri.reshape(-1), kind="stable")
    face = order // 3
    start = np.searchsorted(tri.reshape(-1)[order], np.arange(vid.max() + 2))
    co = np.cos(np.radians(deg))
    N = np.zeros((len(p.t), 3, 3), F)
    for c in range(vid.max() + 1):
        k = order[start[c] : start[c + 1]]
        f = face[start[c] : start[c + 1]]
        d = (fn[f] @ fn[f].T) > co
        N[k // 3, k % 3] = d.astype(F) @ cr[f]
    t = p.t.reshape(-1)
    n = unit(N.reshape(-1, 3))
    full = np.concatenate([p.v[t], n * 3, p.uv[t], p.col[t], p.mat[t]], 1)
    _, first, inv = np.unique(np.round(full * 300).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return Part(p.v[t][first], inv.reshape(-1, 3), n[first], p.uv[t][first], p.col[t][first], p.mat[t][first])


def outward(p, around=None):
    """Turn a closed lump's faces to look away from its middle."""
    c = p.v.mean(0) if around is None else around
    if (p.n * (p.v - c)).sum() < 0:
        return Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
    return p


# --- Shade and files --------------------------------------------------------------------


def split_long(p, longest):
    """Cut big faces up so traced shade has somewhere to live."""
    v, t, n, uv, col, mat = p.v, p.t, p.n, p.uv, p.col, p.mat
    for _ in range(9):
        e = np.stack([np.linalg.norm(v[t[:, (k + 1) % 3]] - v[t[:, k]], axis=1) for k in range(3)], 1)
        k = e.argmax(1)
        big = e.max(1) > longest
        if not big.any():
            break
        keep = t[~big]
        tb, kb = t[big], k[big]
        a = tb[np.arange(len(tb)), kb]
        b = tb[np.arange(len(tb)), (kb + 1) % 3]
        c = tb[np.arange(len(tb)), (kb + 2) % 3]
        m = len(v) + np.arange(len(tb))
        half = lambda q: np.concatenate([q, (q[a] + q[b]) / 2])
        v, uv, col, mat = half(v), half(uv), half(col), half(mat)
        n = np.concatenate([n, unit(n[a] + n[b])])
        t = np.concatenate([keep, np.stack([a, m, c], 1), np.stack([m, b, c], 1)])
        # Midpoints shared by two faces become one.
        key = np.round(np.concatenate([v, n * 7, uv, col, mat], 1) * 512).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.ravel()
        v, n, uv, col, mat = v[first], n[first], uv[first], col[first], mat[first]
        t = inv[t]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return Part(v, t, n, uv, col, mat)


def shade(p, reach=5.0, rays=64, floor=True, seed=1):
    """How open each vertex is to the sky and its surroundings, 0 to 1."""
    from embreex import rtcore_scene as rs
    from embreex.mesh_construction import TriangleMesh

    tri = p.v[p.t]
    if floor:
        lo, hi = p.v.min(0) - 12, p.v.max(0) + 12
        y = p.v[:, 1].min() - 0.01
        q = np.array([[lo[0], y, lo[2]], [hi[0], y, lo[2]], [hi[0], y, hi[2]], [lo[0], y, hi[2]]], F)
        tri = np.concatenate([tri, q[[[0, 2, 1], [0, 3, 2]]]])
    scene = rs.EmbreeScene()
    TriangleMesh(scene, tri.astype(F))
    rng = np.random.default_rng(seed)
    r1, r2 = rng.random((2, rays))
    a = 2 * np.pi * r1
    loc = np.stack([np.cos(a) * np.sqrt(r2), np.sin(a) * np.sqrt(r2), np.sqrt(1 - r2)], 1).astype(F)
    up = np.where(np.abs(p.n[:, :1]) > 0.9, [[0, 1, 0]], [[1, 0, 0]])
    s = unit(np.cross(p.n, up))
    b = np.cross(p.n, s)
    out = np.zeros(len(p.v), F)
    o = p.v + p.n * 0.04
    for d in loc:
        w = (s * d[0] + b * d[1] + p.n * d[2]).astype(F)
        far = scene.run(o.astype(F), w, np.full(len(o), reach, F), query="DISTANCE")
        out += np.clip(far / reach, 0, 1) ** 0.6
    return out / rays


class Glb:
    """Just enough of the format for merged, still scenery and simple nodes."""

    def __init__(self):
        self.j = {"asset": {"version": "2.0", "generator": "loopwright"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "accessors": [], "bufferViews": [], "materials": [{"name": "m"}]}
        self.b = bytearray()

    def acc(self, a, kind, target, norm=False):
        a = np.ascontiguousarray(a)
        while len(self.b) % 4:
            self.b.append(0)
        self.j["bufferViews"].append({"buffer": 0, "byteOffset": len(self.b), "byteLength": a.nbytes, "target": target})
        self.b += a.tobytes()
        ct = {"float32": 5126, "uint32": 5125, "uint8": 5121}[a.dtype.name]
        d = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": ct, "count": a.size if kind == "SCALAR" else len(a), "type": kind}
        if norm:
            d["normalized"] = True
        if kind == "VEC3" and target == 34962:
            d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.j["accessors"].append(d)
        return len(self.j["accessors"]) - 1

    def add(self, name, p, ao):
        col = np.concatenate([p.col, ao[:, None]], 1)
        # Second uv: which surface plus half of how metal it is, then how bright it glows.
        two = np.stack([p.mat[:, 0] + p.mat[:, 1] * 0.5, p.mat[:, 2]], 1)
        prim = {
            "attributes": {
                "POSITION": self.acc(p.v.astype(F), "VEC3", 34962),
                "NORMAL": self.acc(p.n.astype(F), "VEC3", 34962),
                "TEXCOORD_0": self.acc(p.uv.astype(F), "VEC2", 34962),
                "TEXCOORD_1": self.acc(two.astype(F), "VEC2", 34962),
                "COLOR_0": self.acc((np.clip(col, 0, 1) * 255 + 0.5).astype(np.uint8), "VEC4", 34962, True),
            },
            "indices": self.acc(p.t.astype(np.uint32).reshape(-1), "SCALAR", 34963),
            "material": 0,
        }
        self.j["meshes"].append({"name": name, "primitives": [prim]})
        self.j["nodes"].append({"name": name, "mesh": len(self.j["meshes"]) - 1})
        self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)

    def save(self, path):
        while len(self.b) % 4:
            self.b.append(0)
        self.j["buffers"] = [{"byteLength": len(self.b)}]
        js = json.dumps(self.j).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(self.b)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            f.write(struct.pack("<II", len(self.b), 0x004E4942) + self.b)


def finish(models, path, longest=3.4, reach=5.0):
    """models: {name: Part or (Part, options)}. Traces shade and writes one file."""
    g = Glb()
    for name, m in models.items():
        m, o = m if isinstance(m, tuple) else (m, {})
        p = split_long(m, o.get("longest", longest))
        ao = shade(p, o.get("reach", reach), floor=o.get("floor", True))
        g.add(name, p, ao)
        lo, hi = p.v.min(0), p.v.max(0)
        print(f"{name:14} {len(p.t):6} tris  {' '.join(f'{x:.1f}' for x in lo)} .. {' '.join(f'{x:.1f}' for x in hi)}", flush=True)
    g.save(path)


__all__ = [k for k in dir() if not k.startswith("__")]

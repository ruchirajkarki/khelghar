"""A small modelling kit for High Pressure's props.

Everything is built from bevelled boxes, turned shapes, tubes, cut-outs and
sheets of cloth, each with a real surface (a layer of the scanned texture
arrays), a paint colour and shade traced from the finished model. Metres, y up,
front towards +z, standing on y = 0.
"""

import json
import struct

import numpy as np

F = np.float32
LAYERS = (
    "brick stone plaster cobble asphalt paving planks parquet painted crate tiles slate "
    "steel rust tin concrete velvet canvas marble forest gravel bark checker leather"
).split()
# Metres one repeat of the texture covers.
TILE = dict(
    brick=1.7, stone=2.6, plaster=2.2, cobble=2.2, asphalt=3, paving=2.4, planks=1.7, parquet=1.5, painted=1.5,
    crate=1.5, tiles=1.0, slate=1.9, steel=2.0, rust=1.8, tin=1.6, concrete=3, velvet=0.6, canvas=0.5, marble=2.4,
    forest=2.6, gravel=1.8, bark=1.4, checker=2.2, leather=0.9,
)
METAL, PAINT, GLOW = 1, 2, 4


def rgb(h):
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def rot(ax, a):
    c, s = np.cos(a), np.sin(a)
    return np.array(dict(x=[[1, 0, 0], [0, c, -s], [0, s, c]], y=[[c, 0, s], [0, 1, 0], [-s, 0, c]], z=[[c, -s, 0], [s, c, 0], [0, 0, 1]])[ax])


class Mesh:
    def __init__(self, v, n, uv, t, look=None):
        self.v, self.n, self.uv = (np.asarray(a, float) for a in (v, n, uv))
        self.t = np.asarray(t, int).reshape(-1, 3)
        k = len(self.v)
        self.col = np.ones((k, 3))
        self.surf = np.zeros((k, 2))
        if look:
            self.paint(look)

    def paint(self, look):
        """look: 'layer #colour flags', e.g. 'steel #aa3322 metal paint'."""
        w = look.split()
        layer = LAYERS.index(w[0])
        self.uv = self.uv / TILE[w[0]]
        code = 0
        for q in w[1:]:
            if q[0] == "#":
                self.col[:] = rgb(q)
            else:
                code |= dict(metal=METAL, paint=PAINT, glow=GLOW)[q]
        self.surf[:] = (layer, code)
        return self

    def at(self, x=0, y=0, z=0):
        self.v = self.v + (x, y, z)
        return self

    def turn(self, ax, a):
        r = rot(ax, a)
        self.v, self.n = self.v @ r.T, self.n @ r.T
        return self

    def size(self, x, y=None, z=None):
        s = np.array([x, x if y is None else y, x if z is None else z], float)
        self.v = self.v * s
        self.n = self.n / s
        self.n /= np.linalg.norm(self.n, axis=1, keepdims=True) + 1e-12
        if np.prod(s) < 0:
            self.t = self.t[:, ::-1]
        return self

    def copy(self):
        m = Mesh(self.v, self.n, self.uv, self.t)
        m.col, m.surf = self.col.copy(), self.surf.copy()
        return m

    def bend(self, f, e=1e-3):
        """Move every point by f(points); normals follow."""
        g = np.stack([(f(self.v + d) - f(self.v - d)) / (2 * e) for d in np.eye(3) * e], 2)
        self.v = f(self.v)
        n = np.einsum("nij,nj->ni", np.linalg.inv(g).transpose(0, 2, 1), self.n)
        self.n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
        return self


def join(*ms):
    ms = [m for q in ms for m in (q if isinstance(q, (list, tuple)) else [q])]
    base, T = 0, []
    for m in ms:
        T.append(m.t + base)
        base += len(m.v)
    o = Mesh(np.concatenate([m.v for m in ms]), np.concatenate([m.n for m in ms]), np.concatenate([m.uv for m in ms]), np.concatenate(T))
    o.col, o.surf = np.concatenate([m.col for m in ms]), np.concatenate([m.surf for m in ms])
    return o


def fix(m):
    """Wind triangles to agree with their normals."""
    a, b, c = (m.v[m.t[:, i]] for i in range(3))
    f = np.cross(b - a, c - a)
    bad = np.einsum("ij,ij->i", f, m.n[m.t].sum(1)) < 0
    m.t[bad] = m.t[bad][:, ::-1]
    ok = np.linalg.norm(f, axis=1) > 1e-10
    m.t = m.t[ok]
    return m


def box(look, w, h, d, x=0, y=0, z=0, bevel=0.015, grain="", foot=True):
    """A bevelled box. y is its foot (or its middle when foot is False)."""
    H = np.array([w, h, d], float) / 2
    b = min(bevel, *(H * 0.45))
    V, N, U, T = [], [], [], []
    idx = {}
    for ax in range(3):
        for s in (-1, 1):
            u, v = (ax + 1) % 3, (ax + 2) % 3
            for su in (-1, 1):
                for sv in (-1, 1):
                    p = np.zeros(3)
                    p[ax] = s * H[ax]
                    p[u] = su * (H[u] - b)
                    p[v] = sv * (H[v] - b)
                    n = np.zeros(3)
                    n[ax] = s
                    sg = [0, 0, 0]
                    sg[ax], sg[u], sg[v] = s, su, sv
                    idx[(ax, *sg)] = len(V)
                    V.append(p)
                    N.append(n)
                    # Across the face: along the ground, then up.
                    q = [(p[2], p[1]), (p[0], p[2]), (p[0], p[1])][ax]
                    U.append(q[::-1] if ax_grain(grain, ax, H) else q)
            c = [idx[(ax, *[(s if k == ax else (a if k == u else e)) for k in range(3)])] for a, e in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            T += [(c[0], c[1], c[2]), (c[0], c[2], c[3])]
    if b > 0:
        for ax in range(3):  # edges along ax
            u, v = (ax + 1) % 3, (ax + 2) % 3
            for su in (-1, 1):
                for sv in (-1, 1):
                    q = []
                    for s in (-1, 1):
                        sg = [0, 0, 0]
                        sg[ax], sg[u], sg[v] = s, su, sv
                        q.append((idx[(u, *sg)], idx[(v, *sg)]))
                    T += [(q[0][0], q[0][1], q[1][1]), (q[0][0], q[1][1], q[1][0])]
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    T.append(tuple(idx[(a, sx, sy, sz)] for a in range(3)))
    m = Mesh(V, N, U, T, look)
    fix(m)
    return m.at(x, y + (H[1] if foot else 0), z)


def ax_grain(grain, ax, H):
    """Turn the texture so its boards run along the longest side ('l') or upright ('v')."""
    if grain == "v":
        return ax != 1
    if grain == "l":
        dims = [(H[2], H[1]), (H[0], H[2]), (H[0], H[1])][ax]
        return dims[1] > dims[0]
    return False


def lathe(look, profile, seg=20, x=0, y=0, z=0, sharp=35, arc=1.0, start=0.0):
    """Turn a profile [(radius, height), ...] round y. Corners sharper than `sharp` degrees stay crisp."""
    P = np.array(profile, float)
    d = np.diff(P, axis=0)
    L = np.linalg.norm(d, axis=1)
    keep = L > 1e-9
    nn = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(L[:, None], 1e-9)
    run = np.concatenate([[0], np.cumsum(L)])
    rows = []  # (radius, height, normal, v)
    for i in range(len(P)):
        a = nn[i - 1] if i > 0 and keep[i - 1] else None
        b = nn[i] if i < len(P) - 1 and keep[i] else None
        if a is None or b is None:
            n = b if a is None else a
            rows.append([(P[i], n, run[i])])
        elif a @ b < np.cos(np.radians(sharp)):
            rows.append([(P[i], a, run[i]), (P[i], b, run[i])])
        else:
            m = a + b
            rows.append([(P[i], m / np.linalg.norm(m), run[i])])
    V, N, U, T = [], [], [], []
    ang = start + np.linspace(0, 2 * np.pi * arc, seg + 1)
    R = max(P[:, 0].max(), 1e-3)
    reps = 2 * np.pi * R * arc
    ring = {}
    for i, r in enumerate(rows):
        for j, (p, n, v) in enumerate(r):
            ring[(i, j)] = len(V)
            for k, a in enumerate(ang):
                V.append((p[0] * np.cos(a), p[1], p[0] * np.sin(a)))
                N.append((n[0] * np.cos(a), n[1], n[0] * np.sin(a)))
                U.append((k / seg * reps, v))
    for i in range(len(rows) - 1):
        a, b = ring[(i, len(rows[i]) - 1)], ring[(i + 1, 0)]
        for k in range(seg):
            T += [(a + k, a + k + 1, b + k + 1), (a + k, b + k + 1, b + k)]
    m = Mesh(V, N, U, T, look)
    return fix(m).at(x, y, z)


def cyl(look, r, h, seg=18, x=0, y=0, z=0, bevel=0.012, r2=None):
    r2 = r if r2 is None else r2
    b = min(bevel, r * 0.3, h * 0.3)
    return lathe(look, [(0, 0), (r - b, 0), (r, b), (r2, h - b), (r2 - b, h), (0, h)], seg, x, y, z)


def rod(look, a, b, r, seg=8, r2=None):
    return tube(look, [a, b], [r, r if r2 is None else r2], seg)


def tube(look, pts, r, seg=8, closed=False, cap=True):
    P = np.array(pts, float)
    k = len(P)
    R = np.broadcast_to(np.asarray(r, float), (k,))
    if closed:
        tan = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    else:
        tan = np.gradient(P, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-12
    side = np.cross(tan[0], [0, 1, 0] if abs(tan[0][1]) < 0.9 else [1, 0, 0])
    V, N, U = [], [], []
    d = np.linalg.norm(np.diff(P, axis=0, append=P[:1]), axis=1)
    run = np.concatenate([[0], np.cumsum(d)])
    ks = list(range(k)) + ([0] if closed else [])
    for j, i in enumerate(ks):
        side = side - tan[i] * (side @ tan[i])
        side /= np.linalg.norm(side) + 1e-12
        up = np.cross(side, tan[i])
        for a in np.linspace(0, 2 * np.pi, seg + 1):
            n = np.cos(a) * side + np.sin(a) * up
            V.append(P[i] + n * R[i])
            N.append(n)
            U.append((a / (2 * np.pi) * 2 * np.pi * max(R.mean(), 0.01), run[j]))
    T = []
    q = seg + 1
    for i in range(len(ks) - 1):
        for a in range(seg):
            T += [(i * q + a, i * q + a + 1, (i + 1) * q + a + 1), (i * q + a, (i + 1) * q + a + 1, (i + 1) * q + a)]
    if cap and not closed:
        for i, s in ((0, -1), (k - 1, 1)):
            c = len(V)
            V.append(P[i])
            N.append(tan[i] * s)
            U.append((0, 0))
            for a in range(seg + 1):
                V.append(V[(i if s < 0 else len(ks) - 1) * q + a])
                N.append(tan[i] * s)
                U.append((np.cos(a) * R[i], np.sin(a) * R[i]))
            T += [(c, c + 1 + a, c + 2 + a) for a in range(seg)]
    return fix(Mesh(V, N, U, T, look))


def cut(look, shape, depth, bevel=0.012, holes=(), z=0):
    """Saw a flat shape [(x, y), ...] out of a board `depth` thick, edges eased."""
    import mapbox_earcut as earcut

    S = np.array(shape, float)
    if area(S) < 0:
        S = S[::-1]
    b = min(bevel, depth * 0.4)

    def inset(P, k):
        a, c = np.roll(P, 1, 0), np.roll(P, -1, 0)
        n = lambda p, q: np.stack([(q - p)[:, 1], -(q - p)[:, 0]], 1) / (np.linalg.norm(q - p, axis=1, keepdims=True) + 1e-9)
        m = n(a, P) + n(P, c)
        m /= np.maximum((m**2).sum(1, keepdims=True) / 2, 0.35)
        return P - m * k

    rings = [S] + [np.array(h, float)[:: -1 if area(np.array(h, float)) > 0 else 1] for h in holes]
    ins = [inset(r, b) for r in rings]
    flat = np.concatenate(ins)
    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    tri = earcut.triangulate_float64(flat, ends).reshape(-1, 3).astype(int)
    V, N, U, T = [], [], [], []
    for s in (-1, 1):
        o = len(V)
        for p in flat:
            V.append((p[0], p[1], s * depth / 2))
            N.append((0, 0, s))
            U.append(p)
        T += (tri + o).tolist()
    for r, q in zip(rings, ins):
        k = len(r)
        run = 0
        for i in range(k):
            j = (i + 1) % k
            e = r[j] - r[i]
            l = np.linalg.norm(e)
            n = np.array([e[1], -e[0], 0]) / (l + 1e-9)
            o = len(V)
            for p, zz, nn in (
                (q[i], -depth / 2, (0, 0, -1)),
                (q[j], -depth / 2, (0, 0, -1)),
                (r[i], -depth / 2 + b, n),
                (r[j], -depth / 2 + b, n),
                (r[i], depth / 2 - b, n),
                (r[j], depth / 2 - b, n),
                (q[i], depth / 2, (0, 0, 1)),
                (q[j], depth / 2, (0, 0, 1)),
            ):
                V.append((p[0], p[1], zz))
                N.append(nn)
                U.append((run + (l if (len(V) - o) % 2 == 0 else 0), zz))
            for a in (0, 2, 4):
                T += [(o + a, o + a + 1, o + a + 3), (o + a, o + a + 3, o + a + 2)]
            run += l
    return fix(Mesh(V, N, U, T, look)).at(0, 0, z)


def area(P):
    x, y = P[:, 0], P[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def sheet(look, f, nu, nv, thick=0.012, uv=None, closed=False):
    """Cloth or plate: f(u, v) -> point for u, v in 0..1 (arrays). Two sided, with an edge."""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
    P = np.stack(f(u, v), -1).astype(float)
    du = np.gradient(P, axis=0)
    dv = np.gradient(P, axis=1)
    if closed:
        du[0] = du[-1] = (P[1] - P[-2]) / 2
    n = np.cross(du, dv)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    lu = np.concatenate([np.zeros((1, nv + 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1), 0)])
    lv = np.concatenate([np.zeros((nu + 1, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=-1), 1)], 1)
    U = np.stack([lu, lv], -1).reshape(-1, 2)
    i = np.arange((nu + 1) * (nv + 1)).reshape(nu + 1, nv + 1)
    q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    a, m = P.reshape(-1, 3), n.reshape(-1, 3)
    k = len(a)
    parts = [Mesh(a + m * thick / 2, m, U, T, look), Mesh(a - m * thick / 2, -m, U, T[:, ::-1], look)]
    rim = list(i[:, 0]) + list(i[-1, 1:]) + list(i[-2::-1, -1]) + list(i[0, -2:0:-1])
    if not closed and thick > 0.004:
        rim = np.array(rim)
        nx = np.roll(rim, -1)
        V, N, UU, TT = [], [], [], []
        mid = a.mean(0)
        for p, r in zip(rim, nx):
            e = a[r] - a[p]
            o = np.cross(e, m[p])
            o /= np.linalg.norm(o) + 1e-12
            if o @ (a[p] - mid) < 0:
                o = -o
            b = len(V)
            V += [a[p] + m[p] * thick / 2, a[r] + m[r] * thick / 2, a[r] - m[r] * thick / 2, a[p] - m[p] * thick / 2]
            N += [o] * 4
            UU += [U[p], U[r], U[r], U[p]]
            TT += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
        parts.append(fix(Mesh(V, N, UU, TT, look)))
    del k
    return join(*parts)


def pillow(look, w, h, d, x=0, y=0, z=0, seg=12, puff=0.5):
    """A stuffed box: a superellipsoid. puff 1 is a ball, near 0 a box."""
    a = np.linspace(-np.pi, np.pi, seg * 2 + 1)
    b = np.linspace(-np.pi / 2, np.pi / 2, seg + 1)
    A, B = np.meshgrid(a, b, indexing="ij")
    p = lambda c: np.sign(c) * np.abs(c) ** puff
    V = np.stack([p(np.cos(B)) * p(np.cos(A)) * w / 2, p(np.sin(B)) * h / 2, p(np.cos(B)) * p(np.sin(A)) * d / 2], -1)
    e = 2 / max(puff, 0.05)
    S = np.array([w, h, d]) / 2
    q = V / S
    N = np.sign(q) * np.abs(q) ** (e - 1) / S
    N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-12
    U = np.stack([A / (2 * np.pi) * (w + d), B / np.pi * h * 1.5], -1)
    i = np.arange(V.shape[0] * V.shape[1]).reshape(V.shape[:2])
    k = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    T = np.concatenate([k[:, [0, 1, 2]], k[:, [0, 2, 3]]])
    return fix(Mesh(V.reshape(-1, 3), N.reshape(-1, 3), U.reshape(-1, 2), T, look)).at(x, y + h / 2, z)


def ball(look, r, x=0, y=0, z=0, seg=12, squash=1.0):
    """y is its foot."""
    return pillow(look, r * 2, r * 2 * squash, r * 2, x, y, z, seg, 1.0)


def ring(look, R, r, x=0, y=0, z=0, seg=24, sides=8, ax="y"):
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    p = np.stack([np.cos(a) * R, np.zeros_like(a), np.sin(a) * R], 1)
    m = tube(look, p, r, sides, closed=True)
    if ax == "z":
        m.turn("x", np.pi / 2)
    if ax == "x":
        m.turn("z", np.pi / 2)
    return m.at(x, y, z)


def around(n, r, f, y=0, start=0.0):
    out = []
    for i in range(n):
        a = start + i / n * 2 * np.pi
        out.append(f().turn("y", -a).at(np.cos(a) * r, y, np.sin(a) * r))
    return out


def noise(p, scale=1.0, seed=0):
    q = np.asarray(p) * scale
    f = np.floor(q)
    i = f.astype(np.int64)
    t = q - f
    t = t * t * (3 - 2 * t)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[:, 0] + dx) * 374761393 + (i[:, 1] + dy) * 668265263 + (i[:, 2] + dz) * 1440662683 + seed * 1274126177) & 0xFFFFFFFF
                h = ((h ^ (h >> 13)) * 1103515245) & 0xFFFFFFFF
                h = (h ^ (h >> 16)) / 2147483648.0 - 1
                w = (t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2])
                out = out + w * h
    return out


def rough(m, amount, scale=3.0, seed=0):
    """Knock it about a bit, so nothing is ruler straight."""
    return m.bend(lambda p: p + amount * np.stack([noise(p, scale, seed + k) for k in range(3)], 1))


def weld(m, eps=1e-5):
    k = np.concatenate([np.round(m.v / 1e-4), np.round(m.n / 0.02), np.round(m.uv / 1e-3), np.round(m.col / 0.01), m.surf], 1)
    _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    o = Mesh(m.v[first], m.n[first], m.uv[first], inv.reshape(-1)[m.t])
    o.col, o.surf = m.col[first], m.surf[first]
    a, b, c = (o.v[o.t[:, i]] for i in range(3))
    o.t = o.t[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-9]
    return o


def shade(m, rays=48, reach=0.9, floor=True, seed=1):
    """How much of the sky each corner sees, traced against the model itself."""
    import trimesh

    v, t = m.v, m.t
    if floor:
        s = 6
        v = np.concatenate([v, [[-s, -0.002, -s], [s, -0.002, -s], [s, -0.002, s], [-s, -0.002, s]]])
        k = len(m.v)
        t = np.concatenate([t, [[k, k + 2, k + 1], [k, k + 3, k + 2]]])
    scene = trimesh.Trimesh(v, t, process=False)
    from trimesh.ray.ray_pyembree import RayMeshIntersector

    hit = RayMeshIntersector(scene)
    rng = np.random.default_rng(seed)
    n = len(m.v)
    out = np.zeros(n)
    for _ in range(rays):
        d = rng.normal(size=(n, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        d = d + m.n * 1.02
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        loc = hit.intersects_location(m.v + m.n * 0.006, d, multiple_hits=False)
        far = np.full(n, 9.0)
        far[loc[1]] = np.linalg.norm(loc[0] - m.v[loc[1]], axis=1)
        out += np.clip(far / reach, 0, 1) ** 0.6
    return out / rays


def write(path, models, skins=None):
    """One .glb: a node per model with position, normal, uv, layer and code, colour and shade."""
    skins = skins or {}
    blob, views, acc, meshes, nodes = bytearray(), [], [], [], []

    def put(a, kind, comp, target=None, lim=False):
        while len(blob) % 4:
            blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, **({"target": target} if target else {})))
        blob.extend(a.tobytes())
        e = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=kind)
        if lim:
            e["min"], e["max"] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(e)
        return len(acc) - 1

    out_skins = []
    for name, (m, ao) in models.items():
        # Half the square root: keeps dark paints smooth in 8 bits and leaves room for up to 4.
        col = np.concatenate([np.sqrt(np.clip(m.col, 0, 4)) / 2, ao[:, None]], 1).astype(F)
        at = dict(
            POSITION=put(m.v.astype(F), "VEC3", 5126, 34962, True),
            NORMAL=put(m.n.astype(F), "VEC3", 5126, 34962),
            TEXCOORD_0=put(m.uv.astype(F), "VEC2", 5126, 34962),
            TEXCOORD_1=put(m.surf.astype(F), "VEC2", 5126, 34962),
            COLOR_0=put(col, "VEC4", 5126, 34962),
        )
        node = dict(name=name, mesh=len(meshes))
        if name in skins:
            bones, joints, weights = skins[name]
            at["JOINTS_0"] = put(joints.astype(np.uint8), "VEC4", 5121, 34962)
            at["WEIGHTS_0"] = put(weights.astype(F), "VEC4", 5126, 34962)
        meshes.append(dict(primitives=[dict(attributes=at, indices=put(m.t.reshape(-1).astype(np.uint32), "SCALAR", 5125, 34963))]))
        nodes.append(node)
    for name, (bones, _, _) in skins.items():
        base = len(nodes)
        kids = {i: [] for i in range(len(bones))}
        roots = []
        for i, (bn, par, head) in enumerate(bones):
            (kids[par] if par >= 0 else roots).append(base + i)
        ibm = []
        for i, (bn, par, head) in enumerate(bones):
            head = np.array(head, float)
            loc = head - (np.array(bones[par][2]) if par >= 0 else 0)
            q = dict(name=bn, translation=loc.tolist())
            if kids[i]:
                q["children"] = kids[i]
            nodes.append(q)
            x = np.eye(4)
            x[:3, 3] = -head
            ibm.append(x.T)
        out_skins.append(dict(joints=list(range(base, base + len(bones))), inverseBindMatrices=put(np.array(ibm, F).reshape(-1, 16), "MAT4", 5126)))
        i = list(models).index(name)
        nodes[i]["skin"] = len(out_skins) - 1
        nodes[i].setdefault("_roots", roots)
    top = list(range(len(models)))
    for i in range(len(models)):
        top += nodes[i].pop("_roots", [])
    g = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=top)], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    if out_skins:
        g["skins"] = out_skins
    while len(blob) % 4:
        blob.append(0)
    g["buffers"][0]["byteLength"] = len(blob)
    j = json.dumps(g).encode()
    j += b" " * (-len(j) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(blob)))
        f.write(struct.pack("<I4s", len(j), b"JSON") + j)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0") + blob)

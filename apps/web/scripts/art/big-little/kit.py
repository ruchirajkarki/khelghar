"""Masonry, joinery and pottery: the parts Tidewick is built from.

Every vertex carries which scanned surface it is made of (a layer of one big
texture), where on it, a tint, and later how shaded it is. So the whole town
can be drawn with a single material.

Metres; x east, y up, z south.
"""

import numpy as np

F = np.float32
# Layer: (number, metres one tile covers)
LAYERS = dict(
    setts=(0, 2.0), slab=(1, 1.7), brick=(2, 2.4), plaster=(3, 2.2), rubble=(4, 2.0), board=(5, 1.8), plank=(6, 2.0),
    wood=(7, 1.2), slate=(8, 3.0), clay=(9, 2.5), grass=(10, 2.0), sand=(11, 3.0), rock=(12, 2.7), iron=(13, 1.6),
    linen=(14, 0.27), crust=(15, 0.35), smooth=(16, 0.5), gravel=(17, 1.6), knit=(18, 0.27), sign=(19, 1.0),
    leaf=(20, 1.4), rope=(21, 0.54), moss=(22, 1.2), floor=(23, 1.5), rough=(24, 0.5), glass=(25, 1.0), stone=(26, 1.6), metal=(27, 0.6), skin=(28, 0.16), leather=(29, 0.4), tin=(30, 0.5), rubber=(31, 0.6),
)
NAMES = list(LAYERS)


def rgb(h):
    """A colour as people write it, in linear light, halved: 0.5 leaves the surface as scanned."""
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


PLAIN = np.array([0.5, 0.5, 0.5], F)


class M:
    """A heap of triangles."""

    def __init__(self, v=None, t=None, n=None, uv=None, col=None, lay=None, lb=None, mx=None):
        self.v = np.zeros((0, 3), F) if v is None else np.asarray(v, F)
        self.t = np.zeros((0, 3), np.int64) if t is None else np.asarray(t, np.int64)
        k = len(self.v)
        self.n = np.zeros((k, 3), F) if n is None else np.asarray(n, F)
        self.uv = np.zeros((k, 2), F) if uv is None else np.asarray(uv, F)
        self.col = np.tile(PLAIN, (k, 1)) if col is None else np.asarray(col, F)
        self.lay = np.zeros(k, np.uint8) if lay is None else np.asarray(lay, np.uint8)
        # A second surface creeping over the first: moss, sand, soot. mx is how much.
        self.lb = np.zeros(k, np.uint8) if lb is None else np.asarray(lb, np.uint8)
        self.mx = np.zeros(k, F) if mx is None else np.asarray(mx, F)

    def __add__(self, o):
        return join([self, o])

    def copy(self):
        return M(self.v.copy(), self.t.copy(), self.n.copy(), self.uv.copy(), self.col.copy(), self.lay.copy(), self.lb.copy(), self.mx.copy())

    def move(self, x=0, y=0, z=0):
        m = self.copy()
        m.v += np.array([x, y, z], F)
        return m

    def scale(self, s):
        """Texture stays the size it was on the model."""
        m = self.copy()
        s = np.broadcast_to(np.asarray(s, F), 3)
        m.v *= s
        m.n /= s
        m.n /= np.maximum(np.linalg.norm(m.n, axis=1, keepdims=True), 1e-9)
        if np.prod(s) < 0:
            m.t = m.t[:, ::-1]
        return m

    def turn(self, a, axis="y"):
        c, s = np.cos(a), np.sin(a)
        R = {"y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "x": [[1, 0, 0], [0, c, -s], [0, s, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis]
        m = self.copy()
        m.v = m.v @ np.array(R, F).T
        m.n = m.n @ np.array(R, F).T
        return m

    def tint(self, c, vary=0.0, seed=0):
        m = self.copy()
        m.col[:] = rgb(c) if isinstance(c, str) else c
        if vary:
            m.col *= 1 + np.random.default_rng(seed).uniform(-vary, vary)
        return m

    def rough(self, amp, size, seed=0):
        """Weathered: pushed about by smooth noise. Same place, same push, so seams hold."""
        from field import fbm

        m = self.copy()
        q = m.v / size
        m.v += np.stack([fbm(q, seed=seed + k, octaves=3) for k in range(3)], 1) * amp
        return m

    def smooth_normals(self, crease=0.5):
        m = self.copy()
        m.n = normals(m.v, m.t, crease)
        return m


def join(ms):
    ms = [m for m in ms if len(m.v)]
    if not ms:
        return M()
    b, T = 0, []
    for m in ms:
        T.append(m.t + b)
        b += len(m.v)
    c = lambda k: np.concatenate([getattr(m, k) for m in ms])
    return M(c("v"), np.concatenate(T), c("n"), c("uv"), c("col"), c("lay"), c("lb"), c("mx"))


def face_normals(v, t):
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    return n


def normals(v, t, crease=None):
    """Smooth normals, joined across vertices that share a place."""
    fn = face_normals(v, t)
    _, idx = np.unique(np.round(v, 5), axis=0, return_inverse=True)
    idx = idx.reshape(-1)
    acc = np.zeros((idx.max() + 1, 3), np.float64)
    for k in range(3):
        np.add.at(acc, idx[t[:, k]], fn)
    n = acc[idx]
    return (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)).astype(F)


def paint(m, layer, tint=None, tile=None, spin=0.0):
    """Lay a surface on by which way each vertex faces."""
    num, size = LAYERS[layer]
    size = tile or size
    a = np.abs(m.n)
    ax = np.argmax(a + np.array([0, 1e-4, 0]), axis=1)
    v = m.v
    u = np.where(ax == 0, -np.sign(m.n[:, 0]) * v[:, 2], np.where(ax == 2, np.sign(m.n[:, 2]) * v[:, 0], v[:, 0]))
    w = np.where(ax == 1, -v[:, 2], v[:, 1])
    if spin:
        c, s = np.cos(spin), np.sin(spin)
        u, w = u * c - w * s, u * s + w * c
    m.uv = np.stack([u, w], 1).astype(F) / size
    m.lay[:] = num
    if tint is not None:
        m.col[:] = rgb(tint) if isinstance(tint, str) else tint
    return m


def box(x0, x1, y0, y1, z0, z1, layer, tint=None, bevel=0.012, tile=None, spin=0.0):
    """A box with worn edges."""
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)
    z0, z1 = min(z0, z1), max(z0, z1)
    c = np.array([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])
    h = np.array([x1 - x0, y1 - y0, z1 - z0]) / 2
    b = min(bevel, h.min() * 0.45)
    V, N, T = [], [], []
    index = {}
    for ax in range(3):
        for s in (-1, 1):
            q = []
            for a, d in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = np.zeros(3)
                p[ax] = s * h[ax]
                i, j = [k for k in range(3) if k != ax]
                p[i], p[j] = a * (h[i] - b), d * (h[j] - b)
                sg = [0, 0, 0]
                sg[ax], sg[i], sg[j] = s, a, d
                index[(ax, *sg)] = len(V)
                q.append(len(V))
                V.append(p + c)
                n = np.zeros(3)
                n[ax] = s
                N.append(n)
            T += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    if b > 0:
        for ax in range(3):
            i, j = [k for k in range(3) if k != ax]
            for a in (-1, 1):
                for d in (-1, 1):
                    def at(face, e):
                        sg = [0, 0, 0]
                        sg[ax], sg[i], sg[j] = e, a, d
                        return index[(face, *sg)]

                    A, B, C, D = at(i, -1), at(i, 1), at(j, 1), at(j, -1)
                    T += [(A, B, C), (A, C, D)]
        for a in (-1, 1):
            for d in (-1, 1):
                for e in (-1, 1):
                    T.append(tuple(index[(ax, a, d, e)] for ax in range(3)))
    m = M(V, T, N)
    fix(m)
    return paint(m, layer, tint, tile, spin)


def fix(m):
    """Wind every triangle to face the way its normals do."""
    fn = face_normals(m.v, m.t)
    s = np.einsum("ij,ij->i", fn, m.n[m.t].mean(1))
    m.t[s < 0] = m.t[s < 0][:, ::-1]
    return m


def lathe(profile, layer, tint=None, seg=16, tile=None, flute=0.0, flutes=0, wrap=None):
    """Turned on a wheel: profile is (radius, height) from the bottom up."""
    P = np.asarray(profile, float)
    a = np.linspace(0, 2 * np.pi, seg + 1)
    d = np.gradient(P, axis=0)
    # Sharp corners are given as doubled points.
    n2 = np.stack([d[:, 1], -d[:, 0]], 1)
    for i in range(len(P) - 1):
        if np.allclose(P[i], P[i + 1]):
            if i > 0:
                e = P[i] - P[i - 1]
                n2[i] = (e[1], -e[0])
            if i + 2 < len(P):
                e = P[i + 2] - P[i + 1]
                n2[i + 1] = (e[1], -e[0])
    n2 /= np.maximum(np.linalg.norm(n2, axis=1, keepdims=True), 1e-9)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    r = P[:, :1] * (1 + flute * np.cos(flutes * a)[None])
    V = np.stack([r * np.cos(a), np.repeat(P[:, 1:], seg + 1, 1), r * np.sin(a)], -1).reshape(-1, 3)
    N = np.stack([n2[:, :1] * np.cos(a), np.repeat(n2[:, 1:], seg + 1, 1), n2[:, :1] * np.sin(a)], -1).reshape(-1, 3)
    k = seg + 1
    T = []
    for i in range(len(P) - 1):
        if np.allclose(P[i], P[i + 1]):
            continue
        for j in range(seg):
            A, B, C, D = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            if P[i, 0] > 1e-6:
                T.append((A, B, C))
            if P[i + 1, 0] > 1e-6:
                T.append((A, C, D))
    m = fix(M(V, T, N))
    num, size = LAYERS[layer]
    size = tile or size
    round_ = max(1, wrap or round(2 * np.pi * P[:, 0].max() / size))
    if 2 * np.pi * P[:, 0].max() < size * 0.8 and wrap is None:
        round_ = 2 * np.pi * P[:, 0].max() / size
    m.uv = np.stack([np.tile(a / (2 * np.pi) * round_, len(P)), np.repeat(L / size, k)], 1).astype(F)
    m.lay[:] = num
    if tint is not None:
        m.col[:] = rgb(tint) if isinstance(tint, str) else tint
    return m


def tube(points, radii, layer, tint=None, sides=8, tile=None, flat=1.0, cap=True, closed=False):
    P = np.asarray(points, float)
    R = np.asarray(radii if np.ndim(radii) else [radii] * len(P), float)
    T_ = np.gradient(P, axis=0)
    T_ /= np.maximum(np.linalg.norm(T_, axis=1, keepdims=True), 1e-9)
    side = np.cross(T_[0], [0, 1, 0] if abs(T_[0][1]) < 0.9 else [1, 0, 0])
    V, N, U = [], [], []
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    size = tile or LAYERS[layer][1]
    a = np.linspace(0, 2 * np.pi, sides + 1)
    for i in range(len(P)):
        side = side - T_[i] * (side @ T_[i])
        side /= max(np.linalg.norm(side), 1e-9)
        up = np.cross(side, T_[i])
        ring = np.cos(a)[:, None] * side + np.sin(a)[:, None] * up * flat
        nn = np.cos(a)[:, None] * side * flat + np.sin(a)[:, None] * up
        V.append(P[i] + R[i] * ring)
        N.append(nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9))
        U.append(np.stack([a / (2 * np.pi) * 2 * np.pi * max(R.mean(), 1e-4) / size, np.full(sides + 1, L[i] / size)], 1))
    k = sides + 1
    T = []
    for i in range(len(P) - 1):
        for j in range(sides):
            A, B, C, D = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            T += [(A, B, C), (A, C, D)]
    if cap:
        for e, s in ((0, -1), (len(P) - 1, 1)):
            b = len(np.concatenate(V))
            V.append(np.concatenate([V[e], [P[e]]]))
            N.append(np.tile(T_[e] * s, (k + 1, 1)))
            U.append(np.concatenate([(V[e] - P[e])[:, :2] / size, [[0, 0]]]))
            T += [(b + j, b + j + 1, b + k) for j in range(sides)]
    m = fix(M(np.concatenate(V), T, np.concatenate(N), np.concatenate(U)))
    m.lay[:] = LAYERS[layer][0]
    if tint is not None:
        m.col[:] = rgb(tint) if isinstance(tint, str) else tint
    return m


def slab(poly, y0, y1, layer, tint=None, bevel=0.01, tile=None, spin=0.0):
    """An outline in x, z (either way round, convex or nearly) given thickness."""
    P = np.asarray(poly, float)
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    if area < 0:
        P = P[::-1]
    c = P.mean(0)
    n = len(P)
    e = np.roll(P, -1, 0) - P
    en = np.stack([e[:, 1], -e[:, 0]], 1)
    en /= np.maximum(np.linalg.norm(en, axis=1, keepdims=True), 1e-9)
    vn = en + np.roll(en, 1, 0)
    vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)
    b = min(bevel, (y1 - y0) * 0.45)
    inner = P - vn * b
    V, N, T = [], [], []

    def cap(y, s):
        k = len(V)
        for p in inner:
            V.append((p[0], y, p[1]))
            N.append((0, s, 0))
        V.append((c[0], y, c[1]))
        N.append((0, s, 0))
        T.extend((k + i, k + (i + 1) % n, k + n) for i in range(n))
        return k

    top, bot = cap(y1, 1), cap(y0, -1)
    for i in range(n):
        j = (i + 1) % n
        k = len(V)
        for q, y in ((P[i], y0 + b), (P[j], y0 + b), (P[j], y1 - b), (P[i], y1 - b)):
            V.append((q[0], y, q[1]))
            # Round corners keep one normal; sharp ones get their own.
            soft = en[i] @ en[(i - 1) % n] > 0.75 and en[i] @ en[j] > 0.75
            w = (vn[i] if q is P[i] else vn[j]) if soft else en[i]
            N.append((w[0], 0, w[1]))
        T += [(k, k + 1, k + 2), (k, k + 2, k + 3), (k + 3, k + 2, top + j), (k + 3, top + j, top + i), (k, k + 1, bot + j), (k, bot + j, bot + i)]
    return paint(fix(M(V, T, N)), layer, tint, tile, spin)


def sheet(f, nu, nv, layer, tint=None, tile=None, two=False, uvmap=None):
    """A surface: f(u, v) -> points, u and v in 0..1."""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing="ij")
    P = np.asarray(f(u.ravel(), v.ravel()), F)
    if P.shape[0] == 3 and P.shape[1] != 3:
        P = P.T
    k = nv + 1
    T = []
    for i in range(nu):
        for j in range(nv):
            a = i * k + j
            T += [(a, a + k, a + k + 1), (a, a + k + 1, a + 1)]
    T = np.array(T)
    m = M(P, T, normals(P, T))
    size = tile or LAYERS[layer][1]
    if uvmap is not None:
        m.uv = np.asarray(uvmap(u.ravel(), v.ravel()), F).T
    else:
        g = P.reshape(nu + 1, nv + 1, 3)
        lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g[:, nv // 2], axis=0), axis=1))])
        lv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(g[nu // 2], axis=0), axis=1))])
        m.uv = np.stack([np.repeat(lu, k), np.tile(lv, nu + 1)], 1).astype(F) / size
    m.lay[:] = LAYERS[layer][0]
    if tint is not None:
        m.col[:] = rgb(tint) if isinstance(tint, str) else tint
    if two:
        o = m.copy()
        o.t = o.t[:, ::-1]
        o.n = -o.n
        o.v = o.v + o.n * 0.0006
        m = m + o
    return m


def ball(r=1.0, fine=2):
    """An icosphere."""
    g = (1 + 5**0.5) / 2
    v = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)], float)
    t = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    for _ in range(fine):
        e = {}
        V = list(v)

        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in e:
                p = V[a] + V[b]
                e[k] = len(V)
                V.append(p / np.linalg.norm(p))
            return e[k]

        T = []
        for a, b, c in t:
            x, y, z = mid(a, b), mid(b, c), mid(c, a)
            T += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        v, t = np.array(V), np.array(T)
    return M(v * r, t, v)


def lump(shape, layer, tint=None, fine=3, tile=None):
    """A ball pushed into shape: shape(unit directions) -> points."""
    m = ball(1, fine)
    m.v = np.asarray(shape(m.v.astype(float)), F)
    m.n = normals(m.v, m.t)
    paint(m, layer, tint, tile)
    return split_uv(m, layer, tint, tile)


def split_uv(m, layer, tint=None, tile=None):
    """Give each triangle the one projection that suits it, so nothing smears."""
    fn = face_normals(m.v, m.t)
    ax = np.argmax(np.abs(fn), 1)
    out = []
    for k in range(3):
        for s in (-1, 1):
            q = (ax == k) & (np.sign(fn[:, k]) == s)
            if not q.any():
                continue
            t = m.t[q]
            use, inv = np.unique(t, return_inverse=True)
            p = M(m.v[use], inv.reshape(-1, 3), m.n[use], None, m.col[use], m.lay[use], m.lb[use], m.mx[use])
            keep = p.n.copy()
            p.n = np.zeros_like(keep)
            p.n[:, k] = s
            paint(p, layer, tint, tile)
            p.n = keep
            out.append(p)
    return join(out)


def over(m, layer, amount):
    """Let a second surface creep in; amount per vertex, 0 to 1."""
    m.lb[:] = LAYERS[layer][0]
    m.mx = np.clip(np.broadcast_to(np.asarray(amount, F), len(m.v)), 0, 1).astype(F).copy()
    return m


def dice(m, size):
    """Cut long triangles until none has an edge longer than `size`, so shade has somewhere to live."""
    for _ in range(12):
        e = np.stack([np.linalg.norm(m.v[m.t[:, k]] - m.v[m.t[:, (k + 1) % 3]], axis=1) for k in range(3)], 1)
        big = e.max(1) > size
        if not big.any():
            break
        t, k = m.t[big], e[big].argmax(1)
        i = np.arange(len(t))
        a, b, c = t[i, k], t[i, (k + 1) % 3], t[i, (k + 2) % 3]
        key = np.stack([np.minimum(a, b), np.maximum(a, b)], 1)
        u, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        mid = lambda q: (q[u[:, 0]].astype(F) + q[u[:, 1]].astype(F)) / 2
        n = mid(m.n)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        d = inv + len(m.v)
        # Neighbours that share the long edge split too, or a crack would show.
        m = M(np.concatenate([m.v, mid(m.v)]), np.concatenate([m.t[~big], np.stack([a, d, c], 1), np.stack([d, b, c], 1)]), np.concatenate([m.n, n]),
              np.concatenate([m.uv, mid(m.uv)]), np.concatenate([m.col, mid(m.col)]), np.concatenate([m.lay, m.lay[u[:, 0]]]), np.concatenate([m.lb, m.lb[u[:, 0]]]), np.concatenate([m.mx, mid(m.mx)]))
    return m

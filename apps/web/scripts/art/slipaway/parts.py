"""Made things: every prop, fixture and loose item, built from bevelled blocks,
tubes, lathes and corals. A part is (mesh, material layer, tint)."""

from kit import *

LAYERS = dict(plaster=0, darkTile=1, whiteTile=2, steel=3, paint=4, wood=5, concrete=6, rock=7, sand=8, fabric=9, plastic=10, duct=11, ice=12, tar=13, card=14, coral=15)
GLOW, SIGN, GLASS = 20, 21, 22


def bev(size, at=(0, 0, 0), r=0.01, turn=0.0, faces=None):
    """A block standing on `at`, with softened edges."""
    h = np.asarray(size, float) / 2
    r = min(r, h.min() * 0.9)
    V, N, T = [], [], []
    for ax in range(3):
        for s in (-1, 1):
            if faces is not None and not faces[ax * 2 + (s > 0)]:
                continue
            u, w = (ax + 1) % 3, (ax + 2) % 3
            rows = [-1, 1] if r < 0.004 else [-1, None, None, 1]
            cu = [-h[u], h[u]] if r < 0.004 else [-h[u] + r * 0.29, -h[u] + r, h[u] - r, h[u] - r * 0.29]
            cw = [-h[w], h[w]] if r < 0.004 else [-h[w] + r * 0.29, -h[w] + r, h[w] - r, h[w] - r * 0.29]
            k = len(cu)
            b = len(V)
            for i, a in enumerate(cu):
                for j, c in enumerate(cw):
                    p, n = np.zeros(3), np.zeros(3)
                    edge_u, edge_w = k == 4 and i in (0, 3), k == 4 and j in (0, 3)
                    p[u], p[w] = a, c
                    p[ax] = s * (h[ax] - (r * 0.29 if edge_u or edge_w else 0))
                    n[ax] = s
                    if edge_u:
                        n[u] = -1 if i == 0 else 1
                    if edge_w:
                        n[w] = -1 if j == 0 else 1
                    V.append(p)
                    N.append(n / np.linalg.norm(n))
            for i in range(k - 1):
                for j in range(k - 1):
                    a, c, d, e = b + i * k + j, b + i * k + j + 1, b + (i + 1) * k + j + 1, b + (i + 1) * k + j
                    T += [(a, e, d), (a, d, c)] if s > 0 else [(a, c, d), (a, d, e)]
            del rows
    m = Mesh(np.array(V), T, None, np.array(N))
    return m.moved(rot("y", turn), np.asarray(at, float) + (0, h[1], 0))


def rod(a, b, r, sides=8, ends=True, r2=None):
    a, b = np.asarray(a, F), np.asarray(b, F)
    m = tube([a, a + (b - a) * 0.5, b], [r, (r + (r2 or r)) / 2, r2 or r], sides)
    if not ends:
        return m
    d = (b - a) / np.linalg.norm(b - a)
    out = [m]
    for c, s, q in ((a, -1, r), (b, 1, r2 or r)):
        side = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0])
        side /= np.linalg.norm(side)
        up = np.cross(side, d)
        t = np.linspace(0, 2 * np.pi, sides + 1)[:-1]
        v = np.vstack([c, c + q * (np.cos(t)[:, None] * side + np.sin(t)[:, None] * up)])
        T = [(0, 1 + k, 1 + (k + 1) % sides) for k in range(sides)]
        cap = Mesh(v, T, None, np.tile(d * s, (len(v), 1)))
        f = np.cross(v[1] - v[0], v[2] - v[0])
        if f @ d * s < 0:
            cap.t = cap.t[:, ::-1]
        out.append(cap)
    return join(*out)


def bent(points, r, sides=8):
    return tube(points, r, sides)


def ring(c, R, r, axis="y", n=18, sides=6):
    t = np.linspace(0, 2 * np.pi, n + 1)
    p = np.stack([np.cos(t) * R, 0 * t, np.sin(t) * R], 1)
    m = tube(p, r, sides)
    m = m.moved({"y": np.eye(3), "x": rot("z", np.pi / 2), "z": rot("x", np.pi / 2)}[axis])
    return m.moved(None, c)


def turned(profile, at=(0, 0, 0), sides=16):
    return lathe(profile, sides).moved(None, at)


def disc(r, at, sides=16, up=1):
    m = lathe([(1e-4, 0), (r, 0)], sides)
    m.n = np.tile([0, up, 0], (len(m.v), 1)).astype(F)
    f = np.cross(m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]])[:, 1].sum()
    if f * up < 0:
        m.t = m.t[:, ::-1]
    return m.moved(None, at)


def lump(at, r, seed=0, amp=0.12, freq=2.2, tris=500, layer_scale=None):
    """A rock: an egg pushed about by noise."""
    r = np.asarray(r, F)
    a = np.linspace(0, np.pi, max(7, int((tris / 4) ** 0.5) + 1))
    b = np.linspace(0, 2 * np.pi, len(a) * 2)
    V = np.stack([np.sin(a)[:, None] * np.cos(b), np.repeat(np.cos(a)[:, None], len(b), 1), np.sin(a)[:, None] * np.sin(b)], -1)
    P_ = V.reshape(-1, 3).astype(F)
    f = 1 + amp * fbm(P_, freq, 3, seed) + amp * 0.5 * ridged(P_, freq * 1.9, 2, seed + 5) - amp * 0.4
    P2 = (P_ * f[:, None] * r).reshape(V.shape)
    m = grid(P2, V, np.zeros((*V.shape[:2], 2)))
    n = normals(m.v, m.t)
    # Mend the seam and the poles.
    k = V.shape[1]
    nn = n.reshape(V.shape)
    s = nn[:, 0] + nn[:, -1]
    nn[:, 0] = nn[:, -1] = s / np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    nn[0], nn[-1] = (0, 1, 0), (0, -1, 0)
    m.n = nn.reshape(-1, 3).astype(F)
    del k
    return m.moved(None, at)


# --- Corals -----------------------------------------------------------------------


def staghorn(at, size, seed, tint, depth=3):
    rng = np.random.default_rng(seed)
    out = []

    def grow(p, d, l, r, k):
        q = p + d * l
        out.append(tube([p, p + d * l * 0.5 + rng.normal(0, 0.06, 3) * l, q], [r, r * 0.88, r * 0.7], 5))
        if k == 0:
            out.append(turned([(r * 0.7, 0), (r * 0.5, r * 0.8), (1e-3, r)], q, 5))
            return
        for _ in range(2 if k < depth else 3):
            e = d + rng.normal(0, 0.55, 3)
            e[1] = abs(e[1]) * 0.8 + 0.25
            grow(q, e / np.linalg.norm(e), l * 0.78, r * 0.72, k - 1)

    for _ in range(3):
        d = np.array([rng.normal(0, 0.5), 1, rng.normal(0, 0.5)])
        grow(np.asarray(at, float), d / np.linalg.norm(d), size * 0.36, size * 0.075, depth)
    return [(join(*out), "coral", tint)]


def brain(at, r, seed, tint):
    return [(lump(at, (r, r * 0.75, r), seed, 0.05, 3, 420), "coral", tint)]


def sponges(at, size, seed, tint):
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(5):
        a, d = rng.uniform(0, 6.28), rng.uniform(0, 0.4) * size
        h, r = size * rng.uniform(0.4, 1), size * rng.uniform(0.08, 0.13)
        out.append(turned([(r * 0.7, 0), (r, h * 0.5), (r * 1.1, h), (r * 0.85, h * 1.02), (r * 0.6, h * 0.8)], np.asarray(at) + (np.cos(a) * d, 0, np.sin(a) * d), 8).moved(rot("z", rng.normal(0, 0.03))))
    return [(join(*out), "coral", tint)]


def plates(at, size, seed, tint):
    rng = np.random.default_rng(seed)
    out = []
    for k in range(3):
        r = size * rng.uniform(0.45, 0.75)
        m = turned([(0.02, -size * 0.12), (r * 0.5, -size * 0.03), (r, size * 0.05), (r * 0.98, size * 0.075), (r * 0.4, size * 0.02), (1e-3, 0)], (0, 0, 0), 14)
        v = m.v
        m.v = v * np.stack([1 + 0.14 * noise(v, 5 / size, seed + k)] * 3, 1)
        out.append(m.moved(rot("x", rng.normal(0, 0.2)), np.asarray(at) + (rng.normal(0, 0.25) * size, size * (0.18 + 0.26 * k), rng.normal(0, 0.25) * size)))
    return [(join(*out), "coral", tint)]


def fan(at, size, seed, tint):
    rng = np.random.default_rng(seed)
    out = []

    def grow(p, a, l, r, k):
        q = p + np.array([np.sin(a) * l, np.cos(a) * l, rng.normal(0, 0.03) * size])
        out.append(tube([p, (p + q) / 2, q], [r, r * 0.85, r * 0.7], 4))
        if k:
            for d in (-0.42, 0.36) if k > 1 else (-0.3, 0.05, 0.35):
                grow(q, a + d + rng.normal(0, 0.1), l * 0.76, r * 0.72, k - 1)

    grow(np.zeros(3), 0, size * 0.28, size * 0.035, 4)
    return [(join(*out).moved(rot("y", rng.uniform(0, 3)), at), "coral", tint)]


CORALS = [staghorn, brain, sponges, plates, fan]
CORAL_TINTS = [0xF2906A, 0xE8C46A, 0xC98AD0, 0x7FC8A0, 0xE87A8C, 0xE8E0C8, 0x8FB4E8]


def garden(seed, spots, size):
    rng = np.random.default_rng(seed)
    out = []
    for i, p in enumerate(spots):
        f = CORALS[int(rng.integers(len(CORALS)))]
        t = CORAL_TINTS[int(rng.integers(len(CORAL_TINTS)))]
        s = size * rng.uniform(0.6, 1.2)
        out += f(p, s * (0.55 if f is brain else 1), seed * 31 + i, t)
    return out


# --- Props. Each stands at the origin; size is what the plan gave it ----------------


def sign(size, tint):
    w, h, d = size
    out = []
    for s in (-1, 1):
        m = bev((w, h, 0.014), (0, 0, 0), 0.006).moved(rot("x", -s * 0.17), (0, 0.0, s * 0.105))
        out.append((m, "plastic", 0xF2C21C))
        face = quad(w * 0.8, h * 0.62, (0, h * 0.5, 0.0085)).moved(rot("y", 0 if s > 0 else np.pi)).moved(rot("x", -s * 0.17), (0, 0, s * 0.105))
        out.append((face_uv(face, "wet"), SIGN, 0xFFFFFF))
    out.append((bev((w * 0.5, 0.03, 0.05), (0, h * 0.955, 0), 0.008), "plastic", 0xD8A80C))
    return out


def quad(w, h, at, sides=1):
    x, y = w / 2, h / 2
    return Mesh([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], [(0, 1, 2), (0, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)], [(0, 0, 1)] * 4).moved(None, at)


SIGNS = {}


def face_uv(m, name):
    """Point a quad's uvs at its own picture in the signs texture."""
    x0, y0, x1, y1 = SIGNS[name]
    m.uv = np.stack([x0 + m.uv[:, 0] * (x1 - x0), 1 - (y1 - m.uv[:, 1] * (y1 - y0))], 1).astype(F)
    return m


def coral_stand(size, tint):
    out = [(turned([(0.62, 0), (0.66, 0.02), (0.66, 0.1), (0.6, 0.14), (0.6, 0.36), (0.64, 0.4), (0.62, 0.42), (1e-3, 0.42)], (0, -0.42, 0), 28), "concrete", 0xD8D0C4)]
    out.append((lump((0, 0.08, 0), (0.44, 0.32, 0.42), 3, 0.15), "rock", 0xC8B8A8))
    out += garden(5, [(0.16, 0.3, 0.05), (-0.14, 0.3, 0.12), (0.0, 0.34, -0.16), (0.26, 0.18, -0.14), (-0.27, 0.16, -0.1), (0.1, 0.2, 0.28)], 0.42)
    return [(m.moved(None, (0, 0.42, 0)), l, t) for m, l, t in out]


def bones(size, tint):
    """A minke whale, hung up to be learned from. Head toward -x."""
    out = []
    n = 34
    xs = np.linspace(-2.1, 3.9, n)
    for i, x in enumerate(xs):
        s = 1 - 0.65 * max(0, (i - 10) / (n - 10))
        y = 0.1 * np.sin(i / n * 3)
        out.append(turned([(1e-3, -0.055), (0.085 * s, -0.05), (0.07 * s, 0), (0.085 * s, 0.05), (1e-3, 0.055)], (0, 0, 0), 8).moved(rot("z", np.pi / 2), (x, y, 0)))
        out.append(rod((x, y, 0), (x + 0.09, y + 0.26 * s, 0), 0.022 * s, 5, True, 0.012))
        if i < 26:
            for z in (-1, 1):
                out.append(rod((x, y, 0), (x + 0.02, y - 0.02, z * 0.2 * s), 0.02 * s, 5, True, 0.012))
    for i in range(12):
        x = xs[2 + i]
        L = 0.95 * np.sin(np.pi * (0.25 + 0.6 * i / 12))
        for z in (-1, 1):
            a = np.linspace(0, 1, 7)
            pts = [(x + 0.1 * t, 0.02 - L * 1.15 * t**1.25, z * (0.09 + 0.62 * L * np.sin(np.pi * 0.62 * t + 0.12))) for t in a]
            out.append(bent(pts, [0.024 - 0.012 * t for t in a], 5))
    # Skull and the two long jaws.
    b = Body()
    b.add(egg((-2.55, -0.02, 0), (0.42, 0.22, 0.36)), "x")
    b.add(limb([(-2.7, 0.03, 0), (-3.5, -0.08, 0), (-4.1, -0.22, 0)], [0.17, 0.1, 0.035], (1, 0.55, 1.5)), "x", 0.12)
    b.cut(egg((-2.62, -0.02, 0.36), (0.16, 0.1, 0.12)), 0.05, True)
    v, t = polygonise(b.field, (-4.3, -0.5, -0.6), (-2, 0.4, 0.6), 0.035, 900)
    out.append(Mesh(v, t, None, gradient(b.field, v)))
    for z in (-1, 1):
        out.append(bent([(-2.45, -0.2, z * 0.36), (-3.0, -0.42, z * 0.46), (-3.6, -0.46, z * 0.3), (-4.1, -0.4, z * 0.05)], [0.05, 0.06, 0.05, 0.025], 6))
        out.append(rod((-1.7, -0.25, z * 0.5), (-1.3, -0.85, z * 0.78), 0.045, 6, True, 0.03))
        for k in range(4):
            out.append(rod((-1.3, -0.85, z * 0.78), (-1.05 + 0.1 * k, -1.35 + 0.05 * k, z * (0.85 + 0.03 * k)), 0.02, 5, True, 0.01))
    m = join(*out)
    m.v = m.v * (1, 1, 1)
    parts = [(m, "plaster", 0xE8DCC0)]
    for x in (-2, 0.2, 3.2):
        parts.append((rod((x, 0.05, 0), (x, 1.25, 0), 0.008, 5), "steel", 0x888888))
    return parts


def tap(size, tint):
    pts = [(0, 0, 0), (0, 0.26, 0), (0, 0.36, 0.05), (0, 0.39, 0.14), (0, 0.35, 0.23), (0, 0.27, 0.25)]
    return [(bent(pts, [0.018, 0.016, 0.015, 0.015, 0.015, 0.017], 8), "steel", 0xFFFFFF), (turned([(0.045, 0), (0.045, 0.012), (0.022, 0.03), (1e-3, 0.03)], (0, 0, 0), 12), "steel", 0xFFFFFF)] + [(join(rod((s * 0.09, 0, 0), (s * 0.09, 0.05, 0), 0.014), rod((s * 0.06, 0.055, 0.0), (s * 0.13, 0.055, 0.02), 0.009)), "steel", 0xFFFFFF) for s in (-1, 1)]


def stove(size, tint):
    w, h, d = size
    out = [(bev((w, 0.86, d - 0.04), (0, 0, 0), 0.012), "steel", 0xC8CCCE), (bev((w, 0.05, d), (0, 0.86, 0), 0.01), "steel", 0x3A3E40)]
    out.append((bev((w * 0.46, 0.5, 0.03), (-w * 0.24, 0.2, d / 2 - 0.02), 0.012), "steel", 0x2A2D30))
    out.append((bev((w * 0.46, 0.5, 0.03), (w * 0.24, 0.2, d / 2 - 0.02), 0.012), "steel", 0x2A2D30))
    for s in (-1, 1):
        out.append((rod((s * w * 0.24 - 0.28, 0.72, d / 2 + 0.03), (s * w * 0.24 + 0.28, 0.72, d / 2 + 0.03), 0.012), "steel", 0xFFFFFF))
        out.append((bev((0.012, 0.012, 0.05), (s * w * 0.24 - 0.25, 0.714, d / 2 + 0.005), 0.002), "steel", 0xFFFFFF))
        out.append((bev((0.012, 0.012, 0.05), (s * w * 0.24 + 0.25, 0.714, d / 2 + 0.005), 0.002), "steel", 0xFFFFFF))
    for k in range(6):
        out.append((rod((-0.5 + k * 0.2, 0.81, d / 2 - 0.02), (-0.5 + k * 0.2, 0.81, d / 2 + 0.02), 0.024, 10), "plastic", 0x181818))
    for x in (-0.5, 0, 0.5):
        for z in (-0.18, 0.2):
            out.append((ring((x, 0.925, z), 0.12, 0.009, "y", 14, 5), "steel", 0x222426))
            out.append((ring((x, 0.92, z), 0.055, 0.009, "y", 10, 5), "steel", 0x222426))
            for a in (0, np.pi / 2):
                out.append((bev((0.28, 0.012, 0.014), (x, 0.922, z), 0.003, a), "steel", 0x222426))
    return out


def pan(size, tint):
    w, h, _ = size
    r = w / 2
    return [(turned([(1e-3, 0.0), (r * 0.94, 0.0), (r, h * 0.08), (r, h * 0.92), (r * 1.05, h * 0.95), (r * 1.05, h), (r * 0.97, h), (r * 0.95, h * 0.9), (r * 0.6, h * 0.88), (1e-3, h * 0.88)], (0, 0, 0), 20), "steel", 0xE0D8D0), (join(*[bent([(s * r * 0.98, h * 0.7, -0.05), (s * (r + 0.05), h * 0.74, -0.03), (s * (r + 0.05), h * 0.74, 0.03), (s * r * 0.98, h * 0.7, 0.05)], 0.008, 6) for s in (-1, 1)]), "steel", 0xE0D8D0)]


def fridge(size, tint):
    w, h, d = size
    out = [(bev((w, h - 0.08, d - 0.05), (0, 0.08, -0.03), 0.02), "steel", 0xE4E8EA), (bev((w * 0.94, 0.08, d * 0.85), (0, 0, -0.03), 0.004), "plastic", 0x1A1C1E)]
    # It opens toward the room: its doors face -x.
    for s in (-1, 1):
        out.append((bev((0.045, h - 0.16, d / 2 - 0.045), (-w / 2 - 0.018, 0.12, s * (d / 4 - 0.012) - 0.03), 0.014), "steel", 0xF0F4F6))
        out.append((rod((-w / 2 - 0.075, 0.8, s * 0.05 - 0.03), (-w / 2 - 0.075, 1.4, s * 0.05 - 0.03), 0.012), "steel", 0xFFFFFF))
    out.append((bev((0.02, 0.05, 0.12), (-w / 2 - 0.045, h - 0.16, 0.13), 0.004), "plastic", 0x101214))
    out.append((bev((0.004, 0.02, 0.06), (-w / 2 - 0.056, h - 0.145, 0.13), 0.001), GLOW, 0x6CF0B0))
    return out


def bucket(size, tint):
    w, h, _ = size
    r = w / 2
    return [(turned([(1e-3, 0.0), (r * 0.76, 0.0), (r * 0.78, 0.012), (r * 0.95, h * 0.9), (r, h * 0.92), (r, h), (r * 0.93, h), (r * 0.9, h * 0.88), (r * 0.72, 0.03), (1e-3, 0.03)], (0, 0, 0), 22), "plastic", tint), (bent([(r * np.cos(a), h * 0.93 - 0.1 * np.sin(a) * 0.5, r * 1.02 * np.sin(a) + 0.02) for a in np.linspace(0, np.pi, 9)], 0.006, 5), "steel", 0xFFFFFF)]


def mop(size, tint):
    rng = np.random.default_rng(4)
    out = [(rod((0, 0.12, 0), (0, 1.5, -0.32), 0.0125), "wood", 0xE0C8A0), (rod((0, 0.05, 0.02), (0, 0.17, -0.012), 0.03), "plastic", 0x3A78A8)]
    s = []
    for k in range(26):
        a = k * 2.4
        d = rng.uniform(0.08, 0.17)
        s.append(bent([(0, 0.08, 0.02), (np.cos(a) * d * 0.6, 0.05, 0.02 + np.sin(a) * d * 0.6), (np.cos(a) * d, 0.012, 0.02 + np.sin(a) * d)], [0.012, 0.012, 0.009], 5))
    return out + [(join(*s), "fabric", 0xD8D4C8)]


def hoard(size, tint):
    """What a crab saves: spoons, bottle tops, a watch, a bent fork."""
    rng = np.random.default_rng(12)
    out = []
    for k in range(34):
        p = np.array([rng.normal(0, 0.16), 0.012 + 0.09 * np.exp(-k / 12) * (k % 3) * 0.6, rng.normal(0, 0.14)])
        out.append((turned([(1e-3, 0.0), (0.016, 0.0), (0.019, -0.006), (0.0165, 0.0065), (1e-3, 0.0065)], (0, 0, 0), 9).moved(rot("x", rng.normal(0, 0.5)) @ rot("z", rng.normal(0, 0.5)), p), "steel", int(rng.choice([0xE8C050, 0xD06040, 0xC8D0D8, 0x60A070]))))
    for k in range(6):
        a = rng.uniform(0, 6)
        out += [(m.moved(rot("y", a) @ rot("z", 0.3), (rng.normal(0, 0.14), 0.05 + 0.02 * k, rng.normal(0, 0.12))), l, t) for m, l, t in spoon((0, 0, 0), 0)]
    return out


def igloo(size, tint):
    out = []
    for i in range(5):
        a = i / 5 * np.pi / 2
        r, y, n = 0.5 * np.cos(a), 0.5 * np.sin(a), max(3, int(13 * np.cos(a)))
        for k in range(n):
            t = (k + 0.5 * (i % 2)) / n * 2 * np.pi
            if i < 2 and np.cos(t) < -0.8:
                continue
            m = bev((0.13, 0.15, 2 * np.pi * r / n * 0.95), (0, 0, 0), 0.025).moved(rot("z", a), (0, 0, 0)).moved(rot("y", -t), (r * np.cos(t), y, r * np.sin(t)))
            out.append(m)
    out.append(turned([(0.16, 0), (0.12, 0.06), (1e-3, 0.08)], (0, 0.5, 0), 9))
    return [(join(*out), "ice", 0xF0F8FF)]


def till(size, tint):
    w, h, d = size
    out = [(bev((w, 0.11, d), (0, 0, 0), 0.012), "plastic", 0x24282C), (bev((w * 0.92, 0.05, d * 0.5), (0, 0.11, 0.09), 0.01), "plastic", 0x3A4046)]
    out.append((bev((w * 0.9, 0.24, 0.03), (0, 0.15, -0.06), 0.008).moved(rot("x", -0.25)), "plastic", 0x24282C))
    out.append((quad(w * 0.8, 0.19, (0, 0.27, -0.042)).moved(rot("x", -0.25)), GLOW, 0x5AA0A8))
    keys = [bev((0.028, 0.012, 0.022), (-0.15 + 0.045 * i, 0.158, 0.02 + 0.035 * j), 0.004) for i in range(7) for j in range(4)]
    return out + [(join(*keys), "plastic", 0xD8D4C8)]


def fishbowl(size, tint):
    r = size[0] / 2
    return [(turned([(r * 0.62, 0), (r * 0.7, 0.012), (r * 0.6, 0.02)], (0, 0, 0), 18), "plastic", 0x3A6A78), (turned([(1e-3, 0.03), (r * 0.7, 0.03), (r * 0.8, 0.055), (1e-3, 0.06)], (0, 0, 0), 14), "sand", 0xF0C0A0)] + staghorn((0.05, 0.05, -0.04), 0.13, 3, 0xF08A9A, 1)


def lamp(size, tint):
    return [(turned([(1e-3, 0), (0.085, 0), (0.085, 0.015), (0.02, 0.03), (0.012, 0.04)], (0, 0, 0), 14), "paint", 0x2E5A4A), (bent([(0, 0.03, 0), (0.0, 0.25, 0), (-0.05, 0.38, 0), (-0.13, 0.44, 0)], 0.009, 7), "steel", 0xE8C878), (turned([(0.022, 0.08), (0.05, 0.05), (0.1, 0.0), (0.096, 0.0), (0.045, 0.045), (1e-3, 0.05)], (-0.15, 0.38, 0), 16), "paint", 0x2E5A4A), (turned([(1e-3, 0), (0.028, 0.02), (0.02, 0.045), (1e-3, 0.05)], (-0.15, 0.385, 0), 8), GLOW, 0xFFD9A0)]


def plush_octopus(at, s, tint, turn=0.0):
    out = [turned([(0.12, 0.05), (0.17, 0.16), (0.155, 0.28), (0.08, 0.37), (1e-3, 0.39)], (0, 0, 0), 10)]
    for k in range(6):
        a = k / 6 * 6.283
        out.append(tube([(np.cos(a) * r, y, np.sin(a) * r) for r, y in ((0.08, 0.08), (0.18, 0.05), (0.25, 0.045), (0.3, 0.09))], [0.052, 0.05, 0.045, 0.025], 5))
    m = join(*out).moved(rot("y", turn) * s, at)
    eyes = [turned([(1e-3, -0.02), (0.022, 0), (1e-3, 0.02)], (0.145, 0.22, z), 6) for z in (-0.055, 0.055)]
    return [(m, "fabric", tint), (join(*eyes).moved(rot("y", turn) * s, at), "plastic", 0x080808)]


def plush_fish(at, s, tint, turn=0.0):
    b = lump((0, 0.1, 0), (0.17, 0.1, 0.07), 2, 0.02, 2, 160)
    tail = lump((-0.2, 0.1, 0), (0.07, 0.1, 0.025), 4, 0.03, 2, 80)
    fin = lump((0, 0.2, 0), (0.07, 0.05, 0.02), 5, 0.03, 2, 80)
    eyes = [turned([(1e-3, -0.015), (0.018, 0), (1e-3, 0.015)], (0.1, 0.13, z), 6) for z in (-0.056, 0.056)]
    return [(join(b, tail, fin).moved(rot("y", turn) * s, at), "fabric", tint), (join(*eyes).moved(rot("y", turn) * s, at), "plastic", 0x080808)]


PLUSH = [0xE0705A, 0xF0B04A, 0x5AA8C8, 0xC87AB0, 0x7AB87A, 0xE8D8B8, 0x6A78C0]


def globe(at, s=1.0):
    return [(turned([(1e-3, 0), (0.05, 0), (0.052, 0.012), (0.04, 0.035), (1e-3, 0.036)], at, 10), "wood", 0x5A3A28), (turned([(0.036, 0.034), (0.05, 0.06), (0.045, 0.092), (0.025, 0.11), (1e-3, 0.115)], at, 10), "steel", 0xCFE8F0)]


def mug(at, tint, turn=0.0):
    a = np.linspace(-1.2, 1.2, 6)
    h = bent([(0.036 + 0.025 * np.cos(t), 0.045 + 0.028 * np.sin(t), 0) for t in a], 0.006, 5)
    return [(join(turned([(1e-3, 0), (0.036, 0), (0.038, 0.005), (0.038, 0.09), (0.034, 0.09), (0.033, 0.01), (1e-3, 0.01)], (0, 0, 0), 12), h).moved(rot("y", turn), at), "plastic", tint)]


def stock(size, seed):
    """What fills a gift shop's shelves."""
    rng = np.random.default_rng(seed or 1)
    w = size[0]
    out = []
    for y, deep in ((0.12, 0.2), (0.63, 0.19), (1.11, 0.18)):
        for side in (-1, 1):
            x = -w / 2 + 0.22
            while x < w / 2 - 0.2:
                k = rng.integers(5)
                z = side * deep
                t = -np.pi / 2 * side + rng.normal(0, 0.25)
                tint = PLUSH[int(rng.integers(len(PLUSH)))]
                n = int(rng.integers(1, 4))
                if k == 0:
                    for q in range(n):
                        out += plush_octopus((x, y, z), 0.8, tint, t)
                        x += 0.42
                elif k == 1:
                    for q in range(n):
                        out += plush_fish((x, y, z), 0.95, tint, t + rng.normal(0, 0.3))
                        x += 0.4
                elif k == 2:
                    for q in range(n + 2):
                        out += globe((x, y, z + 0.06 * (q % 2) * -side))
                        x += 0.115
                elif k == 3:
                    for q in range(n + 2):
                        out += mug((x, y, z + 0.05 * (q % 2) * -side), tint, rng.uniform(0, 6))
                        x += 0.1
                else:
                    for q in range(n):
                        h = rng.uniform(0.16, 0.3)
                        out.append((bev((0.19, h, 0.13), (x, y, z), 0.004, rng.normal(0, 0.06)), "card", tint))
                        x += 0.215
                x += rng.uniform(0.03, 0.14)
    return out


def plush_bin(size, tint):
    out = []
    w, d = 1.4, 1.2
    for x, z, a, b in ((-w / 2, 0, 0.03, d), (w / 2, 0, 0.03, d), (0, -d / 2, w, 0.03), (0, d / 2, w, 0.03)):
        for k in range(3):
            out.append((bev((a, 0.14, b), (x, 0.02 + 0.165 * k, z), 0.006), "wood", 0xC49A6C))
    for x in (-w / 2, w / 2):
        for z in (-d / 2, d / 2):
            out.append((bev((0.06, 0.54, 0.06), (x, 0, z), 0.008), "wood", 0xA07850))
    rng = np.random.default_rng(9)
    for k in range(15):
        a, r = k * 2.4, 0.13 * k**0.5
        at = (np.cos(a) * r, 0.36 + 0.2 * (1 - r / 0.6) + rng.uniform(0, 0.05), np.sin(a) * r * 0.85)
        out += (plush_octopus if k % 3 else plush_fish)(at, 1.0, PLUSH[k % 7], rng.uniform(0, 6))
    return out


def postcards(size, tint):
    out = [(turned([(1e-3, 0), (0.2, 0), (0.2, 0.02), (0.03, 0.04), (0.014, 0.06), (0.014, 1.55), (1e-3, 1.56)], (0, 0, 0), 14), "steel", 0xFFFFFF)]
    rng = np.random.default_rng(3)
    for k in range(4):
        for i in range(5):
            for j in range(2):
                q = quad(0.105, 0.15, (-0.058 + 0.116 * j, 0.55 + 0.19 * i, 0.165))
                q = q.moved(rot("x", -0.0)).moved(rot("y", k * np.pi / 2))
                out.append((face_uv(q, f"card{int(rng.integers(6))}"), SIGN, 0xFFFFFF))
                b = bev((0.108, 0.153, 0.004), (-0.058 + 0.116 * j, 0.55 + 0.19 * i - 0.0765, 0.161), 0.001).moved(rot("y", k * np.pi / 2))
                out.append((b, "card", 0xF0E8D8))
    return out


def fountain(size, tint):
    """Two basins, and a stone octopus holding up nothing at all."""
    out = [(turned([(0.2, 0), (0.16, 0.12), (0.13, 0.4), (0.2, 0.5), (0.46, 0.6), (0.5, 0.67), (0.46, 0.68), (0.2, 0.62), (0.1, 0.64), (0.09, 0.8), (1e-3, 0.8)], (0, 0, 0), 24), "concrete", 0xE0D8CC)]
    b = Body()
    b.add(egg((0, 1.12, 0), (0.12, 0.17, 0.12)), "x")
    b.add(egg((0, 0.94, 0), (0.11, 0.08, 0.1)), "x", 0.06)
    b.add(egg((0.07, 1.0, 0.055), (0.03, 0.03, 0.028)), "x", 0.02, True)
    for k in range(8):
        a = (k + 0.5) / 8 * 6.283
        d = lambda r, y, t=0.0, a=a: (np.cos(a + t) * r, y, np.sin(a + t) * r)
        b.add(limb([d(0.05, 0.92), d(0.17, 0.86), d(0.27, 0.78 + 0.03 * (k % 2), 0.12), d(0.33, 0.7 + 0.1 * (k % 2), 0.32), d(0.29, 0.7 + 0.18 * (k % 2), 0.55)], [0.05, 0.042, 0.032, 0.022, 0.01]), "x", 0.03)
    v, t = polygonise(b.field, (-0.42, 0.62, -0.42), (0.42, 1.34, 0.42), 0.014, 2600)
    return out + [(Mesh(v, t, None, gradient(b.field, v)), "concrete", 0xE0D8CC)]


def boiler(size, tint):
    out = [(rod((-2.15, 0, 0), (2.15, 0, 0), 1.03, 28), "paint", 0x5F8F86)]
    for s in (-1, 1):
        out.append((turned([(1.03, 0), (0.9, 0.12), (0.6, 0.2), (1e-3, 0.24)], (0, 0, 0), 28).moved(rot("z", -s * np.pi / 2), (s * 2.15, 0, 0)), "paint", 0x5F8F86))
    for x in (-1.9, -0.95, 0, 0.95, 1.9):
        out.append((ring((x, 0, 0), 1.035, 0.028, "x", 30, 5), "paint", 0x4A746C))
        for k in range(16):
            a = k / 16 * 6.283
            out.append((turned([(0.022, 0), (0.017, 0.014), (1e-3, 0.018)], (0, 0, 0), 6).moved(rot("x", np.pi / 2 - a), (x + 0.06, np.sin(a) * 1.03, np.cos(a) * 1.03)), "steel", 0xB0B8B0))
    out.append((rod((1.2, 0.95, 0), (1.2, 1.5, 0), 0.12, 12), "paint", 0x8F3F34))
    out.append((ring((1.2, 1.12, 0), 0.15, 0.03, "y", 14, 5), "steel", 0xB0B8B0))
    # A gauge facing the catwalk.
    out.append((turned([(0.15, 0), (0.16, 0.05), (0.14, 0.055), (1e-3, 0.05)], (0, 0, 0), 18).moved(rot("x", np.pi / 2), (-0.5, 0.35, 0.96)), "steel", 0xE0C070))
    out.append((face_uv(quad(0.25, 0.25, (-0.5, 0.35, 1.018)), "gauge"), SIGN, 0xFFFFFF))
    return out


def pump(size, tint):
    out = [(rod((0, 0.5, -0.58), (0, 0.5, 0.35), 0.4, 20), "paint", tint), (turned([(0.4, 0), (0.3, 0.09), (1e-3, 0.12)], (0, 0, 0), 20).moved(rot("x", np.pi / 2), (0, 0.5, 0.35)), "paint", tint)]
    out += [(bev((0.03, 0.03, 0.72), (np.cos(a) * 0.41, 0.485 + np.sin(a) * 0.41, -0.15), 0.006), "paint", tint) for a in np.linspace(0, 2 * np.pi, 15)[:-1]]
    out.append((turned([(0.44, 0), (0.44, 0.16), (0.36, 0.2), (1e-3, 0.2)], (0, 0, 0), 20).moved(rot("x", np.pi / 2), (0, 0.5, 0.42)), "paint", 0x2C4A66))
    out += [(rod((np.cos(a) * 0.37, 0.5 + np.sin(a) * 0.37, 0.4), (np.cos(a) * 0.37, 0.5 + np.sin(a) * 0.37, 0.645), 0.022, 6), "steel", 0xC0C8C8) for a in np.linspace(0, 2 * np.pi, 9)[:-1]]
    out.append((bev((0.8, 0.1, 1.1), (0, 0, -0.05), 0.01), "steel", 0x707878))
    out.append((ring((0, 1.05, 0), 0.19, 0.035, "y", 16, 6), "steel", 0xB0B8B8))
    return out


def standpipe(size, tint):
    return [(turned([(0.19, 0), (0.19, 0.04), (0.13, 0.06), (0.13, 0.7), (0.19, 0.72), (0.19, 0.78), (0.14, 0.8), (0.1, 0.92), (1e-3, 0.95)], (0, 0, 0), 14), "paint", 0xB04030)] + [(rod((0, 0.5, 0), (s * 0.22, 0.5, 0), 0.06, 10), "steel", 0xD8C080) for s in (-1, 1)]


def reef(size, tint):
    pts = [(0.4, 1.95, -0.1), (-0.6, 1.75, 0.4), (1.3, 1.45, 0.5), (-1.7, 0.95, 1.7), (2.4, 1.15, -1.7), (0.0, 1.75, -1.2), (-1.5, 1.05, -0.6), (1.0, 1.1, 1.7), (3.1, 0.55, -1.2), (-2.6, 0.55, 1.2), (1.9, 0.7, -2.6), (-0.6, 1.2, -1.75), (0.7, 1.75, 0.75), (-4.9, 1.9, -5.2), (-4.4, 1.7, -4.6), (-5.6, 1.4, -4.6), (-2.6, 1.1, -5.8), (5.8, 2.6, 2.2), (6.3, 2.1, 1.5), (5.2, 2.0, 2.6), (6.7, 0.7, -3.4), (-6, 0.8, 0.6)]
    return garden(17, pts, 0.85)


def wreck(size, tint):
    """A clinker-built fishing boat with her wheelhouse still on."""
    out = []
    L, B = 5.4, 2.6
    rows = 7
    for s in (-1, 1):
        for r in range(rows):
            u0, u1 = r / rows, (r + 1) / rows + 0.03
            xs = np.linspace(-1, 1, 15)
            P_, N_ = [], []
            for u in (u0, u1):
                line = []
                for x in xs:
                    taper = (1 - abs(x) ** 2.6) ** 0.6 if x < 0 else 1 - 0.12 * x
                    w = B / 2 * np.sin(np.pi / 2 * min(1, u * 1.25 + 0.05)) * taper
                    y = 0.02 + u * 1.5 + 0.35 * max(0, -x) ** 2.5
                    line.append((x * L / 2, y, s * (w + (0.03 if u == u0 else 0))))
                P_.append(line)
            P_ = np.array(P_, float)
            n = np.array([0, -0.35, s], float)
            N_ = np.tile(n / np.linalg.norm(n), (2, 15, 1))
            m = grid(P_, N_, np.zeros((2, 15, 2)))
            inner = Mesh(m.v - (0, 0, s * 0.035), m.t[:, ::-1], None, -m.n)
            out.append((join(m, inner), "wood", 0x6A6050 if r % 2 else 0x746A58))
    rng = np.random.default_rng(2)
    for x in np.linspace(-2.1, 2.4, 9):
        for s in (-1, 1):
            out.append((bent([(x, 0.06, 0), (x, 0.3, s * 0.8), (x, 0.9, s * 1.12), (x, 1.5, s * 1.18)], 0.035, 5), "wood", 0x5A5040))
    for k in range(9):
        out.append((bev((0.3, 0.04, 2.1), (-2.2 + 0.55 * k, 0.4, 0), 0.006, rng.normal(0, 0.03)), "wood", 0x7A6C58))
    c = 1.25
    out += [(bev((1.5, 0.08, 2.0), (c, 2.4, 0), 0.02), "wood", 0x8C9A94)]
    for x in (-0.7, 0.7):
        for z in (-0.95, 0.95):
            out.append((bev((0.1, 2.0, 0.1), (c + x, 0.4, z), 0.01), "wood", 0x8C9A94))
    for z in (-0.95, 0.95):
        out.append((bev((1.4, 0.95, 0.05), (c, 0.4, z), 0.008), "wood", 0x9AA8A0))
    out.append((bev((0.05, 0.95, 1.9), (c - 0.7, 0.4, 0), 0.008), "wood", 0x9AA8A0))
    out.append((ring((c - 0.55, 1.45, 0), 0.24, 0.022, "x", 18, 5), "wood", 0x5A3A24))
    out += [(rod((c - 0.55, 1.45, 0), (c - 0.55, 1.45 + 0.3 * np.sin(a), 0.3 * np.cos(a)), 0.013, 5), "wood", 0x5A3A24) for a in np.linspace(0, 2 * np.pi, 7)[:-1]]
    out.append((rod((-1, 0.4, 0), (-1, 4.55, 0), 0.085, 9, True, 0.05), "wood", 0x6A6050))
    out.append((rod((-1, 3.4, -0.9), (-1, 3.55, 0.9), 0.04, 7), "wood", 0x6A6050))
    return out + garden(23, [(-1.9, 0.5, 0.5), (0.0, 0.45, -0.7), (2.2, 1.55, 1.1), (-0.6, 1.55, -1.15), (1.6, 2.5, 0.5)], 0.42)


def fish_crate(size, tint):
    w, h, d = size
    out = []
    for z in (-d / 2 + 0.02, d / 2 - 0.02):
        out += [(bev((w, 0.13, 0.03), (0, 0.04 + 0.165 * k, z), 0.006), "wood", 0x7FA0B0) for k in range(3)]
    for x in (-w / 2 + 0.02, w / 2 - 0.02):
        out += [(bev((0.03, 0.13, d - 0.06), (x, 0.04 + 0.165 * k, 0), 0.006), "wood", 0x7FA0B0) for k in range(3)]
    out.append((lump((0, 0.42, 0), (w * 0.46, 0.1, d * 0.42), 6, 0.2, 5, 300), "ice", 0xE8F4F8))
    rng = np.random.default_rng(8)
    for k in range(7):
        out += [(m.moved(rot("y", rng.uniform(0, 6)), (rng.uniform(-0.4, 0.4), 0.49, rng.uniform(-0.22, 0.22))), l, t) for m, l, t in fish((0, 0, 0), 0)]
    return out


def tower(size, tint):
    out = []
    n = 26
    for k in range(n):
        a = k / n * 6.283
        out.append((bev((0.05, 2.1, 2 * np.pi * 1.32 / n * 0.97), (0, 0, 0), 0.012).moved(rot("y", -a), (np.cos(a) * 1.32, 1.7, np.sin(a) * 1.32)), "wood", [0x8A6848, 0x7C5C40, 0x94714F][k % 3]))
    out += [(ring((0, y, 0), 1.36, 0.016, "y", 32, 5), "steel", 0x707070) for y in (1.9, 2.3, 2.75, 3.2, 3.6)]
    out.append((turned([(1.45, 3.78), (1.46, 3.82), (0.7, 4.35), (1e-3, 4.7)], (0, 0, 0), 26), "tar", 0xA0A098))
    out.append((turned([(1e-3, 1.68), (1.36, 1.68)], (0, 0, 0), 26), "wood", 0x5A4530))
    legs = [(-0.9, -0.9), (0.9, -0.9), (0.9, 0.9), (-0.9, 0.9)]
    for i, (x, z) in enumerate(legs):
        q = legs[(i + 1) % 4]
        out.append((rod((x, 0, z), (x, 1.7, z), 0.08, 8), "wood", 0x6A5038))
        out.append((rod((x, 0.15, z), (q[0], 1.55, q[1]), 0.025, 6), "steel", 0x606060))
        out.append((rod((q[0], 0.15, q[1]), (x, 1.55, z), 0.025, 6), "steel", 0x606060))
    out.append((rod((0, 0, 0), (0, 1.7, 0), 0.07, 8), "steel", 0x808888))
    return out


def cooler(size, tint):
    w, h, d = size
    out = [(bev((w, h - 0.1, d), (0, 0.08, 0), 0.025), "paint", 0xA8B0B0)]
    out += [(bev((w * 0.8, 0.018, 0.03), (0, 0.2 + 0.065 * k, s * (d / 2 + 0.005)), 0.004), "steel", 0x606868) for k in range(9) for s in (-1, 1)]
    out.append((ring((0, h - 0.015, 0), 0.42, 0.02, "y", 24, 5), "steel", 0x505858))
    out += [(ring((0, h - 0.005, 0), r, 0.006, "y", 20, 4), "steel", 0x707878) for r in (0.12, 0.22, 0.32)]
    out += [(bev((0.84, 0.01, 0.012), (0, h - 0.012, 0), 0.002, a), "steel", 0x707878) for a in (0, np.pi / 2)]
    out += [(bev((0.08, 0.09, d), (s * w * 0.38, 0, 0), 0.006), "steel", 0x505858) for s in (-1, 1)]
    return out


def fish_sign(size, tint):
    """A leaping fish in enamel, outlined in tube light. Faces the harbour."""
    b = Body()
    b.add(egg((0, 1.85, 0), (0.09, 0.85, 1.9)), "x")
    b.add(limb([(0, 1.85, 1.6), (0, 2.6, 2.9)], [0.35, 0.18], (0.18, 1, 1)), "x", 0.2)
    b.add(limb([(0, 1.85, 1.6), (0, 1.1, 2.9)], [0.35, 0.18], (0.18, 1, 1)), "x", 0.2)
    b.add(limb([(0, 2.6, -0.4), (0, 2.95, 0.6)], [0.25, 0.1], (0.2, 1, 1)), "x", 0.15)
    v, t = polygonise(b.field, (-0.2, 0.6, -2.2), (0.2, 3.3, 3.3), 0.05, 1400)
    out = [(Mesh(v, t, None, gradient(b.field, v)), "paint", 0x2F9AA8)]
    a = np.linspace(0.25, 2 * np.pi - 0.25, 40)
    x = -0.12
    out.append((bent([(x, 1.85 + 0.83 * np.sin(q), 1.75 * np.cos(q) * 1.02) for q in a], 0.022, 6), GLOW, 0x7CF6FF))
    out.append((bent([(x, 2.06, 1.7), (x, 2.8, 3.05), (x, 1.85, 2.55), (x, 0.9, 3.05), (x, 1.64, 1.7)], 0.022, 6), GLOW, 0xFFB06A))
    out.append((ring((x, 2.05, -1.2), 0.13, 0.02, "x", 16, 6), GLOW, 0xFFF0C8))
    for q in (-0.5, 0.1, 0.7):
        out.append((bent([(x, 2.35, q), (x, 1.95, q + 0.28), (x, 1.5, q)], 0.017, 6), GLOW, 0x7CF6FF))
    out += [(bev((0.1, 3.2, 0.1), (0.06, 0, z), 0.01), "steel", 0x606870) for z in (-2.6, 0, 2.6)]
    out += [(rod((0.1, 0.1, z), (1.3, -0.4, z), 0.03, 6), "steel", 0x606870) for z in (-2.6, 0, 2.6)]
    return out


def winch(size, tint):
    out = [(bev((1.1, 0.12, 1.9), (0, 0, 0), 0.02), "steel", 0x505658)]
    out += [(bev((1.0, 0.95, 0.09), (0, 0.05, s * 0.78), 0.03), "paint", 0xA8562C) for s in (-1, 1)]
    out.append((rod((0, 0.55, -0.74), (0, 0.55, 0.74), 0.24, 18), "steel", 0x808888))
    out += [(ring((0, 0.55, -0.66 + 0.075 * k), 0.265, 0.036, "z", 20, 5), "steel", 0x9A9486) for k in range(18)]
    out.append((bent([(-0.26, 0.55, 0), (-0.9, 0.45, 0), (-1.55, 0.42, 0)], 0.034, 6), "steel", 0x9A9486))
    out.append((turned([(0.36, 0), (0.36, 0.05), (1e-3, 0.05)], (0, 0, 0), 24).moved(rot("x", np.pi / 2), (0, 0.55, 0.69)), "steel", 0x404648))
    return out


def quay_lamp(size, tint):
    return [(turned([(0.16, 0), (0.17, 0.05), (0.12, 0.1), (0.1, 0.5), (0.065, 0.62), (0.055, 4.3), (0.075, 4.36), (1e-3, 4.45)], (0, 0, 0), 12), "paint", 0x2F3A3C), (bent([(0, 4.2, 0), (-0.25, 4.38, 0), (-0.8, 4.36, 0), (-1.3, 4.32, 0)], 0.032, 7), "paint", 0x2F3A3C), (turned([(0.05, 0.16), (0.09, 0.1), (0.22, 0.0), (0.2, 0.0), (1e-3, 0.06)], (-1.3, 4.18, 0), 14), "paint", 0x2F3A3C), (turned([(1e-3, -0.07), (0.075, -0.03), (0.08, 0.02), (1e-3, 0.05)], (-1.3, 4.18, 0), 10), GLOW, 0xFFC878)]


def roof_lamp(size, tint):
    return [(turned([(0.12, 0), (0.12, 0.03), (0.05, 0.06), (0.04, 2.5), (1e-3, 2.55)], (0, 0, 0), 10), "paint", 0x2F3A3C), (bent([(0, 2.45, 0), (-0.15, 2.58, 0), (-0.42, 2.56, 0)], 0.022, 6), "paint", 0x2F3A3C), (turned([(0.03, 0.14), (0.06, 0.1), (0.17, 0.0), (0.155, 0.0), (1e-3, 0.06)], (-0.42, 2.44, 0), 14), "paint", 0x2F3A3C), (turned([(1e-3, -0.05), (0.055, -0.02), (0.06, 0.02), (1e-3, 0.05)], (-0.42, 2.45, 0), 10), GLOW, 0xFFD090)]


def crane(size, tint):
    out = []
    y = 0xD8A02C

    def lattice(a, b, w, n, up):
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = b - a
        side = np.cross(d / np.linalg.norm(d), up)
        up_ = np.asarray(up, float)
        c = [side * w + up_ * w, side * w - up_ * w, -side * w - up_ * w, -side * w + up_ * w]
        for q in c:
            out.append((rod(a + q, b + q, 0.035, 5), "paint", y))
        for k in range(n):
            p, r = a + d * k / n, a + d * (k + 1) / n
            for i in range(4):
                out.append((rod(p + c[i], r + c[(i + 1) % 4], 0.016, 4, False), "paint", y))

    lattice((0, 0, 0), (0, 6.6, 0), 0.36, 9, (1, 0, 0))
    lattice((1.5, 6.8, 0), (-8, 6.8, 0), 0.19, 14, (0, 1, 0))
    out.append((bev((0.95, 0.3, 0.95), (0, 0, 0), 0.03), "concrete", 0xA0A098))
    out.append((bev((0.8, 0.7, 0.75), (0, 5.6, 0.62), 0.04), "paint", 0xC08820))
    out.append((bev((0.7, 0.6, 0.6), (1.2, 6.5, 0), 0.03), "concrete", 0x808078))
    out.append((rod((-6.2, 6.6, 0), (-6.2, 3.4, 0), 0.012, 5), "steel", 0x606060))
    out.append((bent([(-6.2, 3.4, 0), (-6.2, 3.2, 0), (-6.12, 3.08, 0), (-6.2, 3.0, 0), (-6.3, 3.08, 0)], 0.025, 6), "steel", 0x808080))
    out.append((turned([(1e-3, 0), (0.05, 0.02), (0.05, 0.07), (1e-3, 0.09)], (-7.95, 7.0, 0), 8), GLOW, 0xFF4A30))
    return out


def crate(size, tint):
    s = size[0]
    out = [(bev((s * 0.96, s * 0.96, s * 0.96), (0, s * 0.02, 0), 0.004), "wood", 0x9A7A54)]
    t = 0.09 * s
    for ax in range(3):
        for a in (-1, 1):
            for b in (-1, 1):
                d = [t, t, t]
                d[ax] = s
                p = [0.0, 0.0, 0.0]
                p[(ax + 1) % 3], p[(ax + 2) % 3] = a * (s - t) / 2, b * (s - t) / 2
                out.append((bev(d, (p[0], p[1] + s / 2 - d[1] / 2, p[2]), 0.006), "wood", 0x7C6040))
    return out


def van(size, tint):
    b = Body()
    b.add(block((0, 1.35, 0.25), (0.96, 0.95, 1.95), 0.16), "x")
    b.add(block((0, 0.88, -1.75), (0.92, 0.47, 0.55), 0.14), "x", 0.12)
    b.add(block((0, 0.45, 0), (0.97, 0.13, 2.28), 0.05), "x", 0.05)
    for z in (-1.45, 1.35):
        b.cut(limb([(0.5, 0.36, z), (1.2, 0.36, z)], 0.42), 0.03, False)
        b.cut(limb([(-0.5, 0.36, z), (-1.2, 0.36, z)], 0.42), 0.03, False)
    v, t = polygonise(b.field, (-1.1, 0.2, -2.45), (1.1, 2.45, 2.35), 0.05, 2600)
    out = [(Mesh(v, t, None, gradient(b.field, v)), "paint", 0xDDE4E0)]
    for z in (-1.45, 1.35):
        for s in (-1, 1):
            wheel = turned([(1e-3, -0.02), (0.2, -0.02), (0.22, 0.03), (0.33, 0.05), (0.36, 0.0), (0.36, -0.16), (0.3, -0.2)], (0, 0, 0), 18).moved(rot("z", -s * np.pi / 2), (s * 0.88, 0.36, z))
            out.append((wheel, "plastic", 0x181A1C))
            out.append((turned([(0.2, -0.02), (0.18, 0.045), (1e-3, 0.05)], (0, 0, 0), 14).moved(rot("z", -s * np.pi / 2), (s * 0.88, 0.36, z)), "steel", 0xC0C8C8))
    glass = 0x1A2C34
    out.append((quad(1.5, 0.62, (0, 0, 0)).moved(rot("y", np.pi)).moved(rot("x", 0.42), (0, 1.75, -1.66)), "steel", glass))
    for s in (-1, 1):
        out.append((quad(0.75, 0.55, (0, 0, 0)).moved(rot("y", s * np.pi / 2), (s * 0.965, 1.7, -1.1)), "steel", glass))
        out.append((turned([(0.11, 0), (0.1, 0.03), (1e-3, 0.04)], (0, 0, 0), 12).moved(rot("x", -np.pi / 2), (s * 0.68, 0.85, -2.28)), GLOW, 0xE8E0C0))
        out.append((face_uv(quad(2.1, 1.05, (0, 0, 0)).moved(rot("y", s * np.pi / 2), (s * 0.968, 1.45, 0.75)), "van"), SIGN, 0xFFFFFF))
        out.append((bev((0.03, 0.2, 0.1), (s * 1.06, 1.45, -1.5), 0.01), "plastic", 0x202224))
    return out


def boat(size, tint):
    L, B = 6.0, 2.2
    out = []
    xs = np.linspace(-1, 1, 17)
    us = np.linspace(0, 1, 6)
    for s in (-1, 1):
        P_ = np.zeros((6, 17, 3))
        for i, u in enumerate(us):
            for j, x in enumerate(xs):
                w = B / 2 * np.sin(np.pi / 2 * min(1, u * 1.3 + 0.05)) * (1 - max(0, -x) ** 2.4 * (0.98 - 0.1 * u)) * (1 - 0.15 * max(0, x))
                P_[i, j] = (s * w, u * 1.25 + 0.3 * max(0, -x) ** 2 * u, x * L / 2)
        N_ = np.tile(np.array([s, -0.3, 0.0]) / 1.05, (6, 17, 1))
        m = grid(P_, N_, np.zeros((6, 17, 2)))
        m.n = normals(m.v, m.t)
        if (m.n[:, 0] * s).mean() < 0:
            m.n, m.t = -m.n, m.t[:, ::-1]
        out += [(m, "paint", 0x2F6A88), (Mesh(m.v * (0.96, 1, 0.985) + (0, 0.02, 0), m.t[:, ::-1], None, -m.n), "wood", 0xC0A880)]
        out.append((bent(P_[5] + (0, 0.02, 0), 0.04, 6), "paint", 0xE8E0D0))
    out.append((bev((B * 0.86, 0.05, 4.2), (0, 0.5, 0.5), 0.01), "wood", 0xA88C64))
    out.append((bev((1.3, 1.35, 1.4), (0, 0.55, 1.0), 0.05), "paint", 0xE8E4D8))
    out.append((bev((1.5, 0.07, 1.7), (0, 1.9, 1.0), 0.03), "paint", 0x2F6A88))
    out += [(quad(1.05, 0.5, (0, 0, 0)).moved(rot("y", np.pi), (0, 1.5, 0.295)), "steel", 0x203038)]
    out += [(quad(1.0, 0.5, (0, 0, 0)).moved(rot("y", s * np.pi / 2), (s * 0.655, 1.5, 1.0)), "steel", 0x203038) for s in (-1, 1)]
    out.append((rod((0, 1.9, 1.3), (0, 3.6, 1.3), 0.04, 7), "steel", 0xC8C8C0))
    out.append((ring((0.72, 1.15, 1.0), 0.24, 0.055, "x", 18, 7), "plastic", 0xE8622C))
    return out


# --- Things that move ---------------------------------------------------------------


def hatch(size, tint):
    return [(turned([(1e-3, 0), (0.2, 0), (0.22, 0.012), (0.2, 0.04), (0.07, 0.05), (1e-3, 0.052)], (0, 0, 0), 20), "steel", 0xE0E4E4), (join(rod((-0.11, 0.09, 0), (0.11, 0.09, 0), 0.013), rod((-0.1, 0.03, 0), (-0.1, 0.09, 0), 0.011), rod((0.1, 0.03, 0), (0.1, 0.09, 0), 0.011)), "steel", 0xE8C050)]


def lever(size, tint):
    """Pivots at the origin, handle up; its plate lies in the z = 0 plane."""
    return [(join(rod((0, 0, 0.05), (0, 0.24, 0.09), 0.013), turned([(1e-3, -0.035), (0.027, -0.02), (0.03, 0.01), (0.02, 0.035), (1e-3, 0.04)], (0, 0.26, 0.093), 10)), "plastic", 0xD0402C), (rod((-0.035, 0, 0.05), (0.035, 0, 0.05), 0.026, 10), "steel", 0xFFFFFF)]


def lever_plate(size, tint):
    return [(bev((0.17, 0.3, 0.035), (0, -0.15, 0.0175), 0.012), "steel", 0x8A9294), (bev((0.03, 0.24, 0.01), (0, -0.12, 0.034), 0.003), "plastic", 0x101010)] + [(turned([(0.011, 0), (0.008, 0.006), (1e-3, 0.007)], (0, 0, 0), 6).moved(rot("x", np.pi / 2), (x, y, 0.035)), "steel", 0xD0D8D8) for x in (-0.065, 0.065) for y in (-0.125, 0.125)]


def strap(size, tint):
    return [(bev((0.05, 0.012, 0.56), (0, 0, 0), 0.004), "fabric", 0xD8622C), (bev((0.075, 0.025, 0.08), (0, 0.006, 0), 0.008), "plastic", 0x1C1E20)]


def chain(size, tint):
    out = [(ring((0, -0.022 * k * 1.55, 0), 0.016, 0.0045, "x" if k % 2 else "z", 8, 4), "steel", 0xE0D8C8) for k in range(14)]
    return out + [(turned([(1e-3, 0), (0.022, 0.01), (0.026, 0.05), (0.012, 0.085), (1e-3, 0.09)], (0, -0.56, 0), 10), "wood", 0xC04030)]


def wheel(size, tint):
    """Faces +y; spins about it."""
    out = [(ring((0, 0.07, 0), 0.15, 0.016, "y", 24, 7), "paint", 0xC83C2C), (turned([(0.035, 0.04), (0.035, 0.09), (1e-3, 0.095)], (0, 0, 0), 10), "steel", 0xD8D8D0)]
    return out + [(rod((0, 0.07, 0), (np.cos(a) * 0.15, 0.07, np.sin(a) * 0.15), 0.011, 6), "paint", 0xC83C2C) for a in np.linspace(0, 2 * np.pi, 6)[:-1]] + [(rod((0, -0.06, 0), (0, 0.05, 0), 0.02, 8), "steel", 0xD8D8D0)]


def alarm(size, tint):
    return [(bev((0.2, 0.2, 0.05), (0, -0.1, 0.025), 0.014), "paint", 0xC82A20), (face_uv(quad(0.15, 0.15, (0, 0, 0.052)), "alarm"), SIGN, 0xFFFFFF)]


def lock(size, tint):
    return [(bev((0.09, 0.2, 0.02), (0, -0.1, 0.01), 0.006), "steel", 0xE0C878), (rod((0, -0.04, 0.018), (0, -0.04, 0.03), 0.018, 10), "steel", 0x40382C), (join(rod((0, 0.045, 0.015), (0, 0.045, 0.05), 0.012), rod((0, 0.045, 0.05), (0.09, 0.045, 0.05), 0.011)), "steel", 0xF0D890)]


def crank(size, tint):
    """Turns about z."""
    return [(join(rod((0, 0, -0.05), (0, 0, 0.05), 0.03, 10), rod((0, 0, 0.04), (0, 0.3, 0.05), 0.02, 8)), "steel", 0xC0C4C4), (rod((0, 0.3, 0.05), (0, 0.3, 0.19), 0.022, 9), "wood", 0xC89858)]


def pin_ring(size, tint):
    return [(ring((0, 0, 0.16), 0.17, 0.028, "z", 22, 7), "steel", 0xC08050), (rod((0, 0.0, -0.25), (0, 0, 0.0), 0.06, 12), "steel", 0x9A6A48), (ring((0, 0.0, 0.0), 0.075, 0.028, "z", 14, 6), "steel", 0xA87850)]


def keys(size, tint):
    out = [(ring((0, 0.012, 0), 0.032, 0.0035, "y", 16, 5), "steel", 0xF0E0B0)]
    for k, a in enumerate((0.2, 1.2, 2.1)):
        d = np.array([np.cos(a), 0, np.sin(a)])
        l = 0.075 + 0.01 * k
        out.append((join(ring(d * 0.043 + (0, 0.006 + 0.005 * k, 0), 0.013, 0.004, "y", 10, 5), rod(d * 0.056 + (0, 0.006 + 0.005 * k, 0), d * (0.056 + l) + (0, 0.006 + 0.005 * k, 0), 0.0042, 6), bev((0.014, 0.005, 0.02), d * (0.045 + l) + np.array([0, 0.0035 + 0.005 * k, 0]) + np.array([-d[2], 0, d[0]]) * 0.01, 0.001, -a)), "steel", [0xE8C860, 0xD8DCE0, 0xE0A860][k]))
    return out + [(bev((0.045, 0.006, 0.075), (-0.055, 0.002, 0.0), 0.002, 0.4), "plastic", 0xD04030)]


def fish(size, tint):
    b = Body()
    b.add(limb([(0.09, 0, 0), (0.03, 0, 0), (-0.07, 0, 0)], [0.012, 0.028, 0.011], (1, 1, 0.55)), "x", 0.01)
    b.add(limb([(-0.07, 0, 0), (-0.115, 0.028, 0)], [0.009, 0.008], (1, 1, 0.3)), "x", 0.006)
    b.add(limb([(-0.07, 0, 0), (-0.115, -0.028, 0)], [0.009, 0.008], (1, 1, 0.3)), "x", 0.006)
    b.add(limb([(0.01, 0.024, 0), (-0.03, 0.03, 0)], [0.008, 0.005], (1, 1.2, 0.3)), "x", 0.004)
    v, t = polygonise(b.field, (-0.14, -0.05, -0.03), (0.12, 0.05, 0.03), 0.005, 300)
    m = Mesh(v, t, None, gradient(b.field, v)).moved(rot("x", np.pi / 2 * 0.86))
    return [(m, "steel", 0xB8CCDC), (join(*[turned([(1e-3, -0.004), (0.0065, 0), (1e-3, 0.004)], (0.072, s * 0.0135, 0.004), 6) for s in (-1, 1)]), "plastic", 0x080808)]


def shoe(size, tint):
    b = Body()
    b.add(limb([(-0.09, 0.05, 0), (0.0, 0.045, 0), (0.1, 0.03, 0)], [0.042, 0.04, 0.034], (1, 0.95, 0.95)), "x")
    b.add(egg((0.115, 0.028, 0), (0.05, 0.028, 0.04)), "x", 0.02)
    b.add(limb([(-0.09, 0.06, 0), (-0.09, 0.1, 0)], [0.042, 0.039]), "x", 0.03)
    b.cut(limb([(-0.09, 0.07, 0), (-0.06, 0.15, 0)], [0.028, 0.045]), 0.01)
    v, t = polygonise(b.field, (-0.16, -0.01, -0.06), (0.19, 0.16, 0.06), 0.009, 600)
    return [(Mesh(v, t, None, gradient(b.field, v)), "plastic", 0x2A2220), (bev((0.29, 0.016, 0.082), (0.015, 0, 0), 0.007), "plastic", 0x120F0E), (bev((0.07, 0.018, 0.07), (-0.095, -0.014, 0), 0.005), "plastic", 0x120F0E)] + [(rod((0.02 + 0.025 * k, 0.083 - 0.008 * k, -0.02), (0.03 + 0.025 * k, 0.083 - 0.008 * k, 0.02), 0.0035, 5), "fabric", 0xC8C0B0) for k in range(3)]


def spoon(size, tint):
    s = turned([(1e-3, 0), (0.017, 0.0035), (0.022, 0.009), (0.0205, 0.0095), (0.015, 0.005), (1e-3, 0.0022)], (0, 0, 0), 14).moved(np.diag([1.35, 1, 1]), (0.085, 0, 0))
    return [(s, "steel", 0xFFFFFF), (tube([(0.058, 0.007, 0), (0.0, 0.013, 0), (-0.09, 0.008, 0)], [0.0045, 0.004, 0.0065], 6, flat=0.55), "steel", 0xFFFFFF)]


def duck(size, tint):
    b = Body()
    b.add(egg((-0.005, 0.045, 0), (0.07, 0.045, 0.053)), "x")
    b.add(limb([(-0.05, 0.055, 0), (-0.085, 0.082, 0)], [0.028, 0.008]), "x", 0.02)
    b.add(egg((0.035, 0.108, 0), (0.037, 0.035, 0.034)), "x", 0.02)
    b.add(egg((-0.01, 0.055, 0.047), (0.038, 0.02, 0.012), 0.2), "x", 0.01, True)
    v, t = polygonise(b.field, (-0.1, -0.01, -0.07), (0.08, 0.15, 0.07), 0.007, 700)
    bill = turned([(1e-3, -0.009), (0.019, -0.002), (0.019, 0.003), (1e-3, 0.011)], (0.074, 0.101, 0), 10)
    eyes = [turned([(1e-3, -0.006), (0.006, 0), (1e-3, 0.006)], (0.058, 0.119, z), 6) for z in (-0.021, 0.021)]
    return [(Mesh(v, t, None, gradient(b.field, v)), "plastic", 0xF6CC1C), (bill, "plastic", 0xE8702C), (join(*eyes), "plastic", 0x080808)]


def jar(size, tint):
    return [(turned([(0.055, 0.155), (0.07, 0.157), (0.07, 0.185), (0.06, 0.19), (1e-3, 0.19)], (0, 0, 0), 16), "steel", 0xD83A2C), (turned([(1e-3, 0.002), (0.066, 0.002), (0.072, 0.012), (0.072, 0.125), (0.058, 0.155)], (0, 0, 0), 16), "steel", 0xBFD8D4)]


def bowl(size, tint):
    """The glass, worn upside down. Drawn as glass by the game."""
    return [(turned([(0.155, 0.0), (0.162, 0.012), (0.2, 0.09), (0.205, 0.17), (0.17, 0.26), (0.1, 0.305), (1e-3, 0.32)], (0, 0, 0), 24), GLASS, 0xFFFFFF)]


def coin(size, tint):
    return [(turned([(1e-3, -0.006), (0.036, -0.006), (0.046, -0.008), (0.05, -0.005), (0.05, 0.005), (0.046, 0.008), (0.036, 0.006), (1e-3, 0.006)], (0, 0, 0), 22).moved(rot("x", np.pi / 2)), "steel", 0xF0C050), (join(*[bent([(np.cos(a) * 0.012, np.sin(a) * 0.012, s * 0.0075), (np.cos(a + 0.4) * 0.027, np.sin(a + 0.4) * 0.027, s * 0.0075)], 0.0035, 4) for a in np.linspace(0, 2 * np.pi, 9)[:-1] for s in (-1, 1)]), "steel", 0xFFD870)]


def torch(size, tint):
    """Points along -z."""
    q = turned([(1e-3, 0), (0.021, 0), (0.0225, 0.01), (0.0225, 0.13), (0.034, 0.165), (0.034, 0.19), (0.029, 0.19), (1e-3, 0.18)], (0, 0, 0), 14).moved(rot("x", -np.pi / 2), (0, 0, 0.07))
    return [(q, "plastic", 0x1C1F22), (disc(0.028, (0, 0, 0), 12).moved(rot("x", -np.pi / 2), (0, 0, -0.114)), GLOW, 0xFFF0C8), (ring((0, 0, -0.105), 0.034, 0.0035, "z", 14, 5), "steel", 0xD0A030)]


def umbrella(size, tint):
    out = [(rod((0, -0.75, 0), (0, 0.2, 0), 0.009, 6), "steel", 0x606060), (bent([(0, -0.75, 0), (0, -0.83, 0.02), (0, -0.85, 0.06), (0, -0.81, 0.09)], 0.013, 6), "wood", 0x8A5A34)]
    n = 8
    V, T = [(0, 0.19, 0)], []
    for r, y in ((0.28, 0.14), (0.52, 0.0)):
        for k in range(n * 2):
            a = k / (n * 2) * 6.283
            q = 1 if k % 2 == 0 else 0.93
            V.append((np.cos(a) * r * q, y + (0 if k % 2 == 0 else 0.018), np.sin(a) * r * q))
    m = n * 2
    for k in range(m):
        j = (k + 1) % m
        T += [(0, 1 + j, 1 + k), (1 + k, 1 + j, 1 + m + j), (1 + k, 1 + m + j, 1 + m + k)]
    c = Mesh(np.array(V), T)
    return out + [(c, "fabric", 0x20303C), (Mesh(c.v - (0, 0.004, 0), c.t[:, ::-1], None, -c.n), "fabric", 0x182430)]


def blades(size, tint):
    """A fan, turning about y, 0.31 to its tips."""
    out = [(turned([(1e-3, -0.05), (0.06, -0.04), (0.06, 0.04), (1e-3, 0.055)], (0, 0, 0), 14), "steel", 0x808888)]
    for a in np.linspace(0, 2 * np.pi, 6)[:-1]:
        q = np.linspace(0, 1, 6)
        P_ = np.array([[(0.05 + 0.26 * u, (w - 0.5) * 0.09, (w - 0.5) * (0.11 + 0.1 * u) + 0.05 * u) for u in q] for w in (0, 1)])
        N_ = np.tile(np.array([0, 0.8, -0.6]), (2, 6, 1))
        m = grid(P_, N_, np.zeros((2, 6, 2)))
        back = Mesh(m.v - (0, 0.004, 0), m.t[:, ::-1], None, -m.n)
        out.append((join(m, back).moved(rot("y", a)), "steel", 0xB0B8BC))
    return out


PROPS = {"sign": sign, "coral-stand": coral_stand, "bones": bones, "tap": tap, "stove": stove, "pan": pan, "fridge": fridge, "bucket": bucket, "mop": mop, "hoard": hoard, "igloo": igloo, "till": till, "fishbowl": fishbowl, "lamp": lamp, "stock": stock, "plush-bin": plush_bin, "postcards": postcards, "fountain": fountain, "boiler": boiler, "pump": pump, "standpipe": standpipe, "reef": reef, "wreck": wreck, "fish-crate": fish_crate, "tower": tower, "cooler": cooler, "fish-sign": fish_sign, "winch": winch, "quay-lamp": quay_lamp, "roof-lamp": roof_lamp, "crane": crane, "crate": crate, "van": van, "boat": boat}
MOVING = {"hatch": hatch, "lever": lever, "lever-plate": lever_plate, "strap": strap, "chain": chain, "wheel": wheel, "alarm": alarm, "lock": lock, "crank": crank, "ring": pin_ring, "keys": keys, "fish": fish, "shoe": shoe, "spoon": spoon, "duck": duck, "jar": jar, "bowl": bowl, "coin": coin, "torch": torch, "umbrella": umbrella, "blades": blades, "mop": mop}

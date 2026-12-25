"""Puts Tidewick together: streets, houses, props and rooms, shaded and cut into pieces the game can load.

  python town.py <layout.json> <out folder>
"""

import json
import sys
import time

import houses as H
import interiors as I
import numpy as np
from field import fbm, smooth
from kit import *
from props import IRON, PROPS, stone
from trace import Tree, shade

RAW = {}


def put(m, p):
    return m.scale(p.get("s", 1)).turn(p.get("t", 0)).move(p["x"], p["y"], p["z"])


def flat(x0, x1, z0, z1, y, layer, tint=None, step=1.0, amp=0.006, seed=0, tile=None):
    nx, nz = max(1, round((x1 - x0) / step)), max(1, round((z1 - z0) / step))
    m = sheet(lambda u, v: np.stack([x0 + (x1 - x0) * u, np.full_like(u, y), z0 + (z1 - z0) * v], 1), nx, nz, layer, tint)
    edge = (np.abs(m.v[:, 0] - x0) > 1e-3) & (np.abs(m.v[:, 0] - x1) > 1e-3) & (np.abs(m.v[:, 2] - z0) > 1e-3) & (np.abs(m.v[:, 2] - z1) > 1e-3)
    m.v[:, 1] += fbm(m.v * 0.35 + 5, 2, seed) * amp * edge
    m.n = normals(m.v, m.t)
    if m.n[:, 1].mean() < 0:
        m.t, m.n = m.t[:, ::-1], -m.n
    num, size = LAYERS[layer]
    size = tile or size
    m.uv = np.stack([m.v[:, 0], -m.v[:, 2]], 1).astype(F) / size
    m.lay[:] = num
    d = fbm(m.v * 0.45, 4, 11 + seed)
    return over(m, "gravel" if layer != "slab" else "moss", smooth(0.25, 0.9, d) * 0.7)


def kerbs(x0, x1, z, y0, y1, seed, wide=0.16, inward=1, wet=False):
    """A run of worn kerbstones along x, their face at z."""
    r = np.random.default_rng(seed)
    out = []
    x = x0
    while x < x1 - 0.05:
        L = min(r.uniform(0.7, 1.05), x1 - x)
        if x1 - x - L < 0.3:
            L = x1 - x
        b = box(x + 0.004, x + L - 0.004, y0, y1, z, z + wide * inward, "stone", rgb("#b3aa9a") * r.uniform(0.85, 1.12), 0.018, 0.9)
        if wet:
            b = dice(b, 0.11)
            q = fbm(b.v * 9, 4, seed)
            # Chips and dips on the face the water runs by, never standing proud.
            b.v -= b.n * (np.maximum(0, q * 0.012 + 0.004) + smooth(0.55, 0.2, np.abs(fbm(b.v * 3.1, 3, 5))) * 0.004)[:, None]
            b.n = normals(b.v, b.t)
            b = over(b, "moss", smooth(y0 + 0.14, y0 + 0.02, b.v[:, 1] + q * 0.05) * 0.9)
        else:
            b = over(b, "moss", 0.15)
        out.append(b)
        x += L
    return join(out)


def streets():
    out = {}
    R, P = 1.2, 1.32
    S = []
    S.append(flat(-14, 14, -2, 29.3, R, "setts", None, 1.0))
    # Fish Street, yards and quay behind the kerbs.
    S.append(flat(-46, -14, 10.52, 17, R, "setts", None, 1.0, seed=1))
    S.append(flat(-46, -14, 18.4, 29.3, R, "setts", None, 1.2, seed=2))
    S.append(flat(-46, -14, -2, 9, R, "gravel", None, 2, seed=3))
    S.append(flat(-46, -14.0, 9, 9.84, P, "slab", None, 0.42, 0.003, seed=4))
    S.append(kerbs(-46, -14, 17, 0.9, P, 5, 0.18))
    S.append(flat(-46, -14, 17.18, 18.4, P, "slab", None, 0.6, seed=5))
    S.append(kerbs(-46, -14, 18.4, 0.9, P, 6, 0.02, -1))
    # Rope Walk.
    S.append(flat(14, 50, 10.36, 17, R, "setts", None, 1.0, seed=6))
    S.append(flat(14, 50, 18.4, 29.3, R, "setts", None, 1.2, seed=7))
    S.append(flat(14, 50, -2, 9, R, "gravel", None, 2, seed=8))
    S.append(flat(14, 50, 9, 10.2, P, "slab", None, 0.6, seed=9))
    S.append(kerbs(14, 50, 10.36, 0.9, P, 10, 0.16, -1))
    S.append(kerbs(14, 50, 17, 0.9, P, 11, 0.18))
    S.append(flat(14, 50, 17.18, 18.4, P, "slab", None, 0.6, seed=12))
    # The quay's coping and its wall down to the harbour bed.
    r = np.random.default_rng(3)
    q = []
    x = -46.0
    while x < 50:
        L = min(r.uniform(1.0, 1.6), 50 - x)
        q.append(box(x + 0.006, x + L - 0.006, 0.86, R + 0.004, 29.3, 30.04, "stone", rgb("#a59c8c") * r.uniform(0.88, 1.1), 0.03, 1.4))
        x += L
    w = H.wall(96, 0.9, [], "rubble", "#7f7f7f", 1, y0=-4).move(2, 0, 30)
    w = dice(w, 2.2)
    w = over(w, "moss", smooth(0.5, -0.6, w.v[:, 1] + fbm(w.v, 3, 2) * 0.5) * 0.95)
    q.append(w)
    for i in range(5):
        q.append(box(-6 - i * 0.02, -3, -3.4, 0.9 - i * 0.42, 30, 30.5 + i * 0.45, "stone", "#a59c8c", 0.02))
    # Iron rings and tyres along the wall.
    for x in range(-40, 48, 11):
        m = PROPS["rowboat"] if False else None
        a = np.linspace(0, 2 * np.pi, 19)
        q.append(tube(np.stack([x + np.cos(a) * 0.32, 0.35 + np.sin(a) * 0.32, np.full(19, 30.14)], 1), 0.1, "smooth", "#1f2224", 8))
    S.append(join(q))
    out["streets"] = join(S)
    # The gutter itself: a silt bed between wet stone banks.
    g = []
    bed = sheet(lambda u, v: np.stack([-46 + 32 * u, np.full_like(u, 1.0), 10 + 0.36 * v], 1), 300, 6, "gravel", "#8a8076")
    if bed.n[:, 1].mean() < 0:
        bed.t, bed.n = bed.t[:, ::-1], -bed.n
    e = fbm(bed.v * 11, 4, 3)
    bed.v[:, 1] += np.minimum(0.004, e * 0.007 - 0.002)
    wash = smooth(-19.45, -19.7, bed.v[:, 0]) * smooth(-23.7, -23.3, bed.v[:, 0])
    bed.v[:, 1] -= wash * 0.05
    bed.n = normals(bed.v, bed.t)
    if bed.n[:, 1].mean() < 0:
        bed.n = -bed.n
    bed.uv = np.stack([bed.v[:, 0], -bed.v[:, 2]], 1).astype(F) / 0.5
    g.append(over(bed, "sand", smooth(0.0, 0.5, e) * 0.8))
    g.append(kerbs(-46, -14, 10.0, 0.9, P, 21, 0.16, -1, True))
    g.append(kerbs(-46, -14, 10.36, 0.9, R, 22, 0.16, 1, True))
    g.append(box(-14.3, -14, 0.6, 1.2, 10, 10.36, "stone", "#a59c8c", 0.02))
    r = np.random.default_rng(9)
    # Grit, twigs, seeds and grass in the cracks: a landscape, seen from low enough.
    for i in range(150):
        s = r.uniform(0.005, 0.016)
        z = 10.0 + (r.uniform(0.0, 0.05) if r.random() < 0.5 else 0.36 - r.uniform(0.0, 0.05))
        g.append(stone((s, s * 0.7, s), i % 7, "rock", ["#a79c8c", "#8d9499", "#a88673", "#6f6a63"][i % 4], 1, 0.2, 0.12).move(r.uniform(-43, -14.5), 1.0 + s * 0.2, z))
    for i in range(60):
        x, side = r.uniform(-45, -14.4), r.integers(3)
        z, y = [(9.99, P), (10.37, R), (r.uniform(9.1, 9.8), P)][side]
        g.append(grass(9, 0.07, r).move(x, y - 0.012, z))
    for i in range(26):
        L = r.uniform(0.05, 0.14)
        a = r.uniform(0, 6.3)
        g.append(tube([(-L / 2, 0.004, 0), (0, 0.008, 0.004), (L / 2, 0.004, 0)], 0.0028, "rough", "#8d7256", 5, 0.1).turn(a).move(r.uniform(-44, -14.5), 1.002, r.uniform(10.05, 10.31)))
    from props import deadleaf

    for i in range(22):
        g.append(deadleaf(r.uniform(0.06, 0.12), r, ["#8a5a2b", "#a8762e", "#7d6a33", "#a34a2a"][i % 4], 0.3).turn(r.uniform(0, 6.3)).move(r.uniform(-44, -14.5), [1.33, 1.21, 1.004][i % 3], [r.uniform(9.2, 9.9), r.uniform(10.5, 11.5), r.uniform(10.04, 10.32)][i % 3]))
    out["gutter"] = join(g)
    return out


def grass(n, h, r, tint="#5f8a3a"):
    V, T, C, U = [], [], [], []
    for _ in range(n):
        a = r.uniform(0, 6.28)
        d = np.array([np.cos(a), 0, np.sin(a)])
        s = np.array([-d[2], 0, d[0]])
        p = d * r.uniform(0, h * 0.25)
        k = h * r.uniform(0.5, 1.1)
        b = k * 0.05
        lean = r.uniform(0.15, 0.6)
        i = len(V)
        V += [p - s * b, p + s * b, p + d * k * lean * 0.4 + [0, k * 0.6, 0] + s * b * 0.6, p + d * k * lean * 0.4 + [0, k * 0.6, 0] - s * b * 0.6, p + d * k * lean + [0, k * 0.95, 0]]
        for a_, b_, c_ in ((0, 1, 2), (0, 2, 3), (3, 2, 4)):
            T += [(i + a_, i + b_, i + c_), (i + b_, i + a_, i + c_)]
        c = rgb(tint) * r.uniform(0.7, 1.5)
        C += [c * 0.55, c * 0.55, c, c, c * 1.3]
        U += [(0, 0), (0.02, 0), (0.02, 0.1), (0, 0.1), (0.01, 0.2)]
    m = M(V, T, np.tile([0.0, 1.0, 0.0], (len(V), 1)), U, C)
    m.lay[:] = LAYERS["leaf"][0]
    return m


def highstreet():
    out = []
    y = lambda z: 1.2 + 5 * np.clip((z + 2) / -48, 0, 1)

    def road(u, v):
        z = -2 - 48.6 * v
        return np.stack([-3.2 + 6.4 * u, y(z) + 0.05 * np.sin(u * np.pi) * smooth(0, 0.04, v), z], 1)

    m = sheet(road, 7, 50, "setts")
    if m.n[:, 1].mean() < 0:
        m.t, m.n = m.t[:, ::-1], -m.n
    m.uv = np.stack([m.v[:, 0], -m.v[:, 2]], 1).astype(F) / 2
    out.append(over(m, "gravel", smooth(0.25, 0.9, fbm(m.v * 0.5, 4, 3)) * 0.7))
    r = np.random.default_rng(6)
    for s in (-1, 1):
        z = -2.0
        while z > -50:
            L = r.uniform(0.7, 1.0)
            z1 = max(-50, z - L)
            b = box(s * 3.2, s * 3.36, -0.4, 0.12, -L / 2 + 0.004, L / 2 - 0.004, "stone", rgb("#b3aa9a") * r.uniform(0.86, 1.1), 0.018, 0.9)
            mid = (z + z1) / 2
            b.v[:, 1] += -(b.v[:, 2]) * 5 / 48
            out.append(b.move(0, y(mid), mid))
            z = z1

        def pave(u, v, s=s):
            z = -2 - 48 * v
            return np.stack([s * (3.36 + 1.16 * u), y(z) + 0.118 + 0 * u, z], 1)

        p = sheet(pave, 2, 60, "slab")
        if p.n[:, 1].mean() < 0:
            p.t, p.n = p.t[:, ::-1], -p.n
        p.uv = np.stack([p.v[:, 0], -p.v[:, 2]], 1).astype(F) / 1.7
        out.append(over(p, "moss", smooth(0.3, 0.9, fbm(p.v * 0.8, 4, 4)) * 0.7))
    return join(out)


def land(lay):
    """Hills, green, beach and seabed, from the same heights the rules use."""
    L = lay["land"]
    Y = np.array(L["y"], F)
    nz, nx = Y.shape
    xs = L["x0"] + np.arange(nx) * L["step"]
    zs = L["z0"] + np.arange(nz) * L["step"]
    X, Z = np.meshgrid(xs, zs)
    V = np.stack([X, Y, Z], -1).reshape(-1, 3).astype(F)
    T = []
    for j in range(nz - 1):
        for i in range(nx - 1):
            x, z = xs[i], zs[j]
            # Leave out what the streets, the bakery and the houses cover.
            if -46 <= x < 50 and -2 <= z < 30:
                continue
            if -4 <= x < 4 and -50 <= z < -2:
                continue
            if -14 <= x < -4 and -10 <= z < 0:
                continue
            a = j * nx + i
            T += [(a, a + nx, a + 1), (a + 1, a + nx, a + nx + 1)]
    m = M(V, T, normals(V, np.array(T)))
    if m.n[:, 1].mean() < 0:
        m.t, m.n = m.t[:, ::-1], -m.n
    use, inv = np.unique(m.t, return_inverse=True)
    m = M(m.v[use], inv.reshape(-1, 3), m.n[use])
    x, y, z = m.v.T
    q = fbm(m.v * 0.12, 4, 2)
    beach = (x < -45) & (y < 3.4) | (y < 0.4)
    m.uv = np.stack([x, -z], 1).astype(F) / 2.0
    m.lay[:] = LAYERS["grass"][0]
    m.lb[:] = LAYERS["sand"][0]
    m.mx = np.where(beach, smooth(3.4, 2.0, y + q), smooth(0.45, 0.9, q) * 0.4 * (z > -50)).astype(F)
    m.mx = np.maximum(m.mx, smooth(0.7, 0.2, y))
    steep = smooth(0.92, 0.75, m.n[:, 1]) * (x > 48)
    m.lb[steep > 0.3] = LAYERS["rock"][0]
    m.mx = np.maximum(m.mx, steep).astype(F)
    m.col *= (0.92 + 0.2 * q)[:, None]
    # Trodden path across the green, from the street to the lychgate and Signal House.
    d1 = np.maximum(np.abs(x) - 1.6, 0) + np.maximum(np.maximum(-69 - z, z + 50), 0)
    d2 = np.abs(z + 52.5 + np.sin(x * 0.2)) + np.maximum(np.maximum(-x, x - 30), 0) * 1.0
    p = smooth(1.6, 0.2, np.minimum(d1, d2) + q * 0.5)
    k = p > 0.05
    m.lb[k] = LAYERS["gravel"][0]
    m.mx[k] = p[k]
    return m


def hills():
    """What's beyond: a ring of low hills inland and headlands either side, open sea to the south."""
    out = []
    r = np.random.default_rng(5)

    def f(u, v):
        a = np.radians(-28) + u * np.radians(236)
        R = 96 + v * 420
        x, z = np.cos(a) * R, -np.sin(a) * R * 0.95
        n = fbm(np.stack([x * 0.011, z * 0.011, x * 0], 1), 4, 9)
        y = 5 + smooth(0, 0.5, v) * (26 + n * 30) * (0.45 + 0.55 * np.sin(np.clip(u, 0, 1) * np.pi) ** 0.8) - smooth(0.12, 0, u) * 22 - smooth(0.88, 1, u) * 22
        return np.stack([x, y - 3 * (v < 0.01), z], 1)

    m = sheet(f, 90, 16, "grass")
    if m.n[:, 1].mean() < 0:
        m.t, m.n = m.t[:, ::-1], -m.n
    # Fields: patches of slightly different green, hedges between.
    from field import cells

    a, b = cells(m.v * np.array([0.022, 0, 0.022]) + 3, 4)
    q = fbm(np.floor(m.v * 0.03), 1, 3)
    m.col[:] = np.array([0.5, 0.52, 0.42]) * (0.85 + 0.45 * q[:, None]) * smooth(0.0, 0.08, b - a)[:, None] ** 0.35
    m.uv = np.stack([m.v[:, 0], -m.v[:, 2]], 1).astype(F) / 9
    out.append(over(m, "rock", smooth(4, -2, m.v[:, 1])))
    for i in range(46):
        k = r.integers(len(m.v))
        p = m.v[k]
        if p[1] < 8 or np.hypot(p[0], p[2]) > 330:
            continue
        s = r.uniform(2.5, 5)
        c = lump(lambda d: d * np.array([1.5, 1, 1.3]) * s + d * s * 0.35 * fbm(d * 2 + i, 3, i)[:, None], "leaf", rgb("#3f6334") * r.uniform(0.8, 1.2), 2, 5)
        out.append(c.move(p[0], p[1] + s * 0.4, p[2]))
    return join(out)


def walls():
    out = []
    y = 6.2
    r = np.random.default_rng(4)
    for x0, x1, z0, z1 in ((-16, -2, -57.4, -57), (2, 16, -57.4, -57), (-16.4, -16, -92, -57), (16, 16.4, -92, -57)):
        b = dice(box(x0, x1, y - 1, y + 0.86, z0, z1, "rubble", PLAIN, 0.03), 1.3)
        out.append(over(b, "moss", smooth(0.2, 0.8, fbm(b.v * 1.1, 4, 3)) * 0.9))
        L = max(x1 - x0, z1 - z0)
        t = 0.0
        while t < L:
            w = r.uniform(0.35, 0.6)
            along = x1 - x0 > z1 - z0
            c = [x0 + t, min(x1, x0 + t + w), z0 - 0.05, z1 + 0.05] if along else [x0 - 0.05, x1 + 0.05, z0 + t, min(z1, z0 + t + w)]
            out.append(box(c[0] + 0.01, c[1] - 0.01, y + 0.84, y + 1.0 + r.uniform(-0.02, 0.03), c[2], c[3], "stone", rgb("#9d978a") * r.uniform(0.85, 1.1), 0.03))
            t += w
    # The lychgate.
    for x in (-1.8, 1.8):
        for z in (-57.9, -56.5):
            out.append(box(x - 0.1, x + 0.1, y - 0.2, y + 2.5, z - 0.1, z + 0.1, "rough", "#8a6a4c", 0.02))
    from houses import pitch

    for t in (0, np.pi):
        out.append(pitch(4.4, 1.5, 1.2, "slate", PLAIN, 0, 8).turn(t).move(0, y + 3.7, -57.2))
    out.append(box(-2.0, 2.0, y + 2.4, y + 2.55, -57.95, -56.45, "rough", "#8a6a4c", 0.02))
    return join(out)


def breakwater():
    out = []
    r = np.random.default_rng(8)
    for x0, x1, z0, z1 in ((44, 50, 30, 68), (12, 44, 62, 68)):
        b = dice(box(x0, x1, -4, 1.3, z0, z1, "slab", "#7d776c", 0.05), 2.0)
        out.append(over(b, "moss", smooth(0.5, -0.5, b.v[:, 1] + fbm(b.v, 3, 1) * 0.5)))
        nx, nz = max(1, round((x1 - x0) / 2)), max(1, round((z1 - z0) / 2))
        for i in range(nx):
            for j in range(nz):
                a, c = x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz
                out.append(box(a + 0.012, a + (x1 - x0) / nx - 0.012, 1.28, 1.6 + r.uniform(-0.012, 0.0), c + 0.012, c + (z1 - z0) / nz - 0.012, "stone", rgb("#a59c8c") * r.uniform(0.82, 1.1), 0.04, 2.2))
    # Boulders at its foot.
    for i in range(46):
        s = r.uniform(0.6, 1.5)
        k = r.random()
        p = (r.uniform(12, 50), 68.6 + r.uniform(0, 1.6)) if k < 0.7 else (50.6 + r.uniform(0, 1.2), r.uniform(36, 68))
        m = stone((s, s * 0.8, s), i, "rock", "#7d766c", 2, 0.35, 1.8).move(p[0], r.uniform(-0.9, 0.1), p[1])
        out.append(over(m, "moss", smooth(0.3, -0.4, m.v[:, 1])))
    b = box(44, 50, 0.6, 1.62, 28.5, 30.3, "slab", "#a59c8c", 0.02)
    b.v[(b.v[:, 2] < 29) & (b.v[:, 1] > 1.0), 1] = 1.21
    out.append(b)
    return join(out)


def pier():
    out = []
    r = np.random.default_rng(2)
    x0, x1, z0, z1, y = 50, 87, 13, 35, 1.6
    holes = [(56, 24, 0.16), (66, 30, 0.16)]
    x = x0
    while x < x1 - 0.05:
        w = 0.3
        parts = [(z0, z1)]
        for hx, hz, hr in holes:
            if x < hx + hr and x + w > hx - hr:
                parts = [(z0, hz - hr), (hz + hr, z1)]
        for a, b in parts:
            n = max(1, round((b - a) / 5.5))
            for i in range(n):
                p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                out.append(box(x + 0.006, x + w - 0.006, y - 0.07, y - r.uniform(0, 0.006), p + 0.004, q - 0.004, "plank", rgb("#a3988a") * r.uniform(0.78, 1.15), 0.008))
        x += w
    # Knot-hole rims, joists, piles, cross braces.
    for hx, hz, hr in holes:
        a = np.linspace(0, 2 * np.pi, 21)
        out.append(tube(np.stack([hx + np.cos(a) * hr * 0.98, np.full(21, y - 0.02), hz + np.sin(a) * hr * 0.98], 1), 0.03, "rough", "#8a6a4c", 7, 0.2))
    for z in np.arange(z0 + 0.6, z1, 2.6):
        out.append(box(x0, x1, y - 0.25, y - 0.07, z - 0.08, z + 0.08, "rough", "#7d6a55", 0.015))
    for bx0, bx1, bz0, bz1 in ((55, 67, 23.8, 24.2), (65.8, 66.2, 24.2, 30.6), (58, 58.4, 18, 23.8)):
        b = dice(box(bx0, bx1, y - 0.72, y - 0.5, bz0, bz1, "rough", "#8a745c", 0.02, 0.8), 0.5)
        out.append(over(b, "moss", smooth(0.3, 0.8, fbm(b.v * 3, 3, 3)) * 0.8))
    for x in np.arange(52, 86.5, 5.6):
        for z in (15, 24, 33):
            p = dice(tube([(x, -4.5, z), (x, y - 0.25, z)], 0.2, "rough", "#7d6a55", 12), 0.9)
            out.append(over(p, "moss", smooth(0.4, -0.3, p.v[:, 1] + fbm(p.v * 2, 3, 1) * 0.3)))
        out.append(tube([(x, -1.5, 15), (x, 1.0, 24)], 0.07, "rough", "#7d6a55", 6))
        out.append(tube([(x, 1.0, 24), (x, -1.5, 33)], 0.07, "rough", "#7d6a55", 6))
    # Railings with lights strung along them.
    for ax, a0, a1, c in (("x", x0, x1, z0 + 0.1), ("x", x0, x1, z1 - 0.1), ("z", z0, z1, x1 - 0.1)):
        n = round((a1 - a0) / 2.2)
        at = lambda t, h: (a0 + (a1 - a0) * t, y + h, c) if ax == "x" else (c, y + h, a0 + (a1 - a0) * t)
        for h, rad in ((0.95, 0.045), (0.5, 0.025)):
            out.append(tube([at(0, h), at(1, h)], rad, "board", "#e9e2d0", 7))
        for i in range(n + 1):
            out.append(tube([at(i / n, 0), at(i / n, 1.02)], 0.05, "board", "#e9e2d0", 6))
            if i < n and i % 2 == 0:
                b = ball(0.055, 1).move(*at((i + 0.5) / n, 1.02))
                paint(b, "glass", np.array([1, 0.82, 0.45]))
                out.append(b)
    ramp = box(47.2, 50.1, 0.6, 1.24, 11, 18, "plank", "#a3988a", 0.01)
    ramp.v[(ramp.v[:, 0] > 49) & (ramp.v[:, 1] > 1), 1] = y
    out.append(ramp)
    for i, (a, b) in enumerate(((50.0, 51.3), (51.3, 52.6))):
        out.append(over(box(a + 0.01, b - 0.01, -4, 0.25, 10.9, 12.9, "stone", "#a59c8c", 0.04, 1.6), "moss", 0.6))
    # The arch you walk in under.
    for z in (11.2, 17.8):
        out.append(box(49.7, 50.1, 0.8, 5.2, z - 0.2, z + 0.2, "board", "#24405e", 0.03))
        b = ball(0.28, 2).move(49.9, 5.45, z)
        paint(b, "metal", "#d6a548")
        out.append(b)
    a = np.linspace(0, np.pi, 26)
    for rr, c in ((3.3, "#b23a2a"), (2.95, "#f1ebdc")):
        out.append(tube(np.stack([np.full(26, 49.9), 5.0 + np.sin(a) * rr * 0.42, 14.5 + np.cos(a) * rr], 1), 0.12, "board", c, 8))
    for t in a[2:-2:2]:
        b = ball(0.08, 1).move(49.72, 5.0 + np.sin(t) * 3.12 * 0.42, 14.5 + np.cos(t) * 3.12)
        paint(b, "glass", np.array([1, 0.82, 0.45]))
        out.append(b)
    s = H.shopsign("TIDEWICK", 4.4, 0.62).turn(-np.pi / 2).move(49.66, 4.55, 14.5)
    out.append(s)
    return join(out)


def shaded(m, tree, far, rays=36, lift=2e-3):
    m.ao = shade(tree, m.v + m.n * lift, m.n, rays, far)
    return m


def split(m, cell):
    """Cut a long piece into lengths along x, so only the near one is drawn finely."""
    k = np.floor(m.v[m.t].mean(1)[:, 0] / cell).astype(int)
    out = []
    for c in np.unique(k):
        t = m.t[k == c]
        use, inv = np.unique(t, return_inverse=True)
        q = M(m.v[use], inv.reshape(-1, 3), m.n[use], m.uv[use], m.col[use], m.lay[use], m.lb[use], m.mx[use])
        q.ao = m.ao[use]
        out.append(q)
    return out


def save(folder, name, m, **info):
    np.savez(f"{folder}/{name}.npz", v=m.v.astype(F), t=m.t.astype(np.uint32), n=m.n.astype(F), uv=m.uv.astype(F), col=m.col.astype(F), lay=m.lay, lb=m.lb, mx=m.mx.astype(F), ao=m.ao.astype(F))
    RAW[name] = dict(tris=len(m.t), verts=len(m.v), lo=m.v.min(0).tolist(), hi=m.v.max(0).tolist(), **info)


def main(path, out):
    lay = json.load(open(path))
    t0 = time.time()
    say = lambda *a: print(f"{time.time() - t0:6.1f}", *a, flush=True)
    rooms = dict(bakery=I.bakery(), clock=put(I.clockroom(), dict(x=0, y=20, z=-72)), attic=put(I.atticroom(), dict(x=30, y=12, z=-62)), duck=put(I.duckroom(), dict(x=0, y=120, z=60)))
    skip = {"clockroom", "atticroom", "church", "lighthouse", "pier", "breakwater"}
    cells = {}
    far = {}
    for p in lay["props"]:
        if p["m"] in skip:
            continue
        f = PROPS[p["m"]]
        m = put(f(p["c"]) if "c" in p else f(), p)
        a = p["at"]
        if a in rooms:
            rooms[a] = rooms[a] + m
        else:
            key = a if a in ("gutter", "cove") else f"props{int(p['x'] // 34)}_{int(p['z'] // 34)}"
            cells.setdefault(key, []).append(m)
    say("props")
    s = streets()
    chunks = {"streets": s["streets"], "gutter": join([s["gutter"], *cells.pop("gutter")]), "highstreet": highstreet(), "land": land(lay), "hills": hills(), "walls": walls(), "breakwater": breakwater(), "pier": pier(), "cove": join(cells.pop("cove"))}
    for k, v in cells.items():
        chunks[k] = join(v)
    say("ground")
    lods = {}
    for h in lay["houses"]:
        for q in range(3):
            m = H.house(h, q)
            if q < 2:
                m = dice(m, 2.6 if q == 0 else 5)
            lods[(f"house_{h['id']}", q)] = put(m, h)
    for q in range(3):
        lods[("church", q)] = put(dice(H.church(q), [1.4, 3, 9][q]), dict(x=0, y=6.2, z=-72))
        lods[("lighthouse", q)] = put(dice(H.lighthouse(q), [1.2, 2.5, 9][q]), dict(x=16, y=1.6, z=65))
    say("houses")
    scene = [m for k, m in chunks.items() if k not in ("hills",)] + [m for (k, q), m in lods.items() if q == 0]
    v = np.concatenate([m.v for m in scene])
    b, T = 0, []
    for m in scene:
        T.append(m.t + b)
        b += len(m.v)
    tree = Tree(v, np.concatenate(T))
    say("tree", b, sum(len(x) for x in T))
    for k, m in chunks.items():
        if k == "gutter":
            m = shaded(m, tree, 0.22)
            for i, q in enumerate(split(m, 4.0)):
                save(out, f"gutter{i}", q, kind="tiny")
            say(k, len(m.t))
            continue
        reach = {"gutter": 0.22, "cove": 1.2, "land": 7}.get(k, 2.6)
        save(out, k, shaded(m, tree, reach), kind="ground" if k in ("streets", "highstreet", "land", "hills") else "part")
        say(k, len(m.t))
    for (k, q), m in lods.items():
        save(out, f"{k}.{q}", shaded(m, tree, 3.2, 24, [2e-3, 0.03, 0.08][q]), kind="house", lod=q)
    say("houses shaded")
    for k, m in rooms.items():
        m = dice(m, dict(bakery=0.7, clock=0.5, attic=0.9, duck=9)[k])
        save(out, f"room_{k}", shaded(m, Tree(m.v, m.t), dict(bakery=0.9, clock=0.8, attic=1.4, duck=1.6)[k]), kind="room", room=k)
        say(k, len(m.t))
    # Things that move, each about its own origin.
    def model(name, m, reach):
        save(out, f"m_{name}", shaded(m, Tree(m.v, m.t), reach), kind="model", model=name)

    from props import PROPS as Q

    many = dict(bottle=3, fishingboat=3, wagon=4, banner=4)
    for n in ("rollingpin crownwheel peg bob greatwheel buoy carousel rib squeaker bell whistle leaf toyarch toywall cake key washing bottle fishingboat paperboat engine wagon banner trunks handle anchor innsign clockhands pebble duckflat modeltable barrel crate parcel").split():
        for c in range(many.get(n, 1)):
            m = Q[n](c) if n in many or n == "pebble" else Q[n]()
            size = np.linalg.norm(m.v.max(0) - m.v.min(0))
            model(n + (str(c) if n in many else ""), m, size * 0.25)
    model("lighthousetoy", H.lighthouse(1), 3)
    model("bakerydoor", I.bakerydoor(), 0.3)
    model("catflap", I.catflap(), 0.1)
    json.dump(RAW, open(f"{out}/index.json", "w"))
    say("done", sum(r["tris"] for r in RAW.values()))


if __name__ == "__main__":
    main(*sys.argv[1:3])

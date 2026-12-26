#!/usr/bin/env python3
"""Everything that stands, hangs or walks in the valley.

  python props.py <raw folder>

props.glb: buildings, mills, masts, bells, the rustlers' airship, rocks. They
wear the tiling surfaces of ground.py: uv in metres, and the vertex colour's
alpha says which layer. plants.glb: trees, tufts and flowers, cut out of the
pictures drawn here (leaves.png). folk.glb: villagers, goats and deer, moved by
the shader: alpha says which part swings.
"""

import sys

from kit import *
from PIL import ImageDraw, ImageFilter

OUT = sys.argv[1]
rng = np.random.default_rng(11)
DRY, STONES, GRASS, CLIFF, SNOW, LITTER, PEBBLE, PLANK, PLASTER, WALL, ROOF, CANVAS, BARK = range(13)
SCALE = {PLANK: 1.6, PLASTER: 3.0, WALL: 2.4, ROOF: 2.6, CANVAS: 5.0, BARK: 1.5, CLIFF: 9.0, SNOW: 6.0, DRY: 4.0, GRASS: 4.0}


def skinned_in(m, layer, tint="#ffffff", shade=None):
    """Lay a tiling surface over a mesh by the way each face looks."""
    s = SCALE.get(layer, 3.0)
    f = m.t
    v = m.v[f].reshape(-1, 3)
    n = m.n[f].reshape(-1, 3)
    fn = unit(np.cross(m.v[f[:, 1]] - m.v[f[:, 0]], m.v[f[:, 2]] - m.v[f[:, 0]])).repeat(3, 0)
    k = np.abs(fn).argmax(1)
    u = np.where(k == 0, v[:, 2], v[:, 0])
    w = np.where(k == 1, v[:, 2], -v[:, 1])
    c = np.ones((len(v), 4), F)
    c[:, :3] = srgb(lin(tint))
    if shade is not None:
        c[:, :3] *= shade(v, n)[:, None]
    c[:, 3] = (layer + 0.5) / 16
    out = Mesh(v, np.arange(len(v)).reshape(-1, 3), np.stack([u, w], 1) / s, n, c)
    return weld(out)


def weld(m):
    key = np.round(np.concatenate([m.v * 2000, m.n * 60, m.uv * 2000, m.c * 255], 1)).astype(np.int64)
    _, i, j = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return Mesh(m.v[i], j.reshape(-1)[m.t], m.uv[i], m.n[i], m.c[i], None if m.w is None else m.w[i])


low = lambda y0, y1, k=0.55: lambda v, n: k + (1 - k) * smooth(y0, y1, v[:, 1])


def block(w, h, d, bevel=0.03, at=(0, 0, 0), top=1.0):
    """A box standing on y = 0, its edges knocked off. top < 1 narrows it upward."""
    b = min(bevel, w / 4, h / 4, d / 4)
    x, y, z = w / 2, h, d / 2
    q = []
    for sx in (-1, 1):
        for sy in (0, 1):
            for sz in (-1, 1):
                k = top if sy else 1
                X, Z = x * k, z * k
                Y = y if sy else 0
                iy = -b if sy else b
                q += [(sx * (X - b), Y, sz * (Z - b)), (sx * X, Y + iy, sz * (Z - b)), (sx * (X - b), Y + iy, sz * Z)]
    from scipy.spatial import ConvexHull

    q = np.array(q, F)
    hull = ConvexHull(q)
    t = hull.simplices.copy()
    n = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
    out = (n * (q[t].mean(1) - q.mean(0))).sum(1) < 0
    t[out] = t[out][:, ::-1]
    v = q[t].reshape(-1, 3)
    # Flat faces, gently rounded at the bevels.
    eq = hull.equations[:, :3].repeat(3, 0).astype(F)
    return Mesh(v + V(*at), np.arange(len(v)).reshape(-1, 3), None, unit(eq))


def tube(points, radii, sides=6, squash=(1, 1), caps=True):
    P = np.asarray(points, F)
    R = np.broadcast_to(np.asarray(radii, F), len(P))
    T = unit(np.gradient(P, axis=0))
    side = np.cross(T[0], V(0, 1, 0) if abs(T[0][1]) < 0.9 else V(1, 0, 0))
    vs, ns, us = [], [], []
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    for i in range(len(P)):
        side = unit(side - T[i] * (side @ T[i]))
        up = np.cross(side, T[i])
        a = np.linspace(0, 2 * np.pi, sides + 1)
        ring = np.cos(a)[:, None] * side * squash[0] + np.sin(a)[:, None] * up * squash[1]
        vs.append(P[i] + R[i] * ring)
        ns.append(unit(np.cos(a)[:, None] * side / squash[0] + np.sin(a)[:, None] * up / squash[1]))
        us.append(np.stack([a / (2 * np.pi) * max(1, round(6.28 * R.max())), np.full(sides + 1, ln[i])], 1))
    k = sides + 1
    f = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1) for i in range(len(P) - 1) for j in range(sides)]
    f += [(i * k + j, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(len(P) - 1) for j in range(sides)]
    m = Mesh(np.concatenate(vs), f, np.concatenate(us), np.concatenate(ns))
    fn = np.cross(m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]])
    if (fn * m.n[m.t[:, 0]]).sum() < 0:
        m.t = m.t[:, ::-1]
    return m


def rolled(m, layer, tint="#ffffff", shade=None):
    """Keep the uv along a tube, scaled to metres."""
    m.uv = m.uv / V(1, SCALE.get(layer, 3.0)) * V(1, 1)
    c = np.ones((len(m.v), 4), F)
    c[:, :3] = srgb(lin(tint))
    if shade is not None:
        c[:, :3] *= shade(m.v, m.n)[:, None]
    c[:, 3] = (layer + 0.5) / 16
    m.c = c
    return m


def lump(size, seed, step=0.16, faces=300, squash=(1, 0.8, 1), jag=0.35):
    """A weathered boulder."""
    r = np.random.default_rng(seed)
    b = Body()
    for _ in range(5):
        c = r.normal(0, 0.32, 3)
        b.add(egg(c, r.uniform(0.45, 0.8, 3) * squash), "", 0.25)
    f = lambda p: b.base(p) + fbm(p, 1.7, 4, seed) * jag * 0.35 + np.abs(noise(p, 1.1, seed + 9)) * jag * 0.4
    v, t = mesh_field(f, (-1.6, -1.5, -1.6), (1.6, 1.6, 1.6), step, faces)
    return Mesh(v * size, t)


glb = Glb()
parts = {}


def put(name, ms):
    m = weld(join(ms))
    glb.add(name, m)
    parts[name] = m


# --- Buildings ---------------------------------------------------------------------

DARK = "#2a211b"


def window(x, y, z, w=0.7, h=0.9, face=1, lit=False):
    """Recess, frame, sill and shutters, on a wall that looks along z * face."""
    q = [skinned_in(block(w, h, 0.10, 0.01, (x, y, z - 0.03 * face)), PLANK, "#ffc668" if lit else DARK)]
    for dx in (-1, 1):
        q.append(skinned_in(block(0.09, h + 0.16, 0.16, 0.015, (x + dx * (w / 2 + 0.03), y - 0.06, z)), PLANK, "#a98b66"))
        s = block(w * 0.48, h, 0.05, 0.01)
        s = s.moved(rot((0, 1, 0), dx * 24 * face), (x + dx * (w * 0.78 + 0.05), y, z + 0.10 * face))
        q.append(skinned_in(s, PLANK, "#7e9a8f"))
    q.append(skinned_in(block(w + 0.35, 0.10, 0.26, 0.02, (x, y - 0.12, z + 0.04 * face)), PLANK, "#a98b66"))
    q.append(skinned_in(block(w + 0.25, 0.12, 0.18, 0.02, (x, y + h, z)), PLANK, "#a98b66"))
    return q


def door(x, z, face=1, w=1.0, h=1.9):
    q = [skinned_in(block(w, h, 0.12, 0.02, (x, 0.15, z)), PLANK, "#8a4f35")]
    for dx in (-1, 1):
        q.append(skinned_in(block(0.14, h + 0.1, 0.22, 0.02, (x + dx * (w / 2 + 0.06), 0.1, z)), PLANK, "#94795a"))
    q.append(skinned_in(block(w + 0.5, 0.18, 0.28, 0.03, (x, h + 0.15, z)), PLANK, "#94795a"))
    q.append(skinned_in(block(w + 0.5, 0.18, 0.6, 0.03, (x, 0, z + 0.2 * face)), WALL, "#d8d0c4"))
    return q


def gable(w, d, eave, ridge, over=0.55, thick=0.24, tint="#b9b4ac"):
    """A sagging slate roof with its ridge along x."""
    q = []
    nx = 7
    for face in (-1, 1):
        vs, top, bot = [], [], []
        for i in range(nx):
            f = i / (nx - 1)
            x = (f - 0.5) * (w + 2 * over)
            sag = 0.16 * np.sin(np.pi * f)
            run = d / 2 + over
            drop = (ridge - eave) * run / (d / 2)
            for j in range(4):
                g = j / 3
                y = ridge - sag - drop * g + 0.10 * np.sin(np.pi * g) * -1
                vs.append((x, y + thick, face * run * g))
        vs = np.array(vs, F)
        lo = vs - V(0, thick, 0)
        n = len(vs)
        f = []
        for i in range(nx - 1):
            for j in range(3):
                a, b, c, e = i * 4 + j, i * 4 + j + 1, (i + 1) * 4 + j + 1, (i + 1) * 4 + j
                f += [(a, b, c), (a, c, e), (n + a, n + c, n + b), (n + a, n + e, n + c)]
            f += [(i * 4 + 3, n + i * 4 + 3, n + i * 4 + 7), (i * 4 + 3, n + i * 4 + 7, i * 4 + 7)]
        for i in (0, nx - 1):
            for j in range(3):
                a, b = i * 4 + j, i * 4 + j + 1
                f += [(a, n + a, n + b), (a, n + b, b)]
        f = np.array(f)
        if face < 0:
            f = f[:, ::-1]
        flatv = np.concatenate([vs, lo])[f].reshape(-1, 3)
        m = Mesh(flatv, np.arange(len(flatv)).reshape(-1, 3))
        up = m.n[:, 1] > 0.2
        m = skinned_in(m, ROOF, tint, lambda v, n: np.where(n[:, 1] > 0.2, 0.82 + 0.25 * noise(v, 0.8, 3), 0.45))
        q.append(m)
    q.append(skinned_in(block(w + 2 * over + 0.1, 0.22, 0.42, 0.06, (0, ridge + thick - 0.10, 0)), ROOF, "#9a948a"))
    return q


def walls(w, d, eave, ridge, layer, tint, stone=0.9):
    """Four walls and two gables, stone at the foot."""
    q = [skinned_in(block(w, eave, d, 0.05), layer, tint, low(0, 2.4, 0.62))]
    q.append(skinned_in(block(w + 0.22, stone, d + 0.22, 0.08), WALL, "#e8dfd0", low(0, 1, 0.6)))
    for s in (-1, 1):
        a, b, c = V(s * w / 2, eave, -d / 2), V(s * w / 2, eave, d / 2), V(s * w / 2, ridge, 0)
        i = V(-s * 0.3, 0, 0)
        v = np.array([a, b, c, a + i, b + i, c + i], F)
        f = np.array([(0, 1, 2), (3, 5, 4)])
        m = Mesh(v[f].reshape(-1, 3), np.arange(6).reshape(-1, 3))
        if m.n[0][0] * s < 0:
            m = Mesh(m.v, m.t[:, ::-1])
        q.append(skinned_in(m, layer, tint))
        q.append(skinned_in(block(0.16, 0.2, d + 0.5, 0.03, (s * (w / 2 + 0.03), eave - 0.1, 0)), PLANK, "#8d7050"))
    return q


def chimney(x, z, y0, y1):
    return [
        skinned_in(block(0.75, y1 - y0, 0.75, 0.05, (x, y0, z), 0.88), WALL, "#e6dccb"),
        skinned_in(block(0.85, 0.14, 0.85, 0.03, (x, y1, z)), WALL, "#b8b0a4"),
        skinned_in(block(0.4, 0.3, 0.4, 0.05, (x, y1 + 0.12, z)), PLASTER, "#8a4a34"),
    ]


def beams(w, d, y):
    """Rafter ends under the eaves."""
    return [skinned_in(block(0.14, 0.16, 0.7, 0.02, (x, y, s * (d / 2 + 0.2))), PLANK, "#7d6248") for s in (-1, 1) for x in np.linspace(-w / 2 + 0.4, w / 2 - 0.4, 6)]


q = walls(7.2, 5.0, 3.0, 5.6, PLASTER, "#f4e8d4") + gable(7.2, 5.0, 3.0, 5.6) + beams(7.2, 5.0, 2.86) + chimney(2.3, 0.7, 3.6, 6.7)
q += door(-0.4, 2.56) + window(-2.4, 1.25, 2.5) + window(1.7, 1.25, 2.5) + window(-1.9, 1.25, -2.5, face=-1) + window(1.4, 1.25, -2.5, face=-1)
q += [skinned_in(block(2.2, 0.08, 0.5, 0.02, (1.7, 0.55, 3.1)), PLANK, "#9c7b54"), skinned_in(block(0.12, 0.55, 0.4, 0.02, (0.9, 0, 3.1)), PLANK, "#9c7b54"), skinned_in(block(0.12, 0.55, 0.4, 0.02, (2.5, 0, 3.1)), PLANK, "#9c7b54")]
put("house", q)

q = walls(5.6, 4.6, 4.7, 7.0, PLASTER, "#e8c9a0", 2.3) + gable(5.6, 4.6, 4.7, 7.0, 0.6, 0.24, "#a8a7a4") + beams(5.6, 4.6, 4.55) + chimney(-1.7, -0.6, 5.2, 8.0)
q += door(1.3, 2.36) + window(-1.0, 1.15, 2.36, 0.6, 0.7) + window(-1.3, 3.1, 2.32) + window(1.2, 3.1, 2.32) + window(0, 3.1, -2.32, face=-1)
# An outside stair and a balcony.
for i in range(9):
    q.append(skinned_in(block(0.9, 0.26 * (i + 1), 0.34, 0.03, (-3.2, 0, 1.7 - i * 0.34)), WALL, "#dcd3c4"))
for i in range(5):
    q.append(skinned_in(block(0.09, 0.95, 0.09, 0.01, (-1.9 + i * 0.95, 2.75, 3.15)), PLANK, "#8d6c49"))
q += [skinned_in(block(4.3, 0.12, 0.95, 0.02, (0, 2.62, 2.8)), PLANK, "#a58662"), skinned_in(block(4.3, 0.10, 0.12, 0.02, (0, 3.66, 3.15)), PLANK, "#8d6c49")]
put("tall", q)

q = walls(9.5, 5.4, 2.8, 5.5, PLANK, "#b99b76", 1.0) + gable(9.5, 5.4, 2.8, 5.5, 0.7, 0.3, "#c2a878")
q += [skinned_in(block(2.6, 2.4, 0.14, 0.03, (0, 0.1, 2.74)), PLANK, "#7c5a3c"), skinned_in(block(0.14, 2.4, 0.2, 0.02, (0, 0.1, 2.78)), PLANK, "#5c4330")]
q += [skinned_in(block(3.1, 0.2, 0.3, 0.03, (0, 2.5, 2.76)), PLANK, "#8d7050")]
put("barn", q)

# A mill: stone tower, wooden cap, and a rotor of canvas sails (its own piece).
prof = [(0, 3.0), (0.5, 2.92), (3, 2.6), (6, 2.32), (9, 2.12), (10.2, 2.08), (10.3, 2.5), (10.55, 2.5), (10.6, 2.2)]
q = [rolled(tube([(0, y, 0) for y, _ in prof], [r for _, r in prof], 14), WALL, "#f0e6d6", low(0, 4, 0.6))]
q[0].uv *= V(0.55, 1)
cap = [(10.55, 2.3), (11.3, 2.25), (12.1, 1.75), (12.7, 0.95), (12.95, 0.05)]
m = rolled(tube([(0, y, 0) for y, _ in cap], [r for _, r in cap], 14), ROOF, "#a58c74")
m.uv *= V(0.4, 1)
q.append(m)
q += door(0, 2.95) + window(0, 4.4, 2.5, 0.5, 0.7) + window(0, 7.4, 2.25, 0.5, 0.7) + window(0, 5.0, -2.45, 0.5, 0.7, -1)
q.append(rolled(tube([(0, 11.3, 1.6), (0, 11.35, 3.5)], 0.26, 8), PLANK, "#6d5138"))
q.append(rolled(tube([(0, 11.6, -1.7), (0, 9.0, -4.8), (0, 3.0, -6.2)], [0.10, 0.10, 0.12], 5), PLANK, "#7a5c40"))
# A gallery round it.
for i in range(16):
    a = 2 * np.pi * i / 16
    b = 2 * np.pi * (i + 1) / 16
    p0, p1 = V(np.sin(a) * 3.35, 3.7, np.cos(a) * 3.35), V(np.sin(b) * 3.35, 3.7, np.cos(b) * 3.35)
    q.append(rolled(tube([p0 + V(0, 0.85, 0), p1 + V(0, 0.85, 0)], 0.045, 4), PLANK, "#8d6c49"))
    q.append(rolled(tube([p0, p0 + V(0, 0.9, 0)], 0.045, 4), PLANK, "#8d6c49"))
    m = Mesh(np.array([(np.sin(a) * 2.4, 3.7, np.cos(a) * 2.4), (np.sin(b) * 2.4, 3.7, np.cos(b) * 2.4), p1, p0]), [(0, 3, 2), (0, 2, 1)])
    q += [skinned_in(m, PLANK, "#a58662"), skinned_in(Mesh(m.v - V(0, 0.1, 0), m.t[:, ::-1]), PLANK, "#5b4530")]
put("mill", q)

q = [rolled(tube([(0, 0, -0.5), (0, 0, 0.35)], [0.3, 0.24], 8), PLANK, "#6d5138")]
for k in range(4):
    R = rot((0, 0, 1), 90 * k + 12)
    spar = tube([(0, 0, 0), (0, 6.6, 0)], [0.13, 0.06], 5)
    q.append(rolled(spar.moved(R), PLANK, "#7a5c40"))
    for y in np.arange(1.2, 6.5, 0.75):
        q.append(rolled(tube([(-0.25, y, 0.02), (1.45, y, 0.10)], 0.03, 3).moved(R), PLANK, "#8d6c49"))
    # Canvas, bellied by the wind.
    g = [(x, y) for y in np.linspace(1.1, 6.4, 7) for x in np.linspace(0.02, 1.45, 4)]
    v = np.array([(x, y, 0.08 + 0.20 * np.sin(np.pi * x / 1.45) * np.clip(np.sin(np.pi * (y - 1.1) / 5.3), 0, 1) ** 0.5) for x, y in g], F)
    f = [(j * 4 + i, j * 4 + i + 1, (j + 1) * 4 + i + 1) for j in range(6) for i in range(3)] + [(j * 4 + i, (j + 1) * 4 + i + 1, (j + 1) * 4 + i) for j in range(6) for i in range(3)]
    q.append(skinned_in(Mesh(v, f).moved(R), CANVAS, "#fff3dc"))
    q.append(skinned_in(Mesh(v - V(0, 0, 0.012), np.array(f)[:, ::-1]).moved(R), CANVAS, "#cfc2a8"))
put("rotor", q)

# A lightning mast: tarred timber, iron bands, a copper crown, and lamps on brackets.
q = [skinned_in(block(1.7, 1.2, 1.7, 0.12, (0, 0, 0), 0.85), WALL, "#e4dccf", low(0, 1, 0.6))]
q.append(rolled(tube([(0, 1, 0), (0, 12, 0), (0, 21, 0)], [0.34, 0.26, 0.16], 8), PLANK, "#5d4634"))
for y in (3, 7, 11, 15, 19):
    q.append(rolled(tube([(0, y, 0), (0, y + 0.22, 0)], 0.40 - y * 0.010, 8), PLANK, "#3b3a3c"))
for k in range(4):
    a = k * np.pi / 2 + 0.4
    d = V(np.sin(a), 0, np.cos(a))
    q.append(rolled(tube([V(0, 20.5, 0), d * 0.55 + V(0, 21.4, 0), d * 0.85 + V(0, 23.0, 0)], [0.07, 0.05, 0.012], 5), PLANK, "#c07a4a"))
    q.append(rolled(tube([d * 4.6 + V(0, 0.1, 0), V(0, 14, 0)], 0.035, 3), PLANK, "#4a4038"))
q.append(rolled(tube([(0, 20.6, 0), (0, 24, 0)], [0.09, 0.012], 6), PLANK, "#d08a55"))
for s in (-1, 1):
    q.append(rolled(tube([(0, 8.3, 0), (s * 1.2, 8.7, 0), (s * 1.45, 8.4, 0)], 0.06, 5), PLANK, "#3b3a3c"))
put("mast", q)
q = []
for s in (-1, 1):
    q.append(skinned_in(block(0.42, 0.62, 0.42, 0.06, (s * 1.45, 7.7, 0), 0.8), PLASTER, "#ffffff"))
    q.append(rolled(tube([(s * 1.45, 8.3, 0), (s * 1.45, 8.5, 0)], [0.34, 0.05], 6), PLANK, "#3b3a3c"))
put("lamp", q)

# A shepherd's bell: hung in a ring of old timber, high on two poles.
q = []
for s in (-1, 1):
    q.append(rolled(tube([(s * 3.0, -30, 0), (s * 2.7, 0, 0), (s * 2.1, 5.2, 0)], [0.30, 0.24, 0.16], 7), BARK, "#c0ab90"))
    q.append(rolled(tube([(s * 2.65, 0.8, 0), (s * 1.0, 4.6, 0)], 0.09, 5), BARK, "#c0ab90"))
q.append(rolled(tube([(-3.1, 4.7, 0), (0, 4.95, 0), (3.1, 4.7, 0)], [0.17, 0.2, 0.17], 7), BARK, "#c0ab90"))
for i in range(9):
    x = -2.4 + i * 0.6
    c = ["#b2432f", "#d8a63c", "#e8dcc2", "#4d7382", "#7d8f4c"][i % 5]
    m = Mesh(np.array([(x - 0.2, 4.72, 0.02), (x + 0.2, 4.72, 0.02), (x + 0.06, 3.85, 0.12), (x - 0.1, 3.95, 0.12)]), [(0, 3, 2), (0, 2, 1)])
    q += [skinned_in(m, CANVAS, c), skinned_in(Mesh(m.v - V(0, 0, 0.02), m.t[:, ::-1]), CANVAS, c)]
put("frame", q)
prof = [(0.75, 0.02), (0.70, 0.20), (0.55, 0.36), (0.25, 0.46), (-0.15, 0.52), (-0.45, 0.62), (-0.62, 0.78), (-0.66, 0.80), (-0.60, 0.70), (-0.3, 0.52), (0.4, 0.3)]
put("bell", [rolled(tube([(0, y, 0) for y, _ in prof], [r for _, r in prof], 14), PLASTER, "#d9a548", lambda v, n: 0.7 + 0.3 * smooth(-0.6, 0.4, v[:, 1])), rolled(tube([(0, 0.3, 0), (0, -0.7, 0), (0, -0.85, 0)], [0.05, 0.06, 0.13], 7), PLASTER, "#54483c")])

# --- The rustlers' airship ------------------------------------------------------------

n, sides = 15, 18
s = np.linspace(0, 1, n)
r = 3.7 * np.sqrt(np.clip(np.sin(np.pi * np.clip(s, 0.004, 0.996)) ** 1.15, 0, 1)) * (1.05 - 0.28 * s)
hull = tube([(0, 0, -8.5 + 18 * a) for a in s], r, sides, (1, 1))
dent = lambda v: v * (1 + 0.035 * np.cos(np.arctan2(v[:, 1], v[:, 0]) * 9)[:, None] * V(1, 1, 0)) + unit(v * V(1, 1, 0)) * fbm(v, 0.32, 2, 3)[:, None] * 0.28
hull = hull.bent(dent)
hull.uv = hull.uv / V(1, 1)
hull = skinned_in(hull, CANVAS, "#e6d3b0", lambda v, n: 0.62 + 0.38 * smooth(-0.9, 0.5, n[:, 1]))
q = [hull]
for z in (-6.0, -2.8, 0.6, 4.0, 6.8):
    f = np.interp(z, -8.5 + 18 * s, r)
    q.append(rolled(tube([(np.sin(a) * f * 1.02, np.cos(a) * f * 1.02, z) for a in np.linspace(0, 2 * np.pi, 17)], 0.075, 4), PLANK, "#5a4636"))
for a in (45, 135, 225, 315):
    R = rot((0, 0, 1), a)
    v = np.array([(0, 0.9, 5.6), (0, 4.3, 8.3), (0, 4.5, 10.4), (0, 0.4, 9.5)], F)
    for e, t in ((0.05, [(0, 1, 2), (0, 2, 3)]), (-0.05, [(0, 2, 1), (0, 3, 2)])):
        q.append(skinned_in(Mesh(v + V(e, 0, 0), t).moved(R), CANVAS, "#a5523a"))
    q.append(rolled(tube([v[0], v[1], v[2], v[3]], 0.08, 4).moved(R), PLANK, "#5a4636"))
# A river boat for a gondola.
g = []
for z in np.linspace(-3.6, 3.6, 9):
    w = 1.15 * np.sqrt(max(0.02, 1 - (abs(z) / 3.75) ** 2.6))
    rise = 0.55 * (abs(z) / 3.6) ** 3
    g += [(-w, -4.5 + rise, z), (-w * 0.82, -5.5 + rise, z), (0, -5.85 + rise * 1.3, z), (w * 0.82, -5.5 + rise, z), (w, -4.5 + rise, z)]
g = np.array(g, F)
f = [(j * 5 + i, j * 5 + i + 1, (j + 1) * 5 + i + 1) for j in range(8) for i in range(4)] + [(j * 5 + i, (j + 1) * 5 + i + 1, (j + 1) * 5 + i) for j in range(8) for i in range(4)]
m = Mesh(g, f)
if (m.n * (m.v - V(0, -4.6, 0))).sum() < 0:
    m = Mesh(g, np.array(f)[:, ::-1])
q.append(skinned_in(m, PLANK, "#a07d58"))
q.append(skinned_in(Mesh(m.v * V(0.93, 0.97, 0.95) + V(0, -0.1, 0), m.t[:, ::-1]), PLANK, "#6f5439"))
for s_ in (-1, 1):
    q.append(rolled(tube(g[[0 if s_ < 0 else 4 for _ in range(1)]].tolist() + [g[j * 5 + (0 if s_ < 0 else 4)].tolist() for j in range(1, 9)], 0.09, 5), PLANK, "#6b4a30"))
    for z in (-2.7, 0, 2.7):
        q.append(rolled(tube([(s_ * 0.98, -4.5, z), (s_ * 2.1, -2.4, z * 1.35)], 0.05, 4), PLANK, "#4a3a2c"))
    # Engines on outriggers.
    q.append(rolled(tube([(s_ * 1.0, -4.7, 1.6), (s_ * 3.0, -4.3, 1.9)], 0.09, 5), PLANK, "#4a3a2c"))
    q.append(rolled(tube([(s_ * 3.0, -4.3, 0.9), (s_ * 3.0, -4.3, 1.1), (s_ * 3.0, -4.3, 2.4), (s_ * 3.0, -4.3, 2.8)], [0.2, 0.42, 0.40, 0.12], 9), PLASTER, "#8f5f3c"))
q += [skinned_in(block(1.7, 0.10, 4.6, 0.02, (0, -5.1, 0)), PLANK, "#8a6b49"), skinned_in(block(0.8, 0.6, 0.8, 0.05, (0.2, -5.0, 1.6)), PLANK, "#9b7a55"), skinned_in(block(0.6, 0.5, 0.6, 0.05, (-0.4, -5.0, 0.9)), CANVAS, "#c9a878")]
# A winch, and a boom that throws the net.
q.append(rolled(tube([(-0.6, -4.4, -1.6), (0.6, -4.4, -1.6)], 0.24, 8), PLANK, "#7a5c40"))
q.append(rolled(tube([(0, -4.9, -1.9), (0, -3.6, -3.4), (0, -3.9, -5.0)], [0.14, 0.12, 0.07], 6), PLANK, "#6b4a30"))
# The crew: two hooded rogues.
for x, z, c in ((0.35, -0.6, "#4f6a63"), (-0.35, 2.4, "#7a4a5a")):
    b = Body()
    b.add(limb([(x, -5.0, z), (x, -4.1, z)], (0.34, 0.24)), "", 0.1).add(egg((x, -3.72, z), (0.21, 0.25, 0.22)), "", 0.1)
    b.add(limb([(x - 0.25, -4.25, z), (x - 0.45, -4.4, z - 0.5)], (0.11, 0.08)), "", 0.06).add(limb([(x + 0.25, -4.25, z), (x + 0.45, -4.4, z - 0.5)], (0.11, 0.08)), "", 0.06)
    v, t = mesh_field(b.base, (x - 0.8, -5.4, z - 0.9), (x + 0.8, -3.3, z + 0.6), 0.09, 260)
    q.append(skinned_in(Mesh(v, t), CANVAS, c, lambda v, n: 0.7 + 0.3 * smooth(-0.5, 0.6, n[:, 1])))
put("ship", q)
q = []
for k in range(3):
    R = rot((0, 0, 1), 120 * k)
    v = np.array([(-0.06, 0.1, 0), (0.10, 0.1, 0.05), (0.22, 1.35, 0.12), (-0.12, 1.4, -0.08)], F)
    q += [skinned_in(Mesh(v, [(0, 1, 2), (0, 2, 3)]).moved(R), PLANK, "#a5825a"), skinned_in(Mesh(v - V(0, 0, 0.02), [(0, 2, 1), (0, 3, 2)]).moved(R), PLANK, "#a5825a")]
put("prop", q)

# The net: a bag of rope, one unit across, thrown round a cloud.
q = []
for i in range(10):
    a = 2 * np.pi * i / 10
    for s_ in (-1, 1):
        q.append(rolled(tube([(np.sin(a + s_ * t * 1.25) * np.sin(p), np.cos(p), np.cos(a + s_ * t * 1.25) * np.sin(p)) for t, p in ((t, 0.03 + t * 2.5) for t in np.linspace(0, 1, 9))], 0.014, 3), CANVAS, "#8a6b45"))
put("net", q)

# --- Rock --------------------------------------------------------------------------------

for i in range(3):
    m = lump(1.0, 60 + i, 0.15, (420, 320, 240)[i], (1, (0.75, 1.1, 0.6)[i], 1), 0.5)
    put(f"rock{i}", [skinned_in(m, CLIFF, "#ffffff", lambda v, n: 0.55 + 0.45 * smooth(-0.9, 0.4, n[:, 1] + v[:, 1] * 0.3))])


def crag(seed, shape, lo, hi, step, faces, layer=CLIFF):
    f = lambda p: shape(p) + fbm(p, 0.09, 4, seed) * 2.0 + np.abs(noise(p * V(1, 2.6, 1), 0.14, seed + 5)) * 1.6
    v, t = mesh_field(f, lo, hi, step, faces)
    return skinned_in(Mesh(v, t), layer, "#ffffff", lambda v, n: 0.6 + 0.4 * smooth(-0.7, 0.5, n[:, 1]))


# An arch to fly through, 34 m wide inside, and two needles.
b = Body()
b.add(limb([(-30, -26, 0), (-25, 8, 1), (-17, 27, 0), (0, 35, -1), (17, 29, 1), (25, 10, 0), (31, -26, 1)], (12, 8.5, 6.5, 5.5, 6.5, 8.5, 13), (1, 1, 0.8)), "", 5)
put("arch", [crag(5, b.base, (-48, -30, -16), (50, 46, 16), 1.7, 1700)])
b = Body().add(limb([(0, -20, 0), (1, 12, 1), (3, 34, -1), (2, 52, 0)], (11, 7.5, 5, 1.5)), "", 4)
put("needle", [crag(8, b.base, (-18, -24, -18), (20, 60, 18), 1.6, 900)])
# The roost: a jut of rock with a great nest on it.
b = Body().add(limb([(0, -34, 10), (0, -6, 5), (0, -2, -5)], (17, 11, 7.5), (1, 0.8, 1)), "", 4)
q = [crag(12, b.base, (-24, -44, -20), (24, 12, 34), 1.5, 900)]
for i in range(150):
    a = rng.uniform(0, 2 * np.pi)
    r0 = rng.normal(5.2, 0.55)
    y = rng.uniform(4.4, 6.3)
    c = V(np.sin(a) * r0, y, np.cos(a) * r0 - 0.5)
    t_ = unit(V(np.cos(a), rng.normal(0, 0.18), -np.sin(a)) + rng.normal(0, 0.25, 3))
    L = rng.uniform(1.4, 3.0)
    q.append(rolled(tube([c - t_ * L, c + t_ * L * 0.1 + V(0, 0.15, 0), c + t_ * L], [0.10, 0.12, 0.03], 3), BARK, rng.choice(["#cbb294", "#a58a6a", "#e0cfb4"])))
m = lump(1, 3, 0.2, 160, (1, 0.35, 1), 0.2).moved(None, (0, 4.4, -0.5), (4.9, 2.2, 4.9))
q.append(skinned_in(m, LITTER, "#d8c08e"))
put("roost", q)
# Snow that fills the ravine: a bridge, 80 m long, laid along x... crossed along z.
b = Body().add(limb([(0, 0, -44), (0, 6, -22), (0, 8, 0), (0, 6, 22), (0, 0, 44)], (9, 9, 8, 9, 9), (1.9, 1, 1)), "", 4)
put("snowbridge", [crag(31, b.base, (-26, -12, -56), (26, 22, 56), 2.0, 1200, SNOW)])
# Odds and ends.
q = []
for x in np.linspace(-3, 3, 4):
    q.append(rolled(tube([(x, -0.6, 0), (x + rng.normal(0, 0.05), 1.15, rng.normal(0, 0.05))], 0.075, 5), BARK, "#c9b496"))
for y in (0.45, 0.95):
    q.append(rolled(tube([(-3.1, y, 0.06), (0, y + 0.05, 0.08), (3.1, y - 0.03, 0.05)], 0.05, 4), BARK, "#b8a284"))
put("fence", q)
m = lump(1, 8, 0.2, 150, (1, 1.0, 1), 0.12).moved(None, (0, 0.9, 0), (1.5, 1.35, 1.5))
put("hay", [skinned_in(m, LITTER, "#ffe6a0")])
glb.save(f"{OUT}/props.glb")

# --- Leaves: drawn four times too big, then shrunk -------------------------------------------

N = 512
BIG = 4
im = Image.new("RGBA", (N * BIG, N * BIG), (60, 74, 34, 0))
dr = ImageDraw.Draw(im)
CELL = N * BIG // 4


def ink(rgb, k):
    j = rng.normal(0, 0.09)
    return tuple(int(np.clip(c * (k + j), 0, 255)) for c in rgb) + (255,)


def spray(cx, cy, pts, colour, leaf, dens, length, width, droop=0.0):
    """Leaves or needles along a twig."""
    P = np.array(pts, float) * CELL + (cx * CELL, cy * CELL)
    dr.line([tuple(p) for p in P], fill=ink((92, 70, 48), 0.9), width=9)
    for a, b in zip(P, P[1:]):
        d = b - a
        L = np.linalg.norm(d)
        d /= L
        for s in np.arange(0, L, dens):
            for sd in (-1, 1):
                q = a + d * s
                ang = np.arctan2(d[1], d[0]) + sd * rng.uniform(0.45, 1.05)
                l_ = length * rng.uniform(0.7, 1.15)
                e = q + np.array([np.cos(ang), np.sin(ang) + droop]) * l_
                if leaf:
                    m_ = (q + e) / 2
                    nn = np.array([-(e - q)[1], (e - q)[0]]) * width
                    dr.polygon([tuple(q), tuple(m_ + nn), tuple(e), tuple(m_ - nn)], fill=ink(colour, rng.uniform(0.75, 1.2)))
                else:
                    dr.line([tuple(q), tuple(e)], fill=ink(colour, rng.uniform(0.7, 1.2)), width=int(width))


GREEN, OLIVE = (92, 108, 52), (118, 136, 62)
# 0: pine bough, tip at the top.
spray(0, 0, [(0.5, 0.99), (0.5, 0.5), (0.5, 0.08)], GREEN, False, 9, 66, 7)
for y in np.arange(0.16, 0.95, 0.085):
    for sd in (-1, 1):
        w = 0.40 * (y - 0.02) ** 0.62
        spray(0, 0, [(0.5, y), (0.5 + sd * w * 0.6, y - 0.03), (0.5 + sd * w, y - 0.02)], GREEN, False, 10, 50, 7)
# 1: a clump of round leaves.
for _ in range(26):
    a, r0 = rng.uniform(0, 6.28), rng.uniform(0.02, 0.24)
    x, y = 0.5 + np.cos(a) * r0, 0.5 + np.sin(a) * r0
    spray(1, 0, [(x, y), (x + np.cos(a) * 0.11, y + np.sin(a) * 0.11), (x + np.cos(a) * 0.19, y + np.sin(a) * 0.17)], OLIVE, True, 34, 74, 0.32)
# 2: bare twigs.
for _ in range(9):
    a = rng.normal(-1.57, 0.55)
    p = [(0.5, 0.98)]
    for k in range(4):
        a += rng.normal(0, 0.25)
        p.append((p[-1][0] + np.cos(a) * 0.21, p[-1][1] + np.sin(a) * 0.21))
    q_ = np.array(p) * CELL + (2 * CELL, 0)
    for k, (u, v) in enumerate(zip(q_, q_[1:])):
        dr.line([tuple(u), tuple(v)], fill=ink((128, 108, 86), 1.0), width=16 - 4 * k)
        for _ in range(2):
            b_ = a + rng.normal(0, 0.8)
            dr.line([tuple(v), tuple(v + np.array([np.cos(b_), np.sin(b_)]) * CELL * 0.12)], fill=ink((128, 108, 86), 1.0), width=6)
# 3: grass, 4: flowers in grass, 5: reeds, 6: crop.
for cell_, col, n_, hi, w0 in ((3, (128, 146, 66), 70, 0.86, 17), (4, (112, 140, 60), 52, 0.62, 16), (5, (120, 138, 74), 26, 0.95, 22), (6, (172, 158, 74), 44, 0.9, 15)):
    ox, oy = (cell_ % 4) * CELL, (cell_ // 4) * CELL
    for i in range(n_):
        x0 = rng.uniform(0.12, 0.88)
        h0 = hi * rng.uniform(0.45, 1) * (1 - abs(x0 - 0.5) * 0.7)
        lean = (x0 - 0.5) * 0.5 + rng.normal(0, 0.09)
        P = [(x0 + lean * t * t, 1 - h0 * t) for t in np.linspace(0, 1, 6)]
        for k in range(5):
            u, v = P[k], P[k + 1]
            w = w0 * (1 - k / 5.5) / CELL
            k0 = 0.55 + 0.6 * k / 5
            c = ink(col, k0)
            dr.polygon([(ox + (u[0] - w / 2) * CELL, oy + u[1] * CELL), (ox + (u[0] + w / 2) * CELL, oy + u[1] * CELL), (ox + (v[0] + w / 3) * CELL, oy + v[1] * CELL), (ox + (v[0] - w / 3) * CELL, oy + v[1] * CELL)], fill=c)
        if cell_ == 4 and i % 3 == 0:
            c = [(236, 226, 214), (226, 178, 66), (196, 92, 110), (150, 140, 214)][i // 3 % 4]
            x, y = ox + P[-1][0] * CELL, oy + P[-1][1] * CELL + 14
            for a in np.linspace(0, 6.28, 7)[:-1]:
                dr.ellipse([x + np.cos(a) * 17 - 13, y + np.sin(a) * 14 - 11, x + np.cos(a) * 17 + 13, y + np.sin(a) * 14 + 11], fill=ink(c, 1.0))
            dr.ellipse([x - 9, y - 8, x + 9, y + 8], fill=ink((214, 166, 52), 1.0))
        if cell_ in (5, 6) and i % 2:
            x, y = ox + P[-1][0] * CELL, oy + P[-1][1] * CELL
            c = (112, 78, 50) if cell_ == 5 else (206, 176, 92)
            dr.ellipse([x - 12, y - 10, x + 12, y + 74], fill=ink(c, 1.0))
# 7: needles seen from afar, dense.
for _ in range(16):
    x, y = rng.uniform(0.2, 0.8), rng.uniform(0.25, 0.85)
    a = rng.uniform(0, 6.28)
    spray(3, 1, [(x, y), (x + np.cos(a) * 0.16, y + np.sin(a) * 0.16)], GREEN, False, 12, 90, 9)
a = np.asarray(im, F) / 255
a = np.stack([np.asarray(Image.fromarray(a[..., k] * a[..., 3]).resize((N, N), Image.BOX)) for k in range(3)] + [np.asarray(Image.fromarray(a[..., 3]).resize((N, N), Image.BOX))], -1)
rgb = a[..., :3] / np.maximum(a[..., 3:], 1e-3)
rgb = bleed(rgb, a[..., 3] > 0.3)
# A little fatter than drawn, so thin needles survive being far away.
al = np.clip(a[..., 3] * 1.7, 0, 1)
Image.fromarray((np.concatenate([rgb, al[..., None]], -1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/leaves.png")

LEAF = lambda i, u, v: ((i % 4 + 0.01 + 0.98 * u) / 4, (i // 4 + 0.01 + 0.98 * v) / 4)
SOLID = LEAF(2, 0.5, 0.965)


def card(i, root, along, side, length, width, bow=0.0, rows=2, sway=1.0, tone=1.0, middle=None):
    """A bent card, root to tip. Normals look out from the middle of the tree."""
    z, x = unit(V(*along)), unit(V(*side))
    y = np.cross(z, x)
    vs, us, c = [], [], []
    for r_ in range(rows + 1):
        q_ = r_ / rows
        for a_ in (-0.5, 0.5):
            vs.append(V(*root) + z * q_ * length + x * a_ * width - y * bow * q_ * q_ * length)
            us.append(LEAF(i, a_ + 0.5, 1 - q_))
            k = tone * (0.55 + 0.45 * q_)
            c.append((k, k, k, sway * (0.25 + 0.75 * q_)))
    f = [(2 * k, 2 * k + 1, 2 * k + 3) for k in range(rows)] + [(2 * k, 2 * k + 3, 2 * k + 2) for k in range(rows)]
    m = Mesh(vs, f, us, None, None)
    m.c = np.array(c, F)
    if middle is not None:
        m.n = unit(m.v - V(*middle))
    else:
        m.n = np.tile(V(0, 1, 0), (len(m.v), 1))
    return m


def trunk(points, radii, sides, tone=1.0):
    m = tube(points, radii, sides)
    m.uv = np.tile(np.array(SOLID, F), (len(m.v), 1))
    m.c = np.tile(V(tone, tone, tone, 0.0), (len(m.v), 1))
    m.c[:, 3] = 0.02 + 0.10 * smooth(2, 12, m.v[:, 1])
    return m


plants = Glb()


def pine(boughs, sides, tall=11.0):
    q = [trunk([(0, -0.6, 0), (0.05, tall * 0.5, 0), (0, tall * 0.97, 0)], [0.27, 0.16, 0.03], sides, 0.75)]
    i = 0
    for i in range(boughs):
        f = (i + 0.5) / boughs
        y = 1.6 + (tall - 2.2) * f**0.92
        a = i * 2.399 + rng.normal(0, 0.15)
        L = (2.9 * (1 - f) ** 0.72 + 0.55) * rng.uniform(0.88, 1.12)
        d = V(np.sin(a), -0.30 + 0.62 * f, np.cos(a))
        q.append(card(0, (0, y, 0), d, (np.cos(a), 0, -np.sin(a)), L, L * 0.92, -0.10, 2, 1.0, 0.72 + 0.35 * f, (0, y - 1.7, 0)))
    q.append(card(0, (0, tall - 1.7, 0), (0, 1, 0), (1, 0, 0), 2.1, 1.1, 0, 1, 1, 1.05, (0, tall - 3, 0)))
    q.append(card(0, (0, tall - 1.7, 0), (0, 1, 0), (0, 0, 1), 2.1, 1.1, 0, 1, 1, 1.05, (0, tall - 3, 0)))
    return join(q)


plants.add("pine", pine(30, 5))
# Far off: tiers of a few wide cards.
q = [trunk([(0, -0.6, 0), (0, 10.4, 0)], [0.24, 0.05], 3, 0.7)]
for i in range(3):
    a = i * np.pi / 3
    for lo_, hi_, w in ((1.2, 6.2, 5.6), (4.6, 9.4, 3.9), (7.8, 11.2, 2.1)):
        q.append(card(0, (0, lo_, 0), (0, 1, 0), (np.cos(a), 0, np.sin(a)), hi_ - lo_, w, 0, 1, 0.8, 0.62 + 0.05 * hi_, (0, lo_ - 1, 0)))
plants.add("pine-far", join(q))


def broad(clumps, sides, seed, tall=7.0):
    r = np.random.default_rng(seed)
    q = [trunk([(0, -0.5, 0), (0.12, tall * 0.28, 0.05), (-0.05, tall * 0.52, 0)], [0.32, 0.22, 0.12], sides, 0.7)]
    mid = V(0, tall * 0.62, 0)
    if sides > 3:
        for k in range(4):
            a = k * 1.6 + 0.4
            q.append(trunk([(0, tall * 0.30, 0), (np.sin(a) * 0.9, tall * 0.48, np.cos(a) * 0.9), (np.sin(a) * 1.7, tall * 0.62, np.cos(a) * 1.7)], [0.13, 0.09, 0.03], 3, 0.7))
    for i in range(clumps):
        y = 1 - 2 * (i + 0.5) / clumps
        a = i * 2.399
        w = np.sqrt(1 - y * y)
        o = V(np.sin(a) * w * 2.35, y * 2.0, np.cos(a) * w * 2.35) * r.uniform(0.62, 0.95)
        n_ = unit(o + V(0, 0.4, 0))
        s_ = unit(np.cross(n_, r.normal(0, 1, 3)))
        u = np.cross(n_, s_)
        L = r.uniform(2.3, 3.0) * (1.0 if clumps > 12 else 1.5)
        tone = 0.62 + 0.42 * smooth(-1.6, 1.8, o[1]) + r.normal(0, 0.05)
        m = card(1, mid + o - u * L / 2, u, s_, L, L, 0.0, 1, 0.8, tone / 0.8, mid - V(0, 1, 0))
        q.append(m)
    return join(q)


plants.add("broad", broad(26, 5, 5))
plants.add("broad-far", broad(9, 3, 6))
q = [trunk([(0, -0.5, 0), (0.2, 2.0, 0), (-0.05, 4.2, 0.2), (0.3, 5.8, 0.1)], [0.26, 0.19, 0.10, 0.03], 5, 1.0)]
for i in range(9):
    a = i * 2.399
    y = 1.9 + i * 0.42
    L = 2.5 - i * 0.14
    q.append(card(2, (0.05, y, 0), (np.sin(a), 0.75, np.cos(a)), (np.cos(a), 0, -np.sin(a)), L, L * 0.9, 0.0, 1, 0.5, 1.0, (0, y - 2, 0)))
plants.add("bare", join(q))
for name, i, w, h in (("tuft", 3, 1.5, 0.95), ("flowers", 4, 1.4, 0.9), ("reeds", 5, 1.6, 2.3), ("crop", 6, 1.5, 1.1)):
    q = []
    for k in range(3):
        a = k * np.pi / 3 + 0.3
        q.append(card(i, (0, -0.06, 0), (0.12 * np.sin(a), 1, 0.12 * np.cos(a)), (np.cos(a), 0, -np.sin(a)), h, w, 0.04, 1, 1.0, 1.0))
    plants.add(name, join(q))
q = []
for i in range(9):
    a = i * 2.399
    o = V(np.sin(a) * 0.7, 0.45 + 0.35 * (i % 3) / 2, np.cos(a) * 0.7)
    n_ = unit(o)
    s_ = unit(np.cross(n_, rng.normal(0, 1, 3)))
    u = np.cross(n_, s_)
    q.append(card(1, o - u * 0.65, u, s_, 1.3, 1.3, 0, 1, 0.5, 0.75 + 0.3 * o[1], (0, -0.3, 0)))
plants.add("bush", join(q))
plants.save(f"{OUT}/plants.glb")

# --- Folk: small, but alive ---------------------------------------------------------------------
# Alpha: 0 still, then one band for each thing that swings (see folk.ts).

PART = {"still": 0.0, "legA": 0.2, "legB": 0.4, "arm": 0.6, "head": 0.8}


def creature(body, colours, lo_, hi_, step, faces):
    """colours: bone -> colour, or a function of points."""
    names = list(dict.fromkeys(b for _, b, _, _ in body.parts))
    v, t = mesh_field(body.base, lo_, hi_, step, faces)
    w = body.weights(v, names, 0.025)
    k = w.argmax(1)
    m = Mesh(v, t, None, gradient(body.base, v, step * 0.5))
    c = np.ones((len(v), 4), F)
    for i, n_ in enumerate(names):
        q_ = k == i
        col = colours(n_, v[q_])
        c[q_, :3] = srgb(col)
        c[q_, 3] = PART[n_.split("-")[0]]
    ao = 0.72 + 0.28 * smooth(-0.6, 0.6, m.n[:, 1])
    c[:, :3] *= ao[:, None]
    m.c = c
    return m


folk = Glb()
goat = Body()
goat.add(egg((0, 0.80, 0), (0.21, 0.24, 0.46)), "still")
goat.add(egg((0, 0.84, 0.30), (0.19, 0.21, 0.22)), "still", 0.1)
goat.add(limb([(0, 0.92, -0.34), (0, 1.16, -0.56)], (0.13, 0.085)), "head", 0.10)
goat.add(limb([(0, 1.19, -0.58), (0, 1.09, -0.80)], (0.090, 0.050)), "head", 0.03)
goat.add(limb([(0.035, 1.25, -0.54), (0.09, 1.42, -0.44), (0.15, 1.45, -0.26)], (0.030, 0.024, 0.008)), "head-horn", 0.01, True)
goat.add(limb([(0.07, 1.21, -0.54), (0.17, 1.17, -0.50)], (0.026, 0.014)), "head", 0.01, True)
goat.add(limb([(0, 0.93, 0.44), (0, 1.02, 0.56)], (0.05, 0.02)), "still", 0.03)
for z, a, b in ((-0.30, "legA", "legB"), (0.30, "legB", "legA")):
    for sx, n_ in ((1, a), (-1, b)):
        goat.add(limb([(0.11 * sx, 0.70, z), (0.12 * sx, 0.38, z + 0.03), (0.12 * sx, 0.04, z)], (0.085, 0.045, 0.036)), n_, 0.04)
patch = lambda v: noise(v, 3.2, 4)
folk.add("goat", creature(goat, lambda n_, v: np.tile(lin("#4a3f36"), (len(v), 1)) if "horn" in n_ else mix(lin("#efe6d6"), lin("#8a5a38"), smooth(0.05, 0.25, patch(v)))[:, :3], (-0.35, -0.02, -0.95), (0.35, 1.55, 0.7), 0.036, 760))
deer = Body()
deer.add(egg((0, 1.12, 0), (0.22, 0.26, 0.56)), "still")
deer.add(egg((0, 1.16, -0.36), (0.20, 0.25, 0.24)), "still", 0.1)
deer.add(limb([(0, 1.26, -0.44), (0, 1.62, -0.70)], (0.15, 0.085)), "head", 0.10)
deer.add(limb([(0, 1.70, -0.70), (0, 1.60, -0.98)], (0.090, 0.045)), "head", 0.03)
deer.add(limb([(0.04, 1.78, -0.68), (0.17, 2.02, -0.62), (0.21, 2.28, -0.78)], (0.028, 0.022, 0.008)), "head-horn", 0.01, True)
deer.add(limb([(0.17, 2.02, -0.62), (0.30, 2.18, -0.56)], (0.02, 0.007)), "head-horn", 0.01, True)
deer.add(limb([(0.07, 1.75, -0.66), (0.19, 1.80, -0.60)], (0.03, 0.012)), "head", 0.01, True)
for z, a, b in ((-0.38, "legA", "legB"), (0.40, "legB", "legA")):
    for sx, n_ in ((1, a), (-1, b)):
        deer.add(limb([(0.12 * sx, 1.0, z), (0.13 * sx, 0.55, z + 0.05), (0.13 * sx, 0.04, z)], (0.10, 0.046, 0.034)), n_, 0.04)
folk.add("deer", creature(deer, lambda n_, v: np.tile(lin("#cdb792"), (len(v), 1)) if "horn" in n_ else mix(lin("#a8683c"), lin("#ead9bd"), smooth(1.0, 0.86, v[:, 1]) * (n_ == "still")), (-0.4, -0.02, -1.1), (0.4, 2.35, 0.75), 0.042, 820))
for name, coat, skirt, hat in (("man", "#5b7a86", "#5a4634", "#c9a964"), ("woman", "#b2482f", "#40566a", "#e8dcc2")):
    b = Body()
    if name == "man":
        for sx, n_ in ((1, "legA"), (-1, "legB")):
            b.add(limb([(0.10 * sx, 0.82, 0), (0.11 * sx, 0.45, 0), (0.11 * sx, 0.06, 0.0), (0.11 * sx, 0.05, -0.10)], (0.12, 0.085, 0.07, 0.055)), n_, 0.03)
        b.add(limb([(0, 0.72, 0), (0, 0.92, 0)], (0.19, 0.19), (1, 1, 0.75)), "still-skirt", 0.05)
    else:
        b.add(limb([(0, 0.14, 0), (0, 0.55, 0), (0, 0.95, 0)], (0.31, 0.25, 0.15), (1, 1, 0.85)), "still-skirt", 0.04)
        for sx in (1, -1):
            b.add(egg((0.09 * sx, 0.05, -0.05), (0.06, 0.05, 0.12)), "still-skirt", 0.02)
    b.add(limb([(0, 0.95, 0), (0, 1.32, 0)], (0.165, 0.185), (1, 1, 0.70)), "still-coat", 0.05)
    b.add(limb([(-0.20, 1.35, 0), (-0.27, 1.08, 0.02), (-0.24, 0.84, -0.08)], (0.075, 0.06, 0.05)), "still-coat", 0.04)
    b.add(limb([(0.19, 1.36, 0), (0.37, 1.55, -0.02), (0.42, 1.84, -0.04)], (0.075, 0.06, 0.05)), "arm-coat", 0.04)
    b.add(egg((0.425, 1.90, -0.04), (0.05, 0.065, 0.04)), "arm-skin", 0.01)
    b.add(egg((0, 1.60, -0.01), (0.105, 0.135, 0.115)), "head-skin", 0.03)
    if name == "man":
        b.add(egg((0, 1.70, 0.0), (0.235, 0.028, 0.235)), "head-hat", 0.01).add(egg((0, 1.75, 0.0), (0.115, 0.085, 0.115)), "head-hat", 0.03)
    else:
        b.add(egg((0, 1.64, 0.03), (0.125, 0.135, 0.125)), "head-hat", 0.02)
        b.cut(egg((0, 1.58, -0.17), (0.075, 0.105, 0.075)), 0.02)
    tone = {"skirt": lin(skirt), "coat": lin(coat), "skin": lin("#b0785a"), "hat": lin(hat)}
    folk.add(name, creature(b, lambda n_, v: np.tile(tone.get(n_.split("-")[-1], lin(skirt)), (len(v), 1)), (-0.45, -0.02, -0.3), (0.6, 2.0, 0.35), 0.034, 780))
folk.save(f"{OUT}/folk.glb")

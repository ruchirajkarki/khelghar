"""Everything to swing from and among, modelled over the tiling surfaces and the
sheet of leaves from textures.py.

  python props.py <output folder>

Boughs lie along x from the trunk (x = 0) with the place to hold between 3 and
8; vines and hair hang down from 0. y is up. Material names say which surfaces
a part is made of: "bark.moss" is bark with moss growing over it.
"""

import sys

import numpy as np
from kit import *

OUT = sys.argv[1]
V3 = lambda *a: np.array(a, F)
rng = np.random.default_rng(11)

# Where things are on the sheet of leaves: left, top, right, bottom, of 1024.
SHEET = {
    "spray": (0, 0, 512, 512), "branch": (512, 0, 768, 512), "creeper": (768, 0, 1024, 512),
    "fern": (0, 512, 256, 1024), "broad": (256, 512, 512, 896), "grass": (512, 512, 768, 768),
    "beard": (768, 512, 896, 1024), "hands": (512, 768, 768, 1024), "rosette": (896, 512, 1024, 768),
    "orchid": (896, 768, 1024, 1024),
}


def pipe(points, radii, sides=10, tile=1.2, bump=0.0, lumps=3.0, moss=0.0, seed=1, sway=0.0, cap=True, stretch=1.0, shade=1.0, twist=0.0):
    """A limb of wood or bone: a tube whose skin rises and falls, with surface coordinates in tiles."""
    P = np.asarray(points, F)
    R = np.asarray(radii if np.ndim(radii) else [radii] * len(P), F)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    side = np.cross(T[0], [0, 1, 0] if abs(T[0][1]) < 0.9 else [1, 0, 0])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    round_ = max(1, round(2 * np.pi * float(R.mean()) / tile))
    V, U, C = [], [], []
    for i in range(len(P)):
        side = side - T[i] * (side @ T[i])
        side /= np.linalg.norm(side)
        up = np.cross(side, T[i])
        a = np.linspace(0, 2 * np.pi, sides + 1)[:-1]
        a = np.append(a, a[0])
        w = a + twist * run[i]
        V.append(P[i] + R[i] * (np.cos(w)[:, None] * side + np.sin(w)[:, None] * up))
        U.append(np.stack([np.linspace(0, round_, sides + 1), np.full(sides + 1, run[i] / tile / stretch)], 1))
        C.append(np.repeat(P[i][None], sides + 1, 0))
    v, c = np.concatenate(V), np.concatenate(C)
    if bump:
        d = fbm(v, lumps, 3, seed) * bump
        o = v - c
        v = v + o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-6) * d[:, None]
    k = sides + 1
    t = []
    for i in range(len(P) - 1):
        for j in range(sides):
            a, b, e, f = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            t += [(a, b, e), (a, e, f)]
    u = np.concatenate(U)
    if cap:
        for i, s in ((0, -1), (len(P) - 1, 1)):
            v = np.concatenate([v, [P[i] + T[i] * R[i] * 0.45 * s]])
            u = np.concatenate([u, [[round_ / 2, u[i * k, 1] + 0.2 * s]]])
            for j in range(sides):
                t.append((i * k + j, i * k + j + 1, len(v) - 1) if s > 0 else (i * k + j + 1, i * k + j, len(v) - 1))
    m = Mesh(v, t, u)
    # The seam's two edges share a normal.
    n = m.n.copy()
    for i in range(len(P)):
        q = n[i * k] + n[i * k + sides]
        n[i * k] = n[i * k + sides] = q / max(np.linalg.norm(q), 1e-9)
    c = np.concatenate([c, [P[0], P[-1]]]) if cap else c
    if np.einsum("ij,ij->i", n, m.v - c).sum() < 0:
        m.t = m.t[:, ::-1]
        n = -n
    m.n = n.astype(F)
    m.uv = np.stack([u[:, 0], u[:, 1]], 1).astype(F)
    if moss:
        m.blend = np.clip(moss * (0.35 + 0.75 * n[:, 1] + 0.35 * fbm(m.v, 0.9, 2, seed + 7)), 0, 1).astype(F)
    m.sway = np.full(len(m.v), sway, F)
    m.shade = np.full(len(m.v), shade, F)
    return m


def card(cell, at, up, face, tall, wide=None, bend=0.0, rows=2, cols=1, sway=(0.0, 0.4), shade=1.0, cup=0.0, flip=False, turn=0.0):
    """A leafy card growing from `at` along `up`, facing `face`, curling over by `bend`."""
    l, tp, r, b = [q / 1024 for q in SHEET[cell]]
    e = 1.5 / 1024
    l, tp, r, b = l + e, tp + e, r - e, b - e
    wide = wide or tall * (r - l) / (b - tp)
    up = np.asarray(up, F) / np.linalg.norm(up)
    face = np.asarray(face, F)
    side = np.cross(up, face)
    side /= max(np.linalg.norm(side), 1e-6)
    face = np.cross(side, up)
    V, U, N, S = [], [], [], []
    p = np.asarray(at, F)
    d = up
    hang = cell in ("creeper", "beard")
    for i in range(rows + 1):
        v = i / rows
        if i:
            a = bend / rows
            d = d * np.cos(a) + face * np.sin(a)
            face = np.cross(side, d)
            p = p + d * tall / rows
        for j in range(cols + 1):
            u = j / cols * 2 - 1
            V.append(p + side * u * wide / 2 - face * cup * wide * u * u)
            uu = (u if not flip else -u) * 0.5 + 0.5
            vv = v if hang else 1 - v
            if cell == "spray" and turn:
                co, si = np.cos(turn), np.sin(turn)
                x, y = uu - 0.5, vv - 0.5
                uu, vv = np.clip(0.5 + (x * co - y * si) * 0.92, 0, 1), np.clip(0.5 + (x * si + y * co) * 0.92, 0, 1)
            U.append((l + (r - l) * uu, 1 - (tp + (b - tp) * vv)))
            N.append(face + side * u * 0.5)
            S.append(sway[0] + (sway[1] - sway[0]) * v)
    t = []
    k = cols + 1
    for i in range(rows):
        for j in range(cols):
            a, b_, c, q = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            t += [(a, b_, c), (a, c, q)]
    n = np.array(N, F)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    m = Mesh(V, t, U, n)
    m.sway = np.array(S, F)
    m.shade = np.full(len(V), shade, F)
    return m


def round_normals(m, c, k=0.75):
    """Light a bunch of cards as one soft round thing."""
    o = m.v - np.asarray(c, F)
    o /= np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-6)
    n = m.n * (1 - k) + o * k
    m.n = (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)).astype(F)
    return m


def uvec(r):
    d = r.normal(size=3)
    return d / np.linalg.norm(d)


def walk(a, b, n, wobble, seed, sag=0.0):
    t = np.linspace(0, 1, n)[:, None]
    P = np.asarray(a, F) + (np.asarray(b, F) - np.asarray(a, F)) * t
    s = np.stack([noise(np.concatenate([t * n * 0.45 + k * 9.3, t * 0, t * 0 + seed], 1), 1.0, seed + k) for k in range(3)], 1)
    P = P + s * wobble * np.sin(np.pi * np.clip(t * 1.2, 0, 1))
    P[:, 1] -= (sag * np.sin(np.pi * t))[:, 0]
    return P.astype(F)


# --- Holds -------------------------------------------------------------------------


def bough(seed, r=np.random.default_rng):
    r = r(seed)
    P = walk((-0.6, -0.5, 0), (10.6, 0.25, 0), 15, 0.22, seed)
    # Straight where hands go.
    k = smooth(2, 3.2, P[:, 0]) * smooth(9, 7.8, P[:, 0])
    P[:, 1] *= 1 - k * 0.8
    P[:, 2] *= 1 - k * 0.8
    R = np.interp(P[:, 0], [-0.6, 1, 3, 8, 10.6], [0.62, 0.36, 0.23, 0.17, 0.06])
    wood = [pipe(P, R, 10, 1.1, 0.045, 2.2, 1.25, seed)]
    leaf = []
    at = lambda x: np.array([np.interp(x, P[:, 0], P[:, i]) for i in range(3)], F)
    # Side branches, up and away from the hands.
    for x, s, l in ((1.5, 1, 2.2), (2.5, -1, 1.7), (8.6, 1, 1.9), (9.4, -1, 1.6), (10.2, 0.2, 1.4)):
        d = V3(0.55 + 0.3 * r.random(), 0.75 + 0.3 * r.random(), s * (0.6 + 0.4 * r.random()))
        a = at(x)
        Q = walk(a, a + d * l, 5, 0.12, seed + int(x * 10))
        wood.append(pipe(Q, np.linspace(0.09, 0.03, 5), 5, 0.8, 0.0, 1, 0.8, seed))
        for i in range(3):
            q = Q[2 + i]
            up = d / np.linalg.norm(d) * 0.6 + uvec(r) * 0.6 + V3(0, 0.25, 0)
            leaf.append(card("branch", q, up, uvec(r) + V3(0, 1, 0), r.uniform(1.2, 1.7), bend=r.uniform(0.2, 0.7), sway=(0.1, 0.5), shade=r.uniform(0.8, 1.05)))
        leaf.append(round_normals(card("spray", Q[-1] - d * 0.35, d + uvec(r) * 0.4, uvec(r) + V3(0, 1, 0), 2.0, sway=(0.2, 0.5), turn=r.uniform(0, 6)), a - V3(0, 0.6, 0)))
    # What lives on it: hanging moss, creeper, ferns, a red rosette.
    for x in (0.9, 2.1, 8.9):
        leaf.append(card("beard", at(x) - V3(0, 0.08, 0), (0, -1, 0), (r.normal(0, 0.3), 0, 1), r.uniform(1.3, 2.4), 0.6, sway=(0, 0.6), shade=0.95))
    leaf.append(card("creeper", at(1.7) + V3(0, 0.05, 0.1), (0, -1, 0.1), (0.3, 0, 1), 2.6, sway=(0, 0.5)))
    for x in (0.5, 2.0, 4.6, 7.4):
        a0 = r.uniform(0, 6)
        for q in range(4 if x < 4 else 3):
            a = a0 + q * 2 * np.pi / 4
            leaf.append(card("fern", at(x) + V3(0, 0.15, 0), (np.cos(a) * 0.8, 0.75, np.sin(a) * 0.8), (np.cos(a), -0.2, np.sin(a)) * V3(1, 1, 1), r.uniform(0.6, 1.0), bend=0.9, sway=(0, 0.35), shade=0.95))
    for a in (0.3, 2.2, 4.2):
        leaf.append(card("rosette", at(3.2 if seed % 2 else 8.2) + V3(0, 0.12, 0), (np.cos(a) * 0.35, 1, np.sin(a) * 0.35), (np.cos(a), 0.2, np.sin(a)), 0.62, 0.42, bend=0.5, sway=(0, 0.1)))
    return [(join(*wood), "bark.moss"), (join(*leaf), "leaves")]


def springy(seed):
    r = np.random.default_rng(seed)
    P = walk((-0.4, -1.3, 0), (10.4, -0.35, 0), 16, 0.1, seed)
    P[:, 1] += 1.3 * np.sin(np.pi * np.clip((P[:, 0] + 0.4) / 11, 0, 1)) * 0.75
    k = smooth(2, 3.2, P[:, 0]) * smooth(9, 7.8, P[:, 0])
    P[:, 1] = P[:, 1] * (1 - k) + 0.0 * k
    R = np.interp(P[:, 0], [-0.4, 2, 6, 10.4], [0.24, 0.17, 0.12, 0.035])
    wood = [pipe(P, R, 8, 0.7, 0.012, 3, 0.3, seed, sway=0.0)]
    leaf = []
    at = lambda x: np.array([np.interp(x, P[:, 0], P[:, i]) for i in range(3)], F)
    for i in range(26):
        x = 1.2 + 9.0 * ((i + 0.5) / 26)
        s = 1 if i % 2 else -1
        big = 1.25 if (x < 2.9 or x > 8) else 0.75
        up = V3(0.55, 0.75 if big > 1 else 0.95, s * 0.85) + uvec(r) * 0.22
        leaf.append(card("broad", at(x), up, V3(0, 1, -s * 0.3), big * r.uniform(0.85, 1.2), bend=0.75, cup=0.12, cols=2, sway=(0.05, 0.6), shade=r.uniform(0.95, 1.15)))
    for i in range(5):
        leaf.append(card("branch", at(9.6 + i * 0.18), V3(1, 0.5, 0) + uvec(r) * 0.7, V3(0, 1, 0) + uvec(r) * 0.3, 1.7, bend=0.5, sway=(0.2, 0.8), shade=1.1))
    return [(join(*wood), "bark.moss"), (join(*leaf), "leaves")]


def dead(seed):
    P = walk((-0.5, -0.4, 0), (9.0, 0.2, 0), 14, 0.42, seed)
    k = smooth(2, 3.2, P[:, 0]) * smooth(8.8, 7.8, P[:, 0])
    P[:, 1:] *= (1 - k * 0.75)[:, None]
    R = np.interp(P[:, 0], [-0.5, 1.5, 7, 9], [0.42, 0.24, 0.17, 0.12])
    wood = [pipe(P, R, 8, 1.4, 0.07, 3.5, 0.0, seed)]
    at = lambda x: np.array([np.interp(x, P[:, 0], P[:, i]) for i in range(3)], F)
    # Snapped-off stubs and splinters.
    for x, d, l in ((1.2, (0.4, 0.8, 0.5), 0.9), (2.3, (0.2, 0.9, -0.6), 0.6), (6.9, (0.5, 0.9, 0.3), 0.8), (8.3, (0.6, 0.4, -0.7), 1.1)):
        Q = walk(at(x), at(x) + V3(*d) * l, 4, 0.08, seed + int(x * 9))
        wood.append(pipe(Q, [0.1, 0.075, 0.055, 0.02], 5, 0.8, 0.02, 4, 0, seed))
    for i in range(7):
        a = i * 0.9
        o = V3(0, np.cos(a) * 0.09, np.sin(a) * 0.09)
        wood.append(pipe([at(8.9) + o, at(8.9) + o * 1.5 + V3(0.35 + 0.35 * (i % 3), 0.03, 0)], [0.04, 0.004], 3, 0.6, cap=False, seed=seed))
    shelf = []
    for x, s in ((0.8, 1), (1.15, 1), (1.0, -1), (2.7, -1)):
        q = at(x)
        a = np.linspace(0, np.pi, 8)
        w = 0.34
        rim = np.stack([np.cos(a) * w, np.sin(a) * 0 - 0.02, np.sin(a) * w * s], 1)
        v = np.concatenate([[V3(0, 0.09, 0)], rim, [V3(0, -0.09, 0)]]) + q + V3(0, 0, s * 0.2)
        t = [(0, i + 1, i + 2) for i in range(7)] + [(9, i + 2, i + 1) for i in range(7)]
        m = Mesh(v, t if s < 0 else [q_[::-1] for q_ in t], v[:, [0, 2]] * 0.8)
        shelf.append(m)
    return [(join(*wood), "vine.bone"), (join(*shelf), "bone.vine")], 0.9


def liana(seed, long=10.0):
    r = np.random.default_rng(seed)
    n = 22
    y = np.linspace(0, -long, n)
    wood = []
    for k in range(2):
        a = np.linspace(0, 9, n) + k * np.pi
        w = 0.085 + 0.03 * np.sin(y * 1.3 + seed)
        P = np.stack([np.cos(a) * w, y, np.sin(a) * w], 1)
        wood.append(pipe(P, np.interp(y, [-long, -long * 0.7, 0], [0.05, 0.085, 0.1]) * (1 if k else 0.8), 6, 0.6, 0.015, 4, 0.35, seed + k))
    # The curl at the end, where hands stop.
    a = np.linspace(0, 5, 12)
    C = np.stack([np.sin(a) * 0.32 * (1 - a / 9), -long - 0.32 + np.cos(a) * 0.32 * (1 - a / 9), a * 0.02], 1)
    wood.append(pipe(C, np.linspace(0.075, 0.02, 12), 5, 0.6, 0, 1, 0.2, seed))
    leaf = []
    for i in range(15):
        q = V3(0, -long * (0.03 + 0.62 * (i / 14)), 0)
        d = uvec(r) * V3(1, 0.2, 1)
        leaf.append(card("creeper", q, d * 0.45 + V3(0, -1, 0), d + V3(0, 0.3, 0), r.uniform(1.0, 1.9), sway=(0.1, 0.6), shade=r.uniform(0.85, 1.1)))
    for i in range(5):
        d = uvec(r) * V3(1, 0.3, 1) + V3(0, 0.3, 0)
        leaf.append(card("branch", V3(0, -long * (0.2 + 0.16 * i), 0), d, V3(0, 1, 0), 0.9, bend=0.8, sway=(0.1, 0.5)))
    return [(join(*wood), "vine.moss"), (join(*leaf), "leaves")]


def fur(seed, long=13.0):
    """A lock of the giant's own hair, hanging from somewhere above, knotted and tufted where it ends."""
    r = np.random.default_rng(seed)
    parts = []
    n = 14
    y = np.linspace(0, -long, n)
    for k in range(17):
        a = k * 2.4
        w = 0.34 * np.sqrt((k + 0.5) / 17)
        # Drawn together above the hand, then loose again.
        waist = 1 - 0.62 * np.exp(-(((y + long * 0.86) / 0.9) ** 2)) + 0.35 * smooth(-long * 0.9, -long, y)
        wave = np.stack([noise(np.stack([y * 0.5, y * 0 + k, y * 0], 1), 1.0, seed + q) for q in (1, 2)], 1) * 0.12
        P = np.stack([np.cos(a) * w * waist + wave[:, 0], y - 0.5 * r.random() * smooth(-long * 0.8, -long, y), np.sin(a) * w * waist + wave[:, 1]], 1)
        parts.append(pipe(P, np.interp(y, [-long, -long * 0.92, 0], [0.012, 0.075, 0.08]), 4, 0.35, 0, 1, 0.0, seed, sway=0.0, cap=False, stretch=6, shade=r.uniform(0.65, 1.0)))
    ring = np.linspace(0, 2 * np.pi, 13)
    for q in (0.0, 0.12, 0.25):
        parts.append(pipe(np.stack([np.cos(ring) * 0.2, -long * 0.86 + q + 0.05 * np.sin(ring), np.sin(ring) * 0.2], 1), 0.05, 5, 0.4, 0, 1, 0, seed, cap=False))
    m = join(*parts)
    m.sway = np.clip(-m.v[:, 1] / long, 0, 1).astype(F) * 0.25
    return [(m, "vine.bone")]


def rib(seed):
    """One of its ribs, standing out of the hide in an arch. The crown of the arch is at 0; feet 16 down, 12 out."""
    a = np.linspace(-1, 1, 25)
    x = np.sign(a) * np.abs(a) ** 0.92 * 12.5
    y = -16.5 * (1 - np.sqrt(np.maximum(1 - (np.abs(x) / 12.8) ** 2.6, 0)))
    P = np.stack([x, y, 0.5 * np.sin(a * 2.0) + noise(np.stack([a * 3, a * 0, a * 0], 1), 1, seed) * 0.35], 1)
    P[:, 1] = P[:, 1] * 1.0
    R = 0.3 + 0.62 * smooth(2, 12, np.abs(P[:, 0])) + 0.1 * np.abs(noise(np.stack([a * 6, a * 0, a * 0], 1), 1, seed + 4))
    m = pipe(P, R, 14, 2.4, 0.09, 1.2, 0.55, seed, stretch=1.3)
    m.blend *= smooth(1.0, 9, np.abs(m.v[:, 0])) * 0.9 + 0.1
    # Flattened, with a keel along the outside.
    c = np.stack([np.interp(m.v[:, 0], P[:, 0], P[:, i]) for i in range(3)], 1)
    m.v[:, 2] = c[:, 2] + (m.v[:, 2] - c[:, 2]) * 1.35
    r = np.random.default_rng(seed)
    leaf = []
    for s in (-1, 1):
        for q in range(5):
            x0 = s * r.uniform(6, 11.5)
            p = V3(x0, np.interp(x0, P[:, 0], P[:, 1]) + 0.25, 0)
            for e in range(3):
                d = uvec(r) * V3(1, 0.4, 1) + V3(0, 0.7, 0)
                leaf.append(card("fern" if q % 2 else "grass", p, d, d * V3(1, -0.4, 1), r.uniform(0.9, 1.5), bend=0.8, sway=(0, 0.4)))
        p = V3(s * 7, np.interp(s * 7, P[:, 0], P[:, 1]) - 0.4, 0)
        leaf.append(card("beard", p, (0, -1, 0), (s * 0.4, 0, 1), 3.6, 1.0, sway=(0, 0.6)))
        leaf.append(card("creeper", p + V3(s * 1.5, -0.8, 0.2), (0, -1, 0), (0.2, 0, 1), 4.2, sway=(0, 0.5)))
    return [(m, "bone.moss"), (join(*leaf), "leaves")]


def spur(seed):
    """A back plate's long spur, reaching over the way: base at x = 0, hands between 3 and 8."""
    P = np.array([(-2.6, -6.5, 0), (-1.8, -4.0, 0.1), (-0.4, -1.8, 0.1), (1.5, -0.45, 0), (3.2, 0, 0), (5.5, 0.12, 0), (8, 0.35, 0), (9.6, 0.95, -0.1), (10.6, 1.7, -0.2)], F)
    t = np.linspace(0, 8, 24)
    from scipy.interpolate import CubicSpline

    P = CubicSpline(np.arange(9), P)(t).astype(F)
    R = np.interp(t, [0, 2, 4, 6, 8], [1.35, 0.75, 0.33, 0.26, 0.05])
    m = pipe(P, R, 12, 2.0, 0.06, 1.6, 0.5, seed, stretch=1.3)
    m.blend *= smooth(2.5, -1.5, m.v[:, 0])
    # Growth rings near the root.
    k = smooth(1.5, -1, m.v[:, 0]) * 0.07 * np.sin(m.uv[:, 1] * 16)
    m.v += m.n * k[:, None]
    return [(m, "bone.moss")]


def antler(seed):
    """A crown tine, forked: hands between 3 and 8."""
    P = np.array([(-3.2, -7, 0), (-2.0, -4.2, 0.2), (-0.4, -1.6, 0.2), (1.6, -0.3, 0), (3.4, 0, 0), (6, 0.05, 0), (8.2, 0.5, 0), (10, 1.7, 0), (11, 3.2, 0.2)], F)
    from scipy.interpolate import CubicSpline

    t = np.linspace(0, 8, 22)
    P = CubicSpline(np.arange(9), P)(t).astype(F)
    parts = [pipe(P, np.interp(t, [0, 2, 4, 6, 8], [0.95, 0.55, 0.3, 0.25, 0.05]), 10, 1.8, 0.05, 2, 0.55, seed, stretch=1.4)]
    for i, d, l in ((6, (0.2, 1, 0.5), 3.6), (9, (0.3, 1, -0.55), 3.0), (16, (0.5, 1, 0.4), 2.2)):
        Q = walk(P[i], P[i] + V3(*d) * l, 7, 0.2, seed + i)
        Q[:, 0] += np.linspace(0, 1, 7) ** 2 * 0.8
        parts.append(pipe(Q, np.linspace(0.27, 0.03, 7), 7, 1.4, 0.03, 2, 0.4, seed + i, stretch=1.4))
    m = join(*parts)
    leaf = []
    r = np.random.default_rng(seed)
    for i in range(6):
        p = P[2 + i] + V3(0, 0.35, 0)
        leaf.append(card("orchid" if i % 2 else "rosette", p, (r.normal(0, 0.4), 1, r.normal(0, 0.6)), (r.normal(), 0.2, 1), 0.9, bend=0.4, sway=(0, 0.2), shade=1.1))
    leaf.append(card("beard", P[7] - V3(0, 0.2, 0), (0, -1, 0), (0, 0, 1), 2.4, 0.7, sway=(0, 0.6)))
    leaf.append(card("beard", P[5] - V3(0, 0.3, 0), (0, -1, 0), (0.6, 0, 1), 3.2, 0.8, sway=(0, 0.6)))
    return [(m, "bone.moss"), (join(*leaf), "leaves")]


# --- The forest -----------------------------------------------------------------------


def trunk(seed, h=34.0, r0=1.35, low=False, bent=1.1):
    r = np.random.default_rng(seed)
    n = 6 if low else 18
    sides = 7 if low else 18
    y = np.concatenate([[-3.0], np.linspace(-1, h, n - 1) if low else np.concatenate([np.linspace(-1, 5, 7), np.linspace(7, h, n - 8)])])
    P = np.stack([noise(np.stack([y * 0.09, y * 0, y * 0], 1), 1, seed) * bent, y, noise(np.stack([y * 0.09, y * 0, y * 0], 1), 1, seed + 3) * bent], 1)
    R = r0 * np.interp(y, [-3, 0, 4, 14, h], [1.25, 1.15, 0.92, 0.8, 0.55])
    m = pipe(P, R, sides, 2.6, 0.0 if low else 0.11, 0.9, 0.9, seed, cap=False, stretch=1.0)
    o = m.v - np.stack([np.interp(m.v[:, 1], y, P[:, 0]), m.v[:, 1], np.interp(m.v[:, 1], y, P[:, 2])], 1)
    a = np.arctan2(o[:, 2], o[:, 0])
    # Buttress roots.
    f = np.maximum(0, np.cos(a * (4 + seed % 2) + seed)) ** 2.2
    k = np.exp(-np.maximum(m.v[:, 1] + 1.2, 0) / 2.1) * f * 2.3
    m.v += (o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-6)) * k[:, None]
    n_ = normals(m.v, m.t)
    for i in range(len(P)):
        q = n_[i * (sides + 1)] + n_[i * (sides + 1) + sides]
        n_[i * (sides + 1)] = n_[i * (sides + 1) + sides] = q / np.linalg.norm(q)
    m.n = n_
    m.blend = np.clip(0.9 * smooth(13, -1, m.v[:, 1] + fbm(m.v, 0.5, 2, seed) * 5) + 0.25 * fbm(m.v, 0.7, 2, seed + 5), 0, 1).astype(F)
    m.shade = (0.55 + 0.45 * smooth(-1, 3, m.v[:, 1])).astype(F)
    out = [(m, "bark.moss")]
    if not low:
        leaf = []
        for i in range(9):
            a = r.uniform(0, 6.28)
            yy = r.uniform(3, 20)
            d = V3(np.cos(a), 0, np.sin(a))
            c = V3(np.interp(yy, y, P[:, 0]), yy, np.interp(yy, y, P[:, 2])) + d * np.interp(yy, y, R) * 0.96
            if i % 3 == 0:
                for e in range(4):
                    b = a + (e - 1.5) * 0.7
                    leaf.append(card("fern", c, (np.cos(b), 0.9, np.sin(b)), (np.cos(b), -0.3, np.sin(b)), 1.7, bend=1.2, sway=(0, 0.3)))
            elif i % 3 == 1:
                leaf.append(card("creeper", c, (0, -1, 0), d, 4.6, 2.2, sway=(0, 0.25)))
                leaf.append(card("creeper", c + V3(0, -1.6, 0) + d * 0.1, (0.15, -1, 0.1), d, 4.0, 2.0, sway=(0, 0.25), shade=0.9, flip=True))
            else:
                leaf.append(card("hands", c - d * 0.05, (0, 1, 0), d, 1.7, sway=(0, 0.15)))
                leaf.append(card("hands", c - d * 0.05 + V3(0.2, 1.1, 0.1), (0.3, 1, 0), d, 1.3, sway=(0, 0.15), flip=True))
        out.append((join(*leaf), "leaves"))
    return out


def crown(seed, wide=6.0, n=26):
    """A dome of leaf sprays, dark within."""
    r = np.random.default_rng(seed)
    leaf = []
    for i in range(n):
        z = 1 - (i + 0.5) / n * 1.35
        a = i * 2.39996 + r.normal(0, 0.2)
        q = np.sqrt(max(0, 1 - z * z))
        d = V3(np.cos(a) * q, z, np.sin(a) * q)
        k = r.uniform(0.75, 1.0)
        c = d * V3(wide, wide * 0.55, wide) * k
        size = wide * r.uniform(0.78, 1.05)
        side = np.cross(d, V3(0, 1, 0.01))
        side /= np.linalg.norm(side)
        up = np.cross(side, d) + d * 0.25
        m = card("spray", c - up / np.linalg.norm(up) * size / 2, up, d + uvec(r) * 0.35, size, sway=(0.35, 0.5), turn=r.uniform(0, 6.28), shade=0.55 + 0.5 * (z * 0.5 + 0.5) * k + 0.08 * r.normal())
        leaf.append(round_normals(m, (0, -wide * 0.35, 0), 0.8))
    return [(join(*leaf), "leaves")]


def bush(seed, cells_, n, tall, spread=0.9):
    r = np.random.default_rng(seed)
    leaf = []
    for i in range(n):
        a = i * 2.4 + r.normal(0, 0.25)
        d = V3(np.cos(a), 0, np.sin(a))
        s = spread * r.uniform(0.7, 1.15)
        up = d * s * (0.55 + 0.6 * (i % 3) / 2) + V3(0, 1, 0)
        face = d * 1.0 - V3(0, s, 0)
        cell = cells_[i % len(cells_)]
        leaf.append(card(cell, d * 0.12, up, face, tall * r.uniform(0.75, 1.15), bend=r.uniform(0.6, 1.2) if cell != "grass" else 0.35, rows=3 if cell in ("fern", "broad") else 2, cols=2 if cell == "broad" else 1, cup=0.1 if cell == "broad" else 0, sway=(0, 0.45), shade=r.uniform(0.85, 1.1)))
    m = join(*leaf)
    m.shade = m.shade * (0.5 + 0.5 * smooth(0, tall * 0.5, m.v[:, 1]))
    m.n = (m.n * 0.45 + V3(0, 0.75, 0)).astype(F)
    m.n /= np.linalg.norm(m.n, axis=1, keepdims=True)
    return [(m, "leaves")]


def boulder(seed, faces=420):
    b = Body(lambda p: fbm(p, 2.2, 3, seed) * 0.12)
    r = np.random.default_rng(seed)
    b.add(ellipsoid((0, 0, 0), (1.3, 0.85, 1.0)), "a")
    for _ in range(4):
        b.add(ellipsoid(uvec(r) * V3(0.8, 0.4, 0.7), r.uniform(0.35, 0.7, 3)), "a", 0.15)
    v, t = mesh_field(b.field, (-2.2, -1.6, -2), (2.2, 1.6, 2), 0.11, faces)
    m = Mesh(v, t)
    n = m.n
    # Laid on from whichever side it faces most.
    k = np.abs(n).argmax(1)
    m.uv = np.where((k == 0)[:, None], v[:, [2, 1]], np.where((k == 1)[:, None], v[:, [0, 2]], v[:, [0, 1]])).astype(F) / 2.2
    m.blend = np.clip(0.2 + 0.9 * n[:, 1] + fbm(v, 1.5, 2, seed) * 0.3, 0, 1).astype(F)
    m.shade = (0.5 + 0.5 * smooth(-0.8, 0.2, v[:, 1])).astype(F)
    return [(m, "rock.moss")]


def mushrooms(seed):
    r = np.random.default_rng(seed)
    caps, stems = [], []
    for i in range(5):
        a = i * 2.4
        d = 0.3 * np.sqrt(i)
        h = r.uniform(0.45, 1.25) * (1 - 0.06 * i)
        w = h * r.uniform(0.32, 0.45)
        o = V3(np.cos(a) * d, 0, np.sin(a) * d)
        top = o + V3(np.cos(a) * 0.15 * i * 0.3, h, np.sin(a) * 0.15 * i * 0.3)
        stems.append(pipe(walk(o - V3(0, 0.2, 0), top, 6, 0.04, i + 3), np.linspace(0.075, 0.045, 6) * (0.6 + h * 0.5), 5, 0.5, 0, 1, 0, i, cap=False, shade=0.95))
        prof = np.array([(0.0, 0.42), (0.35, 0.4), (0.72, 0.26), (0.97, 0.03), (1.0, -0.06), (0.9, -0.05), (0.5, 0.05), (0.08, 0.08)])
        k = 10
        V, U = [], []
        for j in range(k + 1):
            b = j / k * 2 * np.pi
            wob = 1 + 0.06 * np.sin(b * 3 + i)
            V.append(np.stack([np.cos(b) * prof[:, 0] * w * wob, prof[:, 1] * w, np.sin(b) * prof[:, 0] * w * wob], 1) + top)
            U.append(np.stack([np.full(8, j / k * 2), np.arange(8) / 8], 1))
        t = [(j * 8 + q, j * 8 + q + 1, (j + 1) * 8 + q + 1) for j in range(k) for q in range(7)] + [(j * 8 + q, (j + 1) * 8 + q + 1, (j + 1) * 8 + q) for j in range(k) for q in range(7)]
        m = Mesh(np.concatenate(V), t, np.concatenate(U))
        if (m.n[::8, 1]).mean() < 0:
            m.t = m.t[:, ::-1]
            m.n = -m.n
        m.shade = np.tile([1.0, 1.0, 0.95, 0.9, 0.8, 0.9, 0.7, 0.4], k + 1).astype(F)
        # Gills and rim glow: the second channel says how much.
        m.blend = np.tile([0.25, 0.25, 0.35, 0.7, 1, 1, 0.9, 0.6], k + 1).astype(F)
        caps.append(m)
    return [(join(*stems), "bone.hide"), (join(*caps), "glow")]


def fruit():
    """Figs on a twig, a sun fig, and the leaf you fall under."""
    def ball(c, w, h, k=12, n=9, neck=0.35):
        V, U = [], []
        for i in range(n):
            a = np.pi * i / (n - 1)
            y = np.cos(a)
            rr = np.sin(a) * (1 - neck * smooth(0.0, 1, y)) * w
            for j in range(k + 1):
                b = 2 * np.pi * j / k
                rib = 1 + 0.025 * np.cos(b * 6)
                V.append((c[0] + np.cos(b) * rr * rib, c[1] + y * h, c[2] + np.sin(b) * rr * rib))
                U.append((j / k, i / (n - 1)))
        t = []
        for i in range(n - 1):
            for j in range(k):
                a, b = i * (k + 1) + j, (i + 1) * (k + 1) + j
                t += [(a, a + 1, b + 1), (a, b + 1, b)]
        m = Mesh(V, t, U)
        if np.einsum("ij,ij->i", m.n, m.v - V3(*c)).sum() < 0:
            m.n = -m.n
            m.t = m.t[:, ::-1]
        m.shade = np.repeat(np.linspace(0.8, 1, n), k + 1).astype(F)
        return m

    figs = join(ball((0, 0, 0), 0.24, 0.29, 8, 7), ball((0.28, -0.14, 0.12), 0.2, 0.25, 8, 7), ball((-0.18, -0.22, 0.18), 0.21, 0.26, 8, 7))
    twig = [pipe([(0.02, 0.75, 0), (0, 0.5, 0), (0, 0.26, 0)], [0.03, 0.03, 0.025], 5, 0.4, cap=False), pipe([(0, 0.5, 0), (0.2, 0.3, 0.08), (0.28, 0.1, 0.12)], 0.02, 4, 0.4, cap=False), pipe([(0, 0.45, 0), (-0.14, 0.2, 0.12), (-0.18, 0.03, 0.18)], 0.02, 4, 0.4, cap=False)]
    lv = [card("broad", (0, 0.6, 0), (np.cos(a), 0.45, np.sin(a)), (np.cos(a), -1, np.sin(a)) * V3(-0.2, -1, -0.2), 0.75, bend=-0.5, cup=0.1, cols=2, sway=(0, 0.3), shade=1.15) for a in (0.4, 2.7, 4.6)]
    a = [(figs, "fig"), (join(*twig), "vine.moss"), (join(*lv), "leaves")]
    sun = ball((0, 0, 0), 0.42, 0.48, 18, 13)
    b = [(sun, "sun"), (pipe([(0, 0.95, 0), (0.03, 0.7, 0), (0, 0.44, 0)], [0.04, 0.045, 0.05], 5, 0.4, cap=False), "vine.moss"), (join(*[card("broad", (0, 0.55, 0), (np.cos(q), 0.35, np.sin(q)), (0, 1, 0), 0.85, bend=0.6, cup=0.1, cols=2, sway=(0, 0.3), shade=1.2) for q in (0, 2.1, 4.2)]), "leaves")]
    big = card("broad", (0, 0, 0), (0, 0.35, -1), (0, 1, 0), 2.7, 1.9, bend=0.9, rows=5, cols=4, cup=0.22, sway=(0, 0.25), shade=1.1)
    big.v -= V3(0, 0, -1.3)
    c = [(big, "leaves"), (pipe([(0, -0.5, 1.75), (0, -0.2, 1.5), (0, 0, 1.3)], [0.05, 0.05, 0.04], 5, 0.4), "vine.moss")]
    return a, b, c


def claw():
    """The giant's claw: three horn hooks from a wrinkled toe, reaching down. Hands hold the middle hook at 0."""
    from scipy.interpolate import CubicSpline

    horn, skin = [], []
    for k, (z, s) in enumerate(((-2.3, 0.85), (0, 1.0), (2.3, 0.88))):
        C = np.array([(-3.4, 6.6, z * 0.9), (-2.6, 4.1, z), (-1.2, 1.7, z), (0.0, 0.1, z * 1.05), (0.7, -1.6, z * 1.05), (0.9, -3.4, z)], F) * V3(s, s, 1)
        t = np.linspace(0, 5, 18)
        P = CubicSpline(np.arange(6), C)(t).astype(F)
        horn.append(pipe(P, np.interp(t, [0, 1, 3, 5], [0.95, 0.9, 0.5, 0.05]) * s, 12, 1.8, 0.04, 2, 0, 5 + k, stretch=1.6, shade=0.72))
        T = np.array([(-7.5, 14, z * 0.35), (-6, 11.5, z * 0.6), (-4.6, 9, z * 0.85), (-3.4, 6.6, z * 0.9), (-3.0, 5.4, z * 0.95)], F)
        t = np.linspace(0, 4, 14)
        P = CubicSpline(np.arange(5), T)(t).astype(F)
        skin.append(pipe(P, np.interp(t, [0, 1.6, 2.4, 3.2, 4], [1.9, 1.5, 1.75, 1.45, 1.05]) * s, 14, 3.0, 0.16, 1.1, 0.35, 9 + k))
    skin.append(pipe([(-13, 24, 0), (-10.5, 19, 0), (-7.6, 14, 0), (-6.4, 11.8, 0)], [3.0, 3.2, 3.1, 2.0], 18, 3.2, 0.3, 0.6, 0.6, 3))
    return [(join(*horn), "bone.vine"), (join(*skin), "hide.moss")]


def log(seed):
    """A fallen trunk to slide down, one piece 8 long, meant to be laid end to end and bent along the way."""
    n = 9
    P = np.stack([np.linspace(0, 8, n), np.zeros(n), np.zeros(n)], 1)
    m = pipe(P, 0.75, 14, 2.4, 0.0, 1, 1.1, seed, cap=False)
    return [(m, "bark.moss")]


def save(name, parts):
    if isinstance(parts, tuple) and isinstance(parts[1], float):
        parts = parts[0]
    g.mesh(name, parts)
    print(f"{name:12}", *[f"{mat} {len(m.t)}" for m, mat in parts])


g = Gltf()
save("bough_a", bough(3))
save("bough_b", bough(8))
save("springy", springy(5))
save("dead", dead(6))
save("liana", liana(4))
save("fur", fur(7))
save("rib", rib(9))
save("spur", spur(12))
save("antler", antler(14))
save("claw", claw())
figs, sun, big = fruit()
save("figs", figs)
save("sun", sun)
save("leaf", big)
save("trunk_a", trunk(21))
save("trunk_b", trunk(32, 38, 1.7))
# Straight, so a bough can be let into it at any height.
save("trunk_c", trunk(43, 34, 1.4, bent=0.1))
save("trunk_far", trunk(21, low=True))
save("crown_a", crown(2))
save("crown_b", crown(7, 6, 20))
save("crown_far", crown(5, 6, 9))
save("fern", bush(3, ["fern"], 9, 2.2))
save("broad", bush(4, ["broad", "broad", "broad", "grass"], 9, 1.9, 0.7))
save("grass", bush(5, ["grass"], 5, 1.4, 0.4))
save("mixed", bush(6, ["branch", "hands", "fern", "rosette"], 9, 1.7, 0.6))
save("rock_a", boulder(1))
save("rock_b", boulder(6))
save("mushrooms", mushrooms(2))
g.save(f"{OUT}/props.glb")

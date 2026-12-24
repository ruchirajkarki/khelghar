"""Everything that stands about in Tidewick, from a harbour bell to a biscuit.

PROPS[name]() gives a model at the origin, resting on y=0. Where one is made
in several looks, the function takes the variant.
"""

import numpy as np
from field import cells, fbm, smooth
from houses import STONE, box, door, leafy, shopsign, window
from kit import *

PROPS = {}
BRASS, IRON, STEEL = "#b98f45", "#3a4246", "#8f979b"
rng_ = np.random.default_rng


def prop(f):
    PROPS[f.__name__.strip("_")] = f
    return f


def ring(r, t, layer="iron", tint=IRON, seg=20, sides=6, arc=2 * np.pi):
    a = np.linspace(0, arc, seg + 1)
    return tube(np.stack([np.cos(a) * r, np.zeros(seg + 1), np.sin(a) * r], 1), t, layer, tint, sides, cap=arc < 6.2)


# --- Street ---------------------------------------------------------------------


@prop
def barrel():
    p = [(0.0, 0.03), (0.235, 0.03), (0.235, 0.0), (0.25, 0.0), (0.25, 0.0), (0.275, 0.16), (0.295, 0.34), (0.3, 0.44), (0.295, 0.54), (0.275, 0.72), (0.25, 0.88), (0.25, 0.88), (0.235, 0.88), (0.235, 0.85), (0.235, 0.85), (0, 0.85)]
    m = [lathe(p, "plank", "#a08a72", 18)]
    for y, r in ((0.07, 0.262), (0.25, 0.288), (0.62, 0.29), (0.8, 0.266)):
        m.append(lathe([(r, y - 0.022), (r + 0.006, y - 0.022), (r + 0.007, y + 0.022), (r, y + 0.022)], "iron", IRON, 18))
    return join(m)


@prop
def crate():
    s, h = 0.36, 0.66
    m = [box(-s + 0.02, s - 0.02, 0.02, h - 0.02, -s + 0.02, s - 0.02, "plank", "#8f7c66", 0)]
    for y in np.linspace(0.02, h - 0.15, 4):
        for a in range(4):
            m.append(box(-s, s, y, y + 0.135, s - 0.022, s, "plank", rgb("#a39078") * (0.85 + 0.1 * ((a * 3 + int(y * 10)) % 4)), 0.006).turn(a * np.pi / 2))
    for a in range(4):
        for x in (-s + 0.05, s - 0.05):
            m.append(box(x - 0.045, x + 0.045, 0, h, s, s + 0.02, "plank", "#8d7a63", 0.006).turn(a * np.pi / 2))
    for x in np.linspace(-s + 0.07, s - 0.07, 5):
        m.append(box(x - 0.066, x + 0.066, h - 0.025, h, -s, s, "plank", "#a39078", 0.006, spin=np.pi / 2))
    return join(m)


@prop
def lamp():
    g = "#2c3f3c"
    m = [lathe([(0.17, 0), (0.17, 0.06), (0.17, 0.06), (0.13, 0.1), (0.11, 0.5), (0.13, 0.54), (0.075, 0.62), (0.05, 0.72), (0.045, 2.6), (0.07, 2.64), (0.045, 2.7), (0.04, 2.82)], "smooth", g, 14, flute=0.05, flutes=7)]
    m.append(tube([(-0.32, 2.55, 0), (0.32, 2.55, 0)], 0.018, "smooth", g, 6))
    # The lantern: four panes in a tapering frame.
    q = [(0.12, 2.86), (0.19, 3.3)]
    for a in range(4):
        t = a * np.pi / 2 + np.pi / 4
        m.append(tube([(np.cos(t) * q[0][0] * 1.2, 2.84, np.sin(t) * q[0][0] * 1.2), (np.cos(t) * q[1][0] * 1.2, 3.3, np.sin(t) * q[1][0] * 1.2)], 0.013, "smooth", g, 5))
    glass = lathe([(0.115 * 1.2, 2.85), (0.185 * 1.2, 3.29)], "glass", np.array([1, 0.86, 0.55]), 4).turn(np.pi / 4)
    glass.n = normals(glass.v, glass.t)
    m.append(glass)
    m.append(lathe([(0.0, 2.8), (0.16, 2.82), (0.16, 2.86), (0.1, 2.87)], "smooth", g, 4).turn(np.pi / 4))
    m.append(lathe([(0.26, 3.28), (0.265, 3.31), (0.17, 3.4), (0.07, 3.44), (0.05, 3.5), (0.07, 3.53), (0, 3.6)], "smooth", g, 12))
    return join(m)


@prop
def bench():
    m = []
    for z in (-0.17, -0.02, 0.13):
        m.append(box(-0.85, 0.85, 0.41, 0.45, z - 0.06, z + 0.06, "board", "#4e7466", 0.008))
    for y in (0.62, 0.78):
        m.append(box(-0.85, 0.85, y, y + 0.11, -0.27, -0.235, "board", "#4e7466", 0.008))
    for x in (-0.66, 0.66):
        m.append(tube([(x, 0, 0.2), (x, 0.38, 0.16), (x, 0.4, -0.2), (x, 0.9, -0.29)], 0.022, "iron", IRON, 6))
        m.append(tube([(x, 0, -0.26), (x, 0.4, -0.2)], 0.022, "iron", IRON, 6))
        m.append(tube([(x, 0.4, 0.17), (x, 0.6, 0.16), (x, 0.62, -0.24)], 0.018, "iron", IRON, 6))
    return join(m)


@prop
def bollard():
    return lathe([(0.17, -0.05), (0.17, 0.05), (0.13, 0.09), (0.105, 0.3), (0.1, 0.4), (0.16, 0.44), (0.17, 0.5), (0.1, 0.55), (0, 0.56)], "iron", "#4a5256", 14)


@prop
def flowertub(c=0):
    r = rng_(c + 5)
    m = [lathe([(0.27, 0), (0.33, 0.38), (0.34, 0.4), (0.34, 0.42), (0.34, 0.42), (0.3, 0.42), (0.29, 0.36), (0, 0.36)], "plank", "#8d7258", 16)]
    for y, q in ((0.08, 0.288), (0.31, 0.324)):
        m.append(lathe([(q, y - 0.015), (q + 0.006, y), (q + 0.005, y + 0.015)], "iron", IRON, 16))
    m.append(leafy(90, 0.17, (0.24, 0.24), r, "#6f9a45", 0.12).move(0, 0.36, 0))
    col = [("#e0503f", "#f4c542"), ("#7f6bc4", "#f0eadc"), ("#ef8fb3", "#e0503f")][c % 3]
    m += [leafy(44, 0.055, (0.27, 0.27), r, k, 0.2).move(0, 0.46, 0) for k in col]
    return join(m)


@prop
def postbox():
    red = "#a3231f"
    m = [lathe([(0.24, 0), (0.24, 0.1), (0.21, 0.13), (0.21, 1.32), (0.25, 1.36), (0.25, 1.42), (0.2, 1.5), (0.08, 1.57), (0, 1.58)], "smooth", red, 22)]
    m.append(box(-0.11, 0.11, 1.16, 1.19, 0.19, 0.218, "smooth", "#1a1210", 0.004))
    m.append(box(-0.13, 0.13, 1.2, 1.225, 0.17, 0.235, "smooth", red, 0.006))
    m.append(box(-0.12, 0.12, 0.45, 1.05, 0.17, 0.216, "smooth", rgb(red) * 0.92, 0.01))
    m.append(box(-0.075, 0.075, 0.84, 0.97, 0.2, 0.222, "smooth", "#efe6cf", 0.004))
    return join(m)


@prop
def pump():
    m = [lathe([(1.5, 0), (1.5, 0.16), (1.46, 0.22), (1.46, 0.22), (1.2, 0.22), (1.18, 0.14), (0.3, 0.12), (0, 0.12)], "slab", STONE, 28)]
    g = "#2c4a45"
    m.append(lathe([(0.26, 0.12), (0.26, 0.3), (0.17, 0.36), (0.15, 1.1), (0.2, 1.14), (0.15, 1.2), (0.14, 1.45), (0.19, 1.5), (0.12, 1.62), (0.03, 1.7), (0, 1.78)], "smooth", g, 16, flute=0.05, flutes=8))
    m.append(tube([(0, 1.05, 0.14), (0, 1.06, 0.4), (0, 0.98, 0.52), (0, 0.86, 0.54)], [0.05, 0.045, 0.045, 0.055], "smooth", g, 10))
    m.append(tube([(0, 1.36, -0.1), (0, 1.4, -0.35), (0, 1.1, -0.62), (0, 0.72, -0.66)], [0.03, 0.03, 0.022, 0.03], "iron", IRON, 8))
    m.append(PROPS["bucket"]().move(0, 0.14, 0.54))
    return join(m)


@prop
def bucket():
    m = [lathe([(0.0, 0.01), (0.12, 0), (0.165, 0.28), (0.172, 0.285), (0.172, 0.295), (0.155, 0.285), (0.115, 0.03), (0, 0.03)], "metal", STEEL, 16)]
    a = np.linspace(0, np.pi, 12)
    m.append(tube(np.stack([np.cos(a) * 0.165, 0.27 - np.sin(a) * 0.1, np.sin(a) * 0.12], 1), 0.006, "metal", STEEL, 5))
    return join(m)


@prop
def bellframe():
    m = []
    for s in (-1, 1):
        m.append(box(s * 0.9 - 0.11, s * 0.9 + 0.11, 0, 2.5, -0.11, 0.11, "rough", "#9d8468", 0.02))
        m.append(tube([(s * 0.86, 1.75, 0), (s * 0.3, 2.5, 0)], 0.06, "rough", "#9d8468", 4))
        m.append(box(s * 0.9 - 0.18, s * 0.9 + 0.18, 0, 0.16, -0.3, 0.3, "stone", STONE, 0.03))
        m.append(tube([(s * 0.9, 0.9, 0.08), (s * 0.9, 0.12, 0.42)], 0.05, "rough", "#9d8468", 4))
    m.append(box(-1.2, 1.2, 2.5, 2.75, -0.13, 0.13, "rough", "#9d8468", 0.02))
    q = pitch_roof(2.6, 0.8)
    m.append(q.move(0, 2.75, 0))
    return join(m)


def pitch_roof(w, d, h=0.34, layer="slate"):
    from houses import pitch

    return join([pitch(w, d / 2 + 0.05, h, layer, PLAIN, 0, 3, 0.0).move(0, h, 0).turn(t) for t in (0, np.pi)])


@prop
def stall(c=0):
    r = rng_(c + 2)
    m = []
    for i in range(7):
        x = -1.2 + i * 0.4
        m.append(box(x - 0.0 if i == 0 else x - 0.2, min(1.2, x + 0.2), 0.8, 0.86, -0.55, 0.55, "plank", rgb("#a08a72") * r.uniform(0.85, 1.1), 0.008, spin=np.pi / 2))
    for x in (-1.1, 1.1):
        for z in (-0.48, 0.48):
            m.append(box(x - 0.035, x + 0.035, 0, 2.1, z - 0.035, z + 0.035, "rough", "#9d8468", 0.008))
        m.append(box(x - 0.025, x + 0.025, 0.25, 0.33, -0.48, 0.48, "rough", "#9d8468", 0.006))
    col = ["#a33a2c", "#2f5b63", "#d29a35"][c % 3]
    n = 12

    def top(u, v):
        x = -1.35 + 2.7 * u
        z = -0.85 + 1.7 * v
        return np.stack([x, 2.24 - (z / 0.85) ** 2 * 0.17 - 0.05 * np.sin(u * np.pi) * np.sin(v * np.pi), z], 1)

    a = sheet(top, n, 6, "linen", PLAIN, two=True)
    k = np.floor((a.v[:, 0] / 2.7 + 0.5) * n + 1e-3).astype(int) % 2
    a.col[:] = np.where(k[:, None] == 0, rgb(col), rgb("#f4ead6"))
    m.append(a)
    for s in (-1, 1):
        e = sheet(lambda u, v: np.stack([-1.35 + 2.7 * u, 2.07 - v * (0.12 + 0.06 * np.abs(np.sin(u * n * np.pi))), np.full_like(u, s * 0.85)], 1), n * 2, 1, "linen", rgb(col) * 0.9, two=True)
        m.append(e)
    # What's for sale.
    if c % 3 == 0:
        for i in range(3):
            x = -0.75 + i * 0.75
            m.append(tray(0.6, 0.8).move(x, 0.86, 0))
            m += [fish(r).turn(r.uniform(-0.2, 0.2) + np.pi / 2).move(x + r.uniform(-0.18, 0.18), 0.9 + 0.03 * k, -0.28 + 0.14 * k) for k in range(5)]
    elif c % 3 == 1:
        for i in range(3):
            x = -0.75 + i * 0.75
            m.append(tray(0.6, 0.8).move(x, 0.86, 0))
            hue = ["#c3301f", "#e08a26", "#7fa23c"][i]
            for k in range(22):
                m.append(apple(r, hue).move(x + r.uniform(-0.22, 0.22), 0.9 + 0.07 * (k // 14), r.uniform(-0.3, 0.3)))
    else:
        for i in range(8):
            m.append(PROPS["jamjar"]().scale(1.3).move(-0.95 + i * 0.26, 0.86, -0.25 + 0.2 * (i % 2)))
        for i in range(4):
            m.append(PROPS["loaf"]().move(-0.8 + i * 0.5, 0.86, 0.3))
    return join(m)


def tray(w, d, h=0.07):
    t = "#a08a72"
    return join([box(-w / 2, w / 2, 0, 0.015, -d / 2, d / 2, "plank", t, 0), box(-w / 2, w / 2, 0, h, d / 2 - 0.02, d / 2, "plank", t, 0.004), box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.02, "plank", t, 0.004),
                 box(-w / 2, -w / 2 + 0.02, 0, h, -d / 2, d / 2, "plank", t, 0.004), box(w / 2 - 0.02, w / 2, 0, h, -d / 2, d / 2, "plank", t, 0.004)])


def fish(r):
    s = np.linspace(0, 1, 8)
    m = tube(np.stack([s * 0.34 - 0.17, np.zeros(8), np.sin(s * 3) * 0.01], 1), np.interp(s, [0, 0.1, 0.35, 0.8, 0.9, 1], [0.008, 0.028, 0.045, 0.018, 0.012, 0.03]), "smooth", "#9fb4bd", 8, flat=0.55)
    m.col *= (0.55 + 0.75 * smooth(0.02, -0.02, m.v[:, 1] * 1.0))[:, None]
    return m


def apple(r, c):
    m = ball(0.04, 1).scale((1, 0.9, 1))
    paint(m, "smooth", rgb(c) * r.uniform(0.75, 1.2))
    return m


@prop
def headstone(c=0):
    n = 9
    a = np.linspace(0, np.pi, n)
    if c == 0:
        pts = [(-0.3, 0), (0.3, 0)] + [(np.cos(q) * 0.3, 0.6 + np.sin(q) * 0.25) for q in a]
    elif c == 1:
        pts = [(-0.27, 0), (0.27, 0), (0.27, 0.72), (0.16, 0.78), (0.12, 0.88), (-0.12, 0.88), (-0.16, 0.78), (-0.27, 0.72)]
    else:
        pts = [(-0.25, 0), (0.25, 0), (0.25, 0.62), (0, 0.84), (-0.25, 0.62)]
    m = slab(pts, -0.07, 0.07, "stone", "#a9aaa2", 0.02).turn(-np.pi / 2, "x")
    m = join([m, box(-0.36, 0.36, -0.1, 0.07, -0.13, 0.13, "stone", "#a9aaa2", 0.03)]).turn((c - 1) * 0.05, "z")
    return over(m, "moss", smooth(0.1, 0.8, fbm(m.v * 5, 3, c)) * 0.9)


@prop
def yew():
    r = rng_(3)
    m = [tube([(0, -0.2, 0), (0.06, 0.8, 0.03), (-0.04, 1.7, 0), (0.05, 3, 0.04)], [0.4, 0.3, 0.26, 0.1], "rough", "#7d6552", 10).rough(0.05, 0.4)]

    def shape(d):
        t = d[:, 1:2]
        q = d * np.array([1.75, 2.0, 1.75]) * (1 - 0.28 * np.maximum(t, 0)) + np.array([0, 3.5, 0])
        return q * 1.0 + d * (fbm(d * 2.6, 4, 7)[:, None] * 0.5)

    core = lump(shape, "leaf", "#33502c", 4)
    m.append(core)
    n = 900
    pick = r.integers(0, len(core.t), n)
    c = core.v[core.t[pick]].mean(1)
    nn = core.n[core.t[pick, 0]]
    V, T, N, C, U = [], [], [], [], []
    for i in range(n):
        s = r.uniform(0.2, 0.42)
        side = np.cross(nn[i], r.normal(size=3))
        side /= np.linalg.norm(side)
        d = nn[i] * 0.8 + r.normal(0, 0.35, 3) + [0, 0.25, 0]
        d /= np.linalg.norm(d)
        k = len(V)
        p = c[i] - nn[i] * 0.05
        V += [p - side * s * 0.4, p + side * s * 0.4, p + d * s]
        N += [nn[i]] * 3
        U += [(0, 0), (0.3, 0), (0.15, 0.3)]
        g = rgb("#4f7a3c") * r.uniform(0.6, 1.4)
        C += [g * 0.7, g * 0.7, g]
        T += [(k, k + 1, k + 2), (k + 1, k, k + 2)]
    b = M(V, T, N, U, C)
    b.lay[:] = LAYERS["leaf"][0]
    m.append(b)
    return join(m)


# --- The gutter -------------------------------------------------------------------


def stone(shape=(1, 0.7, 0.9), seed=0, layer="rock", tint="#9a958c", fine=3, amp=0.22, tile=0.12):
    s = np.asarray(shape, float)
    return lump(lambda d: d * s * (1 + amp * fbm(d * 1.4 + seed * 7, 3, seed)[:, None] + 0.03 * fbm(d * 7 + seed, 2, seed)[:, None]), layer, tint, fine, tile)


@prop
def pebble(c=0):
    # For a radius of 0.05; as tall as it needs to be to stand on.
    m = stone((0.054, 0.05, 0.054), c, "rock", ["#a79c8c", "#8d9499", "#a88673"][c % 3], 3, 0.12, 0.16)
    m.v[:, 1] = np.minimum(m.v[:, 1], 0.047) + 0.0
    m.n = normals(m.v, m.t)
    return over(m, "moss", smooth(0.2, 0.7, fbm(m.v * 40, 3, c)) * 0.6)


@prop
def pencil():
    L = 0.36
    m = [tube([(0, 0, -L / 2 + 0.02), (0, 0, L / 2 - 0.045)], 0.026, "smooth", "#c9432f", 6)]
    m.append(tube([(0, 0, L / 2 - 0.045), (0, 0, L / 2 - 0.012)], [0.026, 0.008], "wood", "#d8b483", 6, tile=0.3))
    m.append(tube([(0, 0, L / 2 - 0.012), (0, 0, L / 2)], [0.008, 0.001], "smooth", "#2a2a2c", 6))
    m.append(tube([(0, 0, -L / 2 - 0.0), (0, 0, -L / 2 + 0.022)], 0.027, "metal", BRASS, 12, tile=0.2))
    return join(m)


@prop
def matchbox():
    w, h, d = 0.12, 0.045, 0.08
    m = [box(-w / 2, w / 2, 0, h, -d / 2, d / 2, "sign", "#e6d3a0", 0.002)]
    m[0].uv[:] = 0.5 + m[0].uv * 0.02
    m[0].lay[:] = LAYERS["linen"][0]
    m.append(box(-w / 2 + 0.008, w / 2 - 0.008, h, h + 0.0006, -d / 2 + 0.006, d / 2 - 0.006, "linen", "#b23a2a", 0))
    s = lathe([(0, 0), (0.024, 0), (0.024, 0.0012), (0, 0.0012)], "linen", "#f0dba0", 20).move(0, h + 0.0004, 0)
    m += [s, box(-w / 2, w / 2, 0.006, h - 0.006, d / 2, d / 2 + 0.0008, "gravel", "#5a4238", 0, tile=0.1), box(-w / 2 - 0.02, -w / 2, 0.003, h - 0.003, -d / 2 + 0.003, d / 2 - 0.003, "wood", "#d8c39c", 0.001, tile=0.3)]
    for i in range(5):
        z = -0.026 + i * 0.013
        m.append(tube([(-w / 2 - 0.035, 0.034, z), (-w / 2 + 0.03, 0.034, z)], 0.0032, "wood", "#e6d2a8", 4, tile=0.2))
        m.append(ball(0.006, 1).move(-w / 2 - 0.036, 0.034, z).tint("#8e2a22"))
        paint(m[-1], "smooth", "#8e2a22")
    return join(m)


def deadleaf(L, r, tint, curl=0.3):
    def f(u, v):
        x = (u - 0.5) * L
        w = np.sin(np.clip(u, 0, 1) * np.pi) ** 0.7 * L * 0.3 * (1 + 0.12 * np.sin(u * 40))
        z = (v - 0.5) * 2 * w
        y = curl * L * ((u - 0.5) ** 2 * 1.4 + (v - 0.5) ** 2 * 0.9) + 0.01 * L * np.sin(u * 17 + v * 9)
        return np.stack([x, y, z], 1)

    m = sheet(f, 14, 6, "leaf", tint, two=True, tile=0.5)
    rib = tube([((u - 0.5) * L, curl * L * (u - 0.5) ** 2 * 1.4 + 0.002, 0) for u in np.linspace(-0.15, 1, 9)], np.linspace(0.008, 0.002, 9) * L / 0.3, "rough", "#a98b57", 4)
    return join([m, rib])


@prop
def dam():
    r = rng_(8)
    m = []
    for i in range(16):
        m.append(deadleaf(r.uniform(0.1, 0.2), r, ["#8a5a2b", "#a8762e", "#6d4526", "#7d6a33"][i % 4], r.uniform(0.1, 0.4)).turn(r.uniform(-0.5, 0.5), "x").turn(r.uniform(-0.45, 0.45), "z").turn(r.uniform(0, 6.3)).move(r.uniform(-0.05, 0.13), r.uniform(0.01, 0.115), r.uniform(-0.14, 0.14)))
    for i in range(9):
        a = r.uniform(-0.5, 0.5) + np.pi / 2
        L = r.uniform(0.2, 0.36)
        p = [(np.cos(a) * L * (k - 0.5), 0.006 * np.sin(k * 7 + i), np.sin(a) * L * (k - 0.5)) for k in np.linspace(0, 1, 5)]
        m.append(tube(p, [0.011, 0.01, 0.009, 0.008, 0.006], "rough", "#8d7256", 6, tile=0.2).turn(r.uniform(-0.12, 0.12), "z").move(r.uniform(-0.05, 0.08), r.uniform(0.03, 0.125), r.uniform(-0.04, 0.04)))
    m.append(stone((0.1, 0.07, 0.17), 4, "gravel", "#6f6152", 3, 0.3).move(0, 0.03, 0))
    return join(m)


@prop
def lollystick():
    n = 7
    a = np.linspace(-np.pi / 2, np.pi / 2, n)
    r, L = 0.035, 0.31
    pts = [(L - r + np.cos(q) * r, np.sin(q) * r) for q in a] + [(-L + r - np.cos(q) * r, -np.sin(q) * r) for q in a]
    m = slab(pts, 0, 0.022, "wood", "#d9bd8c", 0.004, tile=0.5)
    return over(m, "leaf", smooth(0.1, 0.3, m.v[:, 0]) * 0.25)


@prop
def sponge():
    m = box(-0.1, 0.1, 0, 0.1, -0.065, 0.065, "crust", "#dcb24a", 0.012, tile=0.09)
    d = dice(m, 0.012)
    a, b = cells(d.v * 60, 3)
    d.v -= d.n * (smooth(0.42, 0.2, a) * 0.006)[:, None]
    d.n = normals(d.v, d.t)
    d.col *= (1 - 0.5 * smooth(0.45, 0.2, a))[:, None]
    base = box(-0.1, 0.1, 0.0, 0.026, -0.0655, 0.0655, "crust", "#5b7f52", 0.004, tile=0.05)
    return join([d, base])


@prop
def slate_():
    m = box(-0.025, 0.025, -0.05, 0.24, -0.2, 0.2, "stone", "#59626a", 0.006, tile=0.5)
    m = dice(m, 0.03)
    m.v += m.n * (fbm(m.v * 22, 3, 2) * 0.004)[:, None]
    return over(m.smooth_normals(), "moss", smooth(0.2, 0, m.v[:, 1]) * 0.6)


PROPS["slate"] = slate_


@prop
def brickbit():
    m = dice(box(-0.13, 0.13, -0.05, 0.06, -0.075, 0.075, "stone", "#b0603f", 0.01, tile=0.5), 0.025)
    m.v += m.n * (fbm(m.v * 26, 3, 5) * 0.007 - 0.004)[:, None]
    m.n = normals(m.v, m.t)
    return over(m, "moss", smooth(0.1, 0.5, fbm(m.v * 14, 3, 4)) * 0.7)


@prop
def drain():
    m = []
    for i in range(6):
        x = 0.46 - i * 0.16
        m.append(box(x - 0.03, x + 0.03, -0.05, 0.012, -0.18, 0.18, "iron", "#5b554d", 0.008, tile=0.5))
    for z in (-0.17, 0.17):
        m.append(box(-0.6, 0.55, -0.05, 0.014, z - 0.014, z + 0.014, "iron", "#5b554d", 0.006, tile=0.5))
    m.append(box(-0.95, -0.6, -0.1, 0.0, -0.18, 0.18, "stone", STONE, 0.01))
    m.append(box(-0.6, 0.55, -0.4, -0.3, -0.18, 0.18, "gravel", "#2a2622", 0))
    return join(m)


@prop
def leaf():
    return join([deadleaf(0.3, rng_(2), "#8f9a3a", 0.22).move(0, 0.004, 0)])


# --- The bakery -------------------------------------------------------------------

WOOD = "#b48a5c"


def leg(h, r=0.05):
    return lathe([(r * 0.7, 0), (r * 0.75, 0.05), (r * 0.5, 0.08), (r * 0.95, h * 0.35), (r * 0.6, h * 0.62), (r * 1.0, h * 0.68), (r * 1.0, h)], "wood", WOOD, 12)


@prop
def bakerytable():
    w, d, h = 1.9, 0.85, 0.8
    m = []
    for i in range(5):
        z = -d + (i + 0.5) * 2 * d / 5
        m.append(box(-w, w, h - 0.06, h, z - d / 5 + 0.001, z + d / 5 - 0.001, "wood", rgb("#caa474") * (0.92 + 0.05 * (i % 3)), 0.006))
    m.append(box(-w + 0.12, w - 0.12, h - 0.18, h - 0.06, -d + 0.1, -d + 0.14, "wood", WOOD, 0.006))
    m.append(box(-w + 0.12, w - 0.12, h - 0.18, h - 0.06, d - 0.14, d - 0.1, "wood", WOOD, 0.006))
    for x in (-w + 0.16, w - 0.16):
        m.append(box(x - 0.02, x + 0.02, h - 0.18, h - 0.06, -d + 0.1, d - 0.1, "wood", WOOD, 0.006))
        for z in (-d + 0.16, d - 0.16):
            m.append(leg(h - 0.06).move(x, 0, z))
    j = join(m)
    q = fbm(j.v * 4, 4, 3)
    return over(j, "linen", smooth(0.1, 0.9, q) * (j.v[:, 1] > h - 0.01) * 0.55)


@prop
def cloth():
    # Hangs from the table's edge at y=0, its fold lying on top.
    def f(u, v):
        x = (u - 0.5) * 0.7
        y = np.where(v < 0.2, 0.006, 0.006 - (v - 0.2) / 0.8 * 0.76)
        fold = np.sin(u * 19) * 0.012 * smooth(0.2, 1, v) + 0.008
        z = np.where(v < 0.2, (v / 0.2 - 1) * 0.22 + 0.012, fold + 0.012)
        return np.stack([x + 0.012 * np.sin(v * 9), y, z], 1)

    m = sheet(f, 44, 26, "linen", PLAIN, two=True, tile=0.14)
    k = (np.floor((m.v[:, 0] + 0.5) / 0.0636) % 2 == 0) * 1.0
    y = (np.floor((m.v[:, 1] + 3) / 0.0636) % 2 == 0) * 1.0
    c = np.array([rgb("#f3ead8"), rgb("#cf7a68"), rgb("#a8382c")])
    m.col[:] = c[(k + y).astype(int)]
    return m


@prop
def chair():
    m = [box(-0.21, 0.21, 0.44, 0.48, -0.21, 0.21, "wood", WOOD, 0.012)]
    for x, z in ((-0.18, -0.18), (0.18, -0.18), (-0.18, 0.18), (0.18, 0.18)):
        m.append(leg(0.44, 0.028).move(x, 0, z))
    for x in (-0.18, 0.18):
        m.append(tube([(x, 0.46, 0.19), (x, 0.75, 0.2), (x * 1.02, 0.98, 0.23)], 0.018, "wood", WOOD, 7))
    for x in (-0.09, 0, 0.09):
        m.append(tube([(x, 0.47, 0.19), (x, 0.9, 0.215)], 0.01, "wood", WOOD, 6))
    m.append(box(-0.21, 0.21, 0.87, 0.98, 0.195, 0.225, "wood", WOOD, 0.012))
    for z in (-0.18, 0.18):
        m.append(tube([(-0.18, 0.17, z), (0.18, 0.17, z)], 0.011, "wood", WOOD, 6))
    return join(m)


@prop
def counter():
    # 0.7 deep (x), 5.5 long (z), 0.9 high.
    m = [box(-0.33, 0.33, 0.06, 0.85, -2.72, 2.72, "board", "#7a9a8c", 0.01)]
    m.append(box(-0.35, 0.38, 0.85, 0.9, -2.75, 2.75, "slab", "#ddd8cc", 0.012, tile=3))
    for i in range(6):
        z = -2.3 + i * 0.92
        m.append(box(0.33, 0.35, 0.12, 0.6, z - 0.4, z + 0.4, "board", "#6d8c7f", 0.01))
        m.append(box(0.33, 0.35, 0.64, 0.81, z - 0.4, z + 0.4, "board", "#6d8c7f", 0.008))
        for y in (0.72, 0.5):
            m.append(ball(0.018, 1).move(0.365, y, z))
            paint(m[-1], "metal", BRASS)
    r = rng_(4)
    for i in range(5):
        m.append(PROPS["loaf"]().scale(1.15).turn(r.uniform(-0.3, 0.3)).move(-0.05, 0.9, -2.2 + i * 0.32))
    m.append(PROPS["bowl"]().scale(1.6).move(0.02, 0.9, 0.1))
    m.append(PROPS["milkjug"]().scale(1.5).move(-0.1, 0.9, 0.6))
    for i in range(4):
        m.append(lathe([(0.0, 0), (0.09, 0), (0.09, 0), (0.092, 0.2), (0.092, 0.2), (0.098, 0.2), (0.098, 0.23), (0, 0.24)], "smooth", ["#e8dcc0", "#b4553e", "#e8dcc0", "#4b6f73"][i], 16).move(-0.15, 0.9, 1.2 + i * 0.24))
    return join(m)


@prop
def oven():
    m = [box(-0.67, 0.67, 0, 1.7, -0.57, 0.57, "brick", "#a08a7f", 0.02)]
    m.append(box(-0.72, 0.72, 1.62, 1.72, -0.6, 0.62, "stone", STONE, 0.02))
    m.append(box(-0.42, 0.42, 0.72, 1.22, 0.56, 0.6, "iron", "#2e3032", 0.02))
    m.append(box(-0.36, 0.36, 0.78, 1.14, 0.6, 0.625, "iron", "#3a3d40", 0.02))
    m.append(box(-0.2, 0.2, 0.86, 0.94, 0.625, 0.632, "glass", np.array([1, 0.5, 0.14]), 0))
    m.append(tube([(-0.25, 1.08, 0.63), (-0.25, 1.08, 0.68), (0.25, 1.08, 0.68), (0.25, 1.08, 0.63)], 0.014, "metal", STEEL, 6))
    m.append(box(-0.42, 0.42, 0.2, 0.55, 0.56, 0.6, "iron", "#2e3032", 0.02))
    m.append(box(-0.35, 0.35, 1.7, 3.2, -0.4, 0.2, "brick", "#a08a7f", 0.02))
    return join(m)


@prop
def sack():
    def f(d):
        q = d * np.array([0.27, 0.36, 0.25])
        q[:, 1] = np.maximum(q[:, 1], -0.33) + 0.33
        t = smooth(0.5, 0.68, q[:, 1])
        q[:, [0, 2]] *= (1 - 0.62 * t)[:, None]
        q += d * (0.008 * fbm(d * 4, 2, 3) + 0.012 * np.sin(np.arctan2(d[:, 2], d[:, 0]) * 9) * t)[:, None]
        return q

    m = [lump(f, "linen", "#cdb68c", 4, 0.2), lathe([(0.075, 0.6), (0.12, 0.7), (0.15, 0.75), (0.13, 0.74), (0.06, 0.66), (0, 0.64)], "linen", "#d6c19a", 14, 0.2, flute=0.12, flutes=7), ring(0.095, 0.012, "rope", "#b99d6c", 14, 5).move(0, 0.625, 0)]
    m.append(box(-0.09, 0.09, 0.22, 0.4, 0.235, 0.262, "linen", "#8c3a2a", 0.004, tile=0.2))
    return join(m)


def crockery(L, z, r, y=0.0):
    out = []
    x = -L / 2 + 0.12
    while x < L / 2 - 0.12:
        k = r.integers(6)
        s = r.uniform(0.9, 1.15)
        if k < 2:
            out.append(PROPS["jamjar"]().scale(1.25 * s).move(x, y, z))
            x += 0.17
        elif k == 2:
            out.append(PROPS["bowl"]().scale(0.9 * s).move(x, y, z))
            x += 0.3
        elif k == 3:
            out.append(PROPS["milkjug"]().scale(1.1).turn(r.uniform(0, 6)).move(x, y, z))
            x += 0.2
        elif k == 4:
            for i in range(4):
                out.append(lathe([(0, 0.004), (0.05, 0), (0.09, 0.014), (0.093, 0.018), (0.05, 0.008), (0, 0.01)], "smooth", ["#f0ead9", "#8fb0b8"][i % 2], 16).move(x, y + i * 0.013, z))
            x += 0.24
        else:
            out.append(lathe([(0, 0), (0.055, 0), (0.058, 0.15), (0.058, 0.15), (0.062, 0.15), (0.062, 0.17), (0.02, 0.185), (0.016, 0.2), (0, 0.205)], "smooth", ["#b4553e", "#4b6f73", "#d9b765"][r.integers(3)], 14).move(x, y, z))
            x += 0.18
    return out


@prop
def shelf():
    m = [box(-2.6, 2.6, -0.04, 0, -0.15, 0.15, "wood", WOOD, 0.006)]
    for x in (-2.2, -0.75, 0.75, 2.2):
        m.append(tube([(x, -0.04, 0.1), (x, -0.12, 0.02), (x, -0.3, -0.12)], 0.013, "iron", IRON, 6))
    return join(m + crockery(5.0, -0.03, rng_(6)))


@prop
def shelfside():
    m = [box(-1.9, 1.9, -0.04, 0, -0.14, 0.14, "wood", WOOD, 0.006)]
    for x in (-1.6, 0, 1.6):
        m.append(tube([(x, -0.04, 0.1), (x, -0.12, 0.02), (x, -0.3, -0.12)], 0.013, "iron", IRON, 6))
    return join(m + [q.move(-0.95, 0, 0) for q in crockery(1.7, -0.02, rng_(9))] + [q.move(1.35, 0, 0) for q in crockery(0.9, -0.02, rng_(12))])


@prop
def mat():
    m = box(-0.35, 0.35, 0, 0.012, -0.27, 0.27, "rope", "#b08e5e", 0.004, tile=0.3)
    return join([m, box(-0.3, 0.3, 0.011, 0.0135, -0.22, 0.22, "rope", "#7d3b2e", 0, tile=0.3)])


@prop
def basket():
    m = []
    for i in range(6):
        m.append(ring(0.25 + 0.012 * np.sin(i), 0.014, "rope", ["#b08e5e", "#9a7a4e"][i % 2], 26, 6).move(0, 0.014 + i * 0.017, 0))
    c = lump(lambda d: d * np.array([0.23, 0.05, 0.23]) + d * 0.012 * fbm(d * 4, 3, 2)[:, None], "linen", "#a34a3a", 3).move(0, 0.045, 0)
    return join(m + [c])


@prop
def flour():
    # Drifts round (-8.5, -5.5) in the room; heights match what can be stood on.
    def f(u, v):
        x = (u - 0.5) * 1.15
        z = (v - 0.5) * 1.5
        y = np.full_like(x, -0.004)
        for cx, cz, r, h in ((0.15, 0.35, 0.19, 0.037), (0.05, -0.25, 0.27, 0.048), (-0.3, 0.2, 0.16, 0.032)):
            d = np.hypot(x - cx, z - cz) / r
            y = np.maximum(y, h * np.clip(1 - d, 0, 1) ** 0.7)
        e = fbm(np.stack([x * 9, z * 9, x * 0], 1), 4, 3)
        y += e * 0.004 + 0.002 * smooth(0.0, 0.4, e) - 0.012 * smooth(0.5, 0.6, np.maximum(np.abs(x) / 1.1, np.abs(z) / 1.45) + e * 0.12)
        return np.stack([x, y, z], 1)

    return sheet(f, 40, 50, "smooth", "#f6f1e6", tile=0.2).smooth_normals()


@prop
def loaf():
    def f(d):
        q = d * np.array([0.155, 0.075, 0.07])
        q = np.sign(q) * np.abs(q) ** 0.86 * np.array([0.155, 0.075, 0.07]) ** 0.14
        q[:, 1] = np.clip(q[:, 1], -0.058, 0.072) + 0.058
        cut = sum(np.exp(-(((d[:, 0] - k) * 7 + d[:, 2] * 1.5) ** 2)) for k in (-0.55, 0, 0.55)) * (d[:, 1] > 0.2)
        return q + d * (0.006 * fbm(d * 5, 3, 4) + 0.0)[:, None] - np.array([0, 1, 0]) * (cut * 0.011)[:, None]

    m = lump(f, "crust", PLAIN, 3, 0.3)
    return m


@prop
def bun():
    m = lump(lambda d: np.stack([d[:, 0] * 0.06, np.maximum(d[:, 1], -0.35) * 0.052 + 0.018, d[:, 2] * 0.06], 1) + d * 0.002 * fbm(d * 4, 2)[:, None], "crust", "#a8794a", 3, 0.2)
    return m


@prop
def baguette():
    s = np.linspace(0, 1, 40)
    p = np.stack([0.006 * np.sin(s * 7), np.full(40, 0.03), (s - 0.5) * 0.66], 1)
    r = 0.034 * np.sin(np.clip(s, 0.02, 0.98) * np.pi) ** 0.35 * (1 + 0.1 * np.abs(np.sin(s * np.pi * 6)))
    return tube(p, r, "crust", PLAIN, 14, 0.25, flat=0.85)


@prop
def butter():
    y = "#f2d27a"
    m = [slab([(-0.16, -0.085), (0.14, -0.1), (0.15, 0.1), (-0.17, 0.09)], -0.0, 0.004, "linen", "#e9e2cf", 0.001)]
    b = slab([(-0.0, 0), (0.14, 0), (0.14, 0.1), (0.02, 0.1), (-0.17, 0.006), (-0.17, 0)], -0.09, 0.09, "smooth", y, 0.006, 0.3).turn(-np.pi / 2, "x")
    b = dice(b, 0.03)
    b.v += b.n * (fbm(b.v * 30, 3, 6) * 0.0025)[:, None]
    m.append(b.smooth_normals())
    return join(m)


@prop
def jam():
    def f(u, v):
        x = (u - 0.5) * 0.36
        z = (v - 0.5) * 1.6
        e = fbm(np.stack([x * 14, z * 9, x * 0], 1), 3, 5)
        edge = np.maximum(np.abs(x) / 0.18, np.abs(z) / 0.8) + e * 0.16
        return np.stack([x, 0.0035 * smooth(1.0, 0.82, edge) - 0.004 * smooth(0.95, 1.05, edge) + 0.0005 * e, z], 1)

    m = sheet(f, 26, 70, "glass", np.array([0.55, 0.02, 0.03]), tile=0.6).smooth_normals()
    m.lay[:] = LAYERS["smooth"][0]
    m.col[:] = rgb("#7d0f1c")
    r = rng_(3)
    bits = []
    for _ in range(18):
        bits.append(ball(r.uniform(0.006, 0.013), 1).scale((1, 0.5, 1)).move(r.uniform(-0.13, 0.13), 0.004, r.uniform(-0.7, 0.7)))
        paint(bits[-1], "smooth", "#96182a")
    return join([m, *bits])


@prop
def biscuit():
    n = 48
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    r = 0.036 * (1 + 0.035 * np.sign(np.sin(a * 16)) * np.abs(np.sin(a * 16)) ** 0.5)
    m = [slab(np.stack([np.cos(a) * r, np.sin(a) * r], 1), 0, 0.016, "crust", "#c79a62", 0.0025, 0.12)]
    for i in range(5):
        for j in range(5):
            x, z = (i - 2) * 0.011, (j - 2) * 0.011
            if x * x + z * z < 0.0008:
                m.append(lathe([(0.0016, 0.0163), (0, 0.0163)], "smooth", "#5b3a1f", 6).move(x, 0, z))
    return join(m)


@prop
def dough():
    m = [lathe([(0, 0.0), (0.075, 0.0), (0.115, 0.05), (0.125, 0.085), (0.13, 0.09), (0.125, 0.092), (0.112, 0.07)], "smooth", "#7f9fa8", 28)]
    m.append(lump(lambda d: d * np.array([0.112, 0.045, 0.112]) + np.array([0, 0.056, 0]) + d * 0.004 * fbm(d * 3, 3, 1)[:, None], "smooth", "#efe0bf", 4, 0.3))
    return join(m)


@prop
def jamjar():
    m = [lathe([(0, 0), (0.042, 0), (0.045, 0.008), (0.045, 0.075), (0.038, 0.088), (0.038, 0.095)], "glass", np.array([0.6, 0.06, 0.05]), 18)]
    m[0].lay[:] = LAYERS["smooth"][0]
    m[0].col[:] = rgb("#8e1f22")
    n = 24
    a = np.linspace(0, 2 * np.pi, n + 1)
    m.append(lathe([(0.046, 0.082), (0.049, 0.09), (0.041, 0.098), (0.041, 0.106), (0.03, 0.113), (0, 0.115)], "linen", "#c9574a", 24, 0.08, flute=0.05, flutes=12))
    m.append(ring(0.043, 0.003, "rope", "#d7c08d", 18, 5).move(0, 0.095, 0))
    m.append(box(-0.024, 0.024, 0.022, 0.062, 0.041, 0.0462, "linen", "#f2ead4", 0.001))
    return join(m)


@prop
def eggs():
    m = [box(-0.1, 0.1, 0, 0.03, -0.075, 0.075, "linen", "#b9b2a2", 0.008)]
    r = rng_(1)
    for i in range(3):
        for j in range(2):
            c = ["#e8c9a4", "#d9a97c", "#f0e2cb"][r.integers(3)]
            e = lathe([(0.0, 0.0), (0.015, 0.006), (0.023, 0.02), (0.021, 0.036), (0.012, 0.05), (0, 0.056)], "smooth", c, 14)
            m.append(e.move(-0.063 + i * 0.063, 0.01, -0.035 + j * 0.07))
    return join(m)


@prop
def bowl():
    return join([lathe([(0, 0), (0.06, 0), (0.065, 0.012), (0.105, 0.05), (0.13, 0.105), (0.136, 0.112), (0.132, 0.12), (0.124, 0.112), (0.1, 0.055), (0.055, 0.02), (0, 0.018)], "smooth", "#e2c591", 28), lathe([(0.119, 0.078), (0.125, 0.088), (0.1295, 0.099)], "smooth", "#4d7b86", 28).scale((1.012, 1, 1.012))])


@prop
def milkjug():
    m = [lathe([(0, 0), (0.042, 0), (0.054, 0.03), (0.056, 0.07), (0.04, 0.12), (0.042, 0.155), (0.046, 0.16), (0.04, 0.156), (0.035, 0.12), (0, 0.11)], "smooth", "#edf0ee", 22)]
    m.append(tube([(0.04, 0.135, 0), (0.075, 0.13, 0), (0.08, 0.09, 0), (0.054, 0.05, 0)], 0.006, "smooth", "#edf0ee", 7))
    m.append(lathe([(0.0545, 0.045), (0.0565, 0.05), (0.0565, 0.055)], "smooth", "#3f6f9b", 22).scale((1.01, 1, 1.01)))
    return join(m)


@prop
def pie():
    m = [lathe([(0, 0), (0.075, 0), (0.1, 0.03), (0.108, 0.032), (0.1, 0.036)], "metal", STEEL, 26, 0.4)]
    m.append(lump(lambda d: d * np.array([0.099, 0.022, 0.099]) + np.array([0, 0.033, 0]) + d * 0.002 * fbm(d * 5, 3, 7)[:, None], "crust", "#b0834c", 4, 0.2))
    n = 60
    a = np.linspace(0, 2 * np.pi, n + 1)
    m.append(tube(np.stack([np.cos(a) * 0.098, 0.037 + 0.004 * np.sin(a * 15), np.sin(a) * 0.098], 1), 0.009, "crust", "#b0834c", 7, 0.2, cap=False))
    for i in range(3):
        m.append(box(-0.004, 0.004, 0.05, 0.057, -0.024, 0.024, "smooth", "#3b160e", 0.002).turn(i * 2.09).move(np.sin(i * 2.09) * 0.03, 0, np.cos(i * 2.09) * 0.03))
    return join(m)


@prop
def panrail():
    m = [tube([(-1.93, 0.012, 0), (1.92, 0.012, 0)], 0.02, "iron", "#50565a", 10, flat=0.65)]
    m[0].v[:, 2] *= 2.2
    for x in (-1.85, 0.1, 1.85):
        m.append(tube([(x, 0, 0), (x, 1.2, 0)], 0.007, "iron", IRON, 5))
    r = rng_(3)
    for i, x in enumerate((-1.03, -0.23, 0.52, 1.22)):
        top = 0.09 + (i % 2) * 0.03
        c = ["#b5673a", "#5a6063", "#b5673a", "#4a4f52"][i]
        m.append(tube([(x, -0.03, 0.05), (x, 0.045, 0.055), (x, top, 0), (x, 0.04, -0.05), (x, -0.16, -0.05), (x, -0.3, -0.045)], 0.011, "iron", IRON, 7))
        rr = 0.13 + 0.03 * (i % 3)
        pan = lathe([(0, 0), (rr * 0.85, 0), (rr, 0.06 + 0.04 * (i % 2)), (rr * 1.04, 0.065 + 0.04 * (i % 2)), (rr * 0.97, 0.06 + 0.04 * (i % 2)), (rr * 0.82, 0.008), (0, 0.008)], "metal", c, 26, 0.8).turn(np.pi / 2, "x").move(x, -0.3 - rr, -0.05)
        m.append(pan)
    return join(m)


@prop
def stove():
    b = "#2c3133"
    m = [box(-0.4, 0.4, 0.1, 0.86, -0.4, 0.4, "iron", b, 0.02), box(-0.43, 0.43, 0.86, 0.9, -0.43, 0.43, "iron", "#3a3f42", 0.012)]
    for x in (-0.36, 0.36):
        for z in (-0.36, 0.36):
            m.append(lathe([(0.04, 0), (0.025, 0.05), (0.035, 0.1)], "iron", b, 8).move(x, 0, z))
    for x, y, w, h in ((-0.18, 0.5, 0.15, 0.22), (0.2, 0.5, 0.14, 0.22), (-0.18, 0.2, 0.15, 0.16)):
        m.append(box(x - w, x + w, y, y + h, 0.4, 0.42, "smooth", "#7a9a8c", 0.012))
        m.append(tube([(x - w * 0.6, y + h - 0.04, 0.42), (x - w * 0.6, y + h - 0.04, 0.45), (x + w * 0.6, y + h - 0.04, 0.45), (x + w * 0.6, y + h - 0.04, 0.42)], 0.007, "metal", BRASS, 6))
    m.append(box(0.1, 0.3, 0.2, 0.36, 0.4, 0.412, "glass", np.array([1, 0.45, 0.1]), 0.004))
    for x, z in ((-0.1, 0), (0.22, 0.16), (0.22, -0.18)):
        m.append(lathe([(0.12, 0.9), (0.125, 0.907), (0.09, 0.909), (0, 0.906)], "iron", "#26292b", 20).move(x, 0, z))
    m.append(tube([(-0.28, 0.88, -0.3), (-0.28, 3.2, -0.3)], 0.07, "iron", b, 12))
    return join(m)


@prop
def kettle():
    c = "#b5673a"
    m = [lathe([(0, 0), (0.12, 0), (0.135, 0.02), (0.13, 0.08), (0.085, 0.15), (0.05, 0.165), (0.05, 0.165), (0.055, 0.17), (0.03, 0.185), (0.012, 0.19), (0.016, 0.205), (0, 0.215)], "metal", "#a85a30", 26)]
    m.append(tube([(-0.11, 0.06, 0), (-0.17, 0.1, 0), (-0.2, 0.17, 0)], [0.028, 0.02, 0.013], "metal", "#a85a30", 10))
    a = np.linspace(0.25, np.pi - 0.25, 12)
    m.append(tube(np.stack([np.cos(a) * 0.1, 0.12 + np.sin(a) * 0.13, 0 * a], 1), 0.009, "wood", "#3d2a1e", 7))
    return join(m)


@prop
def cake():
    white, pink = "#fbf4ea", "#e79aa4"
    m = [lathe([(0, 0), (0.1, 0), (0.1, 0), (0.03, 0.0), (0.215, 0.0)], "smooth", "#dfe6ea", 30)]
    r = rng_(3)
    for rr, y0, y1 in ((0.18, 0, 0.13), (0.125, 0.13, 0.25), (0.07, 0.25, 0.35)):
        m.append(lathe([(rr, y0), (rr, y1 - 0.012), (rr - 0.004, y1 - 0.003), (rr - 0.012, y1), (0, y1)], "smooth", white, 40, 0.3))
        n = int(rr * 150)
        for i in range(n):
            a = i / n * 2 * np.pi
            m.append(ball(0.0075, 1).move(np.cos(a) * rr, y0 + 0.006, np.sin(a) * rr))
            paint(m[-1], "smooth", white)
        k = max(6, n // 3)
        a = np.linspace(0, 2 * np.pi, k * 8 + 1)
        m.append(tube(np.stack([np.cos(a) * (rr + 0.002), y1 - 0.02 - 0.018 * np.abs(np.sin(a * k / 2)), np.sin(a) * (rr + 0.002)], 1), 0.0035, "smooth", pink, 5, cap=False))
        for i in range(k):
            a = i / k * 2 * np.pi
            for q in range(3):
                m.append(ball(0.0055, 1).move(np.cos(a) * rr + r.normal(0, 0.003), y1 - 0.016 + q * 0.004, np.sin(a) * rr + r.normal(0, 0.003)))
                paint(m[-1], "smooth", [pink, "#d8606f", "#a9c48a"][q])
    # A little pair under an arch of sugar.
    a = np.linspace(0, np.pi, 10)
    m.append(tube(np.stack([np.cos(a) * 0.03, 0.35 + np.sin(a) * 0.05 + 0.02 * np.sin(a), 0 * a], 1), 0.0035, "smooth", white, 6))
    for x, c in ((-0.011, "#2a2c34"), (0.011, "#ffffff")):
        m.append(lathe([(0, 0.35), (0.009, 0.35), (0.005, 0.372), (0.003, 0.376), (0.0055, 0.381), (0.004, 0.388), (0, 0.39)], "smooth", c, 10).move(x, 0, 0))
    return join(m)


@prop
def key():
    m = [ring(0.022, 0.005, "metal", BRASS, 18, 7).turn(np.pi / 2, "x").move(0, 0.05, 0), tube([(0, 0.028, 0), (0, -0.045, 0)], 0.0055, "metal", BRASS, 8), box(0, 0.02, -0.045, -0.034, -0.003, 0.003, "metal", BRASS, 0.001), box(0, 0.016, -0.026, -0.017, -0.003, 0.003, "metal", BRASS, 0.001)]
    return join(m).move(0, 0.05, 0)


@prop
def rollingpin():
    # Lies along x, turning about it.
    m = lathe([(0.0, -0.2), (0.009, -0.198), (0.013, -0.185), (0.01, -0.165), (0.008, -0.12), (0.008, -0.12), (0.026, -0.119), (0.028, -0.112), (0.028, 0.112), (0.026, 0.119), (0.008, 0.12), (0.008, 0.12), (0.01, 0.165), (0.013, 0.185), (0.009, 0.198), (0, 0.2)], "wood", "#d9b684", 20, 0.4)
    return m.turn(np.pi / 2, "z")


# --- The clock --------------------------------------------------------------------


def gear(r, teeth, w, tint=BRASS, spokes=6, hub=0.16):
    """A toothed wheel lying flat, thickness w, centred on y=0."""
    a = []
    d = r * 0.9
    for i in range(teeth):
        t = i / teeth * 2 * np.pi
        s = np.pi / teeth
        for o, q in ((-0.95, d), (-0.45, d), (-0.28, r), (0.28, r), (0.45, d)):
            a.append((np.cos(t + o * s) * q, np.sin(t + o * s) * q))
    P = np.array(a)
    n = len(P)
    ri = r * 0.76
    ang = np.arctan2(P[:, 1], P[:, 0])
    I = np.stack([np.cos(ang) * ri, np.sin(ang) * ri], 1)
    V, N, T = [], [], []

    def band(A, B, ya, yb, nn):
        k = len(V)
        for q, y in ((A, ya), (B, yb)):
            V.extend((p[0], y, p[1]) for p in q)
            N.extend(nn)
        T.extend(t for i in range(n) for t in ((k + i, k + (i + 1) % n, k + n + (i + 1) % n), (k + i, k + n + (i + 1) % n, k + n + i)))

    up, dn = [(0, 1, 0)] * n, [(0, -1, 0)] * n
    band(P, I, w / 2, w / 2, up)
    band(P, I, -w / 2, -w / 2, dn)
    band(P, P, -w / 2, w / 2, [(np.cos(t), 0, np.sin(t)) for t in ang])
    band(I, I, -w / 2, w / 2, [(-np.cos(t), 0, -np.sin(t)) for t in ang])
    m = [paint(fix(M(V, T, N)), "metal", tint, 0.9)]
    for i in range(spokes):
        t = i / spokes * 2 * np.pi
        c, s = np.cos(t), np.sin(t)
        m.append(tube([(c * r * hub * 0.8, 0, s * r * hub * 0.8), (c * r * 0.45, 0, s * r * 0.45), (c * ri * 1.02, 0, s * ri * 1.02)], [r * 0.055, r * 0.035, r * 0.06], "metal", tint, 8, 0.9, flat=min(1, w / r / 0.1)))
    m.append(lathe([(0, -w * 0.9), (r * hub, -w * 0.9), (r * hub, w * 0.9), (r * hub, w * 0.9), (r * hub * 0.6, w * 1.1), (0, w * 1.1)], "metal", tint, 20, 0.9))
    return join(m)


@prop
def crownwheel():
    return join([gear(0.62, 30, 0.06, BRASS, 5).move(0, 0.03, 0), lathe([(0.5, 0.055), (0.5, 0.0601), (0, 0.0601)], "metal", "#b98f45", 36, 0.8)])


@prop
def peg():
    m = [box(-0.15, 0.15, 0, 0.035, -0.13, 0.13, "wood", "#b98f5c", 0.008, 0.5), box(-0.14, 0.14, -0.012, 0.0, -0.02, 0.02, "metal", BRASS, 0.002)]
    m.append(tube([(0, 0.0, -0.13), (0, 0.0, -0.2)], 0.016, "metal", BRASS, 8))
    return join(m)


@prop
def bob():
    m = [lathe([(0, 0), (0.17, 0.0), (0.2, 0.04), (0.2, 0.08), (0.17, 0.115), (0.17, 0.115), (0, 0.12)], "metal", BRASS, 30), tube([(0, 0.12, 0), (0, 2.1, 0)], 0.014, "metal", STEEL, 8)]
    return join(m)


@prop
def greatwheel():
    """Turns with the pegs: a tall wheel in the x-y plane."""
    return gear(0.86, 48, 0.05, BRASS, 6).turn(np.pi / 2, "x")


@prop
def toolbox():
    m = [box(-0.25, 0.25, 0, 0.2, -0.2, 0.2, "board", "#7a2f28", 0.01), box(-0.26, 0.26, 0.19, 0.22, -0.21, 0.21, "board", "#6a2822", 0.008)]
    for x in (-0.2, 0.2):
        m.append(box(x - 0.02, x + 0.02, 0, 0.222, -0.212, 0.212, "iron", IRON, 0.003))
    m.append(box(-0.03, 0.03, 0.14, 0.2, 0.2, 0.215, "metal", BRASS, 0.004))
    return join(m)


@prop
def rope():
    n = 60
    s = np.linspace(0, 1.25, n)
    m = [tube(np.stack([np.cos(s * 40 + k) * 0.014, s, np.sin(s * 40 + k) * 0.014], 1), 0.018, "rope", "#c2a573", 6, 0.12) for k in (0, 2.09, 4.19)]
    return join(m)


# --- Shore ------------------------------------------------------------------------


@prop
def buoy():
    m = [lathe([(0, -0.35), (0.2, -0.3), (0.42, 0.0), (0.45, 0.12), (0.4, 0.3), (0.22, 0.48), (0.12, 0.6), (0.1, 0.95), (0.1, 0.95), (0, 0.96)], "smooth", "#c8402c", 22)]
    m.append(lathe([(0.437, 0.03), (0.455, 0.12), (0.43, 0.22)], "smooth", "#f2ead8", 22).scale((1.012, 1, 1.012)))
    m.append(ring(0.08, 0.02, "iron", IRON, 12, 6).turn(np.pi / 2, "x").move(0, 1.04, 0))
    j = join(m)
    return over(j, "moss", smooth(0.05, -0.15, j.v[:, 1]))


@prop
def rock(c=0):
    m = stone((1.0, 0.85, 1.0), 3, "rock", "#8b8378", 4, 0.35, 2.0)
    return over(m, "moss", smooth(-0.1, -0.5, m.v[:, 1]) * 0.8)


def hull(L, W, H, n=16, k=7, sheer=0.25):
    """A clinker boat's skin: bow at +x."""

    def f(u, v):
        x = (u - 0.45) * L
        beam = W / 2 * np.clip(1 - np.abs((u - 0.42) / 0.6) ** 2.6, 0.02, 1)
        a = np.abs(v - 0.5) * 2
        z = np.sign(v - 0.5) * beam * a**0.62
        y = H * a**2.1 * (1 + sheer * (u - 0.42) ** 2 * 4) + H * 0.55 * np.clip((u - 0.8) / 0.2, 0, 1) ** 2 * (1 - a)
        lap = 0.018 * W / 1.5 * (1 - (a * k % 1)) * (a > 0.05)
        return np.stack([x, y - lap * 0.6, z + np.sign(v - 0.5) * lap], 1)

    return f


@prop
def rowboat():
    # Upside down on the shingle.
    f = hull(3.4, 1.3, 0.55)
    m = [sheet(f, 22, 42, "board", "#3f7284", two=True)]
    e = np.array([f(np.array([u]), np.array([1.0]))[0] for u in np.linspace(0, 1, 20)])
    o = e * [1, 1, -1]
    for q in (e, o):
        m.append(tube(q, 0.03, "wood", WOOD, 6))
    b = join(m).turn(np.pi, "x").move(0, 0.55, 0)
    b.v = b.v.astype(np.float32)
    return over(b.turn(0.05, "z"), "gravel", smooth(0.25, 0, b.v[:, 1]) * 0.7)


@prop
def fishingboat(c=0):
    hue = ["#2f6f8c", "#a33a2c", "#3f7a4e"][c % 3]
    H = 1.35
    f = hull(6.4, 2.3, H, sheer=0.35)
    m = [sheet(f, 30, 40, "board", hue)]
    s = sheet(lambda u, v: f(u, v) * np.array([0.96, 1, 0.93]) + np.array([0, 0.06, 0]), 24, 14, "plank", "#a08a72")
    s.t, s.n = s.t[:, ::-1], -s.n
    m.append(s)
    us = np.linspace(0, 1, 26)
    e = np.array([f(np.array([u]), np.array([1.0]))[0] for u in us])
    for q in (e, e * [1, 1, -1]):
        m.append(tube(q, 0.055, "board", "#f1ebdc", 7))
    # Deck, wheelhouse, mast, nets.
    m.append(box(-2.3, 1.9, 0.62, 0.68, -0.85, 0.85, "plank", "#a08a72", 0))
    m.append(box(0.1, 1.35, 0.66, 2.0, -0.55, 0.55, "board", "#f1ebdc", 0.02))
    m.append(box(-0.05, 1.5, 2.0, 2.08, -0.68, 0.68, "board", hue, 0.02))
    for z, t in ((0.55, 0), (-0.55, np.pi)):
        for x in (0.42, 1.0):
            m.append(window(0, 0, 0.42, 0.45, "#5a4632", 1, rng_(2), sill=False).turn(t).move(x, 1.35, z + np.sign(z) * 0.1))
    m.append(window(0, 0, 0.75, 0.45, "#5a4632", 1, rng_(2), sill=False).turn(np.pi / 2).move(1.45, 1.35, 0))
    m.append(tube([(-0.5, 0.6, 0), (-0.5, 3.9, 0)], [0.07, 0.045], "wood", WOOD, 8))
    m.append(tube([(-0.5, 1.2, 0), (-2.4, 2.4, 0)], [0.05, 0.035], "wood", WOOD, 8))
    for a, b in (((-0.5, 3.8, 0), (-2.4, 2.4, 0)), ((-0.5, 3.8, 0), (2.9, 1.75, 0)), ((-0.5, 3.8, 0), (-0.9, 1.4, 0.95)), ((-0.5, 3.8, 0), (-0.9, 1.4, -0.95))):
        m.append(tube([a, b], 0.012, "rope", "#cdbb92", 4))
    m.append(lump(lambda d: d * np.array([0.62, 0.32, 0.5]) + d * 0.09 * fbm(d * 3, 3, 4)[:, None], "rope", "#3f6f66", 3).move(-1.5, 0.82, 0))
    r = rng_(c)
    for i in range(5):
        m.append(ball(0.075, 1).move(-1.5 + r.uniform(-0.45, 0.45), 1.1, r.uniform(-0.35, 0.35)))
        paint(m[-1], "smooth", "#e08a26")
    for x, z in ((-1.9, 1.0), (0.2, 1.13), (-1.9, -1.0), (0.2, -1.13)):
        m.append(ring(0.17, 0.06, "smooth", "#23282b", 16, 8).turn(np.pi / 2, "x").move(x, 0.78, z))
    return join(m).move(0, -0.42, 0)


@prop
def bottle(c=0):
    m = [lathe([(0, 0.0), (0.05, 0.0), (0.056, 0.01), (0.056, 0.17), (0.045, 0.2), (0.02, 0.225), (0.018, 0.27), (0.022, 0.272), (0.022, 0.28), (0.016, 0.28)], "glass", np.array([0.5, 0.75, 0.62]), 24)]
    m.append(lathe([(0.015, 0.26), (0.0155, 0.3), (0, 0.302)], "crust", "#b58a5a", 12, 0.1))
    j = join(m).move(0, -0.13, 0).turn(np.pi / 2, "z").move(0, 0.056, 0)
    b = PROPS["fishingboat"](c).scale(0.0155).turn(np.pi)
    b = b.move(-0.005, 0.045, 0)
    return join([j, b])


@prop
def jetty():
    m = []
    r = rng_(2)
    z = -9.0
    while z < 9.0:
        w = r.uniform(0.2, 0.26)
        m.append(box(-1.6 - r.uniform(0, 0.05), 1.6 + r.uniform(0, 0.05), -0.07, r.uniform(-0.004, 0.004), z, z + w - 0.015, "plank", rgb("#a3988a") * r.uniform(0.8, 1.15), 0.008))
        z += w
    for x in (-1.2, 1.2):
        m.append(box(x - 0.09, x + 0.09, -0.27, -0.07, -9, 9, "rough", "#7d6a55", 0.02))
    for z in range(-7, 9, 5):
        for x in (-1.3, 1.3):
            p = tube([(x, -5, z), (x + r.uniform(-0.03, 0.03), 0.45, z)], 0.14, "rough", "#8c7a66", 10)
            p = over(p, "moss", smooth(-0.6, -1.4, p.v[:, 1]))
            m += [p, lathe([(0.15, 0.42), (0.15, 0.47), (0, 0.5)], "iron", IRON, 10).move(x, 0, z)]
        m.append(tube([(-1.3, -0.9, z), (1.3, -0.35, z)], 0.07, "rough", "#8c7a66", 5))
    a = np.linspace(0, 1, 12)
    for i in range(3):
        z0 = -7 + i * 5
        for x in (-1.3, 1.3):
            m.append(tube(np.stack([np.full(12, x), 0.3 - 0.3 * np.sin(a * np.pi), z0 + 5 * a], 1), 0.022, "rope", "#c2a573", 5))
    return join(m)


@prop
def cove():
    m = []

    def slabrock(x0, x1, y0, y1, z0, z1, seed):
        b = dice(box(x0, x1, y0, y1, z0, z1, "rock", "#8b8378", 0.05, 2.2), 0.28)
        d = b.n * (fbm(b.v * 1.6, 4, 5) * 0.16 + 0.02)[:, None]
        # The ceiling and the inner faces hold still: she has to fit.
        inner = (b.n[:, 1] < -0.5) | ((np.abs(b.v[:, 0]) < 1.95) & (b.v[:, 1] < 0.9) & (b.v[:, 2] < 2.3))
        b.v += np.where(inner[:, None], d * 0.12, d)
        b.n = normals(b.v, b.t)
        return b

    m.append(slabrock(-2.6, 2.6, 0.84, 2.5, -2.8, 2.6, 1))
    m.append(slabrock(-2.6, -1.9, -0.6, 0.9, -2.8, 2.6, 2))
    m.append(slabrock(1.9, 2.6, -0.6, 0.9, -2.8, 2.6, 3))
    m.append(slabrock(-1.9, 1.9, -0.6, 0.9, -2.8, -2.1, 4))
    m.append(slabrock(-1.9, -0.25, -0.6, 0.9, 2.2, 2.6, 5))
    m.append(slabrock(0.25, 1.9, -0.6, 0.9, 2.2, 2.6, 6))
    for x, z, r in ((-0.7, 1.1, 0.28), (0.8, 0.4, 0.32), (-0.3, -0.6, 0.25)):
        p = dice(lathe([(r * 1.1, -0.6), (r, 0.3), (r * 0.95, 0.6), (r * 1.15, 0.9)], "rock", "#8b8378", 18, 1.5), 0.15)
        p.v += p.n * (fbm(p.v * 6, 3, 2) * 0.03)[:, None]
        p.n = normals(p.v, p.t)
        m.append(p.move(x, 0, z))
    r = rng_(4)
    for i in range(26):
        s = r.uniform(0.02, 0.06)
        m.append(stone((s, s * 0.6, s), i, "rock", ["#a79c8c", "#8d9499", "#a88673"][i % 3], 2, 0.2, 0.2).move(r.uniform(-1.7, 1.7), 0.36 + 0.02, r.uniform(-1.9, 2.0)))
    # Shells and weed.
    for i in range(8):
        a = np.linspace(-1.1, 1.1, 9)
        sh = sheet(lambda u, v: np.stack([np.sin((u - 0.5) * 2.2) * v * 0.05, 0.012 * np.sin(v * 3) + 0.002 * np.sin(u * 40) * v, -np.cos((u - 0.5) * 2.2) * v * 0.05], 1), 16, 4, "smooth", ["#e8c9b4", "#d9a08c", "#efe6d6"][i % 3], two=True)
        m.append(sh.turn(r.uniform(0, 6)).move(r.uniform(-1.5, 1.5), 0.39, r.uniform(-1.8, 2.0)))
    j = join(m)
    out = (np.abs(j.v[:, 0]) > 2.3) | (j.v[:, 1] > 1.2) | (np.abs(j.v[:, 2]) > 2.45)
    return over(j, "moss", np.where(out, smooth(0.1, 0.6, fbm(j.v * 1.4, 3, 8)) * 0.8, 0.1) * (np.isin(j.lay, [LAYERS["rock"][0]])))


@prop
def net():
    m = []
    for i in range(5):
        x = -0.06 + i * 0.03
        m.append(tube([(x, 0, 0), (x + 0.004, 0.24, 0.0), (x, 0.5, 0)], 0.0045, "rope", "#c2a573", 5, 0.1))
    for j in range(15):
        y = 0.02 + j * 0.032
        m.append(tube([(-0.066, y, 0.003), (0, y - 0.008, 0.004), (0.066, y, 0.003)], 0.004, "rope", "#c2a573", 5, 0.1))
    return join([q.move(0, 0, z) for z in (0.15, -0.15) for q in m])


@prop
def helter():
    m = []
    H = 7.5
    for i in range(8):
        y0, y1 = i * H / 8 * 0.86, (i + 1) * H / 8 * 0.86
        m.append(lathe([(1.5 - y0 * 0.05, y0), (1.5 - y1 * 0.05, y1)], "board", "#d9b03c" if i % 2 else "#b23a2a", 24))
    m.append(lathe([(1.6, 6.4), (1.6, 6.5), (1.2, 6.5)], "board", "#f1ebdc", 24))
    for i in range(10):
        a = i / 10 * 2 * np.pi
        m.append(tube([(np.cos(a) * 1.45, 6.5, np.sin(a) * 1.45), (np.cos(a) * 1.45, 7.2, np.sin(a) * 1.45)], 0.03, "board", "#f1ebdc", 5))
    m.append(lathe([(1.5, 7.2), (1.55, 7.25), (1.5, 7.5), (1.5, 7.5), (0, 7.5)], "board", "#b23a2a", 24))
    # The slide winds down round the outside.
    s = np.linspace(0, 1, 90)
    a = s * 2 * np.pi * 2.6 + 0.6
    y = 6.5 - s * 6.3
    r0 = 1.5 - y * 0.05
    c = np.stack([np.cos(a), np.zeros(90), np.sin(a)], 1)

    def chute(u, v):
        i = np.clip((u * 89).round().astype(int), 0, 89)
        q = r0[i] + 0.02 + v * 0.62
        lip = 0.16 * smooth(0.8, 1, v) + 0.03 * smooth(0.2, 0, v)
        return np.stack([c[i, 0] * q, y[i] + lip, c[i, 2] * q], 1)

    m.append(sheet(chute, 89, 7, "wood", "#c9a06a", two=True))
    e = np.stack([c[:, 0] * (r0 + 0.65), y + 0.17, c[:, 2] * (r0 + 0.65)], 1)
    m.append(tube(e, 0.035, "board", "#b23a2a", 6))
    for z in (-0.25, 0.25):
        m.append(tube([(-1.66, 0, z), (-1.66, 7.7, z)], 0.035, "board", "#f1ebdc", 6))
    for y_ in np.arange(0.25, 7.5, 0.3):
        m.append(tube([(-1.66, y_, -0.25), (-1.66, y_, 0.25)], 0.022, "wood", WOOD, 5, cap=False))
    return join(m)


@prop
def carousel():
    """The turning floor, its poles and what's painted on the drum. The roof turns with it."""
    m = [lathe([(4.25, 0), (4.4, 0.05), (4.4, 0.26), (4.4, 0.26), (4.36, 0.3), (4.36, 0.3), (0, 0.3)], "plank", "#a89a86", 40)]
    m.append(lathe([(4.41, 0.06), (4.44, 0.15), (4.41, 0.24)], "board", "#b23a2a", 40))
    drum = []
    for i in range(10):
        a = i / 10 * 2 * np.pi
        c = ["#24405e", "#b23a2a"][i % 2]
        drum.append(box(-0.29, 0.29, 0.3, 4.0, 0.82, 0.88, "board", c, 0.01).turn(a))
        drum.append(box(-0.2, 0.2, 1.4, 2.6, 0.88, 0.9, "glass", np.array([0.75, 0.75, 0.7]), 0.006).turn(a))
        drum.append(tube([(0.29, 0.3, 0.9), (0.29, 4, 0.9)], 0.03, "metal", "#d6a548", 6).turn(a))
    m += drum
    n = 24
    V = sheet(lambda u, v: np.stack([np.cos(u * 2 * np.pi) * (4.85 - 4.6 * v), 4.55 + 1.75 * v**0.8 - 0.1 * np.sin(v * np.pi), np.sin(u * 2 * np.pi) * (4.85 - 4.6 * v)], 1), n * 2, 6, "linen", PLAIN, two=True)
    k = np.floor((np.arctan2(V.v[:, 2], V.v[:, 0]) / (2 * np.pi) % 1) * n + 1e-3).astype(int) % 2
    V.col[:] = np.where(k[:, None] == 0, rgb("#b23a2a"), rgb("#f4ead6"))
    m.append(V)
    for i in range(16):
        a = i / 16 * 2 * np.pi
        m.append(slab([(-0.94, 0), (0.94, 0), (0.94, 0.42), (0.5, 0.62), (0, 0.7), (-0.5, 0.62), (-0.94, 0.42)], -0.03, 0.03, "board", ["#24405e", "#f1ebdc"][i % 2], 0.01).turn(-np.pi / 2, "x").move(0, 3.95, 4.72).turn(a))
        m.append(lathe([(0, 0), (0.16, 0.0), (0.16, 0.03), (0, 0.05)], "metal", "#d6a548", 14).turn(np.pi / 2, "x").move(0, 4.28, 4.75).turn(a))
        b = ball(0.05, 1).move(0.94, 3.95, 4.76).turn(a)
        paint(b, "glass", np.array([1, 0.85, 0.5]))
        m.append(b)
    for i in range(8):
        a = i / 8 * 2 * np.pi
        m.append(tube([(np.cos(a) * 3.4, 0.3, np.sin(a) * 3.4), (np.cos(a) * 3.4, 4.3, np.sin(a) * 3.4)], 0.04, "metal", "#d6a548", 8))
    m.append(lathe([(0.25, 6.2), (0.3, 6.3), (0.1, 6.5), (0.16, 6.7), (0, 7.0)], "metal", "#d6a548", 14))
    return join(m)


# --- Things from the story -----------------------------------------------------------


@prop
def bell():
    m = [lathe([(0.0, -0.1), (0.05, -0.1), (0.2, -0.16), (0.27, -0.5), (0.36, -0.72), (0.42, -0.8), (0.42, -0.83), (0.38, -0.82), (0.3, -0.7), (0.22, -0.48), (0.16, -0.2), (0, -0.16)][::-1], "metal", "#b98a3c", 32)]
    m.append(tube([(0, 0.0, 0), (0, -0.14, 0)], 0.05, "iron", IRON, 8))
    m.append(tube([(0, -0.18, 0), (0.02, -0.74, 0)], 0.014, "iron", IRON, 6))
    m.append(ball(0.06, 2).move(0.02, -0.78, 0))
    paint(m[-1], "iron", IRON)
    m.append(tube([(0.02, -0.82, 0), (0.05, -1.2, 0.02)], 0.012, "rope", "#c2a573", 5))
    return join(m)


@prop
def whistle():
    m = [lathe([(0, -0.02), (0.028, -0.02), (0.03, -0.015), (0.03, 0.015), (0.028, 0.02), (0, 0.02)], "metal", BRASS, 26).turn(np.pi / 2, "x"), box(0.0, 0.075, 0.012, 0.03, -0.016, 0.016, "metal", BRASS, 0.004), ring(0.011, 0.003, "metal", BRASS, 14, 6).turn(np.pi / 2, "x").move(-0.04, 0, 0)]
    m.append(box(0.006, 0.02, 0.026, 0.0305, -0.012, 0.012, "smooth", "#201a14", 0))
    return join(m).move(0, 0.035, 0).scale(1.6)


@prop
def toyarch():
    """A child's wooden block, grown to fill the street, with a slot at the foot."""
    c = ["#c8402c", "#e0a92e", "#3f7a9b", "#4e8a55"]
    m = []
    H = 7.0
    rows = [(0.0, 0.0)]
    m.append(box(-4.5, -0.2, -0.6, 2.4, -0.7, 0.7, "board", c[0], 0.12, 3))
    m.append(box(0.2, 4.5, -0.6, 2.4, -0.7, 0.7, "board", c[2], 0.12, 3))
    m.append(box(-0.2, 0.2, 0.5, 2.4, -0.62, 0.62, "wood", "#d9b684", 0.02))
    m.append(box(-3.1, 3.1, 2.4, 4.7, -0.7, 0.7, "board", c[1], 0.12, 3))
    m.append(box(-4.5, -3.12, 2.4, 4.7, -0.7, 0.7, "board", c[3], 0.12, 3))
    m.append(box(3.12, 4.5, 2.4, 4.7, -0.7, 0.7, "board", c[0], 0.12, 3))
    m.append(box(-4.5, 0, 4.7, H, -0.7, 0.7, "board", c[2], 0.12, 3))
    m.append(box(0.02, 4.5, 4.7, H, -0.7, 0.7, "board", c[3], 0.12, 3))
    return join(m)


@prop
def toywall():
    c = ["#c8402c", "#e0a92e", "#3f7a9b", "#4e8a55"]
    m = []
    for j in range(2):
        xs = [-4.5, -1.5, 1.5, 4.5] if j == 0 else [-4.5, -3, 0, 3, 4.5]
        for i in range(len(xs) - 1):
            m.append(box(xs[i] + 0.01, xs[i + 1] - 0.01, -0.6 + j * 3.2, 2.6 + j * 2.6, -0.7, 0.7, "board", c[(i + j * 2) % 4], 0.12, 3))
    return join(m)


@prop
def anchor():
    m = [tube([(0, 0.15, 0), (0, 1.35, 0)], 0.05, "iron", IRON, 8), ring(0.12, 0.028, "iron", IRON, 16, 7).turn(np.pi / 2, "x").move(0, 1.47, 0), tube([(-0.42, 1.12, 0), (0.42, 1.12, 0)], 0.035, "iron", IRON, 7)]
    a = np.linspace(-1.15, 1.15, 14)
    m.append(tube(np.stack([np.sin(a) * 0.55, 0.66 - np.cos(a) * 0.55, 0 * a], 1), np.interp(np.abs(a), [0, 1.15], [0.07, 0.035]), "iron", IRON, 8))
    for s in (-1, 1):
        m.append(slab([(0, 0.13), (0.16, -0.1), (-0.16, -0.1)], -0.015, 0.015, "iron", IRON, 0.008).turn(np.pi / 2, "x").turn(-s * 1.15, "z").move(s * 0.5, 0.46, 0))
    return join(m)


@prop
def innsign():
    m = [box(-0.45, 0.45, 0.0, 0.7, -0.03, 0.03, "board", "#24402f", 0.012), box(-0.5, 0.5, 0.7, 0.77, -0.05, 0.05, "board", "#e9c56a", 0.01)]
    # A beetle and a bell in gold.
    for z in (0.032, -0.032):
        b = lathe([(0.0, 0), (0.12, 0.001), (0.1, 0.02), (0, 0.035)], "smooth", "#e9c56a", 20).scale((1, 1, 1.35)).turn(np.pi / 2 * np.sign(z), "x").move(-0.17, 0.35, z)
        c = lathe([(0.0, 0), (0.12, 0.001), (0.1, 0.02), (0, 0.035)], "smooth", "#e9c56a", 5).turn(np.pi / 2 * np.sign(z), "x").move(0.2, 0.33, z)
        m += [b, c]
        for s in (-1, 1):
            for k in (-1, 0, 1):
                m.append(tube([(-0.17 + s * 0.1, 0.35 + k * 0.07, z), (-0.17 + s * 0.19, 0.37 + k * 0.1, z)], 0.008, "smooth", "#e9c56a", 5))
    return join(m)


@prop
def handle():
    return join([tube([(0, 0.02, 0), (0, 0.32, 0)], 0.025, "metal", BRASS, 8), tube([(0, 0.32, 0), (0.3, 0.32, 0)], 0.025, "metal", BRASS, 8), lathe([(0.02, 0), (0.045, 0.04), (0.04, 0.16), (0, 0.18)], "wood", "#8a4a2c", 12).move(0.3, 0.32, 0)])


@prop
def clockhands():
    m = []
    for L, w, a in ((1.12, 0.075, 0.4), (0.76, 0.1, -1.1)):
        h = slab([(-w / 2, -0.2), (w / 2, -0.2), (w * 0.8, L * 0.6), (0, L), (-w * 0.8, L * 0.6)], 0.09, 0.12, "metal", "#e0b252", 0.008).turn(-np.pi / 2, "x").turn(np.pi, "y").turn(np.pi, "z").turn(a, "z")
        m.append(h)
    m.append(lathe([(0.09, 0.08), (0.08, 0.15), (0, 0.16)], "metal", "#e0b252", 16).turn(np.pi / 2, "x"))
    return join(m)


@prop
def washing():
    """Across High Street: 9 m of line dropping from east to west, with the week's wash on it."""
    r = rng_(5)
    m = [tube([(x, 0.2 * x + 0.03 - 0.0 * np.cos(x), 0) for x in np.linspace(-4.5, 4.5, 14)], 0.02, "rope", "#d7c59c", 7, 0.15)]
    items = ["sheet", "shirt", "sock", "sock", "towel", "shirt", "sheet"]
    x = -3.7
    for i, k in enumerate(items):
        w, h = dict(sheet=(1.3, 1.25), shirt=(0.75, 0.8), sock=(0.16, 0.42), towel=(0.6, 0.9))[k]
        c = ["#f3ead8", "#8fb0b8", "#c8402c", "#c8402c", "#d9b765", "#f0d9d0", "#dfe6e2"][i]
        x0 = x

        def f(u, v, x0=x0, w=w, h=h, k=k):
            wide = np.ones_like(u)
            if k == "shirt":
                wide = np.where(v < 0.32, 1.35, 0.85)
            xx = x0 + w / 2 + (u - 0.5) * w * wide
            y = 0.2 * (x0 + w / 2 + (u - 0.5) * w) + 0.02 - v * h
            z = 0.1 * np.sin(u * 7 + i) * v + 0.32 * v * v
            return np.stack([xx, y, z], 1)

        m.append(sheet(f, 10, 9, "linen", c, two=True))
        for q in (0.06, 0.94):
            px = x0 + q * w
            m.append(box(px - 0.012, px + 0.012, 0.2 * px - 0.05, 0.2 * px + 0.075, -0.022, 0.022, "wood", "#d9bd8c", 0.004))
        x += w + 0.18
    return join(m)


@prop
def trunks():
    m = []
    for x, z, w, d, h, c in ((0.2, 0, 1.2, 1.6, 1.1, "#7a4a30"), (1.4, 0, 1.0, 1.4, 0.6, "#3f5a5e")):
        m.append(box(x - w / 2, x + w / 2, 0, h, z - d / 2, z + d / 2, "board", c, 0.03))
        for k in (-0.3, 0.3):
            m.append(box(x - w / 2 - 0.01, x + w / 2 + 0.01, 0, h + 0.01, z + k * d - 0.05, z + k * d + 0.05, "wood", "#b48a5c", 0.01))
        m.append(box(x - w / 2 - 0.02, x - w / 2 + 0.02, h * 0.55, h * 0.75, z - 0.08, z + 0.08, "metal", BRASS, 0.01))
    return join(m)


def wheel(r, w, tint, spokes=8):
    m = [ring(r - 0.03, 0.035, "iron", IRON, 24, 8), ring(r - 0.09, 0.03, "board", tint, 24, 6), lathe([(0, -w), (r * 0.18, -w), (r * 0.18, w), (r * 0.18, w), (0, w * 1.3)], "board", tint, 12)]
    for i in range(spokes):
        a = i / spokes * 2 * np.pi
        m.append(tube([(0, 0, 0), (np.cos(a) * (r - 0.08), 0, np.sin(a) * (r - 0.08))], 0.022, "board", tint, 5))
    return join(m).turn(np.pi / 2, "x")


@prop
def wagon(c=0):
    hue = ["#2f6f8c", "#b23a2a", "#3f7a4e", "#d9b03c"][c % 4]
    L = 5.2
    m = [box(-L / 2, L / 2, 0.45, 0.65, -0.95, 0.95, "board", "#5a4632", 0.04), box(-L / 2 + 0.08, L / 2 - 0.08, 0.65, 1.95, -0.9, 0.9, "smooth", hue, 0.05)]
    m.append(box(-L / 2, L / 2, 1.95, 2.05, -1.0, 1.0, "smooth", "#e9e2d0", 0.03))
    for z in (0.9, -0.9):
        for i in range(5):
            x = -1.9 + i * 0.95
            m.append(box(x - 0.32, x + 0.32, 1.15, 1.7, z - 0.01, z + 0.015 * np.sign(z), "glass", np.array([1, 0.85, 0.55]), 0.004))
            for q in ((x - 0.36, x + 0.36, 1.7, 1.76), (x - 0.36, x + 0.36, 1.09, 1.15), (x - 0.36, x - 0.31, 1.1, 1.75), (x + 0.31, x + 0.36, 1.1, 1.75)):
                m.append(box(*q, z - 0.01, z + 0.03 * np.sign(z), "metal", "#d6a548", 0.006))
        m.append(box(-L / 2 + 0.1, L / 2 - 0.1, 0.8, 0.84, z - 0.01, z + 0.025 * np.sign(z), "metal", "#d6a548", 0.005))
        for x in (-1.7, -0.95, 0.95, 1.7):
            m.append(wheel(0.36, 0.05, "#7a2f28").move(x, 0.36, z * 0.92))
    m.append(tube([(L / 2, 0.55, 0), (L / 2 + 1.2, 0.55, 0)], 0.05, "iron", IRON, 6))
    return join(m)


@prop
def engine():
    g, b = "#8c1f1c", BRASS
    # Nose towards -x.
    m = [box(-1.9, 2.0, 0.45, 0.62, -0.85, 0.85, "smooth", "#2a2c30", 0.04)]
    m.append(lathe([(0, 0), (0.58, 0), (0.62, 0.04), (0.62, 2.1), (0.62, 2.1), (0, 2.1)], "smooth", g, 28).turn(np.pi / 2, "z").move(0.3, 1.2, 0))
    for x in (-1.6, -1.0, -0.4, 0.2):
        m.append(lathe([(0.625, -0.03), (0.64, 0), (0.625, 0.03)], "smooth", b, 28).turn(np.pi / 2, "z").move(x, 1.2, 0))
    m.append(lathe([(0, 0), (0.5, 0.0), (0.45, 0.06), (0, 0.1)], "smooth", "#2a2c30", 24).turn(np.pi / 2, "z").move(-1.8, 1.2, 0))
    m.append(lathe([(0.16, 0), (0.14, 0.1), (0.13, 0.7), (0.24, 0.95), (0.25, 1.0), (0.2, 1.0), (0.12, 0.8)], "smooth", "#2a2c30", 18).move(-1.4, 1.75, 0))
    m.append(lathe([(0.2, 0), (0.2, 0.12), (0.1, 0.28), (0, 0.3)], "smooth", b, 18).move(-0.5, 1.78, 0))
    m.append(box(0.25, 2.0, 0.62, 2.0, -0.85, 0.85, "smooth", g, 0.05))
    m.append(box(0.1, 2.1, 1.98, 2.06, -0.95, 0.95, "smooth", "#2a2c30", 0.03))
    for z in (0.85, -0.85):
        m.append(box(0.6, 1.6, 1.25, 1.8, z - 0.01, z + 0.015 * np.sign(z), "glass", np.array([1, 0.85, 0.55]), 0.004))
        m.append(wheel(0.52, 0.06, "#2a2c30", 10).move(1.2, 0.52, z))
        m.append(wheel(0.52, 0.06, "#2a2c30", 10).move(-0.1, 0.52, z))
        m.append(wheel(0.36, 0.05, "#2a2c30").move(-1.3, 0.36, z))
        m.append(box(-0.2, 1.35, 0.48, 0.56, z * 1.12 - 0.03, z * 1.12 + 0.03, "metal", STEEL, 0.015))
    m.append(slab([(-0.75, 0), (0.75, 0), (0.5, 0.5), (0.0, 0.62), (-0.5, 0.5)], -0.06, 0.1, "smooth", "#a8322a", 0.02).turn(np.pi / 2).move(-1.95, 0.12, 0))
    l = lathe([(0, 0), (0.16, 0.0), (0.18, 0.05), (0.18, 0.05), (0, 0.06)], "glass", np.array([1, 0.92, 0.7]), 18).turn(np.pi / 2, "z").move(-1.86, 1.75, 0)
    # A wind-up key in the back, as big as a door.
    k = join([tube([(2.0, 1.2, 0), (2.5, 1.2, 0)], 0.07, "smooth", b, 10)] + [ring(0.24, 0.06, "smooth", b, 18, 8).turn(np.pi / 2, "x").turn(np.pi / 2).move(2.6, 1.2, s * 0.26) for s in (-1, 1)])
    return join(m + [l, k])


@prop
def banner(c=0):
    def f(u, v):
        return np.stack([0.04 * np.sin(u * 9 + v * 4) * v, 1.75 - v * 1.4 + 0.0 * u, -3 + u * 6], 1)

    hue = ["#b23a2a", "#24405e", "#3f7a4e", "#d9a02c"][c % 4]
    a = sheet(f, 24, 6, "linen", hue, two=True)
    k = np.abs(a.v[:, 1] - 1.05)
    a.col[k > 0.52] = rgb("#f4ead6")
    m = [a]
    for z in (-3, 3):
        m.append(tube([(0, -2.05, z), (0, 2.1, z)], 0.055, "board", "#f1ebdc", 8))
        m.append(ball(0.1, 2).move(0, 2.15, z))
        paint(m[-1], "metal", "#d6a548")
    for z in (-1.8, 0, 1.8):
        s = lathe([(0.0, 0), (0.24, 0.0), (0.24, 0.02), (0, 0.03)], "linen", "#f4ead6", 5)
        m += [s.turn(np.pi / 2, "z").move(-0.05, 1.05, z), s.turn(-np.pi / 2, "z").move(0.05, 1.05, z)]
    return join(m)


@prop
def paperboat():
    c = "#f3efe4"
    P = dict(bow=(0.16, 0.07, 0), stern=(-0.16, 0.07, 0), kl=(0.09, 0, 0), kr=(-0.09, 0, 0), l=(0, 0.045, 0.06), r=(0, 0.045, -0.06), top=(0, 0.12, 0), ml=(0.02, 0.012, 0.03), mr=(0.02, 0.012, -0.03))
    F_ = [("bow", "l", "kl"), ("kl", "l", "kr"), ("kr", "l", "stern"), ("bow", "kl", "r"), ("kl", "kr", "r"), ("kr", "stern", "r"), ("kl", "top", "l"), ("top", "kr", "l"), ("kl", "r", "top"), ("top", "r", "kr"), ("bow", "l", "r"), ("stern", "r", "l")]
    V, T, N = [], [], []
    for a, b, d in F_:
        p = np.array([P[a], P[b], P[d]], float)
        n = np.cross(p[1] - p[0], p[2] - p[0])
        n /= np.linalg.norm(n)
        for s in (1, -1):
            k = len(V)
            V += list(p)
            N += [n * s] * 3
            T.append((k, k + 1, k + 2) if s > 0 else (k, k + 2, k + 1))
    m = paint(M(V, T, N), "linen", c, 0.5)
    m.col *= rng_(1).uniform(0.9, 1.05, (len(m.v) // 3, 1)).repeat(3, 0)
    return m


@prop
def duckflat():
    m = lump(lambda d: d * np.array([0.34, 0.1, 0.5]) + d * 0.04 * fbm(d * 3, 3, 2)[:, None], "smooth", "#e9b52c", 3)
    return m


@prop
def modeltable():
    m = [box(-3.7, 3.7, 0.5, 0.62, -4.1, 4.1, "wood", "#7a5232", 0.015)]
    m.append(box(-3.75, 3.75, 0.46, 0.81, -4.16, -4.1, "wood", "#5e3d25", 0.01))
    m.append(box(-3.75, 3.75, 0.46, 0.81, 4.1, 4.16, "wood", "#5e3d25", 0.01))
    for x in (-3.5, 0, 3.5):
        for z in (-3.9, 3.9):
            m.append(leg(0.5, 0.075).move(x, 0, z))
    for x in (-3.75, 3.7):
        m.append(box(x, x + 0.05, 0.46, 0.81, -4.16, 4.16, "wood", "#5e3d25", 0.01))
    return join(m)


@prop
def books():
    r = rng_(3)
    m = []
    for i, w in enumerate((0.5, 0.42, 0.34)):
        n = 3
        for k in range(n):
            h = 0.26 / n
            y = i * 0.26 + k * h
            c = ["#7a2f28", "#24405e", "#3f5a3a", "#8a5a2b", "#4a3550"][r.integers(5)]
            t = i * 0.15 + r.uniform(-0.05, 0.05)
            m.append(join([box(-w / 2, w / 2, 0, h * 0.14, -0.18, 0.18, "linen", c, 0.004), box(-w / 2, w / 2, h * 0.86, h, -0.18, 0.18, "linen", c, 0.004), box(-w / 2, -w / 2 + 0.012, 0, h, -0.18, 0.18, "linen", c, 0.004), box(-w / 2 + 0.01, w / 2 - 0.012, h * 0.14, h * 0.86, -0.17, 0.17, "linen", "#e9dfc6", 0)]).turn(t).move(0, y, -i * 0.02))
    return join(m)


@prop
def workbench():
    # 0.9 deep (x), 6 long (z).
    m = [box(-0.45, 0.45, 0.78, 0.85, -3, 3, "plank", "#a08a72", 0.012)]
    for z in (-2.8, 0, 2.8):
        for x in (-0.38, 0.38):
            m.append(box(x - 0.045, x + 0.045, 0, 0.78, z - 0.045, z + 0.045, "rough", "#8c7a66", 0.01))
    r = rng_(8)
    for i in range(7):
        m.append(lathe([(0, 0), (0.04, 0), (0.04, 0.07), (0.043, 0.07), (0.043, 0.08), (0, 0.083)], "smooth", ["#b23a2a", "#24405e", "#d9b03c", "#3f7a4e", "#e9e2d0"][i % 5], 14).move(r.uniform(-0.3, 0.1), 0.85, -2.6 + i * 0.16))
    # A half-made house, a vice, brushes in a jar.
    from houses import house

    h = dict(id="toy", w=6.5, d=7, eaves=6.2, ridge=2.2, t=0, floors=2, style="plaster", tint=3, chimneys=[1])
    q = house(h, 1)
    q.uv *= 1.0
    m.append(q.scale(1 / 20).turn(1.2).move(0.0, 0.85, -0.6))
    m.append(box(-0.1, 0.12, 0.85, 1.0, 1.0, 1.14, "iron", "#3f5a5e", 0.02))
    m.append(box(-0.1, 0.12, 0.88, 1.04, 1.2, 1.26, "iron", "#3f5a5e", 0.02))
    m.append(tube([(0.01, 0.93, 1.0), (0.01, 0.93, 1.45)], 0.014, "metal", STEEL, 7))
    m.append(PROPS["bowl"]().scale(0.7).move(-0.2, 0.85, 2.0))
    for i in range(6):
        a = i * 1.05
        m.append(tube([(-0.2, 0.86, 2.0), (-0.2 + 0.06 * np.cos(a), 1.1, 2.0 + 0.06 * np.sin(a))], 0.005, "wood", ["#b23a2a", "#d9b684"][i % 2], 5))
    # The lamp still burning.
    m.append(tube([(0.2, 0.85, 0.3), (0.2, 1.2, 0.3), (0.05, 1.45, 0.3)], 0.014, "metal", BRASS, 7))
    m.append(lathe([(0.03, 0.1), (0.13, 0), (0.135, 0.005), (0.035, 0.11), (0, 0.12)], "smooth", "#3f5a3a", 20).move(0.05, 1.38, 0.3))
    m.append(ball(0.04, 2).move(0.05, 1.39, 0.3))
    paint(m[-1], "glass", np.array([1, 0.8, 0.4]))
    return join(m)


@prop
def signalporch():
    m = []
    for x in (-1.85, 1.85):
        m.append(box(x - 0.09, x + 0.09, 0, 3.2, 1.85, 2.03, "board", "#e9e2d0", 0.012))
    from houses import pitch

    m.append(box(-2.05, 2.05, 3.15, 3.36, -0.05, 2.15, "board", "#e9e2d0", 0.012))
    m.append(box(-2.0, 2.0, 3.36, 3.4, 0, 2.1, "slate", PLAIN, 0.004))
    m.append(door(0, 1.0, 2.15, "#7a2f28", 0, 0.12))
    m.append(box(-1.0, 1.1, 6.72, 6.88, 0, 0.6, "stone", STONE, 0.012))
    r = rng_(5)
    # Ivy: up the porch post and on to the window.
    for x0, x1, y0, y1, z, n in ((1.2, 2.4, 0, 3.45, 2.3, 420), (1.1, 2.5, 3.3, 6.85, 0.55, 460)):
        for i in range(6):
            xs = r.uniform(x0, x1)
            p = [(xs + 0.12 * np.sin(k * 5 + i), y0 + (y1 - y0) * k, z - 0.02) for k in np.linspace(0, 1, 9)]
            m.append(tube(p, 0.018, "rough", "#6b5a48", 5))
        V, T, C, U = [], [], [], []
        for _ in range(n):
            p = np.array([r.uniform(x0, x1), r.uniform(y0, y1), z + r.uniform(-0.05, 0.05)])
            s = r.uniform(0.07, 0.14)
            a = r.uniform(-0.7, 0.7)
            dn = np.array([np.sin(a), -np.cos(a), 0.25])
            sd = np.array([np.cos(a), np.sin(a), r.uniform(-0.3, 0.3)])
            k = len(V)
            V += [p, p + dn * s * 0.45 + sd * s * 0.55, p + dn * s, p + dn * s * 0.45 - sd * s * 0.55]
            U += [(0, 0), (0.1, 0.1), (0, 0.2), (-0.1, 0.1)]
            T += [(k, k + 1, k + 2), (k, k + 2, k + 3), (k + 1, k, k + 2), (k + 2, k, k + 3)]
            C += [rgb("#4a7a38") * r.uniform(0.6, 1.5)] * 4
        q = M(V, T, np.tile([0, 0.25, 0.97], (len(V), 1)), U, C)
        q.lay[:] = LAYERS["leaf"][0]
        m.append(q)
    return join(m)


@prop
def rib():
    return lump(lambda d: d * np.array([0.3, 0.03, 0.22]) + [0, 0.02, 0], "smooth", "#eebf3a", 3)


@prop
def squeaker():
    return join([lathe([(0, 0), (0.24, 0.0), (0.3, 0.03), (0.3, 0.07), (0.24, 0.1), (0.24, 0.1), (0, 0.1)], "smooth", "#d8d4c6", 30), lathe([(0.1, 0.1), (0.1, 0.102), (0, 0.102)], "smooth", "#3a3630", 16), tube([(0, 0.1, 0), (0, 1.5, 0)], 0.02, "smooth", "#eebf3a", 8)])


@prop
def parcel():
    m = [box(-0.5, 0.5, 0, 0.62, -0.36, 0.36, "linen", "#b08a5c", 0.02, 0.6)]
    m.append(box(-0.505, 0.505, 0.0, 0.625, -0.03, 0.03, "rope", "#e6d8b0", 0.004, 0.2))
    m.append(box(-0.03, 0.03, 0.0, 0.627, -0.365, 0.365, "rope", "#e6d8b0", 0.004, 0.2))
    for s in (-1, 1):
        a = np.linspace(0, 2 * np.pi, 14)
        m.append(tube(np.stack([s * (0.09 + 0.09 * np.cos(a)), 0.64 + 0.05 * np.sin(a) ** 2 + 0.02, 0.06 * np.sin(a)], 1), 0.016, "rope", "#e6d8b0", 6, 0.2))
    m.append(box(0.12, 0.42, 0.62, 0.624, 0.08, 0.28, "linen", "#f4ecd8", 0))
    m.append(box(0.33, 0.4, 0.6235, 0.626, 0.2, 0.27, "smooth", "#a3231f", 0))
    return join(m)

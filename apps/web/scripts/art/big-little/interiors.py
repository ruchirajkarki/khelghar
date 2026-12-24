"""Rooms: the bakery, the clock room, Mimms' attic, and the inside of a rubber duck."""

import numpy as np
from field import fbm, smooth
from houses import STONE, arch, door, wall, window
from kit import *
from props import BRASS, IRON, PROPS, gear


def inward(m):
    m.t, m.n = m.t[:, ::-1], -m.n
    return m


def bakery():
    """In world places: the shell behind the shop front."""
    x0, x1, z0, z1, y = -13.65, -4.85, -9.15, -0.85, 1.2
    c = "#efe0c2"
    w, d = x1 - x0, z1 - z0
    mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
    out = []
    # Floor tiles laid on the square, in two colours.
    n, k = 22, 20
    V, T, N, U, C = [], [], [], [], []
    for i in range(n):
        for j in range(k):
            a = [(x0 + w * p / n, y, z0 + d * q / k) for p, q in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            b = len(V)
            V += a
            N += [(0, 1, 0)] * 4
            U += [((i * 7 % 5) * 0.2 + p * 0.27, (j * 3 % 5) * 0.2 + q * 0.27) for p, q in ((0, 0), (1, 0), (1, 1), (0, 1))]
            C += [rgb("#b9573f") if (i + j) % 2 else rgb("#e7dcc4")] * 4
            T += [(b, b + 2, b + 1), (b, b + 3, b + 2)]
    f = M(V, T, N, U, C)
    f.lay[:] = LAYERS["stone"][0]
    out.append(f)
    grout = 0.0045
    for i in range(1, n):
        q = x0 + w * i / n
        out.append(box(q - grout, q + grout, y - 0.01, y + 0.0008, z0, z1, "gravel", "#5a5148", 0))
    for j in range(1, k):
        q = z0 + d * j / k
        out.append(box(x0, x1, y - 0.01, y + 0.0008, q - grout, q + grout, "gravel", "#5a5148", 0))
    # Walls: plaster over a tiled dado.
    back = wall(w, 3.2, [], "plaster", c, 1).move(mx, y, z0)
    side = wall(d, 3.2, [], "plaster", c, 1).turn(np.pi / 2).move(x0, y, mz)
    side2 = wall(d, 3.2, [], "plaster", c, 1).turn(-np.pi / 2).move(x1, y, mz)
    holes = [(-(-6.5 - mx) - 0.6, -(-6.5 - mx) + 0.6, 0.0, 2.15), (-(-8.4 - mx), -(-12.6 - mx), 0.8, 2.4)]
    front = wall(w, 3.2, holes, "plaster", c, 0, reveal=0.2).turn(np.pi).move(mx, y, z1)
    out += [back, side, side2, front]
    for a, b, z, t in ((w, mx, z0, 0), (d, mz, x0, np.pi / 2), (d, mz, x1, -np.pi / 2)):
        q = box(-a / 2, a / 2, 0, 1.25, 0, 0.012, "smooth", "#cfe0da", 0)
        r = box(-a / 2, a / 2, 1.25, 1.31, 0, 0.03, "smooth", "#3f6f7a", 0.006)
        s = box(-a / 2, a / 2, 0, 0.14, 0, 0.025, "wood", "#8a5f3c", 0.006)
        m = join([q, r, s]).turn(t)
        out.append(m.move(b, y, z) if t == 0 else m.move(z, y, b))
    # Ceiling with beams.
    out.append(box(x0, x1, 4.36, 4.42, z0, z1, "plaster", "#e9dcc0", 0))
    for x in np.linspace(x0 + 0.9, x1 - 0.9, 5):
        out.append(box(x - 0.09, x + 0.09, 4.18, 4.37, z0, z1, "rough", "#7a5a40", 0.015))
    # The shop window, its boards and glass bars; the glass itself is drawn apart.
    zc = -0.67
    for a in ((-12.6, -12.52, 2.0, 3.6), (-8.48, -8.4, 2.0, 3.6), (-12.6, -8.4, 2.0, 2.07), (-12.6, -8.4, 3.53, 3.6), (-11.24, -11.18, 2.0, 3.6), (-9.82, -9.76, 2.0, 3.6), (-12.6, -8.4, 3.12, 3.17)):
        out.append(box(a[0], a[1], a[2], a[3], zc - 0.04, zc + 0.04, "board", "#7a2f28", 0.008))
    out.append(box(-12.66, -8.34, 1.94, 2.0, -1.12, -0.4, "wood", "#b48a5c", 0.01))
    # Beside the door: hooks, apron, a slate with today's bread.
    out.append(box(-8.1, -7.4, 2.35, 3.25, -0.875, -0.85, "wood", "#8a5f3c", 0.008))
    out.append(box(-8.05, -7.45, 2.4, 3.2, -0.885, -0.872, "stone", "#23292b", 0.002))
    return join(out)


def bakerydoor():
    """Hangs shut, with a flap for the cat: hole 0.3 wide, 0.28 high at the foot. Origin at its foot, middle."""
    c = "#2f5b63"
    m = [box(-0.6, -0.15, 0, 2.15, -0.04, 0.04, "board", c, 0.006), box(0.15, 0.6, 0, 2.15, -0.04, 0.04, "board", c, 0.006), box(-0.15, 0.15, 0.28, 2.15, -0.04, 0.04, "board", c, 0)]
    for s in (-1, 1):
        for q in (-0.3, 0.3):
            m.append(box(q - 0.2, q + 0.2, 0.42, 0.98, s * 0.04, s * 0.052, "board", rgb(c) * 0.85, 0.01))
            m.append(box(q - 0.2, q + 0.2, 1.14, 1.98, s * 0.04, s * 0.046, "glass", np.array([0.6, 0.6, 0.6]), 0))
        m.append(box(-0.19, 0.19, 0.0, 0.33, s * 0.04, s * 0.05, "wood", "#8a5f3c", 0.006))
        m.append(box(-0.15, 0.15, 0.0, 0.28, s * 0.045, s * 0.0505, "gravel", "#15120f", 0))
        m.append(PROPS["key"]().scale(0.01))
        m.append(lathe([(0, 0), (0.016, 0), (0.016, 0.03), (0.032, 0.045), (0.02, 0.07), (0, 0.072)], "metal", BRASS, 12).turn(s * np.pi / 2, "x").move(0.5, 1.05, s * 0.04))
    m = [q for i, q in enumerate(m)]
    # Cut the dark board out of the middle so the hole is a hole.
    keep = [q for q in m if not (abs(q.v[:, 0]).max() < 0.1501 and q.v[:, 1].max() < 0.281)]
    # Hinged at its left edge.
    return join(keep).move(0.6, 0, 0)


def catflap():
    return join([box(-0.14, 0.14, -0.26, 0.0, -0.006, 0.006, "smooth", "#c9b48a", 0.004), tube([(-0.15, 0, 0), (0.15, 0, 0)], 0.007, "metal", BRASS, 6)])


def clockroom():
    """Origin at the floor's middle (0, 20, -72)."""
    h = 4.2
    st = np.array([0.52, 0.48, 0.43])
    out = [box(-2.2, 2.2, -0.08, 0, -2.2, 2.2, "plank", "#8f7c66", 0)]
    for t in (0, np.pi / 2, -np.pi / 2):
        out.append(wall(4.4, h, [], "rubble", st, 1).move(0, 0, -2.2).turn(t))
    out.append(wall(4.4, h, [(-0.18, 0.18, 0, 0.36)], "rubble", st, 0, reveal=0.6).move(0, 0, -2.2).turn(np.pi))
    out.append(box(-2.2, 2.2, h, h + 0.1, -2.2, 2.2, "plank", "#7d6b57", 0))
    for x in (-1.4, 0, 1.4):
        out.append(box(x - 0.12, x + 0.12, h - 0.24, h, -2.2, 2.2, "rough", "#7a5a40", 0.02))
    # The backs of the dials let the daylight through.
    for t in (0, np.pi / 2, -np.pi / 2, np.pi):
        g = lathe([(1.25, 0), (1.25, 0.02), (0, 0.02)], "glass", np.array([0.95, 0.9, 0.75]), 36).turn(np.pi / 2, "x").move(0, 2.2, -2.19)
        r = lathe([(1.25, 0), (1.34, 0.05), (1.4, 0.0)], "metal", BRASS, 36).turn(np.pi / 2, "x").move(0, 2.2, -2.19)
        bars = [box(-0.012, 0.012, -1.25, 1.25, 0.02, 0.035, "iron", IRON, 0).turn(k * np.pi / 4, "z").move(0, 2.2, -2.19) for k in range(4)]
        out.append(join([g, r, *bars]).turn(t))
    # The frame that carries the works, and wheels that only look on.
    for x in (-1.75, 0.72):
        for y0, y1 in ((0, 3.3),):
            out.append(box(x - 0.05, x + 0.05, y0, y1, -0.98, -0.88, "iron", "#2f4a45", 0.015))
    out.append(box(-1.8, 0.77, 3.2, 3.3, -0.98, -0.88, "iron", "#2f4a45", 0.015))
    out.append(box(-0.2, 0.55, 2.1, 2.2, -0.95, -0.55, "rough", "#8a6a4c", 0.015))
    out.append(box(0.95, 2.2, 2.1, 2.2, -2.2, -1.2, "rough", "#8a6a4c", 0.015))
    out.append(box(0.9, 1.9, 2.94, 3.02, -2.2, -1.35, "rough", "#8a6a4c", 0.012))
    out.append(tube([(-1.1, 0, 0.3), (-1.1, 0.34, 0.3)], 0.06, "metal", BRASS, 12))
    for x, y, z, r, n in ((0.95, 1.0, -1.7, 0.55, 40), (1.65, 1.35, -1.72, 0.3, 24), (-1.75, 3.0, -1.72, 0.4, 28), (0.3, 3.45, -1.72, 0.5, 36)):
        out.append(gear(r, n, 0.05, BRASS, 5).turn(np.pi / 2, "x").move(x, y, z))
        out.append(tube([(x, y, z), (x, y, -2.2)], 0.03, "metal", "#8f979b", 8))
    # The striking lever, and the bell rope going up.
    out.append(tube([(1.35, 3.02, -1.75), (1.35, 3.3, -1.68)], 0.016, "metal", "#8f979b", 8))
    b = ball(0.035, 2).move(1.35, 3.33, -1.67)
    paint(b, "smooth", "#b23a2a")
    out.append(b)
    out.append(tube([(1.95, 3.4, -1.45), (1.95, h, -1.45)], 0.03, "rope", "#c2a573", 7))
    r = np.random.default_rng(2)
    for i in range(5):
        k = lathe([(0, 0), (0.035, 0), (0.035, 0.1), (0.02, 0.12), (0.012, 0.16), (0, 0.16)], "metal", "#7d8a80", 12)
        out.append(k.move(1.2 + i * 0.13, 0, 1.6 + r.uniform(-0.1, 0.1)))
    for i in range(6):
        out.append(gear(r.uniform(0.05, 0.12), 14, 0.02, BRASS, 4).move(r.uniform(-1.9, 1.9), 0.012, r.uniform(-0.2, 1.9)))
    out.append(box(-2.1, -1.5, 0, 0.5, 1.2, 1.9, "plank", "#8f7c66", 0.02))
    return join(out)


def atticroom():
    """Origin at the floor's middle (30, 12, -62). Inside is 13 by 12 m."""
    x, z, h = 6.5, 6.0, 4.6
    out = []
    n = 26
    r = np.random.default_rng(4)
    for i in range(n):
        a = -x + 2 * x * i / n
        out.append(box(a + 0.003, a + 2 * x / n - 0.003, -0.05, 0.0, -z, z, "plank", rgb("#a08a72") * r.uniform(0.8, 1.15), 0.004, spin=np.pi / 2))
    col = "#d9c9a3"
    out.append(wall(2 * x, h, [], "plaster", col, 1).move(0, 0, -z))
    for s in (1, -1):
        out.append(wall(2 * z, h, [], "plaster", col, 1).turn(s * np.pi / 2).move(-s * x, 0, 0))
    out.append(wall(2 * x, h, [(-0.3, 0.3, 1.1, 1.7)], "plaster", col, 0, reveal=0.5).turn(np.pi).move(0, 0, z))
    a = np.linspace(0, 2 * np.pi, 33)
    for d in (-0.02, 0.52):
        out.append(tube(np.stack([np.cos(a) * 0.36, 1.4 + np.sin(a) * 0.36, np.full(33, z + d)], 1), 0.06, "board", "#e9e2d0", 7))
    out.append(box(-x, x, h, h + 0.05, -z, z, "plank", "#8f7c66", 0))
    for q in np.linspace(-x + 0.6, x - 0.6, 6):
        out.append(box(q - 0.1, q + 0.1, h - 0.28, h, -z, z, "rough", "#6e523a", 0.02))
        for s in (-1, 1):
            out.append(tube([(q, h - 1.5, s * z), (q, h - 0.2, s * (z - 1.3))], 0.08, "rough", "#6e523a", 4))
    # Shelves of finished houses, jars and boats along the back wall.
    from houses import house

    for j in range(3):
        y = 1.0 + j * 0.75
        out.append(box(-5.6, 5.6, y - 0.04, y, -z, -z + 0.42, "wood", "#8a5f3c", 0.008))
        for i in range(9):
            q = -5.2 + i * 1.3 + r.uniform(-0.1, 0.1)
            k = r.integers(4)
            if k == 0:
                t = dict(id=f"s{i}{j}", w=6.5, d=6, eaves=6.2, ridge=2.2, t=0, floors=2, style=["plaster", "brick", "stone"][i % 3], tint=int(r.integers(7)), chimneys=[1])
                out.append(house(t, 2).scale(1 / 20).move(q, y, -z + 0.2))
            elif k == 1:
                out.append(PROPS["bottle"](i % 3).scale(1.6).move(q, y, -z + 0.2))
            elif k == 2:
                out.append(PROPS["books"]().scale(0.55).move(q, y, -z + 0.2))
            else:
                for u in range(3):
                    out.append(PROPS["jamjar"]().scale(1.2).move(q + u * 0.13, y, -z + 0.18))
    # A sagging armchair, a rug, a stove pipe, plans pinned to the wall.
    ch = "#5d3a34"
    out.append(box(4.5, 5.9, 0.1, 0.45, 2.3, 3.7, "knit", ch, 0.08))
    out.append(box(5.6, 6.0, 0.1, 1.25, 2.3, 3.7, "knit", ch, 0.1))
    for s in (2.2, 3.55):
        out.append(box(4.5, 5.9, 0.1, 0.7, s, s + 0.25, "knit", ch, 0.08))
    out.append(slab([(np.cos(t) * 1.2, np.sin(t) * 0.9) for t in np.linspace(0, 6.1, 26)], 0, 0.012, "knit", "#7a4a3c", 0.004).move(4.3, 0, 3.0))
    for i, (u, v, w_, h_) in enumerate(((-4.6, 1.5, 1.4, 0.95), (-2.9, 1.3, 0.8, 1.1), (3.0, 1.6, 1.2, 0.8))):
        p = box(-w_ / 2, w_ / 2, 0, h_, 0, 0.004, "linen", "#ece0c0", 0).move(u, v, 0.005)
        ink = [box(-w_ * 0.4 + k * w_ * 0.1, -w_ * 0.4 + k * w_ * 0.1 + 0.05, h_ * 0.2, h_ * r.uniform(0.35, 0.8), 0.004, 0.0055, "smooth", "#3b5a78", 0).move(u, v, 0.005) for k in range(8)]
        out.append(join([p, *ink]).turn(np.pi).move(0, 0, z))
    # A brass lamp over the table.
    out.append(tube([(0, h, 0), (0, 3.2, 0)], 0.012, "iron", IRON, 5))
    out.append(lathe([(0.05, 0.22), (0.4, 0), (0.41, 0.01), (0.06, 0.24), (0.03, 0.3), (0, 0.3)], "smooth", "#3f5a3a", 26).move(0, 2.98, 0))
    b = ball(0.09, 2).move(0, 3.02, 0)
    paint(b, "glass", np.array([1, 0.8, 0.4]))
    out.append(b)
    return join(out)


def duckroom():
    """Origin at the floor (0, 120, 60): moulded rubber all round."""
    seg = 40
    m = lathe([(0, -0.02), (1.2, 0.0), (2.0, 0.04), (2.35, 0.35), (2.45, 1.2), (2.42, 2.4), (2.1, 3.4), (1.3, 3.95), (0, 4.0)], "smooth", "#eebf3a", seg, 1.4)
    m = inward(m)
    m = dice(m, 0.25)
    m.v += m.n * (fbm(m.v * 1.3, 3, 4) * 0.05 + 0.02 * np.sin(m.v[:, 1] * 9))[:, None]
    seam = [tube([(np.cos(a) * 1.9 * s, 0.05 + 0 * s, np.sin(a) * 1.9 * s) for s in (1.05, 1.2)] + [(np.cos(a) * 2.42, y, np.sin(a) * 2.42) for y in (0.6, 1.4, 2.4)] + [(np.cos(a) * 1.9, 3.55, np.sin(a) * 1.9), (0, 3.98, 0)], 0.035, "smooth", "#d9a728", 6) for a in (0, np.pi)]
    v = lathe([(0.55, 0.0), (0.5, 0.05), (0.42, 0.05), (0.38, -0.05)], "smooth", "#d8d4c6", 26)
    return join([m.smooth_normals(), *seam, v])

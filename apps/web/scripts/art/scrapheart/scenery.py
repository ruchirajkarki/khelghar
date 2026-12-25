"""The places: walls, machines, wrecks and ruins, and the heaps (real junk, thrown on a pile and baked)."""
import random
from math import cos, pi, sin

import junk
from junk import BLACK, BRICK, BRONZE, CHROME, COPPER, DARK, FRAME, GLASS, GREEN, IRON, LAMP, P, RED, REDLAMP, RUBBER, RUST, SLATE, SOOT, STEEL, STONE, TILES, WOOD, WORN, YELLOW, ring, window
from kit import M, move, scale, turn

ALL = {}


def prop(f):
    ALL[f.__name__] = f
    return f


CORR = M("scan", None, scan="worn_corrugated_iron", size=1.8, ao=0.8)
PLATE = M("scan", None, scan="metal_plate_02", size=2.0, ao=0.8)
HULL = M("scan", (1.0, 0.8, 0.72), scan="rusty_metal_04", size=3.0, ao=1.2)
CONC = M("scan", (0.95, 0.9, 0.85), scan="concrete_floor_damaged_01", size=3.0, ao=1.0)
MOLTEN = M("light", (1.0, 0.36, 0.05))


def crumple(b, w, h, d, mat, seed, n=5, k=0.09):
    """A block of crushed sheet metal."""
    from mathutils import Vector, noise
    for face in range(6):
        vs, fs = [], []
        for i in range(n + 1):
            for j in range(n + 1):
                u, v = i / n - 0.5, j / n - 0.5
                p = [(u, v, 0.5), (-u, v, -0.5), (0.5, v, -u), (-0.5, v, u), (u, 0.5, -v), (u, -0.5, v)][face]
                q = Vector((p[0] * w, p[1] * h, p[2] * d))
                q += Vector(noise.noise_vector(q * 2.3 + Vector((seed, 0, 0)))) * k + Vector(noise.noise_vector(q * 5.1)) * k * 0.5
                vs.append(tuple(q))
        for i in range(n):
            for j in range(n):
                a = i * (n + 1) + j
                fs.append((a, a + n + 1, a + n + 2, a + 1))
        b.add(vs, fs, mat)


@prop
def bale(b):
    crumple(b, 1.7, 0.62, 1.15, P(0.5, 0.52, 0.5, 0.7, tint=1, dents=3.0), 3)
    with b.at(move(0, 0.6, 0)):
        crumple(b, 1.6, 0.55, 1.1, P(0.12, 0.2, 0.3, 0.7, dents=3.0), 8)
    b.lathe([(0.09, 0), (0.1, 0.03), (0.0, 0.06)], CHROME, 10, (0.5, 0.05, 0.6), [turn("x", 90)])
    b.box((-0.2, 0.32, 0.6), (0.9, 0.05, 0.06), CHROME, rot=[turn("z", 5)])
    with b.at(move(-0.5, -0.1, 0.55), turn("y", 20), scale(0.5)):
        junk.ALL["tyre"](b, 0.74, 0.74, 0.26)


@prop
def container(b):
    C = P(0.42, 0.42, 0.42, 0.55, tint=1)
    w, h, d = 6.0, 2.5, 2.4
    for s in (-1, 1):
        n = 30
        vs, fs = [], []
        for i in range(n + 1):
            x = -w / 2 + 0.1 + (w - 0.2) * i / n
            z = s * (d / 2 - 0.03 - (0.05 if (i // 2) % 2 else 0))
            vs += [(x, -h / 2 + 0.1, z), (x, h / 2 - 0.1, z)]
        for i in range(n):
            f = (i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1)
            fs.append(f if s > 0 else f[::-1])
        b.add(vs, fs, C)
        for y in (-h / 2 + 0.06, h / 2 - 0.06):
            b.box((0, y, s * (d / 2 - 0.05)), (w, 0.12, 0.1), C)
        for x in (-w / 2 + 0.06, w / 2 - 0.06):
            b.box((x, 0, s * (d / 2 - 0.05)), (0.12, h, 0.1), C)
    b.box((0, h / 2 - 0.05, 0), (w - 0.1, 0.05, d - 0.1), C)
    b.box((-w / 2 + 0.05, 0, 0), (0.05, h - 0.1, d - 0.1), C)
    for s in (-1, 1):
        b.box((w / 2 - 0.02, 0, s * 0.57), (0.05, h - 0.25, 1.1), C)
        for z in (0.25, 0.85):
            b.cyl((w / 2 + 0.03, -h / 2 + 0.1, s * z), (w / 2 + 0.03, h / 2 - 0.1, s * z), 0.022, STEEL, 5)


@prop
def fence(b):
    for i in range(3):
        x = -1.0 + i
        with b.at(move(x, 0.02 * (i % 2), 0.03 * i), turn("z", (i - 1) * 1.1)):
            n = 12
            vs, fs = [], []
            for k in range(n + 1):
                for y in (-1.3, 1.25 - 0.1 * ((i * 7) % 3)):
                    vs.append((-0.52 + 1.04 * k / n, y, 0.035 * cos(k * pi)))
            for k in range(n):
                f = (k * 2, k * 2 + 2, k * 2 + 3, k * 2 + 1)
                fs += [f]
            b.add(vs, fs, [CORR, P(0.2, 0.3, 0.32, 0.8), CORR][i])
            b.add([(x_, y_, z_ - 0.012) for x_, y_, z_ in vs], [f[::-1] for f in fs], CORR)
    for x in (-1.5, 1.5):
        b.cyl((x, -1.3, -0.08), (x, 1.45, -0.08), 0.05, RUST, 7)
    for y in (-0.7, 0.75):
        b.box((0, y, -0.09), (3.0, 0.07, 0.06), WOOD)


@prop
def press_base(b):
    """The car crusher: bed, four pillars and a bridge. The head moves by itself."""
    b.box((0, -2.35, 0), (5.8, 0.3, 4.6), PLATE)
    for x in (-1, 1):
        for z in (-1, 1):
            b.box((x * 2.75, 0, z * 1.9), (0.42, 4.7, 0.42), YELLOW)
            b.box((x * 2.75, -2.1, z * 1.9), (0.62, 0.4, 0.62), IRON)
        b.box((x * 2.75, 2.15, 0), (0.5, 0.5, 4.2), YELLOW)
        b.cyl((x * 2.75, -2.0, 0), (x * 2.75, 1.9, 0), 0.13, CHROME, 12)
        for i in range(6):
            b.box((x * 2.975, -1.5 + i * 0.55, 1.9), (0.012, 0.2, 0.42), BLACK, rot=[turn("x", 30)])
    b.box((0, 2.25, -1.9), (5.8, 0.55, 0.5), YELLOW)
    b.box((0, 2.25, 1.9), (5.8, 0.55, 0.5), YELLOW)
    b.box((0, 2.4, 0), (1.6, 0.6, 3.4), IRON)
    for x in (-0.45, 0.45):
        b.cyl((x, 2.5, 0), (x, 3.1, 0), 0.22, WORN, 12)
    for x in (-2.75, 2.75):
        b.lathe([(0.12, 0), (0.12, 0.12), (0.0, 0.2)], REDLAMP, 10, (x, 2.52, 1.9))


@prop
def press_head(b):
    b.box((0, 0, 0), (4.95, 0.5, 3.7), PLATE)
    b.box((0, 0.35, 0), (4.2, 0.3, 2.8), YELLOW)
    for i in range(7):
        b.box((-2.1 + i * 0.7, -0.29, 0), (0.22, 0.1, 3.5), WORN)
    for x in (-0.45, 0.45):
        b.cyl((x, 0.4, 0), (x, 3.0, 0), 0.15, CHROME, 12)


@prop
def mast(b):
    for x in (-1, 1):
        for z in (-1, 1):
            b.cyl((x * 0.45, -4, z * 0.45), (x * 0.16, 3.2, z * 0.16), 0.045, STEEL, 5)
    for i in range(7):
        t0, t1 = i / 7, (i + 1) / 7
        r0, r1 = 0.45 - 0.29 * t0, 0.45 - 0.29 * t1
        y0, y1 = -4 + 7.2 * t0, -4 + 7.2 * t1
        for a in range(4):
            with b.at(turn("y", a * 90)):
                b.cyl((-r0, y0, r0), (r1, y1, r1), 0.022, STEEL, 3, cap=False)
    b.box((0, 3.3, 0), (1.9, 0.12, 0.5), IRON)
    for x in (-0.65, 0, 0.65):
        b.box((x, 3.65, 0.1), (0.52, 0.52, 0.22), IRON, rot=[turn("x", 25)])
        b.box((x, 3.6, 0.23), (0.44, 0.44, 0.03), M("light", (1.0, 0.93, 0.78)), rot=[turn("x", 25)])


@prop
def yardcrane(b):
    """A tall crane seen over the heaps."""
    Y = P(0.55, 0.3, 0.05, 0.6)
    def truss(p0, p1, r, n):
        from mathutils import Vector
        a, c = Vector(p0), Vector(p1)
        d = (c - a).normalized()
        u = d.cross(Vector((0, 0, 1))).normalized() if abs(d.z) < 0.9 else Vector((1, 0, 0))
        v = d.cross(u)
        cs = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
        for x, y in cs:
            b.cyl(tuple(a + (u * x + v * y) * r), tuple(c + (u * x + v * y) * r), 0.07, Y, 4, cap=False)
        for i in range(n):
            q0, q1 = a + (c - a) * (i / n), a + (c - a) * ((i + 1) / n)
            for k in range(4):
                x, y = cs[k]
                x2, y2 = cs[(k + 1) % 4]
                b.cyl(tuple(q0 + (u * x + v * y) * r), tuple(q1 + (u * x2 + v * y2) * r), 0.035, Y, 3, cap=False)
    truss((0, -7, 0), (0, 4, 0), 0.7, 9)
    truss((-3.5, 5, 0), (11, 6.2, 0), 0.5, 12)
    b.box((-3.6, 4.4, 0), (1.6, 1.4, 1.4), CONC)
    b.box((0.4, 4.6, 0.9), (1.2, 1.2, 1.0), Y)
    b.box((0.7, 4.7, 1.42), (0.9, 0.7, 0.04), GLASS)
    b.cyl((0, 4, 0), (0, 8, 0), 0.12, Y, 6)
    b.cyl((0, 8, 0), (9, 6.4, 0), 0.03, IRON, 3, cap=False)
    b.cyl((0, 8, 0), (-3.4, 5.4, 0), 0.03, IRON, 3, cap=False)
    b.box((0, -7, 0), (3, 0.6, 3), CONC)


@prop
def liftmagnet(b):
    """The big lifting magnet you can fight over."""
    b.lathe([(0.5, 0.5), (0.7, 0.42), (1.2, 0.3), (1.25, 0.22), (1.25, -0.25), (1.18, -0.32)], RUST, 28)
    b.lathe([(1.18, -0.32), (1.1, -0.42), (0.9, -0.42), (0.88, -0.34), (0.55, -0.34), (0.53, -0.42), (0.0, -0.42)], WORN, 28, cap=False)
    b.torus((0, -0.36, 0), 0.71, 0.1, COPPER, 28, 8, "y")
    b.lathe([(0.3, 0.45), (0.3, 0.7), (0.12, 0.78)], IRON, 14)
    for a in (0, 120, 240):
        with b.at(turn("y", a)):
            b.cyl((0.95, 0.3, 0), (0.08, 1.7, 0), 0.035, STEEL, 5)
            b.torus((0.95, 0.36, 0), 0.09, 0.03, IRON, 10, 5)
    b.torus((0, 1.75, 0), 0.12, 0.04, IRON, 12, 6)


@prop
def pad(b):
    """The plate that calls the magnet."""
    b.lathe([(1.3, -0.06), (1.3, 0.0), (1.2, 0.04)], IRON, 28)
    b.lathe([(1.18, 0.04), (1.12, 0.07), (0.0, 0.07)], WORN, 28, cap=False)
    b.torus((0, 0.07, 0), 0.95, 0.05, COPPER, 28, 6, "y")
    for a in range(0, 360, 45):
        with b.at(turn("y", a)):
            b.box((0, 0.075, 0.5), (0.12, 0.03, 0.4), YELLOW)
    b.box((0, 0.08, 0), (0.2, 0.04, 0.55), RED)
    b.box((0, 0.08, 0), (0.55, 0.04, 0.2), RED)


@prop
def beltside(b):
    """Four metres of conveyor frame, rollers and all. The belt itself is drawn by the game."""
    for s in (-1, 1):
        b.box((0, 0.02, s * 1.78), (4.0, 0.26, 0.12), YELLOW)
        b.box((0, 0.17, s * 1.78), (4.0, 0.05, 0.2), WORN)
        for i in range(4):
            b.cyl((-1.5 + i, 0.02, s * 1.84), (-1.5 + i, 0.02, s * 1.9), 0.07, IRON, 8)
        for i in range(5):
            b.box((-1.6 + i * 0.8, 0.02, s * 1.845), (0.2, 0.24, 0.01), BLACK, rot=[turn("z", 28)])


@prop
def hopper(b):
    vs = []
    for y, r in ((2.0, 1.9), (0.4, 1.7), (-1.0, 0.7), (-1.6, 0.7)):
        vs += [(-r, y, -r), (r, y, -r), (r, y, r), (-r, y, r)]
    fs = []
    for k in range(3):
        for i in range(4):
            j = (i + 1) % 4
            fs.append((k * 4 + i, k * 4 + j, k * 4 + 4 + j, k * 4 + 4 + i))
    b.add(vs, fs, PLATE)
    b.add([(x * 0.96, y, z * 0.96) for x, y, z in vs], [f[::-1] for f in fs], RUST)
    b.tube([(-1.9, 2.0, -1.9), (1.9, 2.0, -1.9), (1.9, 2.0, 1.9), (-1.9, 2.0, 1.9)], 0.09, YELLOW, 5, closed=True)
    for x in (-1, 1):
        for z in (-1, 1):
            b.box((x * 1.75, -1.2, z * 1.75), (0.2, 4.6, 0.2), YELLOW)
    for y in (-2.0, 0.1):
        for s in (-1, 1):
            b.box((0, y, s * 1.75), (3.5, 0.14, 0.12), YELLOW)
            b.box((s * 1.75, y, 0), (0.12, 0.14, 3.5), YELLOW)
    b.box((0, 0.9, 1.84), (1.4, 0.6, 0.05), RED)


@prop
def column(b):
    """A riveted iron column with its brackets."""
    b.box((0, 0, 0), (0.16, 6.0, 0.5), P(0.16, 0.25, 0.25, 0.7))
    for s in (-1, 1):
        b.box((0, 0, s * 0.25), (0.5, 6.0, 0.06), P(0.16, 0.25, 0.25, 0.7))
    b.box((0, -2.9, 0), (0.9, 0.25, 0.9), CONC)
    for y in (-2.4, -1.2, 0, 1.2, 2.4):
        for x in (-0.18, 0.18):
            b.bolts([(x, y, 0.28), (x, y + 0.2, 0.28)], 0.03, RUST)
    for s in (-1, 1):
        b.add([(0.05, 2.9, s * 0.28), (-0.05, 2.9, s * 0.28), (-0.05, 1.8, s * 0.28), (0.05, 1.8, s * 0.28), (0.05, 2.9, s * 1.3), (-0.05, 2.9, s * 1.3)],
              [(0, 1, 2, 3), (0, 3, 4), (1, 5, 2), (3, 2, 5, 4), (0, 4, 5, 1)], P(0.16, 0.25, 0.25, 0.7))


@prop
def truss(b):
    G = P(0.16, 0.25, 0.25, 0.7)
    n = 9
    b.box((0, -0.6, 0), (12, 0.14, 0.24), G)
    b.box((0, 0.6, 0), (12, 0.14, 0.24), G)
    for i in range(n):
        x = -6 + 12 * (i + 0.5) / n
        b.box((x, 0, 0), (0.09, 1.5, 0.1), G, rot=[turn("z", 38 if i % 2 else -38)])


@prop
def ladle(b):
    """The foundry's crucible, tipped over the channel."""
    b.lathe([(0.0, -1.45), (1.0, -1.4), (1.15, -1.2), (1.45, 0.9), (1.55, 0.95), (1.55, 1.15), (1.4, 1.15), (1.36, 0.95)], IRON, 26, cap=False)
    b.lathe([(1.38, 0.86), (0.7, 0.9), (0.0, 0.88)], MOLTEN, 26, cap=False)
    for y in (-0.9, -0.1, 0.6):
        r = 1.15 + (y + 1.2) * 0.143
        b.lathe([(r, y - 0.08), (r + 0.07, y - 0.06), (r + 0.07, y + 0.06), (r, y + 0.08)], RUST, 26, cap=False)
    for s in (-1, 1):
        b.cyl((s * 1.3, 0.2, 0), (s * 1.85, 0.2, 0), 0.24, WORN, 14)
        b.box((s * 1.95, 1.4, 0), (0.18, 2.7, 0.5), YELLOW)
    b.box((0, 2.75, 0), (4.1, 0.35, 0.6), YELLOW)
    b.plate([(-0.35, 0), (0.35, 0), (0.2, 0.35), (-0.2, 0.35)], 0.5, IRON, (0, 0.95, 1.6), [turn("x", 70)])


@prop
def furnace(b):
    b.lathe([(2.2, -3), (2.2, -1.2), (1.8, -0.2), (1.5, 1.4), (1.5, 2.6), (1.0, 3.2), (0.7, 3.2)], SOOT, 20)
    for y, r in ((-2.4, 2.22), (-1.3, 2.22), (0.4, 1.68), (1.9, 1.52)):
        b.lathe([(r, y - 0.1), (r + 0.08, y - 0.08), (r + 0.08, y + 0.08), (r, y + 0.1)], RUST, 20, cap=False)
    b.box((0, -2.1, 2.1), (1.3, 1.5, 0.4), IRON)
    b.box((0, -2.15, 2.31), (0.85, 1.05, 0.04), MOLTEN)
    for i in range(4):
        b.box((-0.3 + i * 0.2, -2.15, 2.35), (0.05, 1.1, 0.04), IRON)
    b.tube([(1.4, 1.0, 0.6), (2.6, 0.6, 1.2), (2.8, -1.4, 1.2), (1.9, -2.3, 0.9)], 0.24, RUST, 9)
    b.tube([(-1.4, 1.0, 0.6), (-2.6, 0.6, 1.0), (-2.8, -1.4, 1.0), (-1.9, -2.3, 0.9)], 0.24, WORN, 9)


@prop
def wagonside(b):
    """Three metres of a flat wagon's edge and running gear."""
    b.box((0, -0.18, 0), (3.0, 0.36, 0.22), P(0.35, 0.09, 0.06, 0.65))
    b.box((0, -0.42, -0.25), (3.0, 0.14, 0.6), RUST)
    for x in (-1, 0, 1):
        b.box((x, -0.02, 0.13), (0.12, 0.42, 0.08), IRON)
        b.bolts([(x, -0.12, 0.17), (x, 0.08, 0.17)], 0.03, STEEL)
    for x in (-0.75, 0.75):
        b.cyl((x, -0.95, -0.2), (x, -0.95, -0.34), 0.48, WORN, 18)
        b.cyl((x, -0.95, -0.12), (x, -0.95, -0.2), 0.42, RUST, 18)
        b.cyl((x, -0.95, 0.0), (x, -0.95, -0.12), 0.12, IRON, 10)
    b.box((0, -0.72, -0.06), (2.1, 0.2, 0.1), IRON)
    b.tube([(1.2, -0.3, 0.1), (1.3, -0.55, 0.12), (1.45, -0.55, 0.12)], 0.03, RUBBER, 5)


@prop
def gantry(b):
    """A signal bridge over the line. What hangs from it comes at head height."""
    for s in (-1, 1):
        b.box((s * 7.4, 1.2, 0), (0.3, 8.0, 0.3), P(0.4, 0.4, 0.38, 0.6))
        b.box((s * 7.4, 1.2, 0.7), (0.14, 8.0, 0.14), P(0.4, 0.4, 0.38, 0.6))
        for i in range(8):
            b.box((s * 7.4, -2.4 + i, 0.35), (0.06, 1.2, 0.06), STEEL, rot=[turn("x", 35 if i % 2 else -35)])
    b.box((0, 5.0, 0), (15, 0.3, 0.3), P(0.4, 0.4, 0.38, 0.6))
    b.box((0, 4.2, 0), (15, 0.16, 0.16), P(0.4, 0.4, 0.38, 0.6))
    for i in range(14):
        b.box((-6.5 + i, 4.6, 0), (0.07, 1.1, 0.07), STEEL, rot=[turn("z", 40 if i % 2 else -40)])
    # The bar that hits you.
    for x in (-4.5, 0, 4.5):
        b.box((x, 3.55, 0), (0.12, 1.3, 0.12), IRON)
    b.box((0, 2.85, 0), (11.6, 0.5, 0.24), M("paint", (0.68, 0.66, 0.6), wear=0.45))
    for i in range(10):
        b.box((-5.2 + i * 1.16, 2.85, 0.125), (0.42, 0.5, 0.012), RED)
    for x in (-3.2, 3.2):
        b.box((x, 5.6, 0), (0.5, 1.1, 0.3), BLACK)
        for y, c in ((5.85, (0.95, 0.07, 0.04)), (5.4, (0.12, 0.8, 0.3))):
            b.lathe([(0.15, 0), (0.0, 0.06)], M("light", c), 12, (x, y, 0.16), [turn("x", 90)])


@prop
def pole(b):
    b.cyl((0, -4, 0), (0, 4, 0), 0.13, WOOD, 8, 0.09)
    for y in (3.2, 2.5):
        b.box((0, y, 0), (2.0, 0.12, 0.12), WOOD)
        for x in (-0.85, -0.4, 0.4, 0.85):
            b.lathe([(0.03, 0), (0.05, 0.05), (0.035, 0.1), (0.05, 0.15), (0.0, 0.18)], M("glass", (0.05, 0.16, 0.13)), 8, (x, y + 0.06, 0))


@prop
def hull(b):
    """The bow of a ship, broken off and left by the tide. +z is where it broke."""
    n, m = 9, 11
    vs = []
    for i in range(n + 1):
        t = i / n
        for j in range(m + 1):
            u = j / m
            half = 3.0 * (t ** 0.55) * (0.25 + 0.75 * u ** 0.6)
            y = -2.2 + 6.4 * u + 1.2 * (1 - t) * u
            z = -5 + 9.5 * t - (1 - t) * 1.8 * u
            if i == n:
                z += 0.6 * sin(j * 2.3)
            vs.append((half, y, z))
    k = m + 1
    fs = [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(n) for j in range(m)]
    b.add(vs, [f[::-1] for f in fs], HULL)
    b.add([(-x, y, z) for x, y, z in vs], fs, HULL)
    ins = M("rust")
    b.add([(x * 0.96 - 0.05, y, z + 0.05) for x, y, z in vs], fs, ins)
    b.add([(-x * 0.96 + 0.05, y, z + 0.05) for x, y, z in vs], [f[::-1] for f in fs], ins)
    for i in range(2, n + 1, 2):
        t = i / n
        z = -5 + 9.5 * t
        for s in (-1, 1):
            pts = []
            for j in range(0, m + 1, 2):
                x, y, zz = vs[i * k + j]
                pts.append((s * (x * 0.94), y, zz))
            b.tube(pts, 0.1, RUST, 4)
    b.box((0, 2.6, 0.4), (4.4, 0.14, 6.6), PLATE, taper=(1, 1))
    b.cyl((0, 2.6, 2.0), (0.5, 7.0, 2.2), 0.14, RUST, 8)
    b.tube([(2.75, 4.5, -1), (2.9, 4.9, 1), (3.0, 4.8, 3.8)], 0.05, WORN, 5)
    b.tube([(-2.75, 4.5, -1), (-2.9, 4.9, 1), (-3.0, 4.8, 3.8)], 0.05, WORN, 5)
    for s in (-1, 1):
        b.torus((s * 1.55, 3.2, -4.0), 0.28, 0.08, IRON, 14, 6, "x")


@prop
def ribs(b):
    b.box((0, -0.9, 0), (0.4, 0.4, 10), RUST)
    for i in range(7):
        z = -4.4 + i * 1.45
        k = 1 - 0.09 * abs(i - 3)
        for s in (-1, 1):
            top = 3 if (i * 3 + (s > 0)) % 4 else 2
            pts = [(s * 0.1, -0.8, z), (s * 1.6 * k, -0.4, z), (s * 2.4 * k, 0.8, z), (s * 2.6 * k, 2.2, z), (s * 2.5 * k, 3.2, z)][: top + 2]
            b.tube(pts, 0.14, RUST, 5, r2=0.09)


@prop
def buoy(b):
    b.lathe([(0.2, -0.9), (0.95, -0.6), (1.05, -0.2), (1.0, 0.15), (0.35, 0.3)], P(0.55, 0.1, 0.05, 0.65), 20)
    for a in range(4):
        with b.at(turn("y", a * 90)):
            b.cyl((0.5, 0.2, 0), (0.16, 1.6, 0), 0.04, RUST, 5)
    b.lathe([(0.24, 1.6), (0.24, 1.66), (0.14, 1.7), (0.14, 1.95), (0.0, 2.0)], LAMP, 10)
    b.torus((0, 0.95, 0), 0.34, 0.03, RUST, 14, 5, "y")


@prop
def ruin(b):
    """A street front with nothing behind it."""
    # Wall in tiles, with holes where the windows were.
    for i in range(6):
        for j in range(6):
            x, y = -2.5 + i, -2.5 + j
            top = [1.9, 2.4, 2.2, 3.1, 2.6, 1.3][i]
            if y - 0.5 > top:
                continue
            h = min(1.0, top - (y - 0.5))
            if (i in (1, 4) and j in (1, 3)) or (i in (2, 3) and j == 0):
                continue
            b.box((x, y - 0.5 + h / 2, 0), (1.0, h, 0.4), BRICK)
    for x in (-1.5, 1.5):
        for y in (-1.5, 0.5):
            b.box((x, y - 0.55, 0.1), (1.2, 0.1, 0.6), STONE)
            b.box((x, y + 0.55, 0.05), (1.2, 0.14, 0.52), STONE)
            b.box((x, y, -0.05), (0.06, 1.0, 0.06), FRAME)
            b.box((x, y, -0.05), (1.0, 0.06, 0.06), FRAME)
    b.box((0, -1.93, 0.05), (2.2, 0.16, 0.55), STONE)
    r = random.Random(5)
    for i in range(16):
        b.box((-2.8 + r.random() * 5.6, -2.85, 0.4 + r.random() * 1.0), (0.3 + r.random() * 0.3, 0.25, 0.25 + r.random() * 0.2), BRICK if i % 3 else STONE, rot=[turn("y", r.random() * 90), turn("z", r.random() * 40)])
    for x in (-2.2, 0.2, 2.0):
        b.box((x, 0.98, -0.7), (0.16, 0.18, 1.4), WOOD, rot=[turn("x", 8)])


@prop
def arch(b):
    """The gate to the King's court, made of kerbs, kerbstones and car doors."""
    for s in (-1, 1):
        for i in range(6):
            b.box((s * (2.6 + 0.06 * (i % 2)), -2.6 + i * 0.85, 0), (1.05 - 0.05 * i, 0.82, 1.1), STONE if i % 2 else SOOT, rot=[turn("y", (i * 37) % 9 - 4)])
    for i in range(9):
        a = pi * (i + 0.5) / 9
        with b.at(move(2.6 * cos(a), 2.3 + 1.7 * sin(a), 0), turn("z", a * 180 / pi - 90)):
            b.box((0, 0, 0), (0.95, 0.85, 1.05), STONE if i % 2 else BRICK, taper=(1.12, 1))
    with b.at(move(0, 4.6, 0.1)):
        junk.ALL["clock"](b, 0.8, 0.8, 0.26)
        for i in range(7):
            a = pi * i / 6
            with b.at(move(1.0 * cos(a), 0.15 + 0.9 * sin(a), 0), turn("z", a * 180 / pi - 90)):
                b.box((0, 0.2, 0), (0.16, 0.8, 0.12), RUST, taper=(0.2, 0.5))


@prop
def tyres(b):
    r = random.Random(2)
    for i in range(6):
        with b.at(move(r.random() * 0.12 - 0.06, -0.62 + i * 0.25, r.random() * 0.12 - 0.06), turn("x", 90), turn("z", r.random() * 90)):
            b.lathe([(0.24, -0.115), (0.34, -0.12), (0.37, -0.05), (0.37, 0.05), (0.34, 0.12), (0.24, 0.115), (0.28, 0.0), (0.24, -0.115)], RUBBER, 18, rot=[turn("x", 90)], cap=False)


@prop
def rail(b):
    """Two metres of track."""
    for s in (-1, 1):
        b.box((s * 0.75, 0.1, 0), (0.07, 0.08, 2.0), WORN)
        b.box((s * 0.75, 0.0, 0), (0.035, 0.14, 2.0), RUST)
        b.box((s * 0.75, -0.07, 0), (0.16, 0.03, 2.0), RUST)
    for z in (-0.66, 0, 0.66):
        b.box((0, -0.16, z), (2.5, 0.16, 0.26), WOOD)

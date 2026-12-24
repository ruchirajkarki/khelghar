"""Made things: the ship, pods, bell, gates, the heart, and what the crew dropped.

  blender -b --factory-startup -P works.py -- <raw folder> [draft|full|look]
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: F403

args = sys.argv[sys.argv.index("--") + 1 :]
OUT, MODE = args[0], (args[1] if len(args) > 1 else "full")
fresh()
IRON = paint("iron", (0.13, 0.125, 0.12), 0.55, 0.85, wear=0.35, under=(0.5, 0.47, 0.44), streak=0.45, dirt=0.7)
STEEL = paint("steel", (0.42, 0.4, 0.38), 0.34, 1.0, wear=0.3, under=(0.75, 0.72, 0.68), dirt=0.6)
BRASS = paint("brass", (0.62, 0.39, 0.13), 0.3, 1.0, wear=0.25, under=(0.85, 0.62, 0.3), dirt=0.85, dirt_color=(0.05, 0.045, 0.02))
COPPER = paint("copper", (0.55, 0.22, 0.1), 0.34, 1.0, wear=0.2, under=(0.8, 0.42, 0.25), dirt=0.8, dirt_color=(0.04, 0.09, 0.07))
CREAM = paint("cream", (0.62, 0.53, 0.38), 0.5, wear=0.35, streak=0.4, dirt=0.75, dents=0.1)
RED = paint("red", (0.42, 0.055, 0.03), 0.5, wear=0.4, streak=0.3, dirt=0.7)
TEAL = paint("teal", (0.05, 0.19, 0.19), 0.5, wear=0.4, streak=0.3, dirt=0.7)
WOOD = paint("wood", (0.27, 0.145, 0.065), 0.7, dirt=0.7, kind="wood", bump=0.9)
CANVAS = paint("canvas", (0.3, 0.27, 0.17), 0.85, dirt=0.6, kind="cloth", bump=0.8)
LEATHER = paint("leather", (0.2, 0.075, 0.03), 0.55, wear=0.3, under=(0.35, 0.18, 0.09), under_metal=0, dirt=0.5, bump=0.5)
ROPE = paint("rope", (0.45, 0.33, 0.17), 0.9, dirt=0.5, bump=0.9)
RUBBER = paint("rubber", (0.022, 0.021, 0.02), 0.75, dirt=0.8, dirt_color=(0.12, 0.075, 0.04), bump=0.3)
OLD = paint("old", (0.115, 0.1, 0.085), 0.5, 0.9, wear=0.5, under=(0.55, 0.36, 0.16), dirt=0.85, bump=0.6, dents=0.3)
PAPER = paint("paper", (0.6, 0.52, 0.38), 0.85, dirt=0.4)
GLASS = paint("glass", (0.12, 0.17, 0.18), 0.1, dirt=0.4, bump=0.02)
WARM = paint("warm", (1.0, 0.62, 0.28), 0.3, dirt=0, bump=0, glow=(1, 0.6, 0.25, 3))
HOT = paint("hot", (1.0, 0.33, 0.06), 0.3, dirt=0, bump=0, glow=(1, 0.3, 0.05, 4))
SOUL = paint("soul", (1.0, 0.75, 0.42), 0.3, dirt=0, bump=0, glow=(1, 0.7, 0.35, 4))
FROST = paint("frost", (0.5, 0.63, 0.68), 0.4, 0.3, wear=0.2, under=(0.9, 0.95, 1), under_metal=0, dirt=0.3)
CLEAR = paint("clear", (0.85, 0.95, 1.0), 0.05, dirt=0.05, bump=0.05, glow=(0.7, 0.9, 1, 1.2))
things = {}


def done(name, parts):
    things[name] = join(parts, name)


def around(n, R, z=0.0, start=0.0):
    for i in range(n):
        a = start + TAU * i / n
        yield i, a, V((math.cos(a) * R, math.sin(a) * R, z)), V((math.cos(a), math.sin(a), 0))


# --- The ship: a fat old lander on three legs, 15 m tall ----------------------
P = []
body = [(0, 2.6), (1.4, 2.6), (2.3, 2.9), (3.1, 3.7), (3.6, 5.0), (3.72, 6.6), (3.55, 8.4), (3.05, 10.2), (2.2, 11.9), (1.35, 13.0), (1.1, 13.3)]
P.append(lathe(body, CREAM, 48, name="hull"))
P.append(lathe([(1.12, 13.25), (1.2, 13.35), (1.2, 13.6), (0.95, 14.1), (0.4, 14.55), (0.1, 14.65), (0, 14.65)], BRASS, 32))
P.append(rod((0, 0, 14.6), (0, 0, 16.4), 0.05, STEEL, 8))
P.append(ball((0, 0, 16.4), 0.13, WARM, 12, 8))
for z in (3.72, 5.02, 6.62, 8.42, 10.22):
    r = float(np.interp(z, [b[1] for b in body[1:]], [b[0] for b in body[1:]]))
    P.append(lathe([(r - 0.05, z - 0.1), (r + 0.05, z - 0.08), (r + 0.05, z + 0.08), (r - 0.05, z + 0.1)], IRON if z != 6.62 else RED, 48))
    P.append(ring_rivets(z, r + 0.05, 40, 0.035, STEEL, "z"))
P.append(lathe([(3.735, 6.85), (3.74, 6.86), (3.665, 7.55), (3.65, 7.56)], RED, 48))
for i, a, p, d in around(6, 3.52, 9.0, 0.3):
    if i == 1:
        continue
    r = 3.35
    q = V((d.x * r, d.y * r, 9.0))
    t = (d + V((0, 0, 0.22))).normalized()
    P.append(ring(q + t * 0.1, t, 0.42, 0.075, BRASS, 24, 8))
    P.append(ball(q + t * 0.05, 0.4, WARM, 16, 8, (1, 1, 1), cut=None))
# Round door with a ramp, facing ahead.
P.append(ring((0, 3.56, 4.95), (0, 1, 0.12), 0.95, 0.11, BRASS, 36, 8))
P.append(ball((0, 3.35, 4.95), 0.92, WARM, 24, 10, (1, 0.25, 1)))
P.append(box((0, 5.55, 2.05), (1.7, 5.3, 0.1), IRON, 0.03, 1, Matrix.Rotation(-0.82, 3, "X")))
for i in range(9):
    t = i / 8
    P.append(box((0, 3.95 + 3.35 * t, 3.85 - 3.6 * t), (1.6, 0.09, 0.13), WOOD, 0.02, 1, Matrix.Rotation(-0.82, 3, "X")))
for k in (-1, 1):
    P.append(pipe([(k * 0.85, 3.7, 5.0), (k * 0.88, 4.3, 4.55), (k * 0.88, 7.0, 1.35), (k * 0.88, 7.5, 0.3)], 0.04, BRASS, 8))
for i, a, p, d in around(3, 3.0, 4.6, 0.52):
    foot = d * 5.6
    P.append(pipe([p, d * 4.6 + V((0, 0, 4.2)), d * 5.4 + V((0, 0, 2.0)), foot + V((0, 0, 0.35))], 0.26, RED, 14, radii=[0.34, 0.32, 0.24, 0.2]))
    P.append(rod(d * 2.2 + V((0, 0, 3.0)), d * 5.0 + V((0, 0, 2.6)), 0.11, STEEL, 12))
    P.append(lathe([(0, 0.0), (0.95, 0.0), (1.0, 0.08), (0.9, 0.2), (0.35, 0.36), (0.25, 0.55), (0, 0.55)], IRON, 24, (foot, foot + V((0, 0, 1)))))
P.append(lathe([(1.3, 2.65), (1.0, 2.3), (0.9, 2.05), (1.25, 1.35), (1.55, 0.95), (1.45, 0.95), (1.1, 1.5), (0.8, 2.05), (0, 2.2)], COPPER, 36))
for i, a, p, d in around(4, 1.75, 0, 0.1):
    P.append(lathe([(0.35, 2.75), (0.3, 2.4), (0.42, 1.95), (0.38, 1.95), (0.25, 2.4), (0, 2.5)], COPPER, 18, (d * 1.75, d * 1.75 + V((0, 0, 1)))))
for i in range(8):
    z = 5.6 + i * 0.62
    r = float(np.interp(z, [b[1] for b in body[1:]], [b[0] for b in body[1:]]))
    P.append(pipe([(3.3 / 3.4 * r, -0.25, z), (r + 0.16, -0.22, z), (r + 0.16, 0.22, z), (3.3 / 3.4 * r, 0.25, z)], 0.03, STEEL, 6, steps=3))
done("ship", P)

# --- The frame over the pit, and stores -------------------------------------
P = []
for k in (-1, 1):
    P.append(box((k * 1.5, 1.35, 2.9), (0.26, 0.26, 6.6), WOOD, 0.03, 1, Matrix.Rotation(0.42, 3, "X") @ Matrix.Rotation(k * -0.12, 3, "Y")))
    P.append(box((k * 1.5, -1.35, 2.9), (0.26, 0.26, 6.6), WOOD, 0.03, 1, Matrix.Rotation(-0.42, 3, "X") @ Matrix.Rotation(k * -0.12, 3, "Y")))
    P.append(box((k * 1.55, 0, 1.6), (0.18, 3.6, 0.2), WOOD, 0.025, 1))
P.append(rod((-1.7, 0, 5.75), (1.7, 0, 5.75), 0.16, IRON, 14))
P.append(lathe([(0, -0.16), (0.5, -0.16), (0.55, -0.12), (0.42, -0.04), (0.42, 0.04), (0.55, 0.12), (0.5, 0.16), (0, 0.16)], IRON, 26, ((0, 0, 5.75), (1, 0, 5.75))))
P.append(pipe([(0, 0.42, 5.75), (0, 0.44, 4.2), (0, 0.42, 2.6)], 0.045, ROPE, 8))
P.append(pipe([(0, -0.42, 5.75), (0, -1.0, 3.4), (0, -1.9, 0.9)], 0.045, ROPE, 8))
P.append(pipe([(0, 0.42, 2.6), (0, 0.6, 2.35), (0, 0.5, 2.1), (0, 0.25, 2.2)], 0.06, STEEL, 8, radii=[0.06, 0.06, 0.05, 0.02]))
P.append(rod((-0.7, -2.0, 0.75), (0.7, -2.0, 0.75), 0.28, WOOD, 16))
for k in (-1, 1):
    P.append(box((k * 0.8, -2.0, 0.5), (0.1, 0.5, 1.0), IRON, 0.02))
P.append(lathe([(0.05, 0), (0.26, 0.04), (0.28, 0.32), (0.22, 0.4), (0, 0.44)], BRASS, 18, ((1.5, 0.2, 4.6), (1.5, 0.2, 5.0))))
P.append(ball((1.5, 0.2, 4.72), 0.17, WARM, 12, 8))
done("winchframe", P)
P = []
for c, s, r in (((0, 0, 0.55), 1.1, 0.1), ((1.25, 0.2, 0.45), 0.9, -0.25), ((0.45, 0.05, 1.5), 0.8, 0.5), ((-1.15, 0.4, 0.4), 0.8, 0.3)):
    t = Matrix.Rotation(r, 3, "Z")
    P.append(box(c, (s, s, s), WOOD, 0.02, 1, t))
    for z in (-0.42, 0.42):
        P.append(box(V(c) + V((0, 0, z * s)), (s * 1.04, s * 1.04, s * 0.12), WOOD, 0.015, 1, t))
for i in range(3):
    P.append(rod((-1.0 + i * 0.75, -1.25, 0.0), (-1.0 + i * 0.75, -1.25, 0.95), 0.32, RED if i != 1 else TEAL, 20, bevel=0.03))
    for z in (0.3, 0.65):
        P.append(ring((-1.0 + i * 0.75, -1.25, z), (0, 0, 1), 0.325, 0.022, IRON, 24, 6))
P.append(rough_up(ball((1.3, -0.9, 0.3), 0.55, CANVAS, 20, 12, (1, 0.7, 0.62)), 0.1, 2.5))
done("crates", P)

# --- One-person pod, 2.8 m long, lying where it stopped ----------------------
P = [lathe([(0, 0), (0.5, 0.02), (0.92, 0.3), (1.08, 0.8), (1.08, 1.7), (0.95, 2.2), (0.6, 2.6), (0.25, 2.74), (0, 2.76)], TEAL, 32)]
for z in (0.8, 1.7):
    P.append(lathe([(1.06, z - 0.08), (1.13, z - 0.06), (1.13, z + 0.06), (1.06, z + 0.08)], BRASS, 32))
    P.append(ring_rivets(z, 1.13, 22, 0.025, STEEL, "z"))
P.append(ring((0, 1.06, 1.25), (0, 1, 0), 0.5, 0.07, BRASS, 30, 8))
P.append(ball((0, 0.98, 1.25), 0.47, WARM, 20, 10, (1, 0.35, 1)))
for i, a, p, d in around(3, 0.95, 0.25, 0.4):
    P.append(box(p + d * 0.2, (0.5, 0.08, 0.6), RED, 0.02, 1, Matrix.Rotation(a, 3, "Z")))
P.append(rod((0, 0, 2.7), (0, 0, 3.05), 0.05, STEEL, 8))
P.append(pipe([(0.3, -0.3, 2.62), (0.5, -0.5, 2.9), (0.75, -0.75, 2.6), (0.8, -0.8, 1.9)], 0.05, COPPER, 8))
for o in P:
    move(o, (0, 0, 0.35), Matrix.Rotation(0.5, 3, "X") @ Matrix.Rotation(0.25, 3, "Y"))
P.append(rough_up(ball((0, 0.1, -0.15), 1.5, CANVAS, 26, 8, (1, 1.1, 0.2)), 0.18, 1.6))
done("pod", P)

# --- Bryn's bell, 4 m -----------------------------------------------------------
P = [lathe([(1.75, 0.35), (1.9, 0.4), (1.95, 0.75), (1.88, 0.95), (1.8, 1.4), (1.7, 2.3), (1.45, 3.1), (0.95, 3.6), (0.45, 3.78), (0, 3.8)], BRASS, 44)]
P.append(lathe([(1.9, 0.38), (2.06, 0.42), (2.08, 0.62), (1.93, 0.68)], IRON, 44))
P.append(ring_rivets(0.52, 2.07, 28, 0.04, STEEL, "z"))
P.append(lathe([(1.74, 2.0), (1.8, 2.02), (1.79, 2.14), (1.72, 2.16)], IRON, 44))
P.append(ring_rivets(2.08, 1.79, 26, 0.03, STEEL, "z"))
for i, a, p, d in around(4, 1.74, 1.45, math.pi / 4):
    P.append(ring(p + d * 0.08, d, 0.4, 0.075, COPPER, 28, 8))
    P.append(ball(p, 0.38, WARM, 18, 10))
P.append(ring((0, 1.83, 1.45), (0, 1, 0.08), 0.62, 0.08, IRON, 30, 8))
P.append(lathe([(0, 0), (0.58, 0), (0.6, 0.08), (0.5, 0.16), (0, 0.2)], COPPER, 28, ((0, 1.72, 1.45), (0, 2.5, 1.5))))
P.append(ring((0, 1.98, 1.46), (0, 1, 0.08), 0.2, 0.03, STEEL, 20, 8))
P.append(ring((0, 0, 4.0), (1, 0, 0), 0.26, 0.08, IRON, 24, 10))
for i, a, p, d in around(4, 1.9, 0.0, 0):
    P.append(rod(d * 1.85 + V((0, 0, 0.45)), d * 2.15 + V((0, 0, -0.1)), 0.1, IRON, 12))
    P.append(rod(d * 2.15 + V((0, 0, -0.18)), d * 2.15 + V((0, 0, -0.02)), 0.26, IRON, 16))
P.append(pipe([(0.4, 0, 3.75), (0.7, 0.2, 4.4), (0.2, 0.9, 4.9), (-0.7, 0.8, 5.0)], 0.07, RUBBER, 10))
done("bell", P)

# --- Old street lamp of the buried city; the lamp we plant -------------------
P = [lathe([(0, 0), (0.34, 0), (0.36, 0.08), (0.24, 0.2), (0.12, 0.42), (0.08, 0.7), (0.075, 2.9), (0.12, 3.0), (0.12, 3.1), (0, 3.1)], OLD, 18)]
P.append(pipe([(0, 0, 2.9), (0.28, 0, 3.35), (0.65, 0, 3.3), (0.7, 0, 3.05)], 0.045, OLD, 8))
P.append(lathe([(0.04, 0.5), (0.24, 0.42), (0.27, 0.36), (0.2, 0.34), (0.16, 0.0), (0.1, -0.06), (0, -0.08)], OLD, 8, ((0.7, 0, 2.5), (0.7, 0, 3.5))))
P.append(ball((0.7, 0, 2.66), 0.13, HOT, 12, 8, (1, 1, 1.2)))
done("lamp_old", P)
P = []
for i, a, p, d in around(3, 0.5, 0, 0.3):
    P.append(rod(d * 0.62, d * 0.1 + V((0, 0, 1.35)), 0.035, WOOD, 8))
P.append(lathe([(0, 1.3), (0.2, 1.3), (0.22, 1.36), (0.2, 1.42), (0.16, 1.44)], BRASS, 22))
P.append(ball((0, 0, 1.62), 0.15, WARM, 16, 10, (1, 1, 1.25)))
for i, a, p, d in around(4, 0.19, 0):
    P.append(rod(d * 0.19 + V((0, 0, 1.4)), d * 0.19 + V((0, 0, 1.85)), 0.014, BRASS, 6))
P.append(lathe([(0.24, 1.84), (0.25, 1.87), (0.14, 1.98), (0.08, 2.08), (0, 2.1)], BRASS, 22))
P.append(ring((0, 0, 2.16), (1, 0, 0), 0.07, 0.014, STEEL, 16, 6))
done("lamp", P)

# --- Gate through the plate: ring round a 5 m hole, z along the way through ---
P = [lathe([(5.05, -1.9), (5.6, -2.1), (7.3, -2.0), (7.5, -1.7), (7.5, 1.7), (7.3, 2.0), (5.6, 2.1), (5.05, 1.9), (4.9, 1.0), (4.9, -1.0), (5.05, -1.9)], OLD, 56)]
for i, a, p, d in around(12, 6.5, 0):
    t = Matrix.Rotation(a, 3, "Z")
    for k in (-1, 1):
        P.append(box(p + V((0, 0, k * 2.05)), (1.5, 0.75, 0.35), OLD, 0.08, 2, t))
        P.append(rod(p + V((0, 0, k * 2.1)), p + V((0, 0, k * 2.45)), 0.22, IRON, 6, bevel=0.04))
for i, a, p, d in around(12, 5.3, 0, TAU / 24):
    for k in (-1, 1):
        P.append(ball(p + V((0, 0, k * 1.98)) + d * 0.35, 0.17, HOT, 10, 6))
    P.append(box(p - d * 0.4, (0.16, 0.5, 2.4), OLD, 0.05, 1, Matrix.Rotation(a, 3, "Z")))
done("gate", P)

# --- The heart: a great shut machine with light in its seams, r 6.8 -----------
P = [ball((0, 0, 0), 5.75, SOUL, 40, 24)]
for lat in range(6):
    t0, t1 = math.pi * lat / 6 - math.pi / 2, math.pi * (lat + 1) / 6 - math.pi / 2
    n = [6, 10, 12, 12, 10, 6][lat]
    for i in range(n):
        a0, a1 = TAU * i / n, TAU * (i + 1) / n
        g = 0.035 / max(0.35, math.cos((t0 + t1) / 2))
        R = 6.55 + 0.18 * ((i * 7 + lat * 3) % 3 - 1)
        bm = bmesh.new()
        grid = []
        m = 6
        for u in range(m + 1):
            row = []
            for v in range(m + 1):
                a = a0 + g + (a1 - a0 - 2 * g) * u / m
                t = t0 + 0.035 + (t1 - t0 - 0.07) * v / m
                e = min(u, m - u, v, m - v)
                r = R - (0.16 if e == 0 else 0)
                row.append(bm.verts.new((math.cos(a) * math.cos(t) * r, math.sin(a) * math.cos(t) * r, math.sin(t) * r)))
            grid.append(row)
        for u in range(m):
            for v in range(m):
                bm.faces.new((grid[u][v], grid[u + 1][v], grid[u + 1][v + 1], grid[u][v + 1]))
        rim = [e for e in bm.edges if e.is_boundary]
        ex = bmesh.ops.extrude_edge_only(bm, edges=rim)
        for q in ex["geom"]:
            if isinstance(q, bmesh.types.BMVert):
                q.co *= 5.7 / q.co.length
        P.append(from_bm(bm, "scale", OLD, 40))
        if (i + lat) % 2 == 0:
            a, t = (a0 + a1) / 2, (t0 + t1) / 2
            d = V((math.cos(a) * math.cos(t), math.sin(a) * math.cos(t), math.sin(t)))
            P.append(lathe([(0, 0), (0.5, 0), (0.55, 0.1), (0.45, 0.25), (0.2, 0.3), (0.16, 0.42), (0, 0.45)], BRASS, 14, (d * R, d * (R + 1))))
for t in (0.0, 0.9, -0.9):
    P.append(ring((0, 0, math.sin(t) * 6.75), (0, 0, 1), math.cos(t) * 6.75, 0.2, BRASS, 60, 8))
for i, a, p, d in around(5, 0, 0, 0.4):
    P.append(pipe([V((d.x * math.cos(t) * 6.95, d.y * math.cos(t) * 6.95, math.sin(t) * 6.95)) for t in np.linspace(-1.2, 1.2, 9)], 0.16, COPPER, 8, steps=2))
P.append(lathe([(1.4, 6.5), (1.5, 6.7), (1.5, 6.9), (1.3, 6.95), (0, 6.95)], IRON, 24))
P.append(ring((0, 0, 7.75), (0, 0, 1), 1.3, 0.05, BRASS, 28, 8))
for i, a, p, d in around(6, 1.3, 6.9):
    P.append(rod(p, p + V((0, 0, 0.85)), 0.04, BRASS, 8))
done("heart", P)

# --- Bolt: 6.4 m of it, z towards the wall ---------------------------------------
P = [lathe([(0, -5.0), (0.9, -5.0), (1.35, -4.7), (1.45, -4.2), (1.45, -3.4), (1.2, -3.2), (1.05, -3.0), (1.05, 0.6), (1.6, 0.8), (1.9, 1.4), (0, 1.4)], IRON, 24)]
for i in range(9):
    P.append(ring((0, 0, -2.7 + i * 0.36), (0, 0, 1), 1.06, 0.09, STEEL, 24, 6))
for i, a, p, d in around(6, 1.42, -3.8):
    P.append(box(p, (0.32, 0.6, 1.1), IRON, 0.07, 2, Matrix.Rotation(a, 3, "Z")))
P.append(ball((0, 0, -5.0), 0.55, HOT, 16, 8, (1, 1, 0.45)))
P.append(ring((0, 0, -5.0), (0, 0, 1), 0.62, 0.1, BRASS, 24, 8))
done("bolt", P)

# --- The builders' arm: y runs outward from 8.5 to 23.5 ----------------------------
P = []
for i in range(3):
    a = TAU * i / 3 + 0.5
    P.append(rod((math.cos(a) * 0.72, 8.3, math.sin(a) * 0.72), (math.cos(a) * 0.5, 21.6, math.sin(a) * 0.5), 0.17, OLD, 10))
for j in range(10):
    y = 8.6 + j * 1.35
    k = 0.72 - 0.022 * j
    for i in range(3):
        a, b = TAU * i / 3 + 0.5, TAU * (i + 1) / 3 + 0.5
        P.append(rod((math.cos(a) * k, y, math.sin(a) * k), (math.cos(b) * k, y + 1.3, math.sin(b) * k), 0.075, IRON, 6))
P.append(rod((0, 7.4, 0), (0, 8.7, 0), 1.15, OLD, 24, bevel=0.15))
P.append(ring((0, 8.5, 0), (0, 1, 0), 1.0, 0.13, BRASS, 28, 8))
P.append(lathe([(0, 21.3), (0.7, 21.4), (1.0, 21.8), (1.1, 22.4), (1.05, 23.2), (0.7, 23.7), (0, 23.8)], OLD, 20, ((0, 0, 0), (0, 1, 0))))
P.append(ring((0, 22.5, 0), (0, 1, 0), 1.09, 0.12, BRASS, 28, 8))
for k in (-1, 1):
    P.append(ball((k * 0.95, 22.9, 0), 0.2, HOT, 10, 6))
    P.append(pipe([(k * 0.3, 8.6, 0.8), (k * 0.35, 13, 0.75), (k * 0.25, 18, 0.65), (k * 0.2, 21.4, 0.55)], 0.07, COPPER, 8))
done("arm", P)

# --- Beacon on its hill, 10 m --------------------------------------------------
P = [lathe([(0, 0), (1.9, 0), (1.95, 0.3), (1.6, 0.5), (1.35, 1.2), (0.95, 5.0), (0.85, 7.0), (1.3, 7.3), (1.35, 7.5), (0, 7.55)], CREAM, 30)]
for z, r in ((1.6, 1.34), (4.0, 1.09), (6.4, 0.9)):
    P.append(lathe([(r - 0.04, z - 0.45), (r + 0.03, z - 0.43), (r - 0.05, z + 0.43), (r - 0.1, z + 0.45)], RED, 30))
P.append(ring((0, 0, 8.2), (0, 0, 1), 1.28, 0.035, BRASS, 30, 8))
for i, a, p, d in around(10, 1.28, 7.5):
    P.append(rod(p, p + V((0, 0, 0.7)), 0.025, BRASS, 6))
for i, a, p, d in around(6, 0.72, 7.5):
    P.append(rod(p, p + V((0, 0, 1.6)), 0.045, IRON, 8))
P.append(lathe([(0.95, 9.05), (1.0, 9.12), (0.8, 9.5), (0.3, 9.9), (0.08, 10.1), (0.05, 10.8), (0, 10.8)], COPPER, 24))
P.append(lathe([(0, 7.5), (0.4, 7.5), (0.42, 7.6), (0.25, 7.75), (0.22, 7.95), (0.34, 8.02), (0, 8.05)], BRASS, 20))
P.append(ring((0, 1.42, 0.95), (0, 1, 0.1), 0.42, 0.06, IRON, 24, 8))
P.append(box((0, 1.3, 0.85), (0.72, 0.16, 1.15), WOOD, 0.04))
done("beacon", P)

# --- Things to fetch -----------------------------------------------------------
P = []
for i in range(4):
    P.append(move(ring((0, 0, 0), (0, 0, 1), 0.62 - 0.03 * i, 0.075, RUBBER, 40, 10), (0.02 * i, 0, 0.12 + i * 0.13)))
P.append(pipe([(0.6, 0, 0.5), (0.75, 0.2, 0.75), (0.4, 0.5, 1.0)], 0.07, RUBBER, 10))
P.append(lathe([(0.075, 0), (0.1, 0.03), (0.1, 0.16), (0.06, 0.24), (0.13, 0.46), (0.1, 0.46), (0, 0.3)], BRASS, 20, ((0.42, 0.48, 0.98), (0.0, 0.8, 1.25))))
done("hose", P)
P = [lathe([(0.03, 0), (0.045, 0.1), (0.07, 0.35), (0.13, 0.7), (0.28, 1.0), (0.5, 1.18), (0.53, 1.19), (0.5, 1.21), (0.25, 1.05), (0.1, 0.75), (0, 0.6)], BRASS, 32, ((0, -0.5, 0.15), (0, 0.5, 0.75)))]
P.append(ring((0, -0.1, 0.39), (0, 1, 0.6), 0.09, 0.03, LEATHER, 18, 8))
P.append(pipe([(0, -0.45, 0.12), (0.15, -0.3, -0.05), (0.2, 0.1, 0.1), (0.05, 0.2, 0.5)], 0.02, ROPE, 6))
done("horn", P)
P = [lathe([(0, 0), (0.22, 0.02), (0.27, 0.1), (0.27, 0.75), (0.2, 0.9), (0.09, 0.98), (0.09, 1.1), (0.13, 1.12), (0.13, 1.2), (0, 1.22)], FROST, 26)]
for z in (0.18, 0.68):
    P.append(ring((0, 0, z), (0, 0, 1), 0.275, 0.022, BRASS, 28, 8))
P.append(pipe([(0.12, 0, 1.16), (0.42, 0, 1.05), (0.42, 0, 0.5), (0.27, 0, 0.35)], 0.022, STEEL, 8))
done("flask", P)
P = []
for i in range(6):
    P.append(rough_up(move(ring((0, 0, 0), (0.1 * (i % 3 - 1), 0.12 * (i % 2), 1), 0.5 + 0.03 * (i % 3), 0.05, ROPE, 40, 8), (0, 0, 0.07 + i * 0.07)), 0.03, 3.0, i))
P.append(pipe([(0.45, 0.1, 0.45), (0.2, 0.3, 0.6), (-0.2, 0.1, 0.62), (-0.55, -0.1, 0.35)], 0.05, ROPE, 8))
P.append(ring((-0.6, -0.12, 0.3), (0, 1, 0.4), 0.13, 0.028, STEEL, 20, 8))
done("rope", P)


def shard(c, r, l, mat, tilt, turn, sides=6):
    d = V((math.sin(tilt) * math.cos(turn), math.sin(tilt) * math.sin(turn), math.cos(tilt)))
    return lathe([(0, 0), (r * 0.8, 0), (r, l * 0.2), (r * 0.94, l * 0.72), (0.05 * r, l), (0, l)], mat, sides, (c, V(c) + d), "shard", 12)


P = [shard((0, 0, -0.2), 0.42, 1.7, CLEAR, 0.1, 0.3), shard((0.25, 0.15, -0.1), 0.2, 0.9, CLEAR, 0.55, 0.5), shard((-0.3, 0.05, -0.1), 0.24, 1.0, CLEAR, 0.5, 2.9)]
done("lens", P)
P = [rough_up(ball((0, 0, 0.1), 0.42, IRON, 14, 10, (1, 1, 0.6)), 0.14, 2.6)]
for i, a, p, d in around(5, 0.18, 0.12, 0.4):
    P.append(shard(p, 0.12 + 0.03 * (i % 2), 0.62 + 0.18 * (i % 3), HOT, 0.4 + 0.1 * (i % 2), a, 5))
P.append(shard((0, 0, 0.1), 0.17, 0.95, HOT, 0.06, 1, 5))
done("ember", P)
P = [rough_up(ball((0, 0, 0.1), 1.2, IRON, 20, 12, (1, 1, 0.5)), 0.4, 1.0)]
for i, a, p, d in around(9, 0.62, 0.3, 0.2):
    P.append(shard(p, 0.2 + 0.07 * (i % 3), 1.3 + 0.5 * (i % 2), HOT, 0.3 + 0.16 * (i % 3), a, 5))
P.append(shard((0, 0, 0.2), 0.34, 2.4, HOT, 0.05, 1, 5))
done("ember_big", P)

# --- Lost things worth a detour --------------------------------------------------
P = [lathe([(0, 0), (0.24, 0), (0.27, 0.04), (0.27, 0.44), (0.25, 0.46), (0.23, 0.44), (0.23, 0.06), (0, 0.05)], CREAM, 26), pipe([(0.26, 0, 0.36), (0.44, 0, 0.36), (0.44, 0, 0.12), (0.26, 0, 0.1)], 0.03, CREAM, 8), ring((0, 0, 0.45), (0, 0, 1), 0.25, 0.012, IRON, 28, 6)]
done("find_mug", P)
P = [lathe([(0, 0.12), (0.33, 0.12), (0.43, 0.2), (0.45, 0.34), (0.34, 0.52), (0.16, 0.58), (0, 0.59)], COPPER, 28), ball((0, 0, 0.63), 0.06, BRASS, 12, 8), pipe([(0.38, 0, 0.3), (0.58, 0, 0.36), (0.66, 0, 0.55)], 0.06, COPPER, 10, radii=[0.08, 0.05, 0.035]), pipe([(-0.3, 0, 0.5), (-0.24, 0, 0.88), (0.24, 0, 0.88), (0.3, 0, 0.5)], 0.028, WOOD, 8), lathe([(0.3, 0), (0.36, 0.02), (0.36, 0.13), (0.3, 0.14)], IRON, 24)]
done("find_kettle", P)
P = [lathe([(0, -0.05), (0.38, -0.05), (0.42, 0), (0.38, 0.05), (0, 0.06)], BRASS, 34, ((0, 0, 0.42), (0, 0.8, 0.62))), ball((0, 0.05, 0.435), 0.34, PAPER, 24, 8, (1, 0.05, 1)), ring((0, 0.0, 0.88), (0, 1, 0.25), 0.09, 0.02, BRASS, 18, 6)]
P += [rod((0, 0.075, 0.44), (0.0, 0.03, 0.68), 0.014, IRON, 6), rod((0, 0.075, 0.44), (0.16, 0.06, 0.5), 0.016, IRON, 6), pipe([(0, 0, 0.98), (0.3, -0.1, 0.9), (0.5, 0.0, 0.3), (0.3, 0.1, 0.05), (-0.1, 0.2, 0.03)], 0.016, BRASS, 6)]
done("find_watch", P)
P = [box((0, 0, 0.09), (0.5, 0.68, 0.14), PAPER, 0.01, 1), box((0, 0, 0.17), (0.54, 0.72, 0.03), RED, 0.012, 1), box((0, 0, 0.012), (0.54, 0.72, 0.03), RED, 0.012, 1), box((-0.265, 0, 0.09), (0.03, 0.72, 0.18), RED, 0.012, 1), box((0.05, 0, 0.19), (0.18, 0.3, 0.012), BRASS, 0.004, 1), pipe([(0.1, 0.3, 0.18), (0.12, 0.45, 0.1), (0.08, 0.52, 0.01)], 0.012, ROPE, 5)]
done("find_book", P)
P = [lathe([(0, 0), (0.36, 0), (0.4, 0.04), (0.4, 0.14), (0.36, 0.17), (0.33, 0.13), (0, 0.13)], BRASS, 32), ball((0, 0, 0.14), 0.32, GLASS, 24, 6, (1, 1, 0.12)), box((0, 0, 0.185), (0.05, 0.5, 0.012), RED, 0.004, 1, Matrix.Rotation(0.5, 3, "Z")), lathe([(0, 0), (0.38, 0), (0.4, 0.03), (0.36, 0.06), (0, 0.07)], BRASS, 32, ((0, -0.42, 0.2), (0, -0.75, 0.55)))]
done("find_compass", P)
P = []
for i in range(8):
    P.append(lathe([(0.3, 0), (0.36, 0.035), (0.3, 0.07)], LEATHER, 6, ((-0.28 + i * 0.07, 0, 0.36), (0.72 + i * 0.07, 0, 0.36)), smooth=20))
for k in (-1, 1):
    P.append(lathe([(0, 0), (0.38, 0), (0.38, 0.09), (0, 0.1)], WOOD, 6, ((k * 0.28, 0, 0.36), (k * 1.28, 0, 0.36)), smooth=20))
    for i, a, p, d in around(6, 0.2, 0):
        P.append(rod((k * 0.37, p.x, 0.36 + p.y), (k * 0.41, p.x, 0.36 + p.y), 0.03, BRASS, 8))
done("find_concertina", P)
P = [pipe([(0, -0.25, 0.1), (0, 0.05, 0.09), (0, 0.35, 0.1)], 0.14, LEATHER, 14, radii=[0.13, 0.15, 0.13]), pipe([(0, -0.2, 0.12), (0, -0.22, 0.4), (0, -0.18, 0.72)], 0.15, LEATHER, 14, radii=[0.14, 0.14, 0.17]), box((0, 0.08, 0.015), (0.26, 0.72, 0.05), RUBBER, 0.02), box((0, -0.26, 0.03), (0.24, 0.2, 0.1), RUBBER, 0.02)]
P += [pipe([(-0.07, 0.02 + i * 0.075, 0.24 - i * 0.02), (0, 0.03 + i * 0.075, 0.262 - i * 0.02), (0.07, 0.02 + i * 0.075, 0.24 - i * 0.02)], 0.012, ROPE, 5) for i in range(4)]
done("find_boot", P)
P = [ball((0, 0, 0.32), 0.25, CANVAS, 18, 12, (1, 0.85, 1.15)), ball((0, 0.02, 0.72), 0.2, CANVAS, 18, 12), ball((0, 0.19, 0.68), 0.08, LEATHER, 12, 8)]
for k in (-1, 1):
    P += [ball((k * 0.14, 0, 0.88), 0.075, CANVAS, 12, 8, (1, 0.6, 1)), pipe([(k * 0.2, 0, 0.5), (k * 0.36, 0.08, 0.36), (k * 0.36, 0.16, 0.2)], 0.075, CANVAS, 10), pipe([(k * 0.12, 0.05, 0.14), (k * 0.17, 0.25, 0.1), (k * 0.2, 0.42, 0.13)], 0.095, CANVAS, 10), ball((k * 0.075, 0.19, 0.77), 0.022, IRON, 8, 6)]
P.append(pipe([(-0.19, 0.06, 0.55), (0, 0.22, 0.52), (0.19, 0.06, 0.55)], 0.03, RED, 8))
done("find_bear", P)

objs = list(things.values())
if MODE != "draft":
    # A shelf of the small ones, then the big ones on their own.
    small = [o for o in objs if o.name.startswith("find_") or o.name in ("hose", "horn", "flask", "rope", "lens", "ember", "lamp", "ember_big")]
    for o in objs:
        o.hide_render = o not in small
    for i, o in enumerate(small):
        o.location = ((i % 8 - 3.5) * 1.7, -(i // 8) * 2.3, 0)
    studio(small, os.path.join(OUT, "small.png"), views=((12, 32),), size=(1800, 800), spp=24, zoom=1.9)
    for o in small:
        o.location = (0, 0, 0)
    for n in ("ship", "winchframe", "pod", "bell", "gate", "heart", "bolt", "arm", "beacon", "crates", "lamp_old"):
        for o in objs:
            o.hide_render = o.name != n
        studio([things[n]], os.path.join(OUT, f"{n}.png"), views=((25, 12),), size=(760, 760), spp=20)
    for o in objs:
        o.hide_render = False
if MODE != "look":
    for i, o in enumerate(objs):
        o.location = (i * 60, 0, 0)
    small = {o.name: 4.5 for o in objs if o.name.startswith("find_")}
    small |= {"hose": 4, "horn": 4, "flask": 4, "rope": 4, "lens": 3, "ember": 4, "ember_big": 2, "lamp": 3.5, "pod": 2, "bell": 1.7, "crates": 1.6, "lamp_old": 2, "winchframe": 1.3, "bolt": 1.3, "beacon": 1.1, "heart": 0.8, "ship": 0.9}
    unwrap(objs, 0.0012, weights=small)
    bake(objs, OUT, "works", 512 if MODE == "draft" else 2048, 4 if MODE == "draft" else 12)
    for o in objs:
        o.location = (0, 0, 0)
    write(objs, os.path.join(OUT, "works.glb"), "works", keep_glow=("warm", "hot", "soul", "clear"))

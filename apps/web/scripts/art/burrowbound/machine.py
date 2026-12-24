"""The drilling machine and everything the crew bolts onto it.

  blender -b --factory-startup -P machine.py -- <raw folder> [draft|full]

Parts keep their own origins, so the game can turn the drill, lay the track
links, swing the legs and show each tool once its owner is aboard.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: F403

args = sys.argv[sys.argv.index("--") + 1 :]
OUT, MODE = args[0], (args[1] if len(args) > 1 else "full")
fresh()

OCHRE = paint("ochre", (0.62, 0.27, 0.035), 0.48, wear=0.42, streak=0.35, dirt=0.75, dents=0.15, mud=0.9)
CREAM = paint("cream", (0.62, 0.53, 0.38), 0.5, wear=0.4, streak=0.4, dirt=0.75, dents=0.1, mud=0.9)
IRON = paint("iron", (0.13, 0.125, 0.12), 0.55, 0.85, wear=0.35, under=(0.5, 0.47, 0.44), streak=0.35, dirt=0.7, mud=0.9)
STEEL = paint("steel", (0.42, 0.4, 0.38), 0.34, 1.0, wear=0.3, under=(0.75, 0.72, 0.68), dirt=0.6, mud=0.6)
BRASS = paint("brass", (0.62, 0.39, 0.13), 0.3, 1.0, wear=0.25, under=(0.85, 0.62, 0.3), dirt=0.85, dirt_color=(0.05, 0.045, 0.02))
COPPER = paint("copper", (0.55, 0.22, 0.1), 0.34, 1.0, wear=0.2, under=(0.8, 0.42, 0.25), dirt=0.8, dirt_color=(0.04, 0.09, 0.07))
RUBBER = paint("rubber", (0.022, 0.021, 0.02), 0.8, dirt=0.9, dirt_color=(0.12, 0.075, 0.04), bump=0.3)
CARBIDE = paint("carbide", (0.5, 0.48, 0.46), 0.25, 1.0, wear=0.5, under=(0.85, 0.83, 0.8), dirt=0.4)
LEATHER = paint("leather", (0.2, 0.075, 0.03), 0.55, wear=0.2, under=(0.35, 0.18, 0.09), under_metal=0, dirt=0.5, bump=0.4)
CANVAS = paint("canvas", (0.3, 0.27, 0.17), 0.85, dirt=0.6, kind="cloth", bump=0.8)
FROST = paint("frost", (0.5, 0.63, 0.68), 0.45, 0.4, wear=0.2, under=(0.9, 0.95, 1), under_metal=0, dirt=0.4)
DARK = paint("dark", (0.012, 0.012, 0.013), 0.6, 0.2, dirt=0.3)
GLASS = paint("glass", (0.2, 0.26, 0.27), 0.08, dirt=0.35, bump=0.02)
LAMP = paint("lamp", (1.0, 0.86, 0.6), 0.3, dirt=0, bump=0, glow=(1, 0.8, 0.5, 6))
TAIL = paint("tail", (1.0, 0.12, 0.03), 0.3, dirt=0, bump=0, glow=(1, 0.1, 0.02, 4))
AMBER = paint("amber", (1.0, 0.42, 0.06), 0.3, dirt=0, bump=0, glow=(1, 0.4, 0.05, 4))

parts = {}

# --- Hull: a riveted barrel, pinched at the nose and tail -------------------
P = []
hull = [(0, -2.2), (0.5, -2.2), (0.72, -2.12), (0.98, -1.95), (1.1, -1.7), (1.14, -1.45), (1.14, 0.62), (1.1, 0.82), (1.0, 0.98), (0.9, 1.05)]
P.append(lathe(hull, OCHRE, 40, ((0, 0, 0), (0, 1, 0)), "hull"))
# Cream belly band and collars that hold the plates together.
for y, r, w, mat in ((-1.45, 1.165, 0.09, IRON), (-0.75, 1.155, 0.055, OCHRE), (0.05, 1.155, 0.055, OCHRE), (0.62, 1.17, 0.1, IRON)):
    P.append(lathe([(r - 0.05, y - w), (r, y - w * 0.8), (r, y + w * 0.8), (r - 0.05, y + w)], mat, 40, ((0, 0, 0), (0, 1, 0)), "band"))
    P.append(ring_rivets(y, r, 30, 0.021, STEEL))
# A cream stripe, painted on a raised plate each side, with the machine's number.
for s in (-1, 1):
    a = -0.12 if s > 0 else math.pi - 0.28
    P.append(lathe([(1.146, -1.32), (1.155, -1.3), (1.155, -0.83), (1.146, -0.81)], CREAM, 10, ((0, 0, 0), (0, 1, 0)), "stripe", arc=0.4, start=a))
    P.append(lathe([(1.146, -0.66), (1.155, -0.64), (1.155, -0.04), (1.146, -0.02)], CREAM, 10, ((0, 0, 0), (0, 1, 0)), "stripe", arc=0.4, start=a))
# Neck: the great bearing the drill turns in.
P.append(lathe([(0.8, 0.98), (1.02, 1.0), (1.06, 1.05), (1.06, 1.2), (1.0, 1.26), (0.7, 1.28)], IRON, 40, ((0, 0, 0), (0, 1, 0)), "neck"))
for i in range(12):
    a = TAU * i / 12
    d = V((math.cos(a), 0, math.sin(a)))
    P.append(rod(d * 0.95 + V((0, 0.96, 0)), d * 0.95 + V((0, 1.03, 0)), 0.07, STEEL, 6, bevel=0.012))

# --- Cab: a brass-framed bubble with somewhere to sit -----------------------
cab = V((0, 0.12, 0.92))
P.append(lathe([(0.7, -0.12), (0.74, -0.1), (0.74, 0.06), (0.68, 0.1), (0.6, 0.1)], BRASS, 32, (cab, cab + V((0, 0.12, 1))), "sill"))
P.append(ball(cab + V((0, 0, 0.02)), 0.6, DARK, 20, 8, (1, 1, 0.15), "well"))
for a in range(0, 180, 45):
    r = math.radians(a)
    pts = [cab + V((math.cos(r) * math.cos(t) * 0.665, math.sin(r) * math.cos(t) * 0.72, 0.06 + math.sin(t) * 0.68)) for t in np.linspace(0, math.pi, 9)]
    P.append(pipe(pts, 0.026, BRASS, 8, steps=3))
P.append(ring(cab + V((0, 0.02, 0.36)), (0, 0, 1), 0.6, 0.022, BRASS, 36, 8))
P.append(ball(cab + V((0, 0, 0.75)), 0.09, BRASS, 14, 8, (1, 1, 0.7)))
P.append(box(cab + V((0, -0.33, 0.22)), (0.46, 0.12, 0.6), LEATHER, 0.05, 3))
P.append(box(cab + V((0, 0.36, 0.13)), (0.5, 0.12, 0.2), IRON, 0.03))
for x in (-0.14, 0.04, 0.16):
    P.append(rod(cab + V((x, 0.3, 0.2)), cab + V((x, 0.24, 0.35)), 0.013, STEEL, 6))
    P.append(ball(cab + V((x, 0.24, 0.36)), 0.03, LEATHER, 8, 6))
# The hatch rail and steps up the side.
P.append(pipe([(-0.86, -0.62, 0.72), (-0.98, -0.6, 0.98), (-0.98, 0.0, 1.02), (-0.86, 0.04, 0.75)], 0.022, STEEL, 8))
P.append(pipe([(0.86, -0.62, 0.72), (0.98, -0.6, 0.98), (0.98, 0.0, 1.02), (0.86, 0.04, 0.75)], 0.022, STEEL, 8))

# A side hatch, a filler cap, and the machine's number in raised brass.
P.append(move(ring((0, 0, 0), (1, 0, 0), 0.24, 0.026, IRON, 28, 8), (-1.13, -1.05, 0.05)))
P.append(lathe([(0, 0), (0.22, 0), (0.22, 0.02), (0.15, 0.04), (0, 0.045)], CREAM, 26, ((-1.12, -1.05, 0.05), (-2, -1.05, 0.05))))
P.append(rod((-1.17, -1.05, -0.06), (-1.17, -1.05, 0.16), 0.02, STEEL, 8))
for pts in ([(1.165, -0.5, 0.17), (1.165, -0.2, 0.17), (1.15, -0.38, -0.2)],):
    P.append(pipe([pts[0], V(pts[0]).lerp(V(pts[1]), 0.5), pts[1], V(pts[1]).lerp(V(pts[2]), 0.12), V(pts[1]).lerp(V(pts[2]), 0.6), pts[2]], 0.026, BRASS, 8, steps=3))
for s in (-1, 1):
    P.append(lathe([(0, 0), (0.085, 0), (0.095, 0.02), (0.085, 0.045), (0, 0.04)], BRASS, 20, ((s * 0.52, 0.93, 0.98), (s * 0.62, 1.4, 1.5))))
    for i in range(5):
        P.append(box((s * 1.02, -1.75 + i * 0.075, -0.05), (0.09, 0.03, 0.42), IRON, 0.008, 1, Matrix.Rotation(s * 0.35, 3, "Z")))

# --- Engine deck, stacks, pipes ---------------------------------------------
P.append(box((0, -1.25, 1.04), (0.9, 1.0, 0.34), IRON, 0.05, 3))
for i in range(7):
    P.append(box((0, -0.9 - i * 0.115, 1.24), (0.74, 0.035, 0.1), IRON, 0.01, 1, Matrix.Rotation(0.5, 3, "X")))
for s in (-1, 1):
    P.append(pipe([(s * 0.36, -1.5, 1.1), (s * 0.52, -1.62, 1.22), (s * 0.55, -1.72, 1.45), (s * 0.56, -1.95, 1.62)], 0.085, COPPER, 14, radii=[0.075, 0.085, 0.085, 0.11]))
    P.append(ring((s * 0.56, -1.95, 1.62), (0, -0.8, 0.5), 0.105, 0.022, STEEL, 20, 8))
    P.append(pipe([(s * 0.95, 0.5, 0.62), (s * 1.08, 0.2, 0.55), (s * 1.09, -0.9, 0.5), (s * 0.95, -1.6, 0.6)], 0.04, COPPER, 10))
    P.append(pipe([(s * 0.99, 0.5, 0.52), (s * 1.13, 0.2, 0.45), (s * 1.14, -0.9, 0.4), (s * 1.0, -1.6, 0.5)], 0.026, BRASS, 8))
    for y in (0.1, -0.75):
        P.append(box((s * 1.13, y, 0.49), (0.05, 0.1, 0.22), IRON, 0.012, 1))
# Fuel drum across the tail, tool rolls, tow ring, tail lamp.
P.append(rod((-0.62, -2.18, 0.5), (0.62, -2.18, 0.5), 0.25, CREAM, 20, bevel=0.05))
for x in (-0.38, 0.38):
    P.append(ring((x, -2.18, 0.5), (1, 0, 0), 0.255, 0.024, IRON, 24, 8))
P.append(rod((0.0, -2.18, 0.72), (0.0, -2.18, 0.8), 0.07, BRASS, 12))
P.append(rod((-0.4, -1.98, 0.86), (0.4, -1.98, 0.86), 0.12, CANVAS, 14, bevel=0.05))
for x in (-0.22, 0.22):
    P.append(ring((x, -1.98, 0.86), (1, 0, 0), 0.125, 0.014, LEATHER, 16, 6))
P.append(ring((0, -2.32, -0.25), (1, 0, 0), 0.17, 0.045, IRON, 24, 10))
P.append(box((0, -2.2, -0.25), (0.24, 0.16, 0.2), IRON, 0.03))
P.append(lathe([(0, 0), (0.13, 0), (0.15, 0.03), (0.15, 0.1), (0.12, 0.12)], BRASS, 20, ((-0.55, -2.02, 0.02), (-0.6, -2.3, 0.02)), "tailcup"))
P.append(ball((-0.572, -2.14, 0.02), 0.1, TAIL, 14, 8, (1, 0.5, 1)))

# --- Lamps: two eyes and a spot on the roof ----------------------------------
for s in (-1, 1):
    c = V((s * 0.8, 0.86, 0.62))
    P.append(lathe([(0, -0.26), (0.1, -0.25), (0.19, -0.12), (0.22, 0.02), (0.23, 0.05), (0.2, 0.06)], BRASS, 24, (c, c + V((0, 1, 0))), "lampcup"))
    P.append(ball(c + V((0, 0.03, 0)), 0.2, LAMP, 20, 10, (1, 0.34, 1)))
    for a in (0, 1):
        q = V((0.2, 0, 0)) if a else V((0, 0, 0.2))
        P.append(rod(c + V((0, 0.115, 0)) - q, c + V((0, 0.115, 0)) + q, 0.011, BRASS, 6))
    P.append(rod((s * 0.66, 0.72, 0.5), (s * 0.78, 0.74, 0.58), 0.05, IRON, 10))
# Bumper bars under the lamps.
P.append(pipe([(-1.02, 0.5, -0.1), (-1.0, 1.02, -0.05), (-0.8, 1.12, 0.3)], 0.045, IRON, 10))
P.append(pipe([(1.02, 0.5, -0.1), (1.0, 1.02, -0.05), (0.8, 1.12, 0.3)], 0.045, IRON, 10))

# --- Track frames: two below, one on the back to brace against the roof ------
FRAMES = [(V((0.93, -0.35, -0.72)), 0.72, 1.0), (V((-0.93, -0.35, -0.72)), -0.72, 1.0)]


def trackframe(c, tilt, k):
    q = []
    L, R = 1.28 * k, 0.3 * k
    for s in (-1, 1):
        q.append(box((s * 0.12, 0, 0), (0.045, L * 2 - 0.1, 0.3 * k), IRON, 0.02))
    for y in np.linspace(-L, L, 5):
        big = abs(abs(y) - L) < 0.01
        r = (R - 0.015) if big else R * 0.62
        q.append(lathe([(0, -0.17), (r * 0.5, -0.17), (r * 0.55, -0.13), (r, -0.12), (r, 0.12), (r * 0.55, 0.13), (r * 0.5, 0.17), (0, 0.17)], IRON if big else STEEL, 20, ((0, y, 0 if big else -R * 0.34), (1, y, 0 if big else -R * 0.34)), "wheel"))
        q.append(rod((-0.2, y, 0 if big else -R * 0.34), (0.2, y, 0 if big else -R * 0.34), 0.05, BRASS, 10))
    q.append(rod((0, -0.55, 0.05), (0, -0.55, 0.42), 0.075, STEEL, 12))
    q.append(rod((0, 0.5, 0.05), (0, 0.5, 0.42), 0.075, STEEL, 12))
    q.append(box((0, 0, 0.17), (0.3, 1.5, 0.05), OCHRE, 0.015))
    turn = Matrix.Rotation(-tilt, 3, "Y")
    return [move(x, c, turn) for x in q]


for c, t, k in FRAMES:
    P += trackframe(c, t, k)
parts["body"] = join(P, "body")

# One link of track, laid along the frames by the game. y is along, z is out.
P = [box((0, 0, 0), (0.36, 0.17, 0.05), IRON, 0.014, 1), box((0, 0.0, 0.05), (0.38, 0.05, 0.075), STEEL, 0.016, 1, None, "grouser", (1, 0.55))]
for s in (-1, 1):
    P.append(rod((s * 0.09, -0.1, -0.02), (s * 0.19, -0.1, -0.02), 0.026, STEEL, 6))
parts["link"] = join(P, "link")

# --- The drill: three stepped cones, cutting ribs that wind, and teeth -------
P = []
cone = [(0.95, 1.28), (1.22, 1.32), (1.26, 1.42), (1.2, 1.62), (1.06, 1.66), (1.02, 1.74), (0.9, 2.12), (0.74, 2.16), (0.7, 2.24), (0.5, 2.7), (0.36, 2.74), (0.32, 2.82), (0.1, 3.28), (0, 3.33)]
P.append(lathe(cone, STEEL, 36, ((0, 0, 0), (0, 1, 0)), "cone"))


def cone_r(y):
    return float(np.interp(y, [c[1] for c in cone], [c[0] for c in cone]))


for k in range(3):
    pts, rad = [], []
    for t in np.linspace(0, 1, 15):
        y = 1.4 + 1.72 * t
        a = TAU * (k / 3 + t * 0.85)
        r = float(np.interp(y, [1.4, 3.3], [1.24, 0.05]))
        pts.append((math.cos(a) * r, y, math.sin(a) * r))
        rad.append(0.12 * (1 - 0.65 * t))
    P.append(pipe(pts, 0.1, IRON, 8, radii=rad, steps=2))
    for t in np.linspace(0.02, 0.95, 11):
        y = 1.4 + 1.72 * t
        a = TAU * (k / 3 + t * 0.85)
        r = float(np.interp(y, [1.4, 3.3], [1.24, 0.05]))
        d = V((math.cos(a), 0.55, math.sin(a))).normalized()
        c = V((math.cos(a) * r, y, math.sin(a) * r))
        s = 1.05 - 0.5 * t
        tan = V((-math.sin(a), 0, math.cos(a)))
        P.append(rod(c + d * 0.04, c + d * 0.24 * s + tan * 0.07 * s, 0.062 * s, CARBIDE, 8, r2=0.018 * s, bevel=0.008))
for i in range(18):
    a = TAU * i / 18
    d = V((math.cos(a), 0, math.sin(a)))
    P.append(box(d * 1.27 + V((0, 1.5, 0)), (0.13, 0.17, 0.09), CARBIDE, 0.02, 1, (d + V((0, 0.4, 0))).to_track_quat("X", "Z").to_matrix()))
P.append(rod((0, 3.22, 0), (0, 3.46, 0), 0.085, CARBIDE, 8, r2=0.015, bevel=0.01))
parts["drill"] = join(P, "drill")

# --- Odo's winch: a drum behind the cab, and the hook in its launcher --------
P = [box((0, -0.62, 1.32), (0.5, 0.4, 0.08), IRON, 0.02)]
P.append(rod((-0.2, -0.62, 1.5), (0.2, -0.62, 1.5), 0.12, STEEL, 16))
for i in range(6):
    P.append(ring((-0.15 + i * 0.06, -0.62, 1.5), (1, 0, 0), 0.135, 0.028, CANVAS, 20, 6))
for s in (-1, 1):
    P.append(lathe([(0, 0), (0.2, 0), (0.21, 0.02), (0.21, 0.04), (0, 0.05)], OCHRE, 20, ((s * 0.21, -0.62, 1.5), (s * 0.3, -0.62, 1.5)), "flange"))
    P.append(box((s * 0.29, -0.62, 1.42), (0.05, 0.14, 0.24), IRON, 0.012))
P.append(rod((0, -0.5, 1.74), (0, 0.24, 1.86), 0.085, BRASS, 16, bevel=0.02))
P.append(ring((0, 0.24, 1.86), (0, 1, 0.16), 0.09, 0.025, IRON, 18, 8))
P.append(pipe([(0, -0.62, 1.64), (0, -0.6, 1.72), (0, -0.46, 1.75)], 0.03, CANVAS, 8))
P.append(box((0, -0.3, 1.7), (0.1, 0.12, 0.2), IRON, 0.02))
parts["winch"] = join(P, "winch")
P = [rod((0, -0.12, 0), (0, 0.24, 0), 0.05, STEEL, 10)]
for i in range(3):
    a = TAU * i / 3
    d = V((math.cos(a), 0, math.sin(a)))
    P.append(pipe([V((0, 0.2, 0)), d * 0.14 + V((0, 0.26, 0)), d * 0.25 + V((0, 0.12, 0)), d * 0.24 + V((0, -0.05, 0))], 0.03, STEEL, 8, radii=[0.035, 0.035, 0.03, 0.006]))
P.append(ring((0, -0.15, 0), (1, 0, 0), 0.05, 0.016, IRON, 14, 6))
parts["hook"] = join(P, "hook")

# --- Bryn's pump: tanks either side, a wheel, and a nozzle beside the drill --
P = []
for s in (-1, 1):
    a, b = V((s * 0.92, -0.62, 0.86)), V((s * 0.92, -1.62, 0.86))
    P.append(lathe([(0, -0.04), (0.12, -0.02), (0.18, 0.04), (0.19, 0.1), (0.19, 0.9), (0.18, 0.96), (0.12, 1.02), (0, 1.04)], COPPER, 20, (a, b), "tank"))
    for t in (0.2, 0.5, 0.8):
        P.append(ring(a.lerp(b, t), (0, 1, 0), 0.192, 0.018, BRASS, 22, 6))
P.append(pipe([(0.92, -0.58, 0.86), (0.95, -0.2, 0.98), (1.14, 0.35, 0.8), (1.18, 0.8, 0.35), (1.12, 1.15, 0.15)], 0.065, RUBBER, 12))
P.append(lathe([(0.075, 0), (0.09, 0.03), (0.09, 0.12), (0.06, 0.2), (0.12, 0.38), (0.1, 0.38), (0.05, 0.2)], BRASS, 18, ((1.11, 1.1, 0.16), (1.02, 1.6, 0.05)), "nozzle"))
P.append(ring((0.92, -1.72, 0.86), (0, 1, 0), 0.13, 0.018, OCHRE, 22, 8))
for i in range(4):
    a = TAU * i / 4
    P.append(rod((0.92, -1.72, 0.86), (0.92 + math.cos(a) * 0.13, -1.72, 0.86 + math.sin(a) * 0.13), 0.011, IRON, 6))
P.append(pipe([(-0.92, -0.58, 0.86), (-0.8, -0.45, 1.05), (-0.5, -0.5, 1.2)], 0.045, COPPER, 10))
parts["pump"] = join(P, "pump")

# --- Sela's sonar: a great brass ear on a post --------------------------------
P = [rod((0, -1.45, 1.2), (0, -1.45, 1.55), 0.06, IRON, 12)]
P.append(lathe([(0.03, 0), (0.05, 0.05), (0.08, 0.16), (0.14, 0.28), (0.25, 0.4), (0.37, 0.47), (0.39, 0.475), (0.37, 0.485), (0.24, 0.43), (0.12, 0.32), (0.05, 0.18), (0, 0.16)], BRASS, 28, ((0, -1.6, 1.58), (0, -0.7, 1.82)), "ear"))
P.append(rod((0, -1.35, 1.65), (0, -1.02, 1.74), 0.014, STEEL, 6))
P.append(ball((0, -1.0, 1.745), 0.05, COPPER, 12, 8))
P.append(box((0, -1.55, 1.52), (0.16, 0.2, 0.12), IRON, 0.03))
for s in (-1, 1):
    P.append(pipe([(s * 0.06, -1.6, 1.5), (s * 0.2, -1.7, 1.4), (s * 0.28, -1.55, 1.24)], 0.018, COPPER, 6))
parts["sonar"] = join(P, "sonar")

# --- Iven's cold gun ----------------------------------------------------------
P = [box((-1.08, 0.15, 0.62), (0.16, 0.5, 0.2), IRON, 0.03)]
P.append(lathe([(0, -0.05), (0.1, -0.04), (0.14, 0.02), (0.14, 0.3), (0.1, 0.36), (0.07, 0.4), (0.07, 0.82), (0.1, 0.86), (0.1, 0.96), (0.075, 0.97), (0.055, 0.9), (0, 0.88)], FROST, 20, ((-1.12, -0.1, 0.72), (-1.1, 0.9, 0.7)), "gun"))
for i in range(6):
    P.append(ring((-1.118 + i * 0.002, 0.34 + i * 0.075, 0.713 - i * 0.0015), (0, 1, 0), 0.088, 0.02, COPPER, 18, 6))
P.append(lathe([(0, 0), (0.13, 0.02), (0.16, 0.08), (0.16, 0.44), (0.13, 0.5), (0.05, 0.53), (0.05, 0.58), (0, 0.58)], FROST, 20, ((-1.1, -0.42, 0.72), (-1.1, -1.42, 0.72)), "flask"))
P.append(pipe([(-1.1, -0.38, 0.72), (-1.16, -0.2, 0.84), (-1.12, 0.0, 0.8)], 0.03, RUBBER, 8))
P.append(box((-1.0, -0.66, 0.66), (0.14, 0.08, 0.3), IRON, 0.02))
parts["ice"] = join(P, "ice")

# --- Tamsin's legs. z runs down the leg from the joint -------------------------
P = [ball((0, 0, 0), 0.17, BRASS, 18, 10), box((0, 0, -0.42), (0.15, 0.2, 0.72), OCHRE, 0.04, 2, None, "thigh", (0.85, 0.85))]
P.append(rod((0.0, 0.12, -0.12), (0.0, 0.13, -0.62), 0.045, STEEL, 10))
P.append(rod((0.0, 0.13, -0.5), (0.0, 0.13, -0.78), 0.03, CARBIDE, 10))
P.append(rod((-0.1, 0, -0.84), (0.1, 0, -0.84), 0.13, IRON, 18))
P.append(rod((-0.13, 0, -0.84), (0.13, 0, -0.84), 0.06, BRASS, 12))
parts["thigh"] = join(P, "thigh")
P = [box((0, 0, -0.4), (0.12, 0.15, 0.72), IRON, 0.03, 2)]
P.append(rod((0, -0.07, -0.08), (0, -0.09, -0.5), 0.04, STEEL, 10))
P.append(lathe([(0, 0), (0.07, 0.02), (0.1, 0.1), (0.075, 0.3), (0.02, 0.48), (0, 0.5)], CARBIDE, 12, ((0, 0, -0.72), (0, 0.05, -1.7)), "claw"))
P.append(rod((-0.08, 0, -0.02), (0.08, 0, -0.02), 0.09, OCHRE, 14))
P.append(ring((0, 0, -0.74), (0, 0, 1), 0.1, 0.03, BRASS, 18, 8))
parts["shin"] = join(P, "shin")

# --- Glass, on its own so it can be see-through -------------------------------
g = ball(cab + V((0, 0, 0.05)), 0.66, GLASS, 28, 12, (1, 1.08, 1.02), "glass", cut=0.0)
parts["glass"] = join([g], "glass")

objs = list(parts.values())
size = 512 if MODE == "draft" else 2048
if MODE != "look":
    unwrap(objs, 0.002, weights={"body": 1.0, "drill": 1.15, "link": 1.2})
    bake(objs, OUT, "machine", size, 4 if MODE == "draft" else 14, spread=set(parts) - {"body"})
    # Pictures first: they need the full materials.
if MODE != "draft":
    # Lay a few track links and legs as the game does, for the picture.
    show = []
    for c, t, k in FRAMES:
        turn = Matrix.Rotation(-t, 3, "Y")
        Lk, R = 1.28 * k, 0.34 * k
        n = 34
        per = 4 * Lk + TAU * R
        for i in range(n):
            s = per * i / n
            if s < 2 * Lk:
                p, a = V((0, -Lk + s, -R)), math.pi
            elif s < 2 * Lk + math.pi * R:
                b = (s - 2 * Lk) / R
                p, a = V((0, Lk + math.sin(b) * R, -math.cos(b) * R)), math.pi + b
            elif s < 4 * Lk + math.pi * R:
                p, a = V((0, Lk - (s - 2 * Lk - math.pi * R), R)), 0
            else:
                b = (s - 4 * Lk - math.pi * R) / R
                p, a = V((0, -Lk - math.sin(b) * R, math.cos(b) * R)), b
            l = dup(parts["link"])
            l.data.transform(Matrix.Translation(c) @ turn.to_4x4() @ Matrix.Translation(p) @ Matrix.Rotation(a, 4, "X"))
            show.append(l)
    hide = [parts[k] for k in ("link", "hook", "thigh", "shin", "glass")]
    for h in hide:
        h.hide_render = True
    studio([parts["body"], parts["drill"]], os.path.join(OUT, "machine.png"), views=((28, 16), (150, 24), (90, 4), (0, 60)), spp=16)
    for l in show:
        bpy.data.objects.remove(l)
    for h in hide:
        h.hide_render = False
if MODE != "look":
    write(objs, os.path.join(OUT, "machine.glb"), "machine", keep_glow=("lamp", "tail", "amber", "glass"))

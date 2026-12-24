"""The toys that fight: five of ours, five of theirs.

  blender -b -P fleet.py -- <out folder> [quick] [name ...]
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

V = Vector


def arc(fn, a, b, n):
    return [fn(a + (b - a) * i / (n - 1)) for i in range(n)]


def ring_windows(node, at, r, facing, frame, pane):
    """A porthole: brass ring and dark glass."""
    q = V(facing).to_track_quat("Z", "Y").to_matrix().to_4x4()
    m = Matrix.Translation(at) @ q
    for o in (
        lathe(node, frame, [(r * 0.72, -0.01), (r * 1.15, -0.01), (r * 1.15, 0.022), (r * 0.95, 0.04), (r * 0.74, 0.02)], 12, cap=(False, False)),
        lathe(node, pane, [(r * 0.8, 0.006), (r * 0.4, 0.014), (0, 0.016)], 12, cap=(False, True)),
    ):
        o.data.transform(m)


def pane_strip(node, mat, frame, at, size, n, turn=0):
    """A row of wheelhouse windows, set a touch into their frames."""
    w = size[0] / n
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, "Z")
    for i in range(n):
        o = box(node, mat, ((i + 0.5) * w - size[0] / 2, 0, 0), (w * 0.78, 0.03, size[1]), 0.012, 1)
        o.data.transform(m)
        o = tube(node, frame, [((i + 0.5 + sx * 0.43) * w - size[0] / 2, -0.018, sz * size[1] * 0.55) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.012, 4, closed=True)
        o.data.transform(m)


def rail(node, mat, pts, h=0.16, r=0.012, every=3):
    pts = [V(p) for p in pts]
    tube(node, mat, [p + V((0, 0, h)) for p in pts], r, 5)
    for p in pts[::every]:
        tube(node, mat, [p, p + V((0, 0, h))], r * 0.9, 4)


def deck_edge(half, sheer, long, a, b, n, inset=0.04, lift=0.0, side=1):
    out = []
    for i in range(n):
        t = a + (b - a) * i / (n - 1)
        out.append(V((side * max(half(t) - inset, 0.01), long / 2 - t * long, sheer(t) + lift)))
    return out


def side_rivets(node, mat, half, sheer, long, drop, n, a=0.06, b=0.9, r=0.02):
    pts, ns = [], []
    for s in (-1, 1):
        for i in range(n):
            t = a + (b - a) * i / (n - 1)
            pts.append((s * (half(t) + 0.002), long / 2 - t * long, sheer(t) - drop))
            ns.append((s, 0, 0))
    rivets(node, mat, pts, r, ns)


def flag(node, mat, at, w=0.4, h=0.24):
    rings = []
    for i in range(9):
        t = i / 8
        y = at[1] + 0.02 + t * w
        x = at[0] + 0.05 * math.sin(t * 6) * t
        rings.append([(x, y, at[2]), (x + 0.012, y, at[2] - h * 0.5), (x, y, at[2] - h), (x - 0.012, y, at[2] - h * 0.5)])
    loft(node, mat, rings, angle=0)


# --- Ours ---------------------------------------------------------------------


def tug():
    L = 2.9
    red = tin("hull_red", "#9c2f22", [(2, -0.03, 0.03, "#efe6cc"), (2, 0.03, 0.9, "#24395c")], 1.1, dents=0.7)
    cream = tin("cream", "#e9dcb8", [(2, 0.50, 0.545, "#24395c")], 0.9)
    deck = tin("deck", "#8f6b3f", lines=(0, 0.13, 0.22, "#4b351d"), wear=0.8, gloss=0.42)
    stack = tin("stack", "#c23a26", [(2, 1.42, 1.62, "#1d1c1b"), (2, 1.24, 1.32, "#efe6cc")], 1.0)
    brass = metal("brass", "#c9983f")
    steel = metal("steel", "#a9a69c", 0.32)
    rope = plain("rope", "#b08b58", 0.85, 0.4, 26, 0.5, "#4a3520", 0.8)
    rubber = plain("rubber", "#26231f", 0.72, 0.15, 14, 0.3, "#080706", 0.5)
    pane = glass()
    half = curve((0, 0.52), (0.12, 0.66), (0.4, 0.75), (0.65, 0.73), (0.86, 0.5), (0.96, 0.24), (1, 0.05))
    keel = curve((0, -0.32), (0.2, -0.48), (0.6, -0.5), (0.9, -0.4), (1, -0.18))
    sheer = curve((0, 0.52), (0.35, 0.44), (0.7, 0.56), (1, 0.84))
    hull("body", red, deck, L, half, keel, sheer, 2.6, 0.06, 0.15, inside=cream, rake=0.1)
    side_rivets("body", steel, half, sheer, L, 0.09, 17)
    # Rubbing strake, and a fat rope fender round the bow.
    for s in (-1, 1):
        tube("body", rubber, deck_edge(half, sheer, L, 0.02, 0.93, 18, -0.025, -0.05, s), 0.045, 7)
    bow = [p + V((0, 0, -0.12)) for p in deck_edge(half, sheer, L, 0.8, 1.0, 9, -0.05, 0, 1)]
    bow = bow + [V((-p.x, p.y, p.z)) for p in bow[::-1]]
    tube("body", rope, [p + V((0, -0.03, 0)) for p in bow], [0.05 + 0.055 * math.sin(math.pi * i / (len(bow) - 1)) for i in range(len(bow))], 9)
    # Old tyres on the sides.
    for s in (-1, 1):
        for t in (0.3, 0.52, 0.7):
            x, y, z = s * (half(t) + 0.055), L / 2 - t * L, sheer(t) - 0.3
            tube("body", rubber, [(x, y + 0.13 * math.cos(a), z + 0.13 * math.sin(a)) for a in np.linspace(0, TAU, 13)[:-1]], 0.046, 6, closed=True)
            tube("body", rope, [(x * 0.97, y, z + 0.13), (x * 0.95, y, sheer(t) + 0.01)], 0.014, 4)
    # Wheelhouse: rounded front, windows, overhanging roof.
    def house(z, k, dy=0.0):
        pts = []
        for i in range(20):
            a = TAU * i / 20
            x = math.copysign(abs(math.cos(a)) ** 0.5, math.cos(a)) * 0.37 * k
            y = math.copysign(abs(math.sin(a)) ** 0.6, math.sin(a)) * 0.36 * k
            pts.append((x, y - 0.32 + dy, z))
        return pts

    loft("body", cream, [house(0.36, 1.12), house(0.62, 1.1), house(0.64, 0.97), house(1.12, 0.94)], angle=30)
    loft("body", stack, [house(1.11, 0.96), house(1.12, 1.18), house(1.16, 1.18), house(1.22, 0.8), house(1.235, 0.2)], angle=40)
    for a in (-1, 0, 1):
        pane_strip("body", pane, brass, (a * 0.21, -0.685 + abs(a) * 0.03, 0.93), (0.19, 0.2), 1, a * 14)
    for s in (-1, 1):
        ring_windows("body", (s * 0.355, -0.3, 0.92), 0.085, (s, 0, 0), brass, pane)
        ring_windows("body", (s * 0.62, 0.35, 0.33), 0.055, (s, 0.02, 0.1), brass, pane)
    # Funnel, with a brass whistle.
    lathe("body", stack, [(0.2, 0.42), (0.21, 0.5), (0.185, 0.52), (0.18, 1.6), (0.205, 1.62), (0.205, 1.68), (0.15, 1.68), (0.14, 1.4)], 18, at=(0, 0.32, 0), squash=(1, 1.15), cap=(False, True), tilt=(-6, 0))
    tube("body", brass, [(0, 0.02, 0.7), (0, 0.03, 1.3), (0, 0.03, 1.42)], [0.022, 0.022, 0.03], 7)
    lathe("body", brass, [(0.05, 1.42), (0.05, 1.5), (0.02, 1.54), (0, 1.54)], 8, at=(0, 0.03, 0))
    # Mast with a lamp, towing bitts, coil of rope, lifebelt.
    tube("body", steel, [(0, -0.72, 1.1), (0, -0.74, 1.86)], [0.02, 0.012], 6)
    ball("body", brass, (0, -0.76, 1.62), 0.05, 8)
    for s in (-1, 1):
        lathe("body", steel, [(0.045, 0.36), (0.045, 0.6), (0.065, 0.61), (0.065, 0.65), (0, 0.66)], 9, at=(s * 0.13, 0.92, 0))
    box("body", steel, (0, 0.92, 0.52), (0.4, 0.05, 0.05), 0.015, 1)
    for i in range(3):
        tube("body", rope, [((0.17 - 0.02 * i) * math.cos(a), -0.98 + (0.17 - 0.02 * i) * math.sin(a), 0.56 + i * 0.055) for a in np.linspace(0, TAU, 15)[:-1]], 0.032, 6, closed=True)
    belt = plain("belt", "#d8d2c2", 0.5, 0.05)
    tube("body", belt, [(-0.17 + 0.11 * math.cos(a), 0.035, 0.86 + 0.11 * math.sin(a)) for a in np.linspace(0, TAU, 13)[:-1]], 0.035, 7, closed=True)
    key("key", brass, (0, 1.3, 0.42), 0.42, "y")
    lathe("prop", brass, [(0.05, -0.05), (0.06, 0.03), (0.02, 0.08)], 8, at=(0, 1.42, -0.24), axis="y")
    for i in range(3):
        a = i * TAU / 3
        box("prop", brass, (0.11 * math.cos(a), 1.43, -0.24 + 0.11 * math.sin(a)), (0.16, 0.02, 0.1), 0.01, 1, turn=(25, -math.degrees(a), 0))
    origins["prop"] = (0, 1.42, -0.24)


def destroyer():
    L = 4.4
    grey = tin("hull_grey", "#a9b2b0", [(2, -0.6, -0.03, "#8d2a20"), (2, -0.03, 0.02, "#1f2424")], 1.0, dents=0.8)
    top = tin("top_grey", "#c3c8c0", wear=0.9)
    deck = tin("deck", "#5f6b66", lines=(1, 0.22, 0.15, "#39423f"), wear=0.9, gloss=0.45)
    yellow = tin("funnel", "#d8a02c", [(2, 1.05, 1.4, "#22221f")], 1.0)
    dark = tin("dark", "#3a4344", wear=1.2)
    brass = metal("brass", "#c9983f")
    steel = metal("steel", "#a9a69c", 0.3)
    red = tin("red", "#b52f22", wear=1)
    pane = glass()
    half = curve((0, 0.4), (0.15, 0.55), (0.45, 0.625), (0.7, 0.52), (0.88, 0.27), (1, 0.03))
    keel = curve((0, -0.22), (0.15, -0.4), (0.6, -0.45), (0.92, -0.4), (1, -0.3))
    sheer = curve((0, 0.4), (0.4, 0.4), (0.62, 0.45), (0.8, 0.6), (1, 0.8))
    hull("body", grey, deck, L, half, keel, sheer, 2.2, 0.035, 0.06, n=26, rake=0.24)
    side_rivets("body", steel, half, sheer, L, 0.07, 26, 0.03, 0.95, 0.016)
    side_rivets("body", steel, half, sheer, L, 0.3, 20, 0.08, 0.88, 0.014)
    for s in (-1, 1):
        rail("body", steel, deck_edge(half, sheer, L, 0.02, 0.42, 13, 0.03, 0, s), 0.14, 0.009)
        for t in (0.42, 0.5, 0.58, 0.66):
            ring_windows("body", (s * (half(t) - 0.005), L / 2 - t * L, sheer(t) - 0.19), 0.042, (s, 0, 0), brass, pane)
        # Anchor on its plate.
        x, y, z = s * 0.2, -1.78, 0.46
        tube("body", dark, [(x, y, z + 0.1), (x + s * 0.02, y, z - 0.08)], 0.016, 5)
        tube("body", dark, [(x + s * 0.02, y - 0.08, z - 0.03), (x + s * 0.03, y, z - 0.1), (x + s * 0.02, y + 0.08, z - 0.03)], 0.016, 5)
    # Bridge, stepped and glazed.
    box("body", top, (0, -0.42, 0.6), (0.72, 0.92, 0.36), 0.05)
    box("body", top, (0, -0.52, 0.93), (0.56, 0.52, 0.32), 0.06, taper=0.94)
    box("body", dark, (0, -0.53, 1.11), (0.66, 0.6, 0.05), 0.02, 1)
    pane_strip("body", pane, steel, (0, -0.785, 0.99), (0.46, 0.13), 3)
    for s in (-1, 1):
        pane_strip("body", pane, steel, (s * 0.282, -0.52, 0.99), (0.36, 0.13), 2, 90 * s)
        box("body", top, (s * 0.42, -0.62, 0.8), (0.24, 0.3, 0.04), 0.015, 1)
        rail("body", steel, [(s * 0.53, -0.76, 0.82), (s * 0.53, -0.62, 0.82), (s * 0.53, -0.48, 0.82)], 0.13, 0.009, 1)
    # Mast, yards, signal lamp, range finder.
    tube("body", steel, [(0, -0.34, 1.1), (0, -0.3, 2.0)], [0.026, 0.012], 7)
    for z, w in ((1.55, 0.34), (1.75, 0.22)):
        tube("body", steel, [(-w, -0.32, z), (w, -0.32, z)], 0.012, 5)
    lathe("body", dark, [(0.09, 1.13), (0.09, 1.2), (0.06, 1.24), (0, 1.25)], 10, at=(0, -0.55, 0))
    tube("body", dark, [(-0.19, -0.6, 1.2), (0.19, -0.6, 1.2)], 0.035, 7)
    for w, dy in (((-0.34, -0.32, 1.55), 1.9), ((0.34, -0.32, 1.55), 1.9)):
        tube("body", steel, [w, (0, dy * 0.8, 0.45)], 0.005, 3)
    flag("body", red, (0, -0.3, 1.98), 0.34, 0.2)
    # Two raked funnels.
    for y in (0.28, 0.86):
        lathe("body", yellow, [(0.18, 0.36), (0.18, 0.44), (0.155, 0.46), (0.15, 1.22), (0.17, 1.24), (0.17, 1.3), (0.125, 1.3), (0.12, 1.1)], 16, at=(0, y, 0), squash=(0.85, 1.25), cap=(False, True), tilt=(-9, 0))
    box("body", top, (0, 0.58, 0.46), (0.42, 1.0, 0.14), 0.04)
    # Torpedo tubes and depth charges aft.
    for s in (-1, 0, 1):
        tube("body", dark, [(s * 0.1, 1.2, 0.52), (s * 0.1, 1.62, 0.52)], 0.045, 8)
    for s in (-1, 1):
        for k in range(3):
            lathe("body", dark, [(0.055, -0.07), (0.06, 0), (0.055, 0.07)], 9, at=(s * 0.2, 1.8 + k * 0.12, 0.44), axis="x")
    lathe("body", dark, [(0.3, 0.5), (0.3, 0.56), (0.24, 0.57)], 20, at=(0, -1.05, 0))
    # Gun turret, its own node.
    c = (0, -1.05)

    def gunhouse(z, k):
        pts = []
        for x, y in ((-0.24, 0.24), (-0.29, 0.05), (-0.24, -0.22), (-0.12, -0.32), (0.12, -0.32), (0.24, -0.22), (0.29, 0.05), (0.24, 0.24)):
            pts.append((c[0] + x * k, c[1] + y * k, z))
        return pts

    loft("turret", grey if False else top, [gunhouse(0.57, 1), gunhouse(0.75, 0.98), gunhouse(0.84, 0.8)], angle=24)
    rivets("turret", steel, [(c[0] + 0.245 * s, c[1] + y, 0.64) for s in (-1, 1) for y in (-0.15, 0, 0.15)], 0.016, [(s, 0, 0) for s in (-1, 1) for _ in range(3)])
    box("turret", red, (0, c[1] + 0.06, 0.845), (0.16, 0.16, 0.03), 0.01, 1)
    origins["turret"] = (0, -1.05, 0.57)
    for s in (-1, 1):
        tube("barrel", steel, [(s * 0.09, -1.28, 0.69), (s * 0.09, -1.56, 0.69), (s * 0.09, -1.9, 0.69), (s * 0.09, -1.9, 0.69), (s * 0.09, -1.96, 0.69)], [0.05, 0.036, 0.032, 0.046, 0.046], 9)
    origins["barrel"] = (0, -1.25, 0.69)
    key("key", brass, (0.0, 2.08, 0.18), 0.42, "y")
    lathe("prop", brass, [(0.04, -0.05), (0.05, 0.03), (0.02, 0.08)], 8, at=(0, 2.2, -0.2), axis="y")
    for i in range(3):
        a = i * TAU / 3
        box("prop", brass, (0.1 * math.cos(a), 2.21, -0.2 + 0.1 * math.sin(a)), (0.15, 0.02, 0.09), 0.01, 1, turn=(25, -math.degrees(a), 0))
    origins["prop"] = (0, 2.2, -0.2)


def popper():
    L = 2.7
    green = tin("hull_green", "#2f6b4a", [(2, -0.5, -0.02, "#a8391f"), (2, 0.26, 0.31, "#ecd9a0")], 1.1, dents=0.7)
    cream = tin("cream", "#ead9ac", wear=0.9)
    deck = wood("bench", "#a9763f", "#6a4420", 1.0, 1)
    copper = metal("copper", "#b9683c", 0.25, "#2f4a3c", 0.5)
    brass = metal("brass", "#c9983f")
    steel = metal("steel", "#a9a69c", 0.3)
    wax = plain("wax", "#efe4c8", 0.45, 0.06, 8, 0.12, "#b79a62", 0.3)
    red = tin("red", "#b8331f", wear=1)
    half = curve((0, 0.42), (0.15, 0.56), (0.45, 0.62), (0.7, 0.52), (0.88, 0.27), (1, 0.03))
    keel = curve((0, -0.25), (0.2, -0.36), (0.6, -0.38), (0.9, -0.3), (1, -0.12))
    sheer = curve((0, 0.46), (0.4, 0.42), (0.75, 0.5), (1, 0.72))
    hull("body", green, deck, L, half, keel, sheer, 2.2, 0.045, 0.3, inside=cream, rake=0.16)
    side_rivets("body", steel, half, sheer, L, 0.08, 16, 0.05, 0.92, 0.016)
    for s in (-1, 1):
        tube("body", brass, deck_edge(half, sheer, L, 0.0, 0.99, 18, 0.02, 0.01, s), 0.024, 6)
    # Foredeck.
    rows = []
    for i in range(7):
        t = 0.72 + 0.27 * i / 6
        w = max(half(t) - 0.04, 0.008)
        y = L / 2 - t * L
        rows.append([(-w, y, sheer(t)), (0, y, sheer(t) + 0.05), (w, y, sheer(t))])
    loft("body", cream, rows, cap=(False, False), closed=False)
    # Boiler on two saddles over a candle in a dish, pipes out of the stern.
    lathe("body", copper, [(0, -0.42), (0.1, -0.41), (0.21, -0.36), (0.235, -0.28), (0.235, 0.28), (0.21, 0.36), (0.1, 0.41), (0, 0.42)], 18, at=(0, 0.28, 0.62), axis="y")
    for y in (0.0, 0.28, 0.56):
        tube("body", brass, [(0.242 * math.cos(a), y, 0.62 + 0.242 * math.sin(a)) for a in np.linspace(0, TAU, 19)[:-1]], 0.017, 5, closed=True)
    for y in (0.0, 0.56):
        box("body", steel, (0, y, 0.32), (0.34, 0.05, 0.3), 0.012, 1)
    lathe("body", brass, [(0.14, 0.14), (0.16, 0.2), (0.15, 0.2), (0.12, 0.16), (0, 0.16)], 12, at=(0, 0.28, 0), cap=(False, True))
    lathe("body", wax, [(0.075, 0.15), (0.08, 0.27), (0.06, 0.29), (0, 0.28)], 10, at=(0, 0.28, 0))
    for s in (-1, 1):
        tube("body", copper, [(s * 0.1, 0.62, 0.55), (s * 0.12, 0.85, 0.5), (s * 0.13, 1.1, 0.2), (s * 0.13, 1.36, 0.02), (s * 0.13, 1.5, -0.02)], 0.032, 7, soft=3)
    lathe("body", brass, [(0.06, 0.82), (0.06, 0.95), (0.09, 0.98), (0.09, 1.02), (0.03, 1.1), (0.03, 1.16), (0, 1.17)], 10, at=(0, 0.2, 0))
    # A tin funnel with a rain cap.
    lathe("body", red, [(0.085, 0.8), (0.085, 1.34), (0.11, 1.35), (0.11, 1.4), (0.07, 1.4)], 12, at=(0, 0.46, 0), cap=(False, True))
    lathe("body", red, [(0.15, 1.45), (0.0, 1.54)], 12, at=(0, 0.46, 0))
    for y in (-0.42, 0.95):
        box("body", deck, (0, y, 0.36), (1.0, 0.18, 0.04), 0.015, 1)
    # Awning on four posts.
    for s in (-1, 1):
        for y in (-0.62, -0.06):
            tube("body", steel, [(s * 0.45, y, 0.42), (s * 0.4, y, 1.18)], 0.014, 5)
    rows = []
    for i in range(7):
        a = -1 + 2 * i / 6
        rows.append([(a * 0.5, -0.76, 1.28 - 0.12 * a * a), (a * 0.5, 0.06, 1.28 - 0.12 * a * a), (a * 0.5, 0.06, 1.26 - 0.12 * a * a), (a * 0.5, -0.76, 1.26 - 0.12 * a * a)])
    stripe = tin("awning", "#e8d9b0", [(0, -0.36, -0.22, "#b8331f"), (0, -0.07, 0.07, "#b8331f"), (0, 0.22, 0.36, "#b8331f")], 0.7)
    loft("body", stripe, rows, angle=30)
    # The pop gun, on a swivel.
    lathe("turret", brass, [(0.05, 0.5), (0.05, 0.68), (0.08, 0.7), (0.08, 0.76)], 9, at=(0, -0.95, 0))
    origins["turret"] = (0, -0.95, 0.72)
    tube("barrel", copper, [(0, -0.8, 0.76), (0, -1.0, 0.76), (0, -1.35, 0.77), (0, -1.35, 0.77), (0, -1.42, 0.77)], [0.05, 0.05, 0.036, 0.055, 0.06], 10)
    origins["barrel"] = (0, -0.95, 0.76)
    flag("body", red, (0, 1.3, 0.98), 0.3, 0.2)
    tube("body", steel, [(0, 1.3, 0.4), (0, 1.3, 1.0)], 0.012, 5)


def fireboat():
    L = 3.6
    red = tin("hull_red", "#c0281c", [(2, -0.6, -0.02, "#20201e"), (2, -0.02, 0.03, "#f0e8d2")], 1.0, dents=0.7)
    white = tin("white", "#e6e2d2", [(2, 0.62, 0.68, "#c0281c")], 0.9)
    deck = tin("deck", "#77756a", lines=(1, 0.18, 0.12, "#4b4a42"), wear=0.9, gloss=0.45)
    brass = metal("brass", "#d0a044", 0.22)
    steel = metal("steel", "#b0ada4", 0.28)
    hose = plain("hose", "#c7b083", 0.85, 0.3, 24, 0.35, "#5a4526", 0.7)
    rubber = plain("rubber", "#26231f", 0.72)
    pane = glass()
    half = curve((0, 0.52), (0.12, 0.66), (0.45, 0.725), (0.7, 0.64), (0.88, 0.35), (1, 0.04))
    keel = curve((0, -0.3), (0.2, -0.48), (0.6, -0.5), (0.9, -0.42), (1, -0.24))
    sheer = curve((0, 0.46), (0.4, 0.44), (0.72, 0.56), (1, 0.82))
    hull("body", red, deck, L, half, keel, sheer, 2.4, 0.045, 0.1, n=24, inside=white, rake=0.18)
    side_rivets("body", steel, half, sheer, L, 0.08, 20, 0.04, 0.93, 0.017)
    for s in (-1, 1):
        tube("body", rubber, deck_edge(half, sheer, L, 0.02, 0.96, 18, -0.02, -0.16, s), 0.036, 6)
        rail("body", steel, deck_edge(half, sheer, L, 0.04, 0.4, 10, 0.03, 0, s), 0.15, 0.01)
    box("body", white, (0, 0.05, 0.62), (0.84, 1.1, 0.5), 0.08, 3)
    box("body", white, (0, -0.12, 1.0), (0.66, 0.62, 0.36), 0.09, 3, taper=0.92)
    box("body", red, (0, -0.12, 1.2), (0.76, 0.74, 0.05), 0.022)
    pane_strip("body", pane, steel, (0, -0.435, 1.04), (0.54, 0.17), 3)
    for s in (-1, 1):
        pane_strip("body", pane, steel, (s * 0.325, -0.12, 1.04), (0.44, 0.17), 2, 90 * s)
        for y in (-0.25, 0.1, 0.42):
            ring_windows("body", (s * 0.42, y, 0.62), 0.062, (s, 0, 0), brass, pane)
        # Hose reels.
        lathe("body", red, [(0.17, -0.1), (0.17, -0.07), (0.06, -0.06), (0.06, 0.06), (0.17, 0.07), (0.17, 0.1)], 14, at=(s * 0.3, 0.98, 0.66), axis="x")
        lathe("body", hose, [(0.08, -0.062), (0.14, -0.055), (0.15, 0), (0.14, 0.055), (0.08, 0.062)], 14, at=(s * 0.3, 0.98, 0.66), axis="x")
    lathe("body", brass, [(0.1, 1.22), (0.12, 1.25), (0.12, 1.29), (0.05, 1.36), (0.05, 1.4)], 12, at=(0, 0.05, 0))
    ball("body", tin("lamp", "#d23a1e", wear=0.2), (0, 0.05, 1.42), 0.07, 10)
    lathe("body", red, [(0.13, 0.84), (0.12, 1.5), (0.14, 1.51), (0.14, 1.56), (0.1, 1.56)], 14, at=(0, 0.44, 0), cap=(False, True), tilt=(-6, 0))
    lathe("body", steel, [(0.24, 0.5), (0.24, 0.55), (0.1, 0.58), (0.1, 0.84)], 16, at=(0, -0.9, 0))
    # The water gun: brass, polished by somebody.
    lathe("turret", brass, [(0.13, 0.82), (0.13, 0.9), (0.09, 0.93), (0.07, 0.98)], 12, at=(0, -0.9, 0))
    for s in (-1, 1):
        tube("turret", brass, [(s * 0.1, -0.9, 0.88), (s * 0.13, -0.9, 1.0), (s * 0.08, -0.9, 1.08)], 0.026, 6)
    origins["turret"] = (0, -0.9, 0.88)
    tube("barrel", brass, [(0, -0.7, 1.06), (0, -0.9, 1.07), (0, -1.2, 1.1), (0, -1.42, 1.12), (0, -1.42, 1.12), (0, -1.5, 1.125)], [0.05, 0.075, 0.06, 0.036, 0.055, 0.05], 11)
    tube("barrel", rubber, [(0.0, -0.66, 1.0), (0, -0.62, 0.98), (0.09, -0.6, 0.98), (-0.09, -0.6, 0.98)], 0.018, 5)
    origins["barrel"] = (0, -0.9, 1.07)
    key("key", brass, (0, 1.64, 0.2), 0.42, "y")


def sub():
    L = 3.4
    green = tin("hull_green", "#5d7a35", [(2, -1.1, -0.42, "#8f2f20"), (1, -1.2, -1.12, "#e8cf6a"), (1, 1.02, 1.1, "#e8cf6a")], 1.1, dents=0.8)
    pale = tin("pale", "#7f9a48", wear=1.0)
    brass = metal("brass", "#c9983f")
    steel = metal("steel", "#a9a69c", 0.3)
    pane = glass()
    yellow = tin("yellow", "#dcb63c", wear=1.0)
    c = -0.38
    prof = [(0.02, -1.66), (0.2, -1.58), (0.36, -1.38), (0.48, -1.0), (0.54, -0.4), (0.545, 0.2), (0.5, 0.7), (0.38, 1.15), (0.2, 1.48), (0.09, 1.6)]
    lathe("body", green, prof, 26, at=(0, 0, c), axis="y", squash=(1, 1.02), cap=(True, True))
    # Hull hoops, rivets along them.
    for y in (-1.0, -0.4, 0.2, 0.7):
        r = np.interp(y, [p[1] for p in prof], [p[0] for p in prof])
        tube("body", pale, [((r + 0.005) * math.cos(a), -y if False else y, c + (r + 0.005) * math.sin(a)) for a in np.linspace(0, TAU, 27)[:-1]], 0.022, 5, closed=True)
        pts = [((r + 0.02) * math.cos(a), y + 0.055, c + (r + 0.02) * math.sin(a)) for a in np.linspace(0, TAU, 17)[:-1]]
        rivets("body", steel, pts, 0.017, [(p[0], 0, p[2] - c) for p in pts])
    # Deck and conning tower.
    box("body", pale, (0, 0.05, 0.14), (0.34, 2.0, 0.09), 0.035, 2)
    pts = lambda z, k: [(0.2 * k * math.cos(a), -0.12 + 0.4 * k * math.sin(a), z) for a in np.linspace(0, TAU, 19)[:-1]]
    loft("body", green, [pts(0.14, 1.12), pts(0.22, 1), pts(0.6, 0.94), pts(0.62, 1.04), pts(0.66, 1.04), pts(0.66, 0.8), pts(0.58, 0.78)], angle=35)
    for s in (-1, 1):
        ring_windows("body", (s * 0.19, -0.12, 0.42), 0.07, (s, 0, 0), brass, pane)
        ring_windows("body", (s * 0.5, -0.75, c + 0.16), 0.1, (s, -0.15, 0.25), brass, pane)
        # Dive planes and a tail.
        box("body", yellow, (s * 0.6, -0.95, c), (0.4, 0.26, 0.035), 0.015, 1)
        box("body", yellow, (s * 0.38, 1.32, c), (0.42, 0.24, 0.035), 0.015, 1)
    ring_windows("body", (0, -0.51, 0.42), 0.075, (0, -1, 0), brass, pane)
    box("body", yellow, (0, 1.36, c + 0.3), (0.035, 0.28, 0.42), 0.015, 1)
    box("body", yellow, (0, 1.36, c - 0.24), (0.035, 0.24, 0.3), 0.015, 1)
    tube("body", brass, [(0.0, 0.02, 0.6), (0, 0.02, 1.12), (0, -0.02, 1.2), (0, -0.14, 1.2)], [0.035, 0.03, 0.036, 0.045], 8)
    tube("body", steel, [(0.08, 0.14, 0.6), (0.08, 0.16, 1.0)], [0.014, 0.008], 5)
    rail("body", steel, [(0.15, -0.55 - 0.12 * i, 0.18) for i in range(5)], 0.12, 0.009, 2)
    lathe("body", brass, [(0.1, -0.02), (0.12, 0.03), (0.09, 0.05), (0.075, 0.0)], 12, at=(0, -1.63, c - 0.05), axis="y")
    key("key", brass, (0, 0.62, 0.17), 0.42, "z")
    lathe("prop", brass, [(0.06, -0.05), (0.07, 0.05), (0.02, 0.12)], 8, at=(0, 1.66, c), axis="y")
    for i in range(4):
        a = i * TAU / 4
        box("prop", brass, (0.16 * math.cos(a), 1.68, c + 0.16 * math.sin(a)), (0.24, 0.022, 0.14), 0.01, 1, turn=(28, -math.degrees(a), 0))
    origins["prop"] = (0, 1.66, c)


# --- Theirs -------------------------------------------------------------------


def mouse_flag(node, cloth, pale, at, w=0.5, h=0.34):
    """Black flag with the pirates' badge: a cog over two crossed matches."""
    flag(node, cloth, at, w, h)
    for sx in (-1, 1):
        x = at[0] + 0.03 * sx
        cy, cz = at[1] + w * 0.46, at[2] - h * 0.5
        rows = []
        for k in range(24):
            a = TAU * k / 24
            r = h * (0.27 if k % 4 < 2 else 0.21)
            rows.append((x, cy + r * math.cos(a), cz + r * math.sin(a)))
        hole = [(x, cy + h * 0.09 * math.cos(TAU * k / 24), cz + h * 0.09 * math.sin(TAU * k / 24)) for k in range(24)]
        loft(node, pale, [rows, hole], cap=(False, False), angle=0, flip=sx > 0)
        for s_ in (-1, 1):
            tube(node, pale, [(x * 1.0, cy - w * 0.33, cz - s_ * h * 0.34), (x, cy + w * 0.33, cz + s_ * h * 0.34)], h * 0.035, 4)


def spool(node, thread, end, at, r, long, axis="y", seg=14):
    """A cannon made of a cotton reel."""
    lathe(node, end, [(r * 0.5, -long / 2), (r, -long / 2), (r, -long * 0.38), (r * 0.62, -long * 0.3), (r * 0.62, long * 0.3), (r, long * 0.38), (r, long / 2), (r * 0.5, long / 2), (r * 0.45, long * 0.2)], seg, at=at, axis=axis)
    lathe(node, thread, [(r * 0.64, -long * 0.3), (r * 0.84, -long * 0.27), (r * 0.86, 0), (r * 0.84, long * 0.27), (r * 0.64, long * 0.3)], seg, at=at, axis=axis, cap=(False, False))


def raft():
    soap = Nodes("soap")
    s = soap
    c = s.mix(s.ramp(s.noise(2.2, 4, dist=1.5), 0.35, 0.7), lin("#d98fa2"), lin("#ecc0c4"))
    crack = s.f("SUBTRACT", 1.0, s.ramp(s.cells(2.4, "DISTANCE_TO_EDGE"), 0.0, 0.025))
    crack = s.f("MULTIPLY", crack, s.ramp(s.noise(1.6, 2), 0.5, 0.62))
    c = s.mix(s.f("MULTIPLY", crack, 0.3), c, lin("#a27a86"))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.hollow(0.2), 0.2, 0.9), 0.5), c, lin("#8c6470"))
    soap_m = s.done(c, s.f("ADD", 0.3, s.f("MULTIPLY", s.noise(8, 3), 0.18)), 0.0, s.bump(s.f("SUBTRACT", s.f("MULTIPLY", s.noise(5, 5), 0.6), s.f("MULTIPLY", crack, 0.3)), 0.5, 0.04))
    oak = wood("oak", "#b98a52", "#7c5430", 1.0, 2)
    reel = wood("reel", "#c79a5e", "#8d6238", 1.4, 1)
    thread = plain("thread", "#8a2430", 0.8, 0.5, 40, 0.35, "#3a0d12", 0.5)
    black = plain("cloth", "#1e1b1c", 0.85, 0.2, 30, 0.2, "#0a0909", 0.3)
    bone = plain("bone", "#e8dcc0", 0.6, 0.05)
    cork = plain("cork", "#b5854f", 0.85, 0.5, 22, 0.6, "#5e3c1c", 0.6)
    brass = metal("brass", "#b8893a", 0.3, amount=0.8)
    string = plain("string", "#c9b083", 0.9, 0.4, 30, 0.4)
    # The bar: a pillow with a worn dish in its top.
    L, B = 2.3, 1.5
    rings = []
    for i in range(19):
        t = -1 + 2 * i / 18
        k = (1 - abs(t) ** 5) ** 0.32 if abs(t) < 1 else 0.05
        k = max(k, 0.28)
        ring = []
        for j in range(28):
            a = TAU * j / 28
            cx, sz = math.cos(a), math.sin(a)
            x = math.copysign(abs(cx) ** 0.5, cx) * B / 2 * (0.5 + 0.5 * k)
            z = math.copysign(abs(sz) ** 0.62, sz) * 0.38 * k
            if z > 0:
                z -= 0.05 * (1 - min(1, (t * 1.1) ** 2 + (x / 0.7) ** 2))
            ring.append((x, t * L / 2, z + 0.06))
        rings.append(ring)
    loft("body", soap_m, rings, angle=0)
    # Letters stamped in it, nearly washed away: SOAP, as raised strokes.
    # A pencil mast lashed on with string.
    tube("body", oak, [(0, 0.32, 0.3), (0, 0.34, 1.62)], [0.06, 0.05], 6)
    lathe("body", tin("ferrule", "#c9a03c", wear=1.4), [(0.054, 1.6), (0.058, 1.62), (0.058, 1.74), (0.054, 1.76)], 10, at=(0, 0.34, 0))
    lathe("body", plain("rubber_pink", "#c46a62", 0.7), [(0.052, 1.75), (0.05, 1.84), (0.03, 1.88), (0, 1.885)], 10, at=(0, 0.34, 0))
    for i in range(4):
        tube("body", string, [(0.085 * math.cos(a), 0.33 + 0.085 * math.sin(a), 0.42 + i * 0.035) for a in np.linspace(0, TAU, 11)[:-1]], 0.017, 5, closed=True)
    mouse_flag("body", black, bone, (0, 0.36, 1.58), 0.5, 0.36)
    # Matchstick rail, a cork buffer at the bow, cotton-reel cannon on a sled.
    match = wood("match", "#d8b77e", "#a8804a", 1.6, 2)
    head = plain("head", "#8f2318", 0.8, 0.4, 30)
    for s_ in (-1, 1):
        for y in (-0.55, 0.1, 0.75):
            tube("body", match, [(s_ * 0.58, y, 0.3), (s_ * 0.6, y, 0.72)], 0.024, 4)
            ball("body", head, (s_ * 0.6, y, 0.75), 0.042, 7, (1, 1, 1.3))
        tube("body", string, [(s_ * 0.6, -0.55, 0.64), (s_ * 0.6, -0.22, 0.58), (s_ * 0.6, 0.1, 0.64), (s_ * 0.6, 0.42, 0.58), (s_ * 0.6, 0.75, 0.64)], 0.012, 4)
        lathe("body", cork, [(0.09, -0.12), (0.12, 0.12)], 10, at=(s_ * 0.36, -1.14, 0.16), axis="y")
    box("body", oak, (0, -0.42, 0.46), (0.36, 0.5, 0.09), 0.02, 1)
    for s_ in (-1, 1):
        box("body", oak, (s_ * 0.16, -0.42, 0.58), (0.05, 0.22, 0.2), 0.015, 1)
    spool("barrel", thread, reel, (0, -0.5, 0.72), 0.15, 0.5)
    lathe("barrel", cork, [(0.075, -0.05), (0.085, 0.08), (0.06, 0.1)], 9, at=(0, -0.78, 0.72), axis="y")
    origins["barrel"] = (0, -0.42, 0.72)
    key("key", brass, (0, 1.12, 0.12), 0.42, "y")


def galleon():
    L = 4.7
    plank = tin("planks", "#6d3f22", [(2, -0.75, -0.04, "#23302e"), (2, 0.42, 0.72, "#a6312a"), (2, 0.72, 0.77, "#d9ab45"), (2, 0.38, 0.42, "#d9ab45")], 1.2, lines=(2, 0.115, 0.3, "#2f190c"), dents=0.7)
    deck = wood("deck", "#a87a48", "#6e4826", 1.2, 1)
    gold = metal("gold", "#d3a13c", 0.25, amount=0.8)
    mast = wood("mast", "#96683a", "#5b3a1c", 1.0, 2)
    red = tin("red", "#a6312a", wear=1.1)
    reel = wood("reel", "#c79a5e", "#8d6238", 1.4, 0)
    thread = plain("thread", "#24303f", 0.8, 0.5, 40, 0.35, "#0a0e14", 0.5)
    black = plain("cloth", "#1e1b1c", 0.85, 0.2, 30, 0.2, "#0a0909", 0.3)
    bone = plain("bone", "#e8dcc0", 0.6, 0.05)
    rope = plain("rope", "#8d6f45", 0.9, 0.4, 30, 0.4)
    pane = tin("lamp_glass", "#e0a63a", wear=0.3)
    # Sails cut from a checked dish cloth.
    s = Nodes("sail")
    c = lin("#ded3b8")
    for ax, w in ((0, 0.19), (2, 0.19)):
        v = s.f("ABSOLUTE", s.f("SUBTRACT", s.f("FRACT", s.f("DIVIDE", s.axis(ax), w)), 0.5))
        c = s.mix(s.f("MULTIPLY", s.ramp(v, 0.33, 0.35), 0.75), c, lin("#a33b34"), "MULTIPLY")
    weave = s.f("ADD", s.f("SINE", s.f("MULTIPLY", s.axis(0), 330)), s.f("SINE", s.f("MULTIPLY", s.axis(2), 330)))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(1.8, 5), 0.42, 0.72), 0.45), c, lin("#8a7350"), "MULTIPLY")
    sail = s.done(c, 0.85, 0.0, s.bump(s.f("ADD", s.f("MULTIPLY", weave, 0.1), s.noise(4, 5)), 0.35, 0.02))
    half = curve((0, 0.55), (0.15, 0.7), (0.4, 0.86), (0.65, 0.84), (0.85, 0.56), (0.95, 0.26), (1, 0.04))
    keel = curve((0, -0.35), (0.15, -0.58), (0.6, -0.62), (0.9, -0.5), (1, -0.2))
    sheer = curve((0, 0.98), (0.2, 0.92), (0.33, 0.8), (0.6, 0.78), (0.82, 0.9), (1, 1.12))
    hull("body", plank, deck, L, half, keel, sheer, 2.7, 0.06, 0.24, n=26, m=11, inside=red, rake=0.34)
    for s_ in (-1, 1):
        for d, r in ((0.0, 0.03), (0.32, 0.024)):
            tube("body", gold, deck_edge(half, sheer, L, 0.0, 0.97, 20, -0.012, -d, s_), r, 5)
        # Gun ports with red lids up.
        for z in (0.95, 0.1, -0.75):
            t = (L / 2 + z) / L
            x = s_ * (half(t) + 0.0)
            box("body", black, (x, -z, 0.62), (0.03, 0.3, 0.27), 0.01, 1)
            box("body", red, (x + s_ * 0.1, -z, 0.8), (0.22, 0.32, 0.03), 0.01, 1, turn=(0, s_ * -28, 0))
    # Aft castle with a lit gallery, forecastle.
    box("body", plank, (0, 1.8, 1.12), (1.16, 1.0, 0.7), 0.06, 2, taper=1.05)
    box("body", deck, (0, 1.76, 1.49), (1.3, 1.14, 0.06), 0.02, 1)
    for i in range(4):
        x = (i - 1.5) * 0.25
        box("body", pane, (x, 2.31, 1.14), (0.17, 0.05, 0.28), 0.02, 1)
        tube("body", gold, [(x + sx * 0.1, 2.34, 1.14 + sz * 0.16) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.016, 4, closed=True)
    for s_ in (-1, 1):
        pts = [(s_ * 0.62, 1.24 + 0.17 * i, 1.52) for i in range(7)]
        rail("body", gold, pts, 0.2, 0.018, 1)
        # Stern lanterns.
        tube("body", gold, [(s_ * 0.5, 2.3, 1.52), (s_ * 0.52, 2.42, 1.7)], 0.02, 5)
        lathe("body", pane, [(0.05, 1.7), (0.08, 1.76), (0.08, 1.86), (0.05, 1.92)], 8, at=(s_ * 0.52, 2.42, 0))
        lathe("body", gold, [(0.09, 1.92), (0.02, 1.99), (0, 2.02)], 8, at=(s_ * 0.52, 2.42, 0))
    rail("body", gold, [(-0.62 + 0.2067 * i, 2.3, 1.52) for i in range(7)], 0.2, 0.018, 1)
    # Masts: a wooden spoon and a chopstick. Spars, crow's nest (a thimble), shrouds.
    tube("body", mast, [(0, -0.1, 0.55), (0, -0.06, 2.0), (0, -0.04, 2.95)], [0.085, 0.07, 0.045], 8)
    tube("body", mast, [(0, -1.42, 0.7), (0, -1.46, 1.8), (0, -1.48, 2.35)], [0.07, 0.055, 0.035], 8)
    tube("body", mast, [(0, -2.1, 0.95), (0, -2.85, 1.42)], [0.06, 0.03], 7)
    lathe("body", metal("thimble", "#b9b4a8", 0.3), [(0.13, 2.36), (0.17, 2.4), (0.185, 2.56), (0.16, 2.56), (0.12, 2.42), (0, 2.4)], 12, at=(0, -0.05, 0), cap=(False, True))
    for y, zs, w in ((-0.05, (1.32, 2.22), 0.86), (-1.46, (1.2, 1.92), 0.62)):
        z0, z1 = zs
        tube("body", mast, [(-w * 0.86, y - 0.07, z1), (0, y - 0.07, z1 + 0.02), (w * 0.86, y - 0.07, z1)], [0.022, 0.034, 0.022], 6)
        tube("body", mast, [(-w * 0.98, y - 0.07, z0), (0, y - 0.07, z0), (w * 0.98, y - 0.07, z0)], [0.022, 0.034, 0.022], 6)
        front, rows = [], []
        for i in range(9):
            v = i / 8
            zz = z0 + 0.04 + (z1 - z0 - 0.06) * v
            hw = w * (0.94 - 0.12 * v)
            belly = 0.34 * math.sin(math.pi * (0.12 + 0.8 * v)) * (w / 0.86)
            a = [(hw * u, y - 0.09 - belly * (1 - u * u) - 0.02 * math.sin(u * 9 + v * 4), zz) for u in np.linspace(-1, 1, 11)]
            rows.append(a + [(p[0], p[1] + 0.022, p[2]) for p in a[::-1]])
        loft("body", sail, rows, angle=70)
    for s_ in (-1, 1):
        for k in (-0.22, 0, 0.22):
            tube("body", rope, [(s_ * 0.86, -0.02 + k, 0.8), (s_ * 0.03, -0.05, 2.38)], 0.012, 4)
            tube("body", rope, [(s_ * 0.7, -1.4 + k * 0.8, 0.88), (s_ * 0.03, -1.46, 1.98)], 0.011, 4)
        for q in range(5):
            f = 0.14 + q * 0.15
            tube("body", rope, [(s_ * (0.86 - 0.83 * f), -0.02 + (1 - f) * 0.22, 0.8 + 1.58 * f), (s_ * (0.86 - 0.83 * f), -0.02 - (1 - f) * 0.22, 0.8 + 1.58 * f)], 0.009, 3)
    tube("body", rope, [(0, -2.8, 1.4), (0, -1.48, 2.3), (0, -0.05, 2.9), (0, 2.2, 1.7)], 0.011, 4)
    mouse_flag("body", black, bone, (0, -0.02, 2.93), 0.62, 0.4)
    # Figurehead: a wind-up mouse in gold.
    ball("body", gold, (0, -2.36, 0.86), 0.13, 10, (0.9, 1.4, 1))
    for s_ in (-1, 1):
        ball("body", gold, (s_ * 0.1, -2.3, 1.0), 0.075, 9, (1, 0.35, 1))
    # Six cotton-reel cannon, each side its own node so it can recoil.
    for s_, n in ((1, "gunsP"), (-1, "gunsS")):
        for z in (0.95, 0.1, -0.75):
            t = (L / 2 + z) / L
            spool(n, thread, reel, (s_ * (half(t) - 0.02), -z, 0.62), 0.105, 0.42, "x", 10)
    key("key", metal("brass", "#b8893a", 0.3, amount=0.8), (0, 2.34, 0.5), 0.62, "y")


def paddler():
    L = 4.2
    black = tin("hull_black", "#2c2f33", [(2, -0.6, -0.02, "#7d261c"), (2, 0.28, 0.36, "#d8a62e")], 1.2, dents=0.9)
    mustard = tin("mustard", "#cf9a2c", [(2, 0.86, 0.92, "#2c2f33")], 1.1)
    deck = tin("deck", "#6b5a44", lines=(0, 0.16, 0.2, "#3a2d1e"), wear=1.0, gloss=0.45)
    red = tin("wheel_red", "#a82f22", wear=1.2)
    brass = metal("brass", "#b8893a", 0.3, amount=0.8)
    steel = metal("steel", "#9b978d", 0.34)
    spoon = metal("spoon", "#c4c1b8", 0.18, "#5b5140", 0.5)
    cloth = plain("cloth", "#1e1b1c", 0.85, 0.2, 30, 0.2, "#0a0909", 0.3)
    bone = plain("bone", "#e8dcc0", 0.6, 0.05)
    pane = glass()
    half = curve((0, 0.8), (0.1, 0.88), (0.45, 0.94), (0.75, 0.8), (0.92, 0.42), (1, 0.08))
    keel = curve((0, -0.4), (0.2, -0.5), (0.7, -0.5), (0.92, -0.42), (1, -0.2))
    sheer = curve((0, 0.52), (0.4, 0.5), (0.75, 0.56), (1, 0.8))
    hull("body", black, deck, L * 0.86, half, keel, sheer, 3.0, 0.06, 0.1, n=22, inside=mustard, rake=0.1)
    for o in parts["body"]:
        o.data.transform(Matrix.Translation((0, -0.3, 0)))
    f = lambda pts: [V(p) + V((0, -0.3, 0)) for p in pts]
    l2 = L * 0.86
    pts, ns = [], []
    for s in (-1, 1):
        for i in range(18):
            t = 0.04 + 0.86 * i / 17
            pts.append((s * (half(t) + 0.004), l2 / 2 - t * l2 - 0.3, sheer(t) - 0.08))
            ns.append((s, 0, 0))
        tube("body", steel, f(deck_edge(half, sheer, l2, 0.0, 0.98, 18, 0.0, 0.0, s)), 0.03, 5)
    rivets("body", steel, pts, 0.02, ns)
    # A teapot of a boiler house, twin stovepipes.
    box("body", mustard, (0, 0.0, 0.78), (1.2, 1.5, 0.62), 0.12, 3)
    box("body", black, (0, -0.05, 1.12), (1.32, 1.66, 0.06), 0.025)
    box("body", mustard, (0, -0.5, 1.36), (0.74, 0.56, 0.44), 0.09, 3)
    box("body", black, (0, -0.5, 1.6), (0.86, 0.68, 0.05), 0.02)
    pane_strip("body", pane, brass, (0, -0.785, 1.4), (0.6, 0.18), 3)
    for s in (-1, 1):
        for y in (-0.4, 0, 0.4):
            ring_windows("body", (s * 0.6, y, 0.76), 0.095, (s, 0, 0), brass, pane)
        lathe("body", black, [(0.13, 1.1), (0.125, 2.02), (0.2, 2.1), (0.2, 2.16), (0.12, 2.16), (0.11, 1.9)], 14, at=(s * 0.34, 0.3, 0), cap=(False, True))
        for z in (1.4, 1.75):
            tube("body", brass, [(s * 0.34 + 0.135 * math.cos(a), 0.3 + 0.135 * math.sin(a), z) for a in np.linspace(0, TAU, 13)[:-1]], 0.018, 5, closed=True)
        # Arms that carry the wheel.
        box("body", steel, (s * 0.86, 1.86, 0.34), (0.07, 1.1, 0.13), 0.025, 1)
    mouse_flag("body", cloth, bone, (0, -0.5, 2.2), 0.5, 0.34)
    tube("body", steel, [(0, -0.52, 1.6), (0, -0.52, 2.24)], 0.018, 5)
    # The stern wheel, bladed with teaspoons.
    c = V((0, 2.05, 0.34))
    lathe("wheel", steel, [(0.05, -0.92), (0.05, 0.92)], 8, at=c, axis="x")
    for x in (-0.68, 0, 0.68):
        tube("wheel", red, [c + V((x, 0.6 * math.cos(a), 0.6 * math.sin(a))) for a in np.linspace(0, TAU, 21)[:-1]], 0.035, 5, closed=True)
        lathe("wheel", red, [(0.1, -0.05), (0.14, 0), (0.1, 0.05)], 10, at=c + V((x, 0, 0)), axis="x")
        for i in range(8):
            a = TAU * i / 8
            tube("wheel", red, [c + V((x, 0.1 * math.cos(a), 0.1 * math.sin(a))), c + V((x, 0.6 * math.cos(a), 0.6 * math.sin(a)))], 0.024, 4)
    for i in range(8):
        a = TAU * i / 8
        for x in (-0.36, 0.36):
            o = ball("wheel", spoon, (0, 0, 0), 0.27, 10, (1.15, 0.72, 0.2))
            o.data.transform(Matrix.Translation(c) @ Matrix.Rotation(a, 4, "X") @ Matrix.Translation((x, 0.62, 0)))
    origins["wheel"] = tuple(c)
    key("key", brass, (0.0, 0.42, 1.14), 0.55, "z")


def plunger():
    L = 3.6
    block = wood("block", "#b1814b", "#754e2a", 0.8, 1, wear=0.8)
    paint = tin("paint", "#5c7d86", [(2, 0.28, 0.34, "#e2d6b4")], 1.6, dents=0.6)
    bristle = plain("bristle", "#cdb98a", 0.9, 0.6, 40, 0.6, "#5c4a28", 0.9)
    steel = metal("steel", "#9b978d", 0.34)
    rust = metal("rusty", "#8c6a4a", 0.55, "#4c2c17", 1.0)
    rubber = plain("rubber", "#a5301f", 0.5, 0.08, 9, 0.3, "#2d0c07", 0.6)
    stick = wood("stick", "#c99b60", "#8e6436", 1.2, 2)
    rope = plain("rope", "#a08050", 0.9, 0.4, 30, 0.4)
    cloth = plain("cloth", "#1e1b1c", 0.85, 0.2, 30, 0.2, "#0a0909", 0.3)
    bone = plain("bone", "#e8dcc0", 0.6, 0.05)
    brass = metal("brass", "#b8893a", 0.3, amount=0.8)
    # A scrubbing brush, bristles down.
    def slab(z, k, r=0.22):
        pts = []
        for i in range(28):
            a = TAU * i / 28
            x = math.copysign(abs(math.cos(a)) ** 0.42, math.cos(a)) * 1.12 * k
            y = math.copysign(abs(math.sin(a)) ** 0.36, math.sin(a)) * 1.78 * k
            pts.append((x, y, z))
        return pts

    loft("body", block, [slab(0.0, 0.95), slab(0.05, 1.0), slab(0.34, 1.0), slab(0.42, 0.95)], angle=45)
    loft("body", paint, [slab(0.415, 0.86), slab(0.46, 0.84), slab(0.47, 0.8)], angle=45)
    rng = np.random.default_rng(3)
    bm_pts = []
    for ix in range(7):
        for iy in range(11):
            x, y = (ix - 3) * 0.3, (iy - 5) * 0.31
            o = lathe("body", bristle, [(0.085, 0.05), (0.12, -0.24), (0.14, -0.42 + rng.random() * 0.05)], 5, at=(x + rng.normal() * 0.02, y, 0), cap=(False, True), angle=0)
    # Gantry of bent forks over the bow, winch, counterweight.
    for s in (-1, 1):
        tube("body", steel, [(s * 0.62, 0.3, 0.46), (s * 0.6, -0.5, 1.5), (s * 0.42, -1.5, 2.02), (s * 0.2, -2.24, 2.1)], 0.06, 7, soft=4)
        tube("body", steel, [(s * 0.62, -0.9, 0.46), (s * 0.58, -0.62, 1.5)], 0.045, 6)
        for k in range(4):
            tube("body", steel, [(s * (0.04 + 0.05 * k) + s * 0.08, -2.24, 2.1), (s * (0.03 + 0.06 * k), -2.62, 2.02)], 0.018, 4)
    for y, z in ((-0.5, 1.5), (-1.5, 2.02)):
        tube("body", steel, [(-0.6, y, z), (0.6, y, z)], 0.04, 6)
    lathe("body", rope, [(0.1, -0.3), (0.19, -0.28), (0.2, 0), (0.19, 0.28), (0.1, 0.3)], 14, at=(0, 0.25, 0.78), axis="x")
    for s in (-1, 1):
        lathe("body", rust, [(0.28, -0.03), (0.28, 0.03)], 16, at=(s * 0.33, 0.25, 0.78), axis="x")
        box("body", block, (s * 0.44, 0.25, 0.6), (0.08, 0.3, 0.42), 0.02, 1)
    box("body", rust, (0, 1.15, 0.72), (0.9, 0.55, 0.5), 0.05)
    rivets("body", steel, [(sx * 0.36, 1.15 + sy * 0.2, 0.975) for sx in (-1, 1) for sy in (-1, 1)], 0.04)
    mouse_flag("body", cloth, bone, (-0.85, 1.4, 1.62), 0.5, 0.34)
    tube("body", steel, [(-0.85, 1.38, 0.42), (-0.85, 1.38, 1.66)], 0.02, 5)
    # The plunger itself slides: red cup, wooden stick.
    c = (0, -2.3)
    lathe("ram", rubber, [(0.5, 0.42), (0.56, 0.4), (0.57, 0.47), (0.48, 0.66), (0.3, 0.84), (0.17, 0.9), (0.15, 1.04), (0.1, 1.06)], 22, at=(c[0], c[1], 0), cap=(False, True))
    lathe("ram", rubber, [(0.5, 0.42), (0.42, 0.6), (0.2, 0.78), (0, 0.8)], 22, at=(c[0], c[1], 0), cap=(False, True))
    tube("ram", stick, [(c[0], c[1], 1.0), (c[0], c[1], 2.5)], 0.07, 10)
    ball("ram", stick, (c[0], c[1], 2.52), 0.085, 9)
    origins["ram"] = (0, -2.3, 0.42)
    key("key", brass, (0.45, 1.5, 0.9), 0.5, "y")


def layer():
    L = 3.5
    # A sardine tin, its lid rolled back.
    can = tin("can", "#c8a43a", [(2, -0.04, 0.36, "#1f5a6b"), (2, 0.0, 0.03, "#efe3bd"), (2, 0.29, 0.32, "#efe3bd")], 1.3, dents=1.1)
    bare = metal("bare", "#b7b3a8", 0.25, "#6a5a40", 0.5)
    inside = metal("inside", "#c9b26a", 0.3, "#5c4a24", 0.8)
    pink = plain("pink", "#d98aa0", 0.9, 0.5, 22, 0.35, "#9d4f68", 0.5)
    white = plain("fizzw", "#e8e2dc", 0.9, 0.5, 22, 0.25, "#a89a94", 0.5)
    blue = plain("fizzb", "#7fb0bd", 0.9, 0.5, 22, 0.35, "#3e6c7a", 0.5)
    cloth = plain("cloth", "#1e1b1c", 0.85, 0.2, 30, 0.2, "#0a0909", 0.3)
    bone = plain("bone", "#e8dcc0", 0.6, 0.05)
    steel = metal("steel", "#9b978d", 0.34)
    brass = metal("brass", "#b8893a", 0.3, amount=0.8)

    def rr(z, hx, hy, r=0.55, n=8):
        pts = []
        for cx, cy, a0 in ((hx - r, hy - r, 0), (-hx + r, hy - r, 90), (-hx + r, -hy + r, 180), (hx - r, -hy + r, 270)):
            for i in range(n):
                a = math.radians(a0 + 90 * i / (n - 1))
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
        return pts

    X, Y = 0.8, 1.72
    loft("body", can, [rr(-0.45, X - 0.05, Y - 0.05), rr(-0.42, X, Y), rr(0.44, X, Y)], cap=(True, False), angle=40)
    loft("body", bare, [rr(0.43, X, Y), rr(0.46, X + 0.05, Y + 0.05), rr(0.5, X + 0.05, Y + 0.05), rr(0.52, X - 0.02, Y - 0.02), rr(0.48, X - 0.05, Y - 0.05)], cap=(False, False), angle=30)
    loft("body", inside, [rr(0.48, X - 0.05, Y - 0.05), rr(-0.02, X - 0.06, Y - 0.06)], cap=(False, True), angle=40)
    for z in (-0.2, 0.36):
        loft("body", can, [rr(z - 0.03, X + 0.0, Y + 0.0), rr(z, X + 0.028, Y + 0.028), rr(z + 0.03, X, Y)], cap=(False, False), angle=0)
    # The rolled lid at the bow, on its key.
    rows = []
    for i in range(30):
        a = i / 29 * TAU * 2.1
        r = 0.3 - 0.016 * a
        rows.append([(-X + 0.12, -1.42 - r * math.sin(a), 0.78 - r * math.cos(a)), (X - 0.12, -1.42 - r * math.sin(a), 0.78 - r * math.cos(a)), (X - 0.12, -1.42 - (r - 0.014) * math.sin(a), 0.78 - (r - 0.014) * math.cos(a)), (-X + 0.12, -1.42 - (r - 0.014) * math.sin(a), 0.78 - (r - 0.014) * math.cos(a))])
    loft("body", can, rows, angle=30)
    # Bath bombs racked in the tin, a chute over the stern.
    for i, (x, y) in enumerate([(-0.38, 0.1), (0.38, 0.1), (0, -0.28), (-0.38, -0.66), (0.38, -0.66), (0, 0.5), (-0.38, 0.86), (0.38, 0.86)]):
        m = (pink, white, blue)[i % 3]
        ball("body", m, (x, y, 0.32), 0.33, 14)
        tube("body", m, [(x + 0.335 * math.cos(a), y + 0.335 * math.sin(a), 0.32) for a in np.linspace(0, TAU, 17)[:-1]], 0.02, 4, closed=True)
    ball("body", pink, (0, 0.12, 0.86), 0.33, 14)
    rows = []
    for i in range(6):
        y = 1.15 + i * 0.22
        z = 0.95 - i * 0.14
        rows.append([(0.4 * math.cos(a), y, z - 0.24 * math.sin(a) + 0.1) for a in np.linspace(0, math.pi, 9)] + [(0.37 * math.cos(a), y, z - 0.21 * math.sin(a) + 0.1) for a in np.linspace(math.pi, 0, 9)])
    loft("body", bare, rows, angle=40)
    for s in (-1, 1):
        tube("body", steel, [(s * 0.42, 1.2, 0.4), (s * 0.4, 1.2, 1.0)], 0.03, 5)
    mouse_flag("body", cloth, bone, (0.6, -1.0, 1.66), 0.5, 0.34)
    tube("body", steel, [(0.6, -1.02, 0.45), (0.6, -1.02, 1.7)], 0.02, 5)
    key("key", brass, (0.82, -1.42, 0.78), 0.5, "x")


ALL = dict(tug=tug, destroyer=destroyer, popper=popper, fireboat=fireboat, sub=sub, raft=raft, galleon=galleon, paddler=paddler, plunger=plunger, layer=layer)

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    out = args[0]
    quick = "quick" in args
    names = [a for a in args[1:] if a in ALL] or list(ALL)
    os.makedirs(out, exist_ok=True)
    for n in names:
        make(n, ALL[n], out, 1024, quick)

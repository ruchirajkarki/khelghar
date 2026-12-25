"""Hammerfall Works, the factory: python works.py <out.glb>"""

import sys

from kit import *
from town import WHITE, lamp

GREEN, YELLOW, RED = "#4c6a5c", "#d9a21f", "#a8372c"


def rivets(xs, y, z, r=0.05, mat="iron", tint=None):
    return join([box(r * 2, r * 2, r, mat, x, y, z, 0, tint) for x in xs])


def girder(a, b, w=0.5, h=0.8, tint=None, mat="steel"):
    """An I beam from a to b."""
    a, b = np.array(a, F), np.array(b, F)
    up = np.array([0, 1, 0], F)
    t = unit(b - a)
    if abs(t[1]) > 0.9:
        up = np.array([0, 0, 1], F)
    u = unit(up - t * (up @ t))
    k = h / 2 - 0.04
    return join(bar(a + u * k, b + u * k, w, 0.08, mat, tint), bar(a - u * k, b - u * k, w, 0.08, mat, tint), bar(a, b, 0.07, h - 0.1, mat, tint))


def bay():
    """One 20 m bay of the hall: columns, roof truss, walls and glass. Inside is x -32..32."""
    out = []
    c = "#5d6a66"
    for s in (-1, 1):
        x = s * 32.6
        out += [girder((x, 0, 0), (x, 34, 0), 1.0, 1.5, c), box(2.2, 0.8, 2.4, "concrete", x, 0, 0, 0.06)]
        for y in np.arange(1.5, 34, 4):
            out += [box(1.1, 0.12, 1.55, "steel", x, y, 0, 0, c)]
        out.append(box(0.9, 5, 20, "brick", s * 34.2, 0, 0, 0.02))
        out.append(box(0.5, 0.4, 20, "concrete", s * 33.9, 5, 0, 0.03))
        # Crane rail and its girder.
        out += [girder((s * 31.2, 28.5, -10), (s * 31.2, 28.5, 10), 0.6, 1.2, YELLOW), bar((s * 31.2, 29.3, -10), (s * 31.2, 29.3, 10), 0.14, 0.2, "metal"), bar((x, 27, 0), (s * 31.2, 28.0, 0), 0.4, 0.5, "steel", c)]
        # Window wall: tall panes in iron bars, a few of them patched.
        r = np.random.default_rng(5 + s)
        for i in range(8):
            for k in range(6):
                q = r.random()
                m = ("glass", "#8fa9ae", 0) if q < 0.86 else ("sheet", None, 0)
                out.append(box(0.06, 3.0, 2.3, m[0], s * 34.2, 5.6 + k * 3.3, -8.75 + i * 2.5, 0, m[1], glow=0.35 if m[0] == "glass" else 0))
        for i in range(9):
            out.append(box(0.18, 20, 0.12, "iron", s * 34.1, 5.4, -10 + i * 2.5, 0))
        for k in range(7):
            out.append(box(0.18, 0.12, 20, "iron", s * 34.1, 5.45 + k * 3.3, 0, 0))
        out.append(box(0.5, 9, 20, "sheet", s * 34.3, 25.5, 0, 0, "#7c8583"))
    # Truss.
    f = lambda x: 40 - 5.2 * abs(x) / 33
    out += [girder((-33, 34.4, 0), (33, 34.4, 0), 0.6, 0.5, c), girder((-33, 34.8, 0), (0, 40, 0), 0.6, 0.5, c), girder((0, 40, 0), (33, 34.8, 0), 0.6, 0.5, c)]
    xs = np.linspace(-33, 33, 13)
    for i, x in enumerate(xs[1:-1], 1):
        out.append(bar((x, 34.4, 0), (x, f(x), 0), 0.16, 0.2, "steel", c))
        n = xs[i + 1] if x < 0 else xs[i - 1]
        out.append(bar((x, 34.4, 0), (n, f(n), 0), 0.14, 0.16, "steel", c))
    # Roof: sheets with a strip of glass on each side.
    for s in (-1, 1):
        for a, b, m, g in ((0, 11, "sheet", 0), (11, 21, "glass", 0.6), (21, 35.5, "sheet", 0)):
            out.append(bar((s * (a + b) / 2, (f(a) + f(b)) / 2 + 0.45, -10), (s * (a + b) / 2, (f(a) + f(b)) / 2 + 0.45, 10), 0.1, 0.1, "iron"))
            L = np.hypot(b - a, f(a) - f(b))
            p = box(L, 0.1, 20, m, bevel=0, foot=False, tint="#9fb6ba" if m == "glass" else "#7c8583", glow=g).roll(-s * np.degrees(np.arctan2(5.2, 33)))
            out.append(p.at(s * (a + b) / 2, (f(a) + f(b)) / 2 + 0.5, 0))
        for x in np.linspace(3, 33, 9):
            out.append(bar((s * x, f(x) + 0.32, -10), (s * x, f(x) + 0.32, 10), 0.14, 0.24, "steel", c))
    # Hanging lamps.
    for x in (-15, 15):
        out += [pipe([(x, 34, 0), (x, 27.5, 0)], 0.03, "iron", 4), turned([(1.0, 26.8), (0.35, 27.4), (0.2, 27.7)], "sheet", 12, x, tint=GREEN), ball(0.32, "lamp", x, 26.85, 0, 5, glow=1.4)]
    out += [box(0.25, 0.04, 20, "paint", s * 9, 0.01, 0, 0, YELLOW) for s in (-1, 1)]
    return join(out)


def endwall():
    out = []
    for s in (-1, 1):
        out.append(box(31, 52 - 12, 1.6, "brick", s * 24.5, 0, 0, 0.05))
        out.append(box(1.6, 20, 2.4, "steel", s * 9.6, 0, 0, 0.06, YELLOW))
        for y in np.arange(0.6, 19, 2.2):
            out.append(box(1.62, 1.1, 2.42, "steel", s * 9.6, y, 0, 0, "#2a2c2d"))
        for x in (17, 26, 35):
            out += [box(0.9, 38, 2.4, "brick", s * x, 0, 0, 0.05, "#8a4f3b"), box(4.4, 6, 1.7, "glass", s * (x + 4.4), 22, 0, 0, "#8fa9ae", 0.35)]
            for k in range(4):
                out.append(box(0.12, 6, 1.8, "iron", s * (x + 2.9 + k), 22, 0, 0))
        out.append(box(2.0, 1.4, 2.6, "steel", s * 9.6, 20, 0, 0.05))
    out += [
        box(20, 21, 1.6, "brick", y=19, bevel=0.05), box(21, 1.3, 2.6, "steel", y=18.8, bevel=0.06, tint="#4a5350"),
        box(18, 1.9, 1.4, "concrete", y=0, bevel=0.05),
        prism([(-41, 0), (41, 0), (0, 9)], 1.6, "brick").at(0, 40, 0), box(83, 0.7, 2.3, "concrete", y=39.6, bevel=0.06),
        ring(3.1, 0.3, "iron", 0, 31, -0.9, 24, 6), drum(3.0, 0.2, "glass", sides=24, tint="#8fa9ae", glow=0.4).pitch(-90).at(0, 31, -0.8),
    ]
    for a in range(4):
        out.append(box(0.14, 6, 0.2, "iron", 0, 0, 0, 0, foot=False).roll(45 * a).at(0, 31, -1.0))
    for x in np.linspace(-9.4, 9.4, 12):
        out.append(ball(0.16, "lamp", x, 20.5, -1.35, 5, glow=1.4))
    return join(out)


def press():
    """The still frame: columns either side of a way through nine wide and ten high."""
    out = []
    for s in (-1, 1):
        x = s * 8.5
        out += [box(3.8, 26, 7.6, "steel", x, 0, 0, 0.18, GREEN), box(4.6, 1.6, 8.6, "steel", x, 0, 0, 0.12, "#36423c"), box(4.3, 0.7, 8.1, "steel", x, 14, 0, 0.1, "#36423c")]
        for z in (-3.95, 3.95):
            out += [box(2.6, 11, 0.3, "steel", x, 2.2, z, 0.1, "#3f584c")] + [rivets(np.linspace(x - 1.6, x + 1.6, 6), y, z, 0.09, "steel", GREEN) for y in np.arange(2, 25, 1.9)]
        for y in np.arange(0, 11, 1.6):
            out.append(prism([(-0.25, 0), (0.25, 0.8), (0.25, 1.5), (-0.25, 0.7)], 7.7, "paint", YELLOW).at(s * 6.6, y, 0))
        out += [pipe([(x + s * 2.3, 0.5, 2), (x + s * 2.3, 20, 2), (x + s * 0.8, 22, 2), (x + s * 0.8, 27, 2)], 0.24, "brass", 8), pipe([(x + s * 2.4, 0.5, 0.8), (x + s * 2.4, 25, 0.8)], 0.16, "steel", 8)]
    out += [
        box(21, 5.5, 7.8, "steel", y=21, bevel=0.2, tint=GREEN), box(22, 0.9, 8.6, "steel", y=20.8, bevel=0.1, tint="#36423c"), box(22, 0.9, 8.6, "steel", y=26.3, bevel=0.1, tint="#36423c"),
        box(13, 1.3, 7.8, "steel", y=0, bevel=0.1, tint="#36423c"), box(11, 0.25, 6.5, "metal", y=1.3, bevel=0.04, tint="#8f9396"),
        drum(1.9, 3.2, "steel", 0, 27, 0, 20, tint="#36423c"), drum(1.2, 1.6, "brass", 0, 30.2, 0, 16),
    ]
    for x in (-3.4, 3.4):
        out += [drum(0.55, 7, "metal", x, 14.8, 0, 14)]
    for x in np.linspace(-8, 8, 9):
        out.append(ball(0.17, "lamp", x, 21.6, -4.45, 5, glow=1.4))
    return join(out)


def ram():
    out = [box(11.4, 5.0, 6.6, "steel", y=1.0, bevel=0.15, tint="#4b5754"), box(10.4, 1.0, 5.8, "metal", y=0, bevel=0.1), drum(1.05, 9, "metal", 0, 6, 0, 16)]
    out += [rivets(np.linspace(-5, 5, 9), y, -3.35, 0.1, "steel", "#4b5754") for y in (1.6, 5.4)]
    out += [prism([(-0.5, 0), (0.5, 0), (1.3, 0.9), (0.3, 0.9)], 0.08, "paint", YELLOW if i % 2 else "#2a2c2d").at(-4.6 + i * 1.0, 2.6, -3.36) for i in range(9)]
    return join(out)


def gear(teeth=26, R=9.2):
    out = []
    pts = []
    for i in range(teeth):
        a = 2 * np.pi / teeth
        for f, r in ((0.02, R - 1.0), (0.2, R - 0.95), (0.32, R + 0.35), (0.58, R + 0.35), (0.72, R - 0.95), (0.9, R - 1.0)):
            q = a * (i + f)
            pts.append((np.cos(q) * r, np.sin(q) * r))
    # Rim as a ring of blocks between inner and outer outlines.
    P = np.array(pts)
    ri = R - 2.0
    n = len(P)
    q = unit(P) * ri
    V = np.concatenate([np.c_[P, np.full(n, -1.1)], np.c_[P, np.full(n, 1.1)], np.c_[q, np.full(n, -1.1)], np.c_[q, np.full(n, 1.1)]])
    T = []
    for i in range(n):
        j = (i + 1) % n
        A, B, C, D = 0, n, 2 * n, 3 * n
        T += [(A + i, A + j, B + j), (A + i, B + j, B + i), (C + i, D + j, C + j), (C + i, D + i, D + j), (A + i, C + j, A + j), (A + i, C + i, C + j), (B + i, B + j, D + j), (B + i, D + j, D + i)]
    out.append(made(V, T, "steel", tint="#5b5f5c"))
    for i in range(6):
        a = np.pi / 3 * i
        c, s = np.cos(a), np.sin(a)
        out += [bar((c * 1.6, s * 1.6, 0), (c * (ri + 0.2), s * (ri + 0.2), 0), 1.4, 0.55, "steel", "#5b5f5c"), bar((c * 1.6, s * 1.6, 0), (c * (ri + 0.2), s * (ri + 0.2), 0), 0.4, 1.3, "steel", "#5b5f5c")]
    hub = join(drum(2.2, 2.8, "steel", y=-1.4, sides=20, tint="#4a4e4b", bevel=0.12), drum(1.1, 3.4, "brass", y=-1.7, sides=14, bevel=0.1)).pitch(90)
    out.append(hub)
    for i in range(8):
        a = np.pi / 4 * i
        out.append(drum(0.18, 3.0, "metal", y=-1.5, sides=6).pitch(90).at(np.cos(a) * 1.65, np.sin(a) * 1.65, 0))
    return join(out)


def gearstand():
    out = [box(4.6, 0.8, 5.4, "concrete", bevel=0.06)]
    for z in (-2.2, 2.2):
        out += [prism([(-2.0, 0.8), (2.0, 0.8), (0.8, 14.6), (-0.8, 14.6)], 0.7, "steel", GREEN).at(0, 0, z), drum(1.5, 0.9, "steel", y=-0.45, sides=18, tint="#36423c").pitch(90).at(0, 14, z)]
    out += [bar((0, 4, -2.2), (0, 4, 2.2), 0.6, 0.6, "steel", GREEN), bar((0, 8.4, -2.2), (0, 8.4, 2.2), 0.5, 0.5, "steel", GREEN)]
    return join(out)


def conveyor():
    out = []
    for z in (-1.8, 1.8):
        out += [girder((-28, 1.2, z), (28, 1.2, z), 0.4, 1.5, YELLOW)]
        out += [box(0.1, 0.9, 0.1, "steel", x, 1.9, z, 0, YELLOW) for x in np.arange(-27.5, 28, 2.75)] + [box(56, 0.08, 0.08, "steel", 0, 2.8, z, 0, YELLOW)]
    out.append(box(56, 0.12, 3.1, "canvas", y=1.7, bevel=0, tint="#2b2b2a"))
    out.append(box(56, 0.12, 3.1, "canvas", y=0.55, bevel=0, tint="#2b2b2a"))
    for x in np.arange(-27, 28, 3):
        out.append(pipe([(x, 1.5, -1.7), (x, 1.5, 1.7)], 0.16, "metal", 6))
    r = np.random.default_rng(6)
    for x in np.arange(-26, 27, 4.4):
        k = r.integers(3)
        if k == 0:
            out.append(box(1.5, 1.0, 1.5, "wood", x, 1.82, r.uniform(-0.4, 0.4), 0.03).yaw(0))
        elif k == 1:
            out += [box(2.4, 0.55, 0.9, "hot", x, 1.82, 0, 0.05, glow=1.6)]
        else:
            out += [drum(0.6, 1.2, "steel", x, 1.82, 0, 12, tint=RED)]
    for x in (-26, -9, 9, 26):
        for z in (-1.8, 1.8):
            pass
    for x in (-24, -12, 0, 12, 24):
        out += [pipe([(x, 2.0, -1.9), (x, 34 - 12, -1.9)], 0.05, "iron", 4), pipe([(x, 2.0, 1.9), (x, 34 - 12, 1.9)], 0.05, "iron", 4)]
    return join(out)


def furnace():
    a = np.radians(np.linspace(180, 0, 13))
    arc = [(6.5 * np.cos(q), 7.5 + 6.5 * np.sin(q)) for q in a]
    face = [(-13, 0), (-6.5, 0)] + arc + [(6.5, 0), (13, 0), (13, 24), (-13, 24)]
    out = [prism(face, 14, "brick", "#7d4433")]
    for z in (-7.1, 0, 7.1):
        for x in (-12.4, 12.4):
            out.append(girder((x, 0, z), (x, 24.4, z), 0.9, 0.9, "#4a5350"))
        out += [girder((-13.2, 23.6, z), (13.2, 23.6, z), 0.8, 1.0, "#4a5350"), girder((-13.2, 16, z), (13.2, 16, z), 0.7, 0.8, "#4a5350")]
    for i in range(13):
        q = np.radians(180 * (i + 0.5) / 13)
        out.append(box(0.9, 1.1, 14.6, "brick", foot=False, bevel=0.06, tint="#a55f45").roll(np.degrees(q) - 90).at(7.0 * np.cos(q), 7.5 + 7.0 * np.sin(q)))
    # Fire either side, behind bars, and glowing brick inside the arch.
    for s in (-1, 1):
        for z in (-4.4, 0, 4.4):
            out += [box(0.3, 4.4, 2.8, "hot", s * 6.42, 1.2, z, 0, glow=1.7)] + [box(0.34, 4.6, 0.18, "iron", s * 6.3, 1.1, z + k, 0) for k in (-1, -0.33, 0.33, 1)]
        for z in (-7.2, 7.2):
            out += [box(3.6, 3.0, 0.3, "hot", s * 9.8, 3.2, z, 0, glow=1.7), box(4.2, 0.4, 0.8, "iron", s * 9.8, 6.2, z, 0.05), box(4.2, 0.4, 0.8, "iron", s * 9.8, 2.8, z, 0.05)] + [box(0.2, 3.0, 0.5, "iron", s * 9.8 + k, 3.2, z, 0) for k in (-1.5, -0.9, -0.3, 0.3, 0.9, 1.5)]
    out += [drum(2.4, 12, "steel", x, 24, 2, 18, 1.8, tint="#4a5350") for x in (-7, 7)] + [pipe([(-12, 19.5, -7.9), (12, 19.5, -7.9)], 0.45, "rust", 10), pipe([(-12, 18.2, -7.9), (12, 18.2, -7.9)], 0.3, "brass", 10)]
    return join(out)


def crane():
    out = []
    for z in (-1.5, 1.5):
        out += [girder((-31, 32.4, z), (31, 32.4, z), 0.7, 2.6, YELLOW)] + [box(0.12, 2.3, 0.5, "steel", x, 31.25, z, 0, YELLOW) for x in np.arange(-30, 31, 3)]
    for s in (-1, 1):
        out += [box(1.4, 1.2, 4.6, "steel", s * 31, 29.6, 0, 0.1, "#36423c")]
    out += [box(3.6, 1.6, 3.8, "steel", y=33.7, bevel=0.12, tint=RED), drum(0.7, 3.0, "metal", y=-1.5, sides=14).pitch(90).at(0, 34.4, 0), box(2.6, 2.4, 2.4, "steel", -28, 28.6, 0, 0.1, YELLOW), box(2.7, 1.1, 2.0, "glass", -28, 29.6, 0, 0.05, glow=0.6, tint="#c98f45")]
    return join(out)


def hook():
    out = [pipe([(x, 0, z), (x, 7.4, z)], 0.05, "iron", 4) for x in (-0.6, 0.6) for z in (-0.4, 0.4)]
    out += [box(1.9, 1.6, 1.3, "steel", y=-1.5, bevel=0.15, tint=YELLOW), pipe([(0, -1.5, 0), (0, -2.4, 0), (0.75, -3.0, 0), (0.85, -3.9, 0), (0.1, -4.5, 0), (-0.7, -4.0, 0), (-0.8, -3.4, 0)], [0.24, 0.26, 0.3, 0.34, 0.32, 0.24, 0.1], "steel", 10, "#36423c")]
    return join(out)


def ladle():
    out = [
        turned([(0, 0), (2.4, 0), (2.7, 0.4), (3.1, 5.6), (3.35, 5.8), (3.3, 6.1), (2.9, 6.1), (2.8, 5.4)], "rust", 22, tint="#5d5148", sharp=50),
        turned([(2.85, 5.5), (0, 5.55)], "hot", 22, glow=2.2),
        prism([(-0.9, 0), (0.9, 0), (0.5, 1.3), (-0.5, 1.3)], 1.0, "rust", "#5d5148").pitch(-30).at(0, 4.9, -3.3),
    ]
    out += [ring(3.0, 0.16, "steel", n=24, sides=6, tint="#36423c").pitch(90).at(0, y, 0) for y in (1.6, 4.2)]
    for s in (-1, 1):
        out += [bar((s * 3.4, 4.2, 0), (s * 3.7, 8.2, 0), 0.35, 0.9, "steel", YELLOW), drum(0.5, 0.9, "metal", y=-0.45, sides=12).roll(90).at(s * 3.4, 4.2, 0)]
    out += [box(8.0, 0.8, 1.2, "steel", y=7.9, bevel=0.08, tint=YELLOW), pipe([(0, 8.6, 0), (0, 9.6, 0)], 0.2, "steel", 8)]
    return join(out)


def tank():
    out = [turned([(4.9, 0), (4.9, 11.6), (4.4, 12.8), (2.4, 13.9), (0, 14.2)], "steel", 24, tint="#8f9a94", sharp=60)]
    out += [ring(4.92, 0.09, "steel", n=24, sides=5, tint="#6d7772").pitch(90).at(0, y, 0) for y in (0.4, 3, 6, 9, 11.6)]
    out += [box(0.08, 12, 0.08, "iron", x, 0, -5.2, 0) for x in (-0.35, 0.35)] + [box(0.8, 0.05, 0.05, "iron", 0, y, -5.2, 0) for y in np.arange(0.4, 12, 0.45)]
    out += [pipe([(3, 13.2, 0), (3, 15, 0), (5.6, 15, 0), (5.6, 0, 0)], 0.3, "rust", 8), drum(1.0, 0.6, "steel", y=14.0, sides=12, tint="#6d7772"), box(2.2, 1.6, 0.1, "paint", 0, 7.4, -4.98, 0.02, RED)]
    return join(out)


def pipes():
    out = []
    for i, (y, r, m, t) in enumerate(((0.8, 0.75, "steel", "#8f9a94"), (0.7, 0.45, "brass", None), (2.3, 0.6, "rust", None), (2.35, 0.32, "steel", RED))):
        z = (-0.55, 0.75, -0.3, 0.7)[i]
        out.append(pipe([(-30, y, z), (30, y, z)], r, m, 12, t))
        for x in np.arange(-26 + i * 1.3, 30, 7):
            out.append(drum(r + 0.16, 0.3, m, y=-0.15, sides=12, tint=t).roll(90).at(x, y, z))
    for x in np.arange(-24, 25, 12):
        out += [box(0.3, 3.1, 2.5, "steel", x, -0.05, 0, 0.03, "#36423c"), ring(0.6, 0.06, "steel", n=14, sides=5, tint=RED).at(x + 3, 0.8, -1.75), pipe([(x + 3, 0.8, -1.75), (x + 3, 0.8, -1.2)], 0.07, "metal", 6)]
    out += [pipe([(x, 2.8, 0), (x, 34 - 10, 0)], 0.06, "iron", 4) for x in np.arange(-24, 25, 12)]
    return join(out)


def boiler():
    out = [drum(3.6, 15, "steel", y=-7.5, sides=26, tint="#3d4744", bevel=0.35).pitch(90).at(0, 4.6, 0), box(7.6, 1.8, 14.5, "brick", bevel=0.05)]
    for z in np.arange(-6.6, 7, 2.2):
        out.append(ring(3.64, 0.08, "brass", n=30, sides=5, z=z).at(0, 4.6, 0))
    f = [box(1.7, 1.3, 0.3, "iron", s * 1.1, 2.6, -7.65, 0.06) for s in (-1, 1)] + [box(1.1, 0.35, 0.36, "hot", s * 1.1, 2.9, -7.7, 0, glow=1.7) for s in (-1, 1)]
    f += [drum(0.42, 0.12, "paint", sides=14, tint="#f3ead2").pitch(-90).at(x, 5.8, -7.6) for x in (-1.1, 0, 1.1)] + [ring(0.44, 0.05, "brass", x, 5.8, -7.7, 14, 5) for x in (-1.1, 0, 1.1)]
    f += [box(0.05, 0.36, 0.03, "iron", x, 5.75, -7.75, 0) for x in (-1.1, 0, 1.1)]
    out += f + [drum(0.9, 1.6, "brass", 0, 8.0, -2, 16), pipe([(0, 9.4, -2), (0, 11, -2), (0, 12, -1), (0, 12, 6)], 0.4, "brass", 10), drum(0.7, 6, "rust", 0, 8, 5, 12)]
    return join(out)


def piston():
    """A steam engine's still half; the rod and beam move."""
    out = [
        box(6, 1.4, 6, "concrete", bevel=0.06), drum(2.3, 7, "steel", 0, 1.4, 0, 22, tint=GREEN), drum(2.6, 0.6, "steel", 0, 1.4, 0, 22, tint="#36423c"), drum(2.6, 0.7, "steel", 0, 8.0, 0, 22, tint="#36423c"),
        drum(0.9, 0.7, "brass", 0, 8.7, 0, 14), pipe([(2.6, 2, 0), (3, 2, 0), (3, 7.6, 0), (2.3, 7.6, 0)], 0.35, "brass", 8),
    ]
    out += [ring(2.33, 0.07, "brass", n=24, sides=5).pitch(90).at(0, y, 0) for y in (3, 4.8, 6.6)]
    for x in (-2.5, 2.5):
        for z in (-2.5, 2.5):
            out.append(drum(0.24, 14.6, "steel", x, 1.4, z, 10, tint="#36423c"))
    out += [box(6, 0.6, 6, "steel", y=15.4, bevel=0.08, tint=GREEN)]
    return join(out)


def rod():
    return join(drum(0.4, 5.6, "metal", sides=12), box(5.4, 0.7, 1.0, "steel", y=5.0, bevel=0.08, tint=RED), drum(0.7, 0.5, "brass", y=4.6, sides=12))


def crates():
    r = np.random.default_rng(2)
    out = []
    for x, y, z, w, h in ((-1.6, 0, -1, 2.4, 1.8), (1.4, 0, -0.6, 2.2, 2.0), (-0.9, 0, 1.6, 2.0, 1.6), (1.5, 0, 1.7, 1.9, 1.5), (-1.3, 1.8, -0.9, 1.9, 1.5), (1.3, 2.0, -0.4, 1.6, 1.4)):
        p = [box(w, h, w, "wood", bevel=0.02)]
        for a in (0, 90, 180, 270):
            p.append(join(box(w + 0.06, 0.2, 0.06, "wood", 0, 0, -w / 2, 0, "#a08c70"), box(w + 0.06, 0.2, 0.06, "wood", 0, h - 0.2, -w / 2, 0, "#a08c70"), bar((-w / 2, 0.2, -w / 2), (w / 2, h - 0.2, -w / 2), 0.06, 0.18, "wood", "#a08c70")).yaw(a))
        out.append(join(p).yaw(r.uniform(-14, 14)).at(x, y, z))
    out += [drum(0.55, 1.5, "steel", x, 0, z, 14, tint=t) for x, z, t in ((3.2, -1.6, RED), (3.4, 0.2, "#2f5a6b"), (-3.3, 0.6, "#2f5a6b"))]
    return join(out)


def chimney():
    out = [box(8.4, 4, 8.4, "brick", bevel=0.06), box(8.9, 0.5, 8.9, "concrete", y=4, bevel=0.06), turned([(3.5, 4.4), (2.4, 44)], "brick", 22), turned([(2.45, 43), (3.0, 44), (3.0, 45.2), (2.5, 46.2), (1.9, 46.2), (1.8, 44)], "brick", 22, tint="#7d4433")]
    out += [ring(3.5 - 1.1 * (y - 4.4) / 39.6 + 0.04, 0.09, "iron", n=22, sides=5).pitch(90).at(0, y, 0) for y in np.arange(9, 43, 6)]
    return join(out)


M = {
    "bay": (bay(), {"floor": False, "longest": 5, "reach": 7}), "endwall": (endwall(), {"longest": 5}), "press": press(), "press-ram": (ram(), {"floor": False}), "gear": (gear(), {"floor": False}), "gearstand": gearstand(),
    "conveyor": (conveyor(), {"floor": False, "longest": 5}), "furnace": furnace(), "crane": (crane(), {"floor": False, "longest": 5}), "crane-hook": (hook(), {"floor": False}), "ladle": (ladle(), {"floor": False}), "tank": tank(),
    "pipes": (pipes(), {"floor": False, "longest": 5}), "boiler": boiler(), "piston": piston(), "piston-rod": (rod(), {"floor": False}), "crates": crates(), "chimney": chimney(),
}
if __name__ == "__main__":
    finish(M, sys.argv[1])

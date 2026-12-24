"""The seaside town of Saltmouth: python town.py <out.glb>"""

import sys

from kit import *

rng = np.random.default_rng(8)
WHITE = "#ece8dc"


def window(w, h, x, y, z, lit, frame=WHITE, bars=(1, 2), sill=True, arch=False):
    """A sash window on a wall facing -z: frame, panes set back, sill and lintel."""
    g = 1.0 if lit else 0.0
    out = [
        box(w, h, 0.04, "glass", x, y, z + 0.04, bevel=0, glow=g, tint="#c98f45" if lit else None),
        box(0.09, h + 0.1, 0.14, "paint", x - w / 2, y - 0.05, z - 0.02, 0.015, frame),
        box(0.09, h + 0.1, 0.14, "paint", x + w / 2, y - 0.05, z - 0.02, 0.015, frame),
        box(w, 0.09, 0.14, "paint", x, y - 0.05, z - 0.02, 0.015, frame),
        box(w, 0.09, 0.14, "paint", x, y + h - 0.04, z - 0.02, 0.015, frame),
        box(w, 0.07, 0.1, "paint", x, y + h * 0.5, z, 0.01, frame),
    ]
    for i in range(1, bars[0] + 1):
        out.append(box(0.04, h, 0.07, "paint", x - w / 2 + w * i / (bars[0] + 1), y, z + 0.01, 0, frame))
    if sill:
        out.append(box(w + 0.35, 0.12, 0.32, "trim", x, y - 0.18, z - 0.1, 0.02, "#d8d2c2"))
        out.append(box(w + 0.3, 0.22, 0.12, "trim", x, y + h + 0.05, z - 0.02, 0.02, "#d8d2c2"))
    return join(out)


def side_windows(w, d, rows, xs, seed):
    r = np.random.default_rng(seed)
    out = []
    for y, h in rows:
        for x in xs:
            out.append(window(0.9, h, x, y, -d / 2, r.random() < 0.45))
    back = join([window(0.9, h, x, y, -d / 2, r.random() < 0.4) for y, h in rows for x in xs]).yaw(180)
    return join(out, back)


def gable(w, d, y, rise, mat, wall, tint=None, over=0.35, wtint=None):
    """A pitched roof with its ridge along x, gable walls and barge boards."""
    a = np.arctan2(rise, d / 2)
    L = np.hypot(rise, d / 2) + over
    out = [prism([(-d / 2, 0), (d / 2, 0), (0, rise)], 0.25, wall, wtint).yaw(90).at(s * (w / 2 - 0.125), y) for s in (-1, 1)]
    for s in (-1, 1):
        slab = box(w + 0.5, 0.16, L, mat, bevel=0.03, tint=tint, foot=False)
        slab = slab.at(0, 0.1, L / 2 - 0.0).pitch(np.degrees(a)).at(0, y + rise, 0)
        out.append(slab if s > 0 else slab.turn(np.diag([1, 1, -1])))
        # Rows of tiles catch the light.
        for k in range(1, int(L / 0.55)):
            q = k * 0.55
            p = box(w + 0.5, 0.05, 0.12, mat, bevel=0.01, tint=tint, foot=False).pitch(np.degrees(a)).at(0, y + rise - np.sin(a) * q + 0.19 * np.cos(a), s * np.cos(a) * q + 0) if s > 0 else None
            if p is not None:
                out += [p, p.turn(np.diag([1, 1, -1]))]
    out.append(pipe([(-w / 2 - 0.25, y + rise + 0.2, 0), (w / 2 + 0.25, y + rise + 0.2, 0)], 0.13, mat, 6, tint))
    for s in (-1, 1):
        out.append(pipe([(-w / 2 - 0.3, y - 0.12, s * (d / 2 + over * 0.8)), (w / 2 + 0.3, y - 0.12, s * (d / 2 + over * 0.8))], 0.09, "paint", 6, "#4a4f52"))
    return join(out)


def chimney(x, y, z, h=2.6, pots=2):
    out = [box(1.3, h, 0.75, "brick", x, y, z, 0.03), box(1.5, 0.2, 0.95, "stone", x, y + h, z, 0.03)]
    for i in range(pots):
        out.append(drum(0.17, 0.6, "tile", x - 0.3 + 0.6 * i, y + h + 0.2, z, 8, 0.13))
    return join(out)


def door(x, z, tint, steps=2):
    out = [
        box(1.15, 2.3, 0.1, "wood", x, 0.3, z - 0.0, 0.02, tint),
        box(1.5, 0.5, 0.35, "trim", x, 2.75, z - 0.1, 0.04, "#d8d2c2"),
        box(0.16, 2.6, 0.24, "trim", x - 0.68, 0.2, z - 0.05, 0.02, "#d8d2c2"),
        box(0.16, 2.6, 0.24, "trim", x + 0.68, 0.2, z - 0.05, 0.02, "#d8d2c2"),
        box(0.7, 0.45, 0.06, "glass", x, 1.75, z - 0.05, 0.01, glow=1, tint="#c98f45"),
        ball(0.05, "brass", x + 0.42, 1.25, z - 0.09, 5),
    ]
    for i in range(steps):
        out.append(box(1.7, 0.17, 0.4 * (steps - i), "stone", x, 0.17 * i, z - 0.2 * (steps - i), 0.02))
    return join(out)


def terrace(wall, roof, trim, seed):
    w, h, d = 7, 9.8, 9
    xs = (-2.1, 0.0, 2.1)
    out = [
        box(w, h, d, wall[0], tint=wall[1], bevel=0.05),
        box(w + 0.16, 0.9, d + 0.16, "stone", bevel=0.04, tint="#a9a293"),
        box(w + 0.3, 0.3, d + 0.3, "trim", y=h - 0.35, bevel=0.05, tint="#d8d2c2"),
        box(w + 0.12, 0.16, d + 0.12, "trim", y=3.5, bevel=0.03, tint="#d8d2c2"),
        gable(w, d, h - 0.1, 3.1, roof[0], wall[0], roof[1], wtint=wall[1]),
        chimney(w / 2 - 0.9, h + 0.9, 0.4),
        side_windows(w, d, ((4.2, 1.7), (7.1, 1.5)), xs, seed),
        door(-1.9, -d / 2, trim),
    ]
    # A bay window by the door.
    for a, x in ((0, 1.35), (-38, 2.6), (38, 0.1)):
        out.append(window(1.05, 1.7, 0, 1.25, 0, x > 1, sill=False).yaw(a).at(x, 0, -d / 2 - (0.85 if a == 0 else 0.45)))
    out += [box(2.9, 1.2, 0.8, wall[0], 1.35, 0, -d / 2 - 0.35, 0.05, wall[1]), box(3.2, 0.22, 1.2, roof[0], 1.35, 3.05, -d / 2 - 0.5, 0.05, roof[1])]
    # Dormer.
    out += [box(1.5, 1.5, 1.6, wall[0], -0.8, h + 0.5, -d / 2 + 1.9, 0.03, wall[1]), window(0.8, 0.9, -0.8, h + 0.75, -d / 2 + 1.1, True, sill=False), box(1.8, 0.14, 1.9, roof[0], -0.8, h + 2.0, -d / 2 + 1.8, 0.03, roof[1])]
    out.append(pipe([(w / 2 - 0.25, 0.2, -d / 2 - 0.12), (w / 2 - 0.25, h - 0.2, -d / 2 - 0.12)], 0.06, "paint", 6, "#3f4447"))
    return join(out)


def villa():
    w, h, d = 9, 8.4, 9
    t = "#dfe6e2"
    out = [
        box(w, h, d, "siding", tint=t, bevel=0.05),
        box(w + 0.2, 0.8, d + 0.2, "brick", bevel=0.04),
        gable(w, d, h - 0.1, 3.0, "tile", "siding", wtint=t),
        chimney(-w / 2 + 1, h + 0.8, 0.6),
        side_windows(w, d, ((1.5, 1.6), (5.2, 1.6)), (-3.2, 3.2), 21),
        side_windows(w, d, ((5.2, 1.6),), (-1.05, 1.05), 22),
        door(0, -d / 2, "#2f5d63"),
    ]
    # Veranda with turned posts and a balcony rail.
    out.append(box(w, 0.18, 2.0, "wood", 0, 3.35, -d / 2 - 0.9, 0.03, "#d9d5c8"))
    out.append(box(w + 0.3, 0.12, 2.3, "tile", 0, 3.55, -d / 2 - 0.95, 0.03))
    out.append(box(w, 0.3, 2.0, "wood", 0, 0, -d / 2 - 0.9, 0.03))
    for x in np.linspace(-w / 2 + 0.2, w / 2 - 0.2, 5):
        out.append(turned([(0.1, 0.3), (0.1, 1.0), (0.06, 1.2), (0.08, 2.6), (0.13, 3.2), (0.13, 3.35)], "paint", 8, x, 0, -d / 2 - 1.75, tint=WHITE))
    for x in np.arange(-w / 2 + 0.3, w / 2, 0.38):
        if abs(x) > 1.0:
            out.append(box(0.06, 0.8, 0.06, "paint", x, 0.35, -d / 2 - 1.75, 0, WHITE))
    for s in (-1, 1):
        out.append(box(w / 2 - 1, 0.08, 0.12, "paint", s * (w / 4 + 0.45), 1.15, -d / 2 - 1.75, 0.02, WHITE))
    return join(out)


def hotel():
    w, h, d = 16, 17, 12
    c = "#e3d3b4"
    out = [
        box(w, h, d, "plaster", tint=c, bevel=0.06),
        box(w + 0.3, 3.9, d + 0.3, "stone", bevel=0.06, tint="#cfc6b2"),
        box(w + 0.5, 0.35, d + 0.5, "trim", y=3.9, bevel=0.06, tint="#e4dccb"),
        box(w + 0.7, 0.5, d + 0.7, "trim", y=h - 0.4, bevel=0.1, tint="#e4dccb"),
        side_windows(w, d, ((5.2, 2.0), (8.8, 1.9), (12.6, 1.7)), np.linspace(-6.4, 6.4, 6), 31),
    ]
    # Mansard roof with dormers.
    a, b = (w / 2 + 0.2, d / 2 + 0.2), (w / 2 - 1.7, d / 2 - 1.7)
    v = [(-a[0], 0, -a[1]), (a[0], 0, -a[1]), (a[0], 0, a[1]), (-a[0], 0, a[1]), (-b[0], 3.6, -b[1]), (b[0], 3.6, -b[1]), (b[0], 3.6, b[1]), (-b[0], 3.6, b[1])]
    t = []
    for i in range(4):
        k = (i + 1) % 4
        t += [(i, 4 + i, 4 + k), (i, 4 + k, k)]
    t += [(4, 7, 6), (4, 6, 5)]
    out.append(made(np.array(v) + [0, h, 0], t, "slate"))
    out.append(box(2 * b[0] + 0.4, 0.3, 2 * b[1] + 0.4, "stone", y=h + 3.5, bevel=0.05))
    for x in np.linspace(-5.4, 5.4, 4):
        for s in (1, -1):
            q = join(box(1.5, 2.1, 1.6, "trim", x, h + 0.5, -d / 2 + 0.9, 0.04, "#e4dccb"), window(0.95, 1.4, x, h + 0.8, -d / 2 + 0.1, rng.random() < 0.5, sill=False), box(1.8, 0.2, 1.9, "slate", x, h + 2.6, -d / 2 + 0.9, 0.05))
            out.append(q if s > 0 else q.yaw(180))
    # Shopfront arcade and balconies.
    for x in np.linspace(-6.4, 6.4, 6):
        out.append(window(1.9, 2.5, x, 0.8, -d / 2 - 0.16, True, "#3a3026", (2, 1), sill=False))
        for y in (5.0, 8.6):
            out.append(box(1.7, 0.12, 0.7, "stone", x, y - 0.15, -d / 2 - 0.35, 0.02))
            for k in np.linspace(-0.75, 0.75, 7):
                out.append(box(0.035, 0.85, 0.035, "iron", x + k, y, -d / 2 - 0.65, 0))
            out.append(box(1.6, 0.05, 0.06, "iron", x, y + 0.85, -d / 2 - 0.65, 0.01))
    awn = sheet(lambda u, v: np.stack([(u - 0.5) * 14, 3.75 - v * 0.9 - 0.25 * v**2, -d / 2 - 0.2 - v * 1.9], 1), 14, 4, "canvas", "#b5463c", both=True)
    out.append(awn)
    out += [chimney(-5, h + 3.6, 1.5, 2, 3), chimney(5, h + 3.6, 1.5, 2, 3)]
    return join(out)


def shop():
    w, h, d = 8, 6.8, 8
    out = [
        box(w, h, d, "brick", bevel=0.05, tint="#8f5f4c"),
        box(w + 0.1, 3.2, 0.5, "paint", 0, 0, -d / 2 - 0.1, 0.04, "#2e4d44"),
        window(2.4, 1.9, -2.1, 0.75, -d / 2 - 0.36, True, "#e3c87c", (2, 1), sill=False),
        window(2.4, 1.9, 2.1, 0.75, -d / 2 - 0.36, True, "#e3c87c", (2, 1), sill=False),
        door(0, -d / 2 - 0.34, "#2e4d44", 1),
        box(w + 0.3, 0.7, 0.45, "paint", 0, 3.2, -d / 2 - 0.2, 0.05, "#e3c87c"),
        side_windows(w, d, ((4.5, 1.5),), (-2.4, 0, 2.4), 41),
        box(w + 0.4, 0.9, d + 0.4, "stone", y=h - 0.5, bevel=0.06, tint="#cfc6b2"),
        box(w - 0.4, 0.1, d - 0.4, "asphalt", y=h + 0.42, bevel=0),
        chimney(2.6, h, 1.4, 1.8, 2),
    ]
    for i in range(10):
        c = "#d8b13f" if i % 2 else "#efe7d6"
        x = -4 + 0.8 * (i + 0.5)
        out.append(sheet(lambda u, v, x=x: np.stack([x + (u - 0.5) * 0.8, 3.2 - v * 0.8 - 0.2 * v**2, -d / 2 - 0.35 - v * 1.6], 1), 1, 4, "canvas", c, both=True))
    return join(out)


def clock(r, z, y=0.0):
    out = [drum(r, 0.18, "paint", sides=28, tint="#f3ead2", bevel=0.02).pitch(-90), ring(r, 0.13, "brass", n=28).at(0, 0, -0.18)]
    for i in range(12):
        a = np.pi * i / 6
        out.append(box(0.09, 0.34 if i % 3 else 0.5, 0.05, "iron", 0, r * 0.68, -0.2, 0.01).roll(np.degrees(a)))
    out += [box(0.14, r * 0.62, 0.05, "iron", 0, -0.2, -0.26, 0.01).roll(48), box(0.1, r * 0.85, 0.05, "iron", 0, -0.2, -0.3, 0.01).roll(-62)]
    return join(out).at(0, y, z)


def clocktower():
    out = [
        box(7, 30, 7, "stone", bevel=0.08),
        box(7.9, 2.2, 7.9, "stone", bevel=0.12, tint="#8f8879"),
    ]
    for y in (9, 19, 28.6):
        out.append(box(7.7, 0.5, 7.7, "trim", y=y, bevel=0.1, tint="#c7bda9"))
    q = [clock(2.3, -3.62, 24.2)]
    for y in (4.2, 12.2):
        q += [prism([(-0.7, 0), (0.7, 0), (0.7, 2.6), (0.4, 3.3), (0, 3.6), (-0.4, 3.3), (-0.7, 2.6)], 0.1, "glass", "#c98f45", glow=1).at(0, y, -3.52)]
        q += [box(0.3, 3.2, 0.4, "trim", s * 0.95, y - 0.2, -3.6, 0.05, "#c7bda9") for s in (-1, 1)] + [box(2.6, 0.3, 0.5, "trim", 0, y - 0.35, -3.6, 0.05, "#c7bda9")]
    for s in (-1, 1):
        q.append(box(1.2, 28, 0.5, "stone", s * 3.1, 0.4, -3.55, 0.08, "#b8ae9b"))
    q = join(q)
    out += [q.yaw(a) for a in (0, 90, 180, 270)]
    # Belfry: four corners, arches, a bell and a spire.
    for sx in (-1, 1):
        for sz in (-1, 1):
            out += [box(1.0, 5.2, 1.0, "stone", sx * 2.4, 29, sz * 2.4, 0.08), turned([(0, 0), (0.55, 0), (0, 2.2)], "slate", 4, sx * 2.9, 30, sz * 2.9)]
    out += [box(6.2, 0.5, 6.2, "trim", y=34, bevel=0.1, tint="#c7bda9"), turned([(4.2, 34.4), (2.4, 36.2), (1.1, 39.5), (0.12, 44)], "slate", 8, tint="#4f6a68"), ball(0.35, "brass", 0, 44.2, 0, 8), box(0.05, 1.8, 0.05, "brass", y=44.4)]
    out.append(turned([(0, 1.9), (0.35, 1.85), (0.55, 1.2), (0.75, 0.5), (1.1, 0), (1.0, 0), (0.6, 0.6)], "brass", 16, 0, 30.6, 0, tint="#8a6a35"))
    return join(out)


def towngate():
    # Opening 15 wide, 14 high, with a round head; two drum towers.
    a = np.radians(np.linspace(180, 0, 17))
    arc = [(7.5 * np.cos(q), 7 + 7 * np.sin(q)) for q in a]
    face = [(-15, 0), (-7.5, 0)] + arc + [(7.5, 0), (15, 0), (15, 19), (-15, 19)]
    out = [prism(face, 6, "stone")]
    for i in range(15):
        q = np.radians(180 * (i + 0.5) / 15)
        out.append(box(0.75, 1.35, 6.5, "trim", foot=False, bevel=0.07, tint="#c7bda9").roll(np.degrees(q) - 90).at(8.05 * np.cos(q), 7 + 7.55 * np.sin(q)))
    out.append(box(31, 0.5, 6.9, "trim", y=16.4, bevel=0.1, tint="#c7bda9"))
    for x in np.arange(-14, 14.1, 2):
        if abs(x) < 8:
            for z in (-2.7, 2.7):
                out.append(box(1.1, 1.3, 0.7, "stone", x, 19, z, 0.06))
    for s in (-1, 1):
        x = s * 11
        out += [
            drum(3.6, 25, "stone", x, 0, 0, 20, 3.35),
            drum(4.1, 1.6, "stone", x, 0, 0, 20, 3.7, tint="#8f8879"),
            drum(3.85, 0.7, "trim", x, 24.6, 0, 20, tint="#c7bda9"),
            turned([(4.0, 25.2), (2.2, 29), (0.1, 33.5)], "slate", 20, x),
            ball(0.25, "brass", x, 33.6, 0, 6),
        ]
        for y in (6, 13, 20):
            for z in (-1, 1):
                out.append(box(0.55, 2.0, 0.3, "glass", x, y, z * 3.45, 0, glow=1, tint="#c98f45"))
                out.append(box(1.1, 0.3, 0.6, "trim", x, y + 2.0, z * 3.45, 0.04, "#c7bda9"))
        flag = sheet(lambda u, v, x=x: np.stack([x + u * 2.6, 36.2 - v * 1.3 + 0.12 * np.sin(u * 7), 0.25 * np.sin(u * 5)], 1), 10, 3, "canvas", "#b5463c" if s > 0 else "#2f6b74", both=True)
        out += [flag, pipe([(x, 33, 0), (x, 36.6, 0)], 0.06, "brass", 6)]
    return join(out)


def pier():
    # Ten metres long, twelve wide, deck at seven.
    out = [box(12, 0.35, 10, "wood", y=7.4, bevel=0.02)]
    for z in np.arange(-4.75, 5, 0.5):
        out.append(box(12.1, 0.06, 0.44, "wood", 0, 7.75, z, 0.015, ["#9a8468", "#8a7358", "#a08c70"][int(z * 2) % 3]))
    for x in (-5.4, 0, 5.4):
        out.append(box(0.35, 0.5, 10, "wood", x, 6.95, 0, 0.03, "#6d5a45"))
    for x in (-4.5, 4.5):
        for z in (-3.4, 3.4):
            out += [drum(0.34, 9.4, "rust", x, -2.4, z, 10, tint="#5d5a52"), drum(0.46, 0.4, "rust", x, 6.5, z, 10, tint="#5d5a52")]
        out += [pipe([(x, 0.6, -3.4), (x, 6.4, 3.4)], 0.07, "rust", 6, "#5d5a52"), pipe([(x, 6.4, -3.4), (x, 0.6, 3.4)], 0.07, "rust", 6, "#5d5a52")]
    for z in (-3.4, 3.4):
        out += [pipe([(-4.5, 1.2, z), (4.5, 6.4, z)], 0.07, "rust", 6, "#5d5a52"), pipe([(4.5, 1.2, z), (-4.5, 6.4, z)], 0.07, "rust", 6, "#5d5a52"), box(9.4, 0.3, 0.25, "rust", 0, 6.7, z, 0.02, "#5d5a52")]
    for s in (-1, 1):
        x = s * 5.85
        for z in np.arange(-5, 5.1, 2.5):
            out.append(turned([(0.09, 7.8), (0.09, 8.1), (0.05, 8.2), (0.05, 8.75), (0.1, 8.85), (0, 9.0)], "paint", 6, x, 0, z, tint=WHITE))
        for y in (8.25, 8.75):
            out.append(box(0.07, 0.07, 10, "paint", x, y, 0, 0.01, WHITE))
        for z in np.arange(-3.75, 5, 2.5):
            out.append(ring(0.24, 0.025, "paint", n=12, sides=4, tint=WHITE).yaw(90).at(x, 8.52, z))
    out += [lamp().at(-5.3, 7.8, 0).scale(1)]
    return join(out)


def lamp(h=5.2):
    out = [
        turned([(0.28, 0), (0.28, 0.25), (0.16, 0.5), (0.12, 1.2), (0.07, 1.4), (0.055, h - 0.7), (0.12, h - 0.6), (0.05, h - 0.45)], "iron", 10, tint="#24473f"),
        box(1.0, 0.05, 0.05, "iron", y=h - 1.0, bevel=0.01, tint="#24473f"),
        turned([(0.12, h - 0.45), (0.24, h)], "lamp", 6, glow=1),
        turned([(0.32, h), (0.1, h + 0.25), (0.03, h + 0.5)], "iron", 6, tint="#24473f"),
    ]
    return join(out)


def pavilion():
    out = [box(15, 0.5, 15, "wood", y=7.7, bevel=0.05)]
    q = [window(1.7, 3.2, x, 9.2, -6.2, True, WHITE, (1, 2), sill=False) for x in np.linspace(-4.8, 4.8, 5)]
    q += [box(0.35, 5.6, 0.35, "paint", x, 8.2, -7.1, 0.05, WHITE) for x in np.linspace(-7, 7, 7)]
    q += [prism([(0.25, 0), (1.1, 0), (0.25, -1.0)], 0.12, "paint", WHITE).at(x, 13.6, -7.1) for x in np.linspace(-7, 4.7, 6)]
    q = join(q)
    out += [q.yaw(a) for a in (0, 90, 180, 270)]
    out += [
        box(12.4, 5.8, 12.4, "siding", y=8, bevel=0.05, tint="#dfe9e4"),
        box(15.4, 0.6, 15.4, "paint", y=13.7, bevel=0.1, tint=WHITE),
        turned([(9.6, 14.3), (5.4, 15.6)], "sheet", 4, tint="#4f7f7c").yaw(45),
        drum(5.0, 1.8, "siding", 0, 15.2, 0, 24, tint="#dfe9e4"),
        turned([(5.3, 16.9), (5.2, 18.2), (4.4, 20.0), (2.8, 21.5), (1.0, 22.4), (0.9, 23.2), (0.6, 23.4), (0, 24.6)], "sheet", 24, tint="#4f7f7c", sharp=50),
    ]
    for i in range(24):
        a = 2 * np.pi * i / 24
        out.append(box(0.5, 1.1, 0.06, "glass", 0, 15.5, -5.02, 0, glow=1, tint="#c98f45").yaw(np.degrees(a)))
    out.append(ball(0.3, "brass", 0, 24.8, 0, 8))
    return join(out)


def ferris():
    """The still part: two A frames. The wheel is its own model."""
    out = [box(7, 0.5, 9, "concrete", bevel=0.05)]
    for s in (-1, 1):
        z = s * 2.3
        for x in (-5.5, 5.5):
            out.append(bar((x, 0.3, z * 1.5), (0, 21, z * 0.75), 0.55, 0.7, "steel", WHITE))
            for k in range(1, 7):
                p = np.array([x, 0.3, z * 1.5]) * (1 - k / 7) + np.array([0, 21, z * 0.75]) * k / 7
                out.append(ball(0.13, "lamp", p[0], p[1], p[2] + s * 0.42, 5, glow=1))
        for y in (0.33, 0.6):
            out.append(bar((-5.5 * (1 - y), 21 * y, z * (1.5 - 0.75 * y)), (5.5 * (1 - y), 21 * y, z * (1.5 - 0.75 * y)), 0.3, 0.3, "steel", WHITE))
    out += [drum(0.8, 5.0, "steel", sides=16, tint="#b5463c").pitch(90).at(0, 21, -2.5)]
    return join(out)


def wheel():
    R = 17.2
    out = []
    for z in (-0.95, 0.95):
        out += [ring(R, 0.17, "steel", z=z, n=64, sides=6, tint=WHITE), ring(R - 1.7, 0.1, "steel", z=z, n=64, sides=5, tint=WHITE), ring(6, 0.1, "steel", z=z, n=32, sides=5, tint=WHITE), ring(1.4, 0.25, "steel", z=z, n=20, sides=6, tint="#b5463c")]
        for i in range(16):
            a = 2 * np.pi * i / 16
            c, s = np.cos(a), np.sin(a)
            out.append(bar((c * 1.3, s * 1.3, z), (c * R, s * R, z), 0.13, 0.13, "steel", WHITE, 0))
            b = a + np.pi / 16
            out.append(bar((np.cos(b) * R, np.sin(b) * R, z), (c * (R - 1.7), s * (R - 1.7), z), 0.08, 0.08, "steel", WHITE, 0))
            out.append(ball(0.15, "lamp", np.cos(b) * R, np.sin(b) * R, z * 1.25, 4, glow=1))
            out.append(ball(0.12, "lamp", c * R * 0.62, s * R * 0.62, z * 1.2, 4, glow=1))
    for i in range(16):
        a = 2 * np.pi * i / 16
        out.append(pipe([(np.cos(a) * R, np.sin(a) * R, -1.1), (np.cos(a) * R, np.sin(a) * R, 1.1)], 0.1, "steel", 6, "#b5463c"))
    return join(out)


def gondola():
    c = "#ffffff"
    out = [
        turned([(0, -2.5), (0.7, -2.45), (0.95, -2.1), (1.0, -1.5), (0.95, -1.5), (0.88, -2.0), (0.65, -2.3), (0, -2.35)], "paint", 12, tint=c),
        turned([(1.15, -0.45), (0.7, -0.2), (0, -0.05)], "canvas", 12, tint="#efe7d6"),
        turned([(0, -0.1), (0.68, -0.24), (1.12, -0.48)], "canvas", 12, tint="#efe7d6"),
        ring(0.98, 0.05, "brass", n=16, sides=5).pitch(90).at(0, -1.5, 0),
    ]
    for i in range(4):
        a = np.pi / 4 + np.pi / 2 * i
        out.append(pipe([(np.cos(a) * 0.95, -1.5, np.sin(a) * 0.95), (np.cos(a) * 0.95, -0.4, np.sin(a) * 0.95)], 0.035, "brass", 5))
    return join(out)


def helter():
    out = [
        drum(4.2, 1.0, "stone", sides=20, tint="#a9a293"),
        turned([(3.3, 1), (2.7, 14), (2.0, 21)], "siding", 20, tint="#f0ead9"),
    ]
    # Painted stripes and the slide winding down.
    for i in range(10):
        a0 = 36 * i
        out.append(turned([(3.33, 1), (2.73, 14), (2.03, 21)], "siding", 2, tint="#b5463c", arc=(a0, a0 + 18)))
    n = 90
    u = np.linspace(0, 1, n)
    a = u * 3.2 * 2 * np.pi
    y = 20.5 - u * 19
    r = 2.1 + 1.15 * (1 - y / 20.5) + 0.1
    P = lambda k, h: np.stack([np.cos(a) * (r + k), y + h, np.sin(a) * (r + k)], 1)
    strips = [((0.0, 0.0), (1.25, 0.0)), ((1.25, 0.0), (1.32, 0.55)), ((1.4, 0.55), (1.33, -0.1)), ((1.33, -0.1), (0, -0.25))]
    for k, (p, q) in enumerate(strips):
        A, B = P(*p), P(*q)
        V = np.concatenate([A, B])
        T = []
        for i in range(n - 1):
            T += [(i, n + i, n + i + 1), (i, n + i + 1, i + 1)]
        m = made(V, T, "sheet" if k == 0 else "paint", None, None, "#c9b27a" if k == 0 else "#2f6b74")
        out += [m, Part(m.v, m.t[:, ::-1], -m.n, m.uv, m.col, m.mat)]
    for i in range(0, n, 3):
        q = P(1.36, 0.6)[i]
        out.append(ball(0.09, "lamp", *q, 4, glow=1))
    out += [
        drum(2.5, 0.35, "paint", 0, 21, 0, 20, tint="#2f6b74"),
        turned([(1.7, 21.3), (1.7, 23.2)], "siding", 8, tint="#f0ead9"),
        turned([(2.7, 23.1), (1.4, 24.6), (0.15, 27.2)], "canvas", 12, tint="#b5463c"),
        turned([(0, 23.2), (2.65, 23.08)], "canvas", 12, tint="#b5463c"),
        pipe([(0, 27, 0), (0, 28.8, 0)], 0.06, "brass", 6),
        sheet(lambda u, v: np.stack([u * 1.7, 28.7 - v * 0.8 * (1 - u * 0.6) - u * 0.2, 0.2 * np.sin(u * 6)], 1), 8, 2, "canvas", "#e0b33c", both=True),
    ]
    for i in range(6):
        t = 60 * i
        out.append(box(0.8, 1.3, 0.1, "glass", 0, 21.5, -1.62, 0, glow=1, tint="#c98f45").yaw(t))
    return join(out)


def carousel():
    out = [drum(7.6, 0.6, "wood", sides=28, tint="#b5463c"), drum(7.3, 0.1, "wood", y=0.6, sides=28), drum(1.6, 4.4, "paint", y=0.6, sides=12, tint="#e0b33c")]
    for i in range(12):
        q = "#b5463c" if i % 2 else "#efe7d6"
        a = (30 * i, 30 * i + 30)
        out += [turned([(7.9, 5.0), (4.2, 6.7), (0.4, 9.0)], "canvas", 3, tint=q, arc=a), turned([(7.9, 4.2), (7.95, 5.0)], "paint", 3, tint="#efe7d6" if i % 2 else "#2f6b74", arc=a)]
        b = np.radians(30 * i + 15)
        out.append(ball(0.12, "lamp", np.cos(b) * 8.0, 4.7, np.sin(b) * 8.0, 5, glow=1))
    out += [turned([(0, 5.2), (7.85, 4.9)], "wood", 28, tint="#efe7d6"), ball(0.4, "brass", 0, 9.2, 0, 8)]
    h = horse()
    for i in range(12):
        r = 6.2 if i % 2 else 4.2
        y = 1.3 + 0.5 * ((i * 5) % 3) / 2
        out.append(join(h.tint(["#efe7d6", "#6d4a35", "#3a3d40", "#c9b27a"][i % 4]), pipe([(0, -0.9, 0), (0, 3.6, 0)], 0.04, "brass", 6), box(0.5, 0.12, 0.6, "canvas", 0, 0.42, 0.05, 0.05, "#b5463c")).at(r, y, 0).yaw(30 * i))
    return join(out)


def horse():
    m = "paint"
    out = [
        ball(0.36, m, n=7).scale(0.8, 0.95, 1.9),
        pipe([(0, 0.1, -0.5), (0, 0.55, -0.85), (0, 0.85, -0.95)], [0.26, 0.19, 0.15], m, 8),
        pipe([(0, 0.92, -0.9), (0, 0.62, -1.3)], [0.17, 0.09], m, 8),
        pipe([(0, 0.15, 0.6), (0, 0.05, 0.95), (0, -0.4, 1.05)], [0.05, 0.1, 0.03], m, 6),
    ]
    for x, z, k in ((-0.16, -0.5, -0.45), (0.16, -0.5, -0.25), (-0.16, 0.5, 0.4), (0.16, 0.5, 0.55)):
        out.append(pipe([(x, -0.1, z), (x, -0.45, z + k * 0.7), (x, -0.8, z + k * 0.35)], [0.12, 0.07, 0.055], m, 6))
    return join(out)


def bigtop():
    out = []
    n = 16
    for i in range(n):
        q = "#b5463c" if i % 2 else "#efe7d6"
        arc = (360 / n * i, 360 / n * (i + 1))
        out += [
            turned([(12.6, 0), (12.6, 4.6)], "canvas", 3, tint=q, arc=arc),
            turned([(13.0, 4.2), (12.8, 5.0), (9.4, 7.0), (6.0, 9.4), (3.2, 12.2), (1.2, 15.4), (0.3, 16.6)], "canvas", 3, tint=q, arc=arc, sharp=80),
        ]
        a = np.radians(360 / n * i)
        out.append(pipe([(np.cos(a) * 12.8, 4.9, np.sin(a) * 12.8), (np.cos(a) * 15.6, 0, np.sin(a) * 15.6)], 0.03, "canvas", 4))
        out.append(ball(0.13, "lamp", np.cos(a) * 12.95, 5.0, np.sin(a) * 12.95, 4, glow=1))
    out += [pipe([(0, 16, 0), (0, 19.5, 0)], 0.08, "brass", 6), sheet(lambda u, v: np.stack([u * 2.6, 19.4 - v * 1.3 * (1 - u * 0.5) - u * 0.3, 0.3 * np.sin(u * 6)], 1), 8, 2, "canvas", "#2f6b74", both=True)]
    out.append(join(box(3.6, 3.9, 0.4, "canvas", 0, 0, -12.7, 0.05, "#2f6b74"), box(2.6, 3.4, 0.45, "canvas", 0, 0, -12.75, 0.05, "#1d2326"), box(4.4, 0.8, 0.5, "paint", 0, 3.9, -12.8, 0.08, "#e0b33c")))
    return join(out)


def lighthouse(rock=False):
    out = [drum(4.3, 1.4, "stone", sides=24, tint="#8f8879")]
    # White with two red bands.
    rows = [(3.9, 1.4), (3.55, 8), (3.3, 13.5), (3.0, 19), (2.75, 24.5), (2.6, 29)]
    for i, (p, q) in enumerate(zip(rows, rows[1:])):
        out.append(turned([p, q], "plaster", 24, tint="#b5463c" if i in (1, 3) else "#efece2"))
    for i, y in enumerate((5, 11, 17, 23)):
        out.append(join(box(0.7, 1.4, 0.3, "glass", 0, y, -(3.75 - y * 0.042), 0, glow=1, tint="#c98f45"), box(1.1, 0.2, 0.5, "stone", 0, y - 0.2, -(3.75 - y * 0.042), 0.03)).yaw(75 * i))
    out += [
        turned([(2.6, 28.8), (3.6, 29.6), (3.6, 30.0), (0, 30.0)], "trim", 24, tint="#d8d2c2"),
        turned([(1.8, 30), (1.8, 31)], "plaster", 16, tint="#b5463c"),
        turned([(1.7, 31), (1.7, 33.6)], "lamp", 12, tint="#fff2cf", glow=1),
        turned([(2.2, 33.5), (1.9, 34.0), (1.1, 34.9), (0.25, 35.4), (0.3, 35.8), (0, 36.1)], "sheet", 16, tint="#b5463c"),
        ring(3.45, 0.04, "iron", n=24, sides=5).pitch(90).at(0, 31.0, 0), ring(3.45, 0.03, "iron", n=24, sides=5).pitch(90).at(0, 30.5, 0),
    ]
    for i in range(12):
        a = np.radians(30 * i)
        out += [box(0.05, 1.05, 0.05, "iron", np.cos(a) * 3.45, 30, np.sin(a) * 3.45, 0), box(0.08, 2.6, 0.08, "iron", np.cos(a) * 1.75, 31, np.sin(a) * 1.75, 0)]
    if rock:
        base = boulder(9.4, 7.5, 5, "searock", 40, 0.35)
        return join(base.at(0, -2.2, 0), join(out).at(0, 5.6, 0))
    return join(out)


def boulder(r, h, seed, mat="rock", n=20, rough=0.3, tint=None):
    """A broken lump: a ball cut by random planes, then roughened."""
    g = np.random.default_rng(seed)
    planes = unit(g.normal(size=(16, 3)))
    cut = g.uniform(0.66, 0.95, 16)

    def f(u, v):
        th, ph = u * 2 * np.pi, -np.pi / 2 + v * np.pi
        d = np.stack([np.cos(ph) * np.cos(th), np.sin(ph), np.cos(ph) * np.sin(th)], 1)
        k = np.min(np.where(d @ planes.T > 0.05, cut / np.maximum(d @ planes.T, 0.05), 9), axis=1)
        k = np.minimum(k, 1.05) * (1 + rough * 0.35 * fbm(d, 2.6, 3, seed))
        p = d * k[:, None] * [r, h, r]
        p[:, 1] = np.maximum(p[:, 1], -h * 0.35)
        return p

    return crease(outward(sheet(f, n, max(6, n // 2), mat, tint)), 34)


def trawler(hull="#2f5a6b"):
    """A fishing boat, bow to -z, floating with y = 0 at the waterline less half a metre."""
    L, W = 14, 4.6

    def side(u, v):
        z = -L / 2 + u * L
        k = np.sin(np.pi * np.clip(u * 0.62 + 0.0, 0, 1)) ** 0.75
        half = W / 2 * np.where(u < 0.62, k, 1 - 0.18 * ((u - 0.62) / 0.38) ** 2)
        deck = 1.7 + 1.5 * (1 - u) ** 2.5 + 0.3 * u**3
        y = -0.9 + v * (deck + 0.9)
        x = half * (0.35 + 0.65 * v**0.5)
        z = z - (1 - u) * v * 0.9
        return np.stack([x, y, z], 1)

    s = sheet(side, 20, 6, "paint", hull)
    out = [s, s.mirror()]
    band = sheet(lambda u, v: side(u, 0.86 + v * 0.14) * [1.02, 1, 1], 20, 1, "paint", "#e0b33c")
    out += [band, band.mirror()]

    def deck(u, v):
        p = side(u, np.full_like(u, 0.9))
        p[:, 0] *= v * 2 - 1
        return p

    out.append(sheet(deck, 16, 2, "wood").turn(np.diag([1, 1, 1])))
    out[-1] = join(out[-1], Part(out[-1].v, out[-1].t[:, ::-1], -out[-1].n, out[-1].uv, out[-1].col, out[-1].mat))
    b = L / 2 - 0.02
    out.append(box(3.9, 2.6, 0.12, "paint", 0, -0.8, b, 0.04, hull))
    out += [
        box(2.7, 2.5, 3.6, "paint", 0, 1.5, 2.0, 0.08, WHITE), box(3.1, 0.16, 4.2, "paint", 0, 4.0, 1.9, 0.05, "#b5463c"),
        window(2.1, 0.9, 0, 2.7, 0.18, True, "#b5463c", (2, 1), sill=False),
        window(1.0, 0.9, 0, 2.7, 0, False, "#b5463c", (1, 1), sill=False).yaw(90).at(1.36, 0, 1.6),
        window(1.0, 0.9, 0, 2.7, 0, False, "#b5463c", (1, 1), sill=False).yaw(-90).at(-1.36, 0, 1.6),
        drum(0.12, 6.5, "wood", 0, 1.5, -2, 8, 0.07), drum(0.1, 4, "wood", 0, 4, 3.4, 8, 0.06),
        pipe([(0, 6.5, -2), (0, 3.0, 5.6)], 0.09, "wood", 6), pipe([(0, 7.8, -2), (0, 3.2, -7.2)], 0.025, "iron", 4), pipe([(0, 7.8, -2), (0, 3.6, 5.6)], 0.025, "iron", 4),
        drum(0.45, 0.9, "rust", 0.9, 1.5, -4, 10, tint="#5d5a52"), box(1.1, 0.7, 0.9, "wood", -0.7, 1.7, 5.2, 0.04), box(1.0, 0.6, 0.9, "wood", 0.7, 1.7, 5.4, 0.04, "#a08c70"),
        drum(0.16, 1.0, "iron", 0.8, 4.1, 3, 8),
    ]
    for i, z in enumerate((-3.2, -0.6, 2.2)):
        for s_ in (-1, 1):
            out.append(ring(0.32, 0.12, "iron", n=12, sides=6).yaw(90).at(s_ * (2.05 + 0.1 * (i > 0)), 1.0, z))
    return join(out)


def rowboat():
    def side(u, v):
        k = np.sin(np.pi * np.clip(0.06 + u * 0.8, 0, 1)) ** 0.8
        return np.stack([0.75 * k * (0.3 + 0.7 * v**0.6), 0.0 + v * (0.62 + 0.25 * (1 - u) ** 2), -1.9 + u * 3.8], 1)

    s = sheet(side, 12, 4, "wood", "#2f6b74", both=True)
    out = [s, s.mirror(), box(1.3, 0.05, 0.3, "wood", 0, 0.42, -0.3, 0.01), box(1.2, 0.05, 0.3, "wood", 0, 0.42, 0.9, 0.01), box(0.9, 0.5, 0.06, "wood", 0, 0.1, 1.88, 0.02, "#2f6b74")]
    out += [pipe([(-1.4, 0.75, 0.4), (0.9, 0.55, -1.1)], 0.03, "wood", 5), pipe([(1.4, 0.75, 0.6), (-0.6, 0.55, -1.0)], 0.03, "wood", 5)]
    return join(out)


def hut(tint):
    out = [
        box(2.6, 2.4, 2.6, "siding", y=0.35, bevel=0.03, tint=tint), box(2.8, 0.35, 3.4, "wood", 0, 0, -0.3, 0.02),
        prism([(-1.3, 0), (1.3, 0), (0, 1.1)], 2.5, "siding", tint).at(0, 2.72, 0),
        box(1.1, 2.0, 0.1, "siding", 0, 0.4, -1.32, 0.02, WHITE), box(0.4, 0.4, 0.12, "glass", 0, 1.7, -1.35, 0.01),
    ]
    for s in (-1, 1):
        out.append(bar((s * 1.62, 2.55, 0), (0, 3.92, 0), 3.0, 0.09, "wood", "#e8e6df"))
        out.append(bar((s * 1.6, 2.5, -1.45), (0, 3.86, -1.45), 0.06, 0.2, "paint", WHITE))
    return join(out)


def parasol():
    out = [pipe([(0, 0, 0), (0.12, 2.3, 0)], 0.03, "wood", 6)]
    for i in range(8):
        q = "#e0b33c" if i % 2 else "#efe7d6"
        p = turned([(1.35, 1.85), (0.8, 2.2), (0, 2.42)], "canvas", 2, tint=q, arc=(45 * i, 45 * i + 45), sharp=80)
        out += [p, Part(p.v - [0, 0.02, 0], p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)]
    out.append(sheet(lambda u, v: np.stack([-1.2 + u * 0.8, 0.06 + 0.03 * np.sin(v * 9), -1 + v * 1.9], 1), 2, 6, "canvas", "#2f6b74"))
    chair = join(bar((-0.3, 0.05, 0.4), (0.3 * 0, 0.9, 1.1), 0.05, 0.05, "wood"), sheet(lambda u, v: np.stack([(u - 0.5) * 0.55, 0.3 + v**1.6 * 0.7, 0.1 + v * 0.9 + 0.1 * np.sin(v * 3)], 1), 1, 6, "canvas", "#b5463c", both=True))
    out.append(join(chair, bar((0.28, 0.02, 0.1), (0.28, 1.0, 1.0), 0.05, 0.05, "wood"), bar((-0.28, 0.02, 0.1), (-0.28, 1.0, 1.0), 0.05, 0.05, "wood"), bar((0.28, 0.02, 0.9), (0.28, 0.6, 0.3), 0.05, 0.05, "wood"), bar((-0.28, 0.02, 0.9), (-0.28, 0.6, 0.3), 0.05, 0.05, "wood")).at(0.9, 0, -0.5))
    return join(out)


def bunting():
    """Flags on a sagging line across a street 32 m wide."""
    out = []
    y = lambda x: 1.6 * (x / 16) ** 2
    xs = np.linspace(-16, 16, 25)
    out.append(pipe([(x, y(x), 0) for x in xs], 0.025, "canvas", 4))
    cols = ["#b5463c", "#efe7d6", "#2f6b74", "#e0b33c"]
    for i, x in enumerate(np.linspace(-15.4, 15.4, 32)):
        q = made([(x - 0.4, y(x - 0.4), 0), (x + 0.4, y(x + 0.4), 0), (x, y(x) - 0.95, 0.12)], [(0, 1, 2), (0, 2, 1)], "canvas", tint=cols[i % 4])
        out.append(q)
        if i % 2:
            out.append(ball(0.1, "lamp", x + 0.5, y(x + 0.5) - 0.1, 0, 4, glow=1))
    return join(out)


def rocks():
    r = np.random.default_rng(3)
    return join([boulder(r.uniform(0.8, 2.6), r.uniform(0.7, 2.0), i, "searock", 12).at(r.uniform(-5, 5), 0, r.uniform(-5, 5)) for i in range(9)])


def oldtrack():
    """The wooden lift hill that was never finished: trestle bents under the first rails (19 m up)."""
    out = []
    for z in np.arange(-24, 19, 6):
        for s in (-1, 1):
            for x0 in (1.0, 3.6):
                out.append(bar((s * x0 * 1.7, -1, z), (s * (0.9 if x0 < 2 else 1.5), 18.2, z), 0.32, 0.32, "wood"))
        for y in (3.4, 8.2, 13.0, 17.6):
            w = 1.6 + (18.6 - y) * 0.27
            out.append(box(2 * w, 0.28, 0.12, "wood", 0, y, z - 0.2, 0.02, "#9a8468"))
        for a, b in ((3.4, 8.2), (8.2, 13.0), (13.0, 17.6)):
            wa, wb = 1.5 + (18.6 - a) * 0.26, 1.5 + (18.6 - b) * 0.26
            out += [bar((-wa, a, z + 0.18), (wb, b, z + 0.18), 0.1, 0.2, "wood", "#7d6850"), bar((wa, a, z + 0.18), (-wb, b, z + 0.18), 0.1, 0.2, "wood", "#7d6850")]
        out.append(box(3.8, 0.3, 0.35, "wood", 0, 18.0, z, 0.02, "#9a8468"))
    for s in (-1, 1):
        for y in (3.55, 8.35, 13.15):
            w = 1.45 + (18.6 - y) * 0.26
            out.append(bar((s * w, y, -24), (s * w, y, 18), 0.12, 0.26, "wood", "#7d6850"))
        out += [bar((s * 1.05, 18.35, -24), (s * 1.05, 18.35, 18), 0.3, 0.35, "wood"), bar((s * 1.95, 19.3, -24), (s * 1.95, 19.3, 18), 0.07, 0.1, "wood", "#e8e6df")]
        for z in np.arange(-24, 19, 3):
            out.append(box(0.08, 1.1, 0.08, "wood", s * 1.95, 18.3, z, 0.01, "#e8e6df"))
        out.append(box(0.7, 0.07, 42, "wood", s * 1.6, 18.28, -3, 0.01, "#a08c70"))
    # Where the money ran out.
    out += [bar((1.05, 18.3, -24), (1.3, 17.6, -26.2), 0.3, 0.32, "wood"), bar((-1.05, 18.3, -24), (-0.9, 18.6, -25.4), 0.3, 0.32, "wood")]
    return join(out)


def station():
    """The platform every ride ends at: a long roof on iron posts, open at both ends. Rails run through the middle at y = 0."""
    out = []
    for s in (-1, 1):
        out += [box(4.2, 0.9, 40, "brick", s * 3.7, -0.75, 0, 0.05), box(4.4, 0.16, 40.2, "trim", s * 3.65, 0.15, 0, 0.04, "#d8d2c2"), box(0.35, 0.03, 40, "paint", s * 1.75, 0.31, 0, 0, "#e0b33c")]
        for z in np.arange(-18, 19, 6):
            out.append(turned([(0.2, 0.3), (0.2, 0.7), (0.11, 0.9), (0.09, 3.9), (0.2, 4.3)], "iron", 10, s * 4.6, 0, z, tint="#24473f"))
            out.append(bar((s * 4.6, 3.5, z), (s * 3.4, 4.35, z), 0.09, 0.14, "iron", "#24473f"))
            out.append(join(pipe([(0, 4.4, 0), (0, 3.9, 0)], 0.02, "iron", 4), turned([(0.28, 3.72), (0.05, 3.95)], "iron", 10, tint="#24473f"), ball(0.13, "lamp", 0, 3.68, 0, 5, glow=1)).at(s * 3.2, 0, z + 3))
        for k in range(10):
            z = -18 + 4 * k
            out.append(box(0.1, 1.0, 0.1, "wood", s * 5.7, 0.3, z, 0.01, WHITE))
        out += [box(0.08, 0.1, 38, "wood", s * 5.7, 1.2, 0, 0.01, WHITE), box(0.06, 0.08, 38, "wood", s * 5.7, 0.75, 0, 0.01, WHITE)]
        out.append(bar((s * 6.2, 4.3, -20), (s * 6.2, 4.3, 20), 0.12, 0.5, "paint", "#b5463c"))
        # Scalloped edge.
        for z in np.arange(-19.5, 20, 1.0):
            out.append(prism([(-0.5, 0), (0.5, 0), (0.35, -0.35), (0, -0.5), (-0.35, -0.35)], 0.05, "paint", "#efe7d6" if int(z + 40) % 2 else "#b5463c").yaw(90).at(s * 6.28, 4.1, z))
        out.append(bar((s * 6.3, 4.45, 0), (0, 6.6, 0), 40, 0.16, "sheet", "#4f7f7c"))
    out.append(bar((0, 6.75, -20.2), (0, 6.75, 20.2), 0.5, 0.25, "sheet", "#3c605e"))
    for z in (-20, 20):
        out.append(prism([(-6.2, 4.4), (6.2, 4.4), (0, 6.6)], 0.15, "paint", "#efe7d6").at(0, 0, z))
        out += [ball(0.12, "lamp", x, 4.45 + 2.2 * (1 - abs(x) / 6.2), z * 1.012, 4, glow=1) for x in np.linspace(-6, 6, 13)]
    return join(out)


def figure(coat, legs, skin, hair, hat, wave, seed):
    """Someone in the crowd, about 1.7 m, waving."""
    r = np.random.default_rng(seed)
    out = [
        pipe([(0, 0.78, 0), (0, 1.0, 0.01), (0, 1.25, 0.0), (0, 1.42, 0.01), (0, 1.5, 0.01)], [0.15, 0.15, 0.17, 0.13, 0.06], "canvas", 9, coat).scale(1.12, 1, 0.8),
        pipe([(0, 1.45, 0), (0, 1.56, -0.01)], 0.05, "smooth_leather", 7, skin), ball(0.105, "smooth_leather", 0, 1.64, -0.01, 7, tint=skin, squash=1.18), ball(0.112, "canvas", 0, 1.675, 0.022, 7, tint=hair),
        ball(0.018, "smooth_leather", 0, 1.63, -0.115, 4, tint=skin), ball(0.012, "iron", 0.037, 1.655, -0.103, 3), ball(0.012, "iron", -0.037, 1.655, -0.103, 3),
    ]
    if hat:
        out += [turned([(0.2, 1.73), (0.115, 1.74), (0.11, 1.82), (0.07, 1.86), (0, 1.865)], "canvas", 12, tint=hat), turned([(0, 1.725), (0.2, 1.728)], "canvas", 12, tint=hat)]
    for s in (-1, 1):
        out += [pipe([(s * 0.09, 0.82, 0), (s * 0.1, 0.45, -0.02), (s * 0.1, 0.08, 0.02)], [0.09, 0.068, 0.05], "canvas", 7, legs), pipe([(s * 0.1, 0.05, 0.06), (s * 0.11, 0.045, -0.12)], [0.05, 0.04], "smooth_leather", 6, "#2a1c18")]
        up = wave == 2 or (wave == 1 and s > 0)
        P = [(s * 0.17, 1.38, 0), (s * 0.33, 1.52, -0.05), (s * (0.3 + 0.12 * r.random()), 1.82, -0.1)] if up else [(s * 0.17, 1.38, 0), (s * 0.24, 1.12, 0.02), (s * 0.2, 0.92, -0.1)]
        out += [pipe(P, [0.062, 0.05, 0.036], "canvas", 7, coat), ball(0.045, "smooth_leather", *(np.array(P[-1]) + (np.array(P[-1]) - np.array(P[-2])) * 0.12), 5, tint=skin)]
    return join(out)


def crowd():
    """Nine people along a platform."""
    r = np.random.default_rng(12)
    coats = ["#a8372c", "#2f6b74", "#e0b33c", "#5d4b7a", "#efe7d6", "#39503a", "#c9762f", "#26364f", "#b56a7a"]
    skins = ["#d9a98c", "#8a5a3c", "#edc6ad", "#a9724e", "#5f3b28"]
    hairs = ["#241712", "#8a5a33", "#c9c6c0", "#4a1f16", "#b98a4a"]
    out = []
    for i in range(9):
        k = 0.72 if i % 4 == 3 else r.uniform(0.94, 1.06)
        out.append(figure(coats[i], ["#2a2d33", "#4d5b7a", "#6d5a45"][i % 3], skins[(i * 3) % 5], hairs[(i * 2 + 1) % 5], [None, "#d8b878", None, "#22242a"][i % 4], (i * 2) % 3, i).scale(k).yaw(r.uniform(50, 100)).at(r.uniform(-1.0, 1.0), 0, -8 + i * 2 + r.uniform(-0.4, 0.4)))
    return join(out)


def perch():
    """A little stand on a pole for someone waiting to be scooped up. Boards at y = 0."""
    out = [box(1.9, 0.14, 1.9, "wood", y=-0.14, bevel=0.02), box(2.05, 0.24, 2.05, "wood", y=-0.4, bevel=0.03, tint="#6d5a45"), bar((0.7, -0.4, 0.7), (0, -2.2, 0), 0.12, 0.12, "wood"), bar((-0.7, -0.4, 0.7), (0, -2.2, 0), 0.12, 0.12, "wood"), bar((0.7, -0.4, -0.7), (0, -2.2, 0), 0.12, 0.12, "wood"), bar((-0.7, -0.4, -0.7), (0, -2.2, 0), 0.12, 0.12, "wood")]
    for x in (-0.88, 0.88):
        out += [turned([(0.05, 0), (0.05, 0.3), (0.03, 0.4), (0.04, 0.95), (0.06, 1.02), (0, 1.08)], "paint", 7, x, 0, 0.88, tint=WHITE)]
    out += [bar((-0.88, 0.95, 0.88), (0.88, 0.95, 0.88), 0.06, 0.07, "paint", WHITE), pipe([(0.88, 1, 0.88), (0.88, 4.2, 0.88)], 0.04, "brass", 6)]
    out.append(sheet(lambda u, v: np.stack([0.88 - u * 1.9, 4.1 - v * 1.0 + 0.08 * np.sin(u * 7), 0.88 + 0.18 * np.sin(u * 5)], 1), 10, 3, "canvas", "#e0b33c", both=True))
    return join(out)


M = {
    "terrace-a": terrace(("plaster", "#e6c9b0"), ("slate", None), "#2f6b74", 1),
    "terrace-b": terrace(("plaster", "#bfd3cf"), ("tile", None), "#b5463c", 2),
    "terrace-c": terrace(("brick", None), ("slate", None), "#24473f", 3),
    "villa": villa(), "hotel": hotel(), "shop": shop(), "clocktower": clocktower(), "towngate": towngate(),
    "pier": pier(), "pavilion": pavilion(), "ferris": ferris(), "ferris-wheel": (wheel(), {"floor": False, "longest": 6}), "gondola": (gondola(), {"floor": False}),
    "helter": helter(), "carousel": carousel(), "bigtop": bigtop(), "lighthouse": lighthouse(),
    "trawler": (trawler(), {"floor": False}), "rowboat": rowboat(),
    "hut-a": hut("#c9635a"), "hut-b": hut("#4f8c9a"), "hut-c": hut("#e0b33c"), "hut-d": hut("#e8e6df"),
    "parasol": parasol(), "bunting": (bunting(), {"floor": False}), "lamp": lamp(), "rocks": rocks(),
    "oldtrack": (oldtrack(), {"longest": 9}),
}
SHARED = {"station": (station(), {"floor": False, "longest": 6}), "crowd": crowd(), "perch": (perch(), {"floor": False})}
if __name__ == "__main__":
    finish(M, sys.argv[1])

"""The canyon, the storm, the sky and the launch site: python wilds.py <out folder>"""

import sys

from kit import *
from town import WHITE, boulder, window

RED = "#a8372c"


# --- Canyon -------------------------------------------------------------------------


def strata(r_at, h, seed, mat="rock", sides=34, layer=2.6, rough=0.16, lean=(0, 0), tint=None):
    """A standing rock in beds: hard ones jut, soft ones are worn back, and cracks run down it.
    r_at(t) gives its radius from foot (0) to top (1)."""
    g = np.random.default_rng(seed)
    ys, out_ = [0.0], []
    while ys[-1] < h:
        ys.append(ys[-1] + layer * g.uniform(0.45, 1.6))
    ys = np.array(ys) * h / ys[-1]
    # Flat sides, shared by a few beds at a time.
    rows, off, group = [], [], []
    ang = np.sort(g.uniform(0, 2 * np.pi, (6, 9)), axis=1)
    cut = g.uniform(0.8, 1.02, (6, 9))
    for i, (a, b) in enumerate(zip(ys, ys[1:])):
        k = g.uniform(0.86, 1.04) if i % 2 else g.uniform(0.98, 1.12)
        d = min(0.22, (b - a) * 0.2)
        for y, q in ((a + d * 0.3, k * 0.97), (a + d, k), ((a + b) / 2, k * g.uniform(0.98, 1.03)), (b - d, k), (b - d * 0.3, k * 0.95)):
            rows.append(y)
            off.append(q)
            group.append(min(5, int(6 * a / h)))
    rows += [h, h + 0.05]
    off += [off[-1] * 0.8, 0.0]
    group += [group[-1]] * 2
    rows, off, group = np.array(rows), np.array(off), np.array(group)
    n = len(rows) - 1

    def f(u, v):
        i = np.round(v * n).astype(int)
        y, th = rows[i], u * 2 * np.pi
        c = np.cos(th[:, None] - ang[group[i]])
        flat = np.min(np.where(c > 0.2, cut[group[i]] / np.maximum(c, 0.2), 9), axis=1)
        flat = np.minimum(flat, 1.12)
        d = np.stack([np.cos(th), y / 7, np.sin(th)], 1)
        k = flat * off[i] * (1 + rough * 0.7 * fbm(d, 2.1, 4, seed))
        crack = np.abs(noise(np.stack([np.cos(th) * 2.2, y / h * 1.2, np.sin(th) * 2.2], 1), 1.0, seed + 9))
        k = k * (1 - 0.2 * np.clip(0.16 - crack, 0, 1) / 0.16)
        r = np.array([r_at(t) for t in np.unique(y / h)])[np.searchsorted(np.unique(y / h), y / h)] * k
        t = y / h
        return np.stack([np.cos(th) * r + lean[0] * t, y - 0.8, np.sin(th) * r + lean[1] * t], 1)

    p = sheet(f, sides, n, mat, tint)
    if (p.n * (p.v * [1, 0, 1])).sum() < 0:
        p = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
    return banded(crease(p, 30), seed)


def banded(p, seed, k=1.0):
    """Lighter and darker beds."""
    y = p.v[:, 1]
    o = y * 0
    b = 0.92 + k * (0.17 * noise(np.stack([o, y * 0.42, o + seed], 1)) + 0.11 * noise(np.stack([o, y * 1.6, o], 1), 1, 4) + 0.08 * noise(p.v, 0.25, 6))
    warm = 1 + 0.07 * noise(np.stack([o, y * 0.7, o + 9], 1))
    p.col = np.clip(p.col * b[:, None] * np.stack([warm, o + 1, 2 - warm], 1), 0, 1).astype(F)
    return p


def step(x, a, b):
    return 1 / (1 + np.exp(-(x - a) / b))


def spire():
    return strata(lambda t: 5.2 - 1.7 * step(t, 0.36, 0.03) - 1.3 * step(t, 0.74, 0.03) - 0.4 * t, 40, 3, layer=3.2, lean=(1.0, 0.4))


def stub():
    return join(strata(lambda t: 7.4 - 2.6 * step(t, 0.6, 0.03), 15, 8, sides=40, layer=2.2), boulder(1.6, 1.3, 4, n=12).at(8.2, 0, 3), boulder(1.1, 0.9, 6, n=10).at(-7.8, 0, -4))


def arch():
    g = np.random.default_rng(12)
    planes = np.sort(g.uniform(0, 2 * np.pi, (9, 7)), axis=1)
    cut = g.uniform(0.82, 1.02, (9, 7))

    def f(u, v):
        a = np.pi * (1 - u)
        c = np.stack([14.6 * np.cos(a), 21.5 * np.sin(a) ** 0.62, np.zeros_like(a)], 1)
        th = v * 2 * np.pi
        i = np.minimum(8, (u * 9).astype(int))
        q = np.cos(th[:, None] - planes[i])
        flat = np.minimum(np.min(np.where(q > 0.2, cut[i] / np.maximum(q, 0.2), 9), axis=1), 1.1)
        d = np.stack([np.cos(a) * 4, np.sin(a) * 4 + np.cos(th), np.sin(th) + 5], 1)
        y = c[:, 1]
        bed = np.sign(noise(np.stack([y * 0, y * 0.55, y * 0], 1), 1.0, 7)) * 0.055
        k = flat * (1 + 0.13 * fbm(d, 1.6, 4, 12) + bed)
        R = (3.6 + 2.0 * np.abs(np.cos(a)) ** 3) * k
        o = np.stack([np.cos(a), np.sin(a), a * 0], 1)
        return c + o * (np.cos(th) * R * 0.95)[:, None] + np.stack([a * 0, a * 0, np.sin(th) * R * 1.15], 1)

    p = sheet(f, 56, 22, "rock")
    if (p.n[:, 2] * p.v[:, 2]).sum() < 0:
        p = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
    return join(banded(crease(p, 30), 3), boulder(2.4, 1.8, 14, n=14).at(-20, 0, 2), boulder(1.6, 1.4, 15, n=12).at(19.5, 0, -3), boulder(1.2, 1.0, 16, n=12).at(17.8, 0, 4))


def rockgate():
    """A wall of rock right across, with a mine tunnel through: 19 wide, foot at 3, top at 22."""
    hole = lambda x, y: np.maximum(np.abs(x) - 9.5, np.maximum(3 - y, np.where(y > 13, np.hypot(x, (y - 13) * 1.05) - 9.5, -1)))
    out = []
    for s in (-1, 1):

        def f(u, v, s=s):
            x = (u - 0.5) * 112
            y = v * 57 - 0.5
            p = np.stack([x, y, np.full_like(x, s * 3.0)], 1)
            wide = np.stack([x * 0.075, y * 0.012, x * 0 + s], 1)
            z = 6.6 + 2.6 * np.abs(noise(wide, 1.0, 5)) ** 0.7 + 1.3 * fbm(p, 0.16, 4, 5) - 3.4 * v**3
            z += 0.75 * np.sign(noise(np.stack([x * 0.01, y * 0.36, x * 0 + s], 1), 1.0, 3)) + 0.5 * np.round(noise(p, [0.22, 0.3, 0.2], 8) * 2) / 2
            z -= 1.6 * np.clip(0.12 - np.abs(noise(np.stack([x * 0.16, y * 0.03, x * 0 + s], 1), 1.0, 11)), 0, 1) / 0.12
            # Flatten the rim round the hole.
            q = hole(x, y)
            z = np.where(q < 2.5, 7.0, z)
            return np.stack([x, y, s * z], 1)

        p = sheet(f, 84, 46, "rock")
        x, y = p.v[:, 0], p.v[:, 1]
        keep = (hole(x, y)[p.t] > 0.15).all(1)
        t = p.t[keep]
        if (p.n[:, 2] * s).sum() < 0:
            p.n, t = -p.n, t[:, ::-1]
        # Snap the ragged rim.
        q = hole(x, y)
        near = (q > 0) & (q < 1.7)
        g = np.stack([hole(x + 0.05, y) - hole(x - 0.05, y), hole(x, y + 0.05) - hole(x, y - 0.05)], 1) / 0.1
        p.v[near, :2] -= (g * (q - 0.05)[:, None])[near]
        out.append(banded(crease(Part(p.v, t, p.n, p.uv, p.col, p.mat), 32), 5))
    out.append(box(113, 2.4, 9.6, "rock", y=54.6, bevel=0.6))
    # Lined with timber sets.
    a = np.radians(np.linspace(180, 0, 13))
    rim = [(-9.6, 2.6)] + [(9.6 * np.cos(q), 13 + 9.2 * np.sin(q)) for q in a] + [(9.6, 2.6)]
    L = np.array(rim)
    V, T = [], []
    for k, z in enumerate((-7.6, 7.6)):
        V += [(x, y, z) for x, y in rim]
    n = len(rim)
    T = [q for i in range(n - 1) for q in ((i, i + 1, n + i + 1), (i, n + i + 1, n + i))]
    lin_ = made(V, T, "rock", tint="#7d4a30")
    out += [lin_, Part(lin_.v, lin_.t[:, ::-1], -lin_.n, lin_.uv, lin_.col, lin_.mat)]
    for z in (-7.4, -3.7, 0, 3.7, 7.4):
        for p, q in zip(rim, rim[1:]):
            out.append(bar((p[0] * 0.98, p[1], z), (q[0] * 0.98, q[1], z), 0.55, 0.5, "wood"))
    out += [box(19.4, 0.4, 15.4, "wood", y=2.5, bevel=0.03)]
    for s in (-1, 1):
        for z in (-7.9, 7.9):
            out += [turned([(0.1, 0), (0.24, 0.1), (0.24, 0.5), (0.1, 0.7)], "lamp", 8, s * 8.4, 12, z, glow=1.4), bar((s * 9.4, 13, z), (s * 8.2, 13, z), 0.1, 0.1, "iron")]
    return join(out)


def trestle():
    out = []
    for x in (-45, -27, -9, 9, 27, 45):
        for z0 in (-2.6, -0.9, 0.9, 2.6):
            out.append(bar((x, -1, z0 * (1.35 if abs(z0) > 1 else 1)), (x, 24, z0 * 0.75), 0.42, 0.42, "wood"))
        for y in (0.6, 6.4, 12.2, 18, 23.4):
            w = 3.6 - y * 0.065
            out.append(box(0.24, 0.4, 2 * w, "wood", x, y, 0, 0.02, "#9a8468"))
        for a, b in ((0.8, 6.4), (6.6, 12.2), (12.4, 18), (18.2, 23.4)):
            wa, wb = 3.4 - a * 0.065, 3.4 - b * 0.065
            out += [bar((x - 0.28, a, -wa), (x - 0.28, b, wb), 0.14, 0.26, "wood", "#7d6850"), bar((x + 0.28, a, wa), (x + 0.28, b, -wb), 0.14, 0.26, "wood", "#7d6850")]
    for x0, x1 in ((-60, -45), (-45, -27), (-27, -9), (-9, 9), (9, 27), (27, 45), (45, 60)):
        for z in (-1.6, 1.6):
            out.append(bar((x0, 24.2, z), (x1, 24.2, z), 0.5, 1.0, "wood"))
            # Bowstring under each span.
            m = (x0 + x1) / 2
            if x1 - x0 > 16:
                out += [bar((x0, 23.6, z), (m, 22.4, z), 0.12, 0.12, "iron"), bar((m, 22.4, z), (x1, 23.6, z), 0.12, 0.12, "iron"), bar((m, 22.4, z), (m, 24, z), 0.2, 0.2, "wood")]
    for x in np.arange(-59.4, 60, 1.2):
        out.append(box(0.32, 0.28, 4.6, "wood", x, 24.7, 0, 0, "#6d5a45"))
    for z in (-0.75, 0.75):
        out.append(bar((-60, 25.12, z), (60, 25.12, z), 0.12, 0.22, "rust"))
    for z in (-2.3, 2.3):
        out += [bar((-60, 26.1, z), (60, 26.1, z), 0.1, 0.14, "wood")] + [box(0.12, 1.3, 0.12, "wood", x, 24.9, z, 0) for x in np.arange(-58, 60, 4)]
    return join(out)


def railway():
    """Forty metres of line on a bank, up to 1.6 m."""
    out = [prism([(-3.6, -1.2), (3.6, -1.2), (1.9, 1.1), (-1.9, 1.1)], 40, "gravel")]
    for z in np.arange(-19.6, 20, 0.8):
        out.append(box(2.7, 0.2, 0.3, "wood", 0, 1.05, z, 0, "#6d5a45"))
    out += [bar((x, 1.36, -20), (x, 1.36, 20), 0.1, 0.2, "rust") for x in (-0.75, 0.75)]
    return join(out)


def spoked(r, n=10, w=0.16):
    out = [ring(r, 0.1, "iron", n=20, sides=6), ring(r - 0.12, 0.09, "paint", n=20, sides=5, tint=RED), drum(0.17, w * 1.5, "iron", y=-w * 0.75, sides=10).pitch(90)]
    out += [bar((0, 0, 0), (np.cos(a) * (r - 0.1), np.sin(a) * (r - 0.1), 0), 0.07, 0.09, "paint", RED) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
    return join(out).yaw(90)


def locomotive():
    """An American type engine and tender, rails at y = 0, facing -z. About 17 m long."""
    B, G = "#24282b", "brass"
    out = [
        drum(0.86, 6.6, "steel", y=-6.6, sides=22, tint="#2f3a3f", bevel=0.05).pitch(90).at(0, 2.35, 1.2 - 0.0).turn(np.diag([1, 1, 1])),
        drum(0.92, 1.2, "iron", y=0, sides=22, tint=B).pitch(90).at(0, 2.35, -5.6 - 0.0),
    ]
    out = [pipe([(0, 2.35, -5.2), (0, 2.35, 1.6)], 0.88, "steel", 22, "#33443f"), pipe([(0, 2.35, -6.4), (0, 2.35, -5.1)], 0.93, "iron", 22, B)]
    out += [ring(0.9, 0.045, G, n=24, sides=5, z=z).at(0, 2.35, 0) for z in (-5.1, -3.6, -2.1, -0.6, 0.9)]
    out += [
        drum(0.5, 0.12, "iron", sides=16, tint=B).pitch(-90).at(0, 2.35, -6.45), drum(0.1, 0.1, G, sides=8).pitch(-90).at(0, 2.35, -6.56),
        turned([(0.24, 3.1), (0.2, 4.0), (0.5, 4.7), (0.62, 5.0), (0.62, 5.12), (0.3, 5.3)], "iron", 16, 0, 0, -5.75, tint=B),
        turned([(0.36, 3.1), (0.36, 3.6), (0.28, 3.85), (0, 3.95)], G, 14, 0, 0, -2.6), turned([(0.4, 3.1), (0.4, 3.7), (0.3, 4.0), (0, 4.1)], G, 14, 0, 0, -0.4),
        turned([(0.24, 3.75), (0.2, 3.95), (0.12, 4.15), (0, 4.2)], G, 12, 0, 0, -3.8, tint="#c79a4a"), bar((-0.28, 3.2, -3.8), (-0.28, 4.2, -3.8), 0.06, 0.06, "iron"), bar((0.28, 3.2, -3.8), (0.28, 4.2, -3.8), 0.06, 0.06, "iron"),
        box(0.62, 0.72, 0.62, "paint", 0, 3.35, -6.35, 0.05, RED), drum(0.24, 0.1, "lamp", sides=12, glow=2.0).pitch(-90).at(0, 3.72, -6.68), box(0.8, 0.1, 0.8, "iron", 0, 4.1, -6.35, 0.02),
        box(2.5, 0.16, 8.6, "steel", 0, 1.35, -2.2, 0.03, B), box(2.6, 0.4, 0.25, "wood", 0, 1.0, -6.7, 0.03, RED),
        # Cab.
        box(2.7, 1.5, 2.4, "wood", 0, 1.45, 2.9, 0.04, "#6b2f27"), box(3.1, 0.14, 3.2, "sheet", 0, 4.3, 2.9, 0.05, B), box(2.72, 0.35, 2.42, "wood", 0, 3.95, 2.9, 0.04, "#6b2f27"),
    ]
    for x in (-1.28, 1.28):
        out += [box(0.12, 1.1, 0.14, "wood", x, 2.9, z, 0.01, "#6b2f27") for z in (1.75, 2.9, 4.05)] + [box(0.5, 0.05, 0.05, G, x, 2.95, 2.9, 0)]
    # Cow catcher.
    for i in range(9):
        x = -1.0 + 0.25 * i
        out.append(bar((x, 0.95, -6.85), (x * 0.35, 0.16, -8.1 + abs(x) * 0.5), 0.06, 0.1, "wood", RED))
    out.append(box(2.2, 0.1, 0.1, "iron", 0, 0.9, -6.85, 0))
    for s in (-1, 1):
        x = s * 0.92
        for z in (-1.7, 0.5):
            out.append(spoked(0.86, 14).at(x, 0.9, z))
        for z in (-5.9, -4.5):
            out.append(spoked(0.45, 8).at(x, 0.48, z))
        out += [drum(0.36, 1.2, "iron", y=-0.6, sides=14, tint=B).pitch(90).at(s * 1.25, 1.05, -5.2), drum(0.39, 0.1, G, y=-0.65, sides=14).pitch(90).at(s * 1.25, 1.05, -5.2), bar((s * 1.25, 1.05, -4.6), (s * 1.22, 0.62, -1.7), 0.07, 0.12, "metal"), bar((s * 1.22, 0.62, -1.7), (s * 1.22, 0.62, 0.5), 0.07, 0.14, "metal"), pipe([(s * 0.98, 3.0, -5.6), (s * 0.98, 3.0, 1.7)], 0.035, G, 6)]
        # Tender wheels.
        for z in (5.4, 6.4, 8.6, 9.6):
            out.append(spoked(0.45, 8).at(x, 0.48, z))
    out += [box(2.6, 0.2, 6.2, "steel", 0, 1.0, 7.5, 0.03, B), box(2.6, 1.6, 5.8, "steel", 0, 1.2, 7.5, 0.06, "#33443f"), box(2.75, 0.12, 5.95, G, 0, 2.75, 7.5, 0.02), box(2.2, 0.3, 4.6, "gravel", 0, 2.7, 7.2, 0.1, "#25211e")]
    return join(out)


def coach(tint="#7a3b2a"):
    """A clerestory coach, 15 m, rails at y = 0."""
    out = [
        box(2.7, 0.24, 14.4, "steel", 0, 0.95, 0, 0.03, "#24282b"), box(2.7, 1.0, 12.4, "wood", 0, 1.2, 0, 0.04, tint), box(2.7, 0.5, 12.4, "wood", 0, 3.1, 0, 0.04, tint),
        box(3.1, 0.18, 14.6, "sheet", 0, 3.6, 0, 0.08, "#5d6462"), box(1.5, 0.45, 13.0, "wood", 0, 3.75, 0, 0.04, tint), box(1.8, 0.12, 13.4, "sheet", 0, 4.2, 0, 0.05, "#5d6462"),
    ]
    for s in (-1, 1):
        for z in np.linspace(-5.6, 5.6, 9):
            out += [box(0.1, 0.95, 0.28, "wood", s * 1.3, 2.18, z, 0, tint)]
        out.append(box(0.04, 0.95, 11.6, "glass", s * 1.26, 2.18, 0, 0, glow=1, tint="#c98f45"))
        out.append(box(0.03, 0.1, 12.0, "brass", s * 1.36, 2.02, 0, 0))
        for z in (-5.2, -4.1, 4.1, 5.2):
            out.append(spoked(0.45, 8).at(s * 0.92, 0.48, z))
        for z in (-7.1, 7.1):
            out += [box(0.06, 1.0, 0.06, "iron", s * 1.2, 1.2, z, 0), box(0.06, 2.4, 0.06, "iron", s * 1.3, 1.2, z * 0.995, 0)]
    out += [box(2.4, 0.06, 0.06, "iron", 0, 2.2, z, 0) for z in (-7.1, 7.1)]
    return join(out)


def watertower():
    out = [turned([(3.4, 8), (3.6, 8.3), (3.6, 13.6), (3.5, 13.8)], "wood", 22), turned([(4.0, 13.7), (0.1, 16.2)], "wood", 22, tint="#6d5a45"), box(6.4, 0.4, 6.4, "wood", y=7.6, bevel=0.04)]
    out += [ring(3.64, 0.06, "rust", n=24, sides=5).pitch(90).at(0, y, 0) for y in (8.7, 10, 11.3, 12.6)]
    for x in (-2.3, 2.3):
        for z in (-2.3, 2.3):
            out.append(bar((x * 1.25, 0, z * 1.25), (x, 7.8, z), 0.42, 0.42, "wood"))
    for a in (0, 90, 180, 270):
        out.append(join(bar((-2.8, 0.6, -2.8), (2.4, 7.4, -2.4), 0.12, 0.26, "wood", "#7d6850"), bar((2.8, 0.6, -2.8), (-2.4, 7.4, -2.4), 0.12, 0.26, "wood", "#7d6850")).yaw(a))
    out += [pipe([(0, 9, -3.6), (0, 9, -4.4), (0, 6.4, -6.2)], 0.24, "rust", 8)]
    return join(out)


def headframe():
    out = [box(7, 3.4, 6, "wood", 0, 0, 2.4, 0.04), bar((-3.9, 3.3, 2.4), (0, 5.2, 2.4), 6.6, 0.14, "sheet", "#8c5a3c"), bar((3.9, 3.3, 2.4), (0, 5.2, 2.4), 6.6, 0.14, "sheet", "#8c5a3c")]
    for x in (-2, 2):
        out += [bar((x * 1.3, 0, -2), (x * 0.6, 17, -1), 0.4, 0.4, "wood"), bar((x * 1.3, 0, 5.4), (x * 0.6, 16.6, -0.6), 0.4, 0.4, "wood")]
    for y in (4, 8, 12, 16):
        w = 2.5 - y * 0.08
        out += [box(2 * w, 0.3, 0.3, "wood", 0, y, -2 + y * 0.06, 0.02), bar((-w, y, -2 + y * 0.06), (w * 0.9, min(y + 4, 16.5), -2 + (y + 4) * 0.06), 0.1, 0.22, "wood", "#7d6850")]
    out += [ring(1.5, 0.12, "iron", 0, 17.4, 0, 22, 6).yaw(90)] + [bar((0, 17.4, 0), (0, 17.4 + 1.45 * np.sin(a), 1.45 * np.cos(a)), 0.07, 0.07, "iron") for a in np.linspace(0, 2 * np.pi, 8, endpoint=False)]
    return join(out)


def cactus():
    def limb(P, r):
        p = pipe(P, r, "canvas", 14, "#5f7a45")
        # Ribs.
        return p

    out = [limb([(0, -0.2, 0), (0.05, 2, 0), (0, 4.4, 0.05), (0, 4.8, 0.05)], [0.34, 0.4, 0.34, 0.12]), limb([(0.2, 1.9, 0), (0.9, 2.0, 0), (1.15, 2.5, 0), (1.15, 3.7, 0), (1.15, 3.95, 0)], [0.2, 0.24, 0.25, 0.22, 0.08]), limb([(-0.2, 1.4, 0), (-0.8, 1.5, 0), (-1.0, 1.9, 0), (-1.0, 2.8, 0), (-1.0, 3.05, 0)], [0.18, 0.22, 0.22, 0.2, 0.08])]
    return join(out)


def scrub():
    r = np.random.default_rng(1)
    out = []
    for i in range(46):
        a, h, w = r.uniform(0, 6.28), r.uniform(0.4, 1.1), r.uniform(0.05, 0.1)
        x, z = np.cos(a) * h * 0.8, np.sin(a) * h * 0.8
        out.append(made([(-w * np.sin(a), 0, w * np.cos(a)), (w * np.sin(a), 0, -w * np.cos(a)), (x, h, z)], [(0, 1, 2), (0, 2, 1)], "grass", tint=["#8f8650", "#75763f", "#a3945c"][i % 3]))
    return join(out)


def bird(tint, span=1.0):
    """Wings are bent in the game; made flat, a metre each side."""
    out = [pipe([(0, 0, -0.55), (0, 0.02, -0.3), (0, 0, 0.1), (0, 0, 0.5)], [0.03, 0.1, 0.13, 0.05], "canvas", 7, tint), pipe([(0, 0.0, -0.75), (0, 0.0, -0.5)], [0.01, 0.05], "paint", 5, "#d9a21f")]
    out.append(sheet(lambda u, v: np.stack([(v - 0.5) * 0.4 * (0.3 + u), 0.02 + 0 * u, 0.4 + u * 0.4], 1), 1, 2, "canvas", tint, both=True))
    for s in (-1, 1):
        w = sheet(lambda u, v, s=s: np.stack([s * (0.08 + u * span), 0.02 + 0 * u, -0.28 + v * (0.52 - 0.34 * u) + 0.12 * u + 0.25 * u**2], 1), 8, 3, "canvas", tint, both=True)
        out.append(w)
    return join(out)


# --- Storm ---------------------------------------------------------------------------


def shiphull(L, W, top, low, hull, band, nose=0.35):
    def side(u, v):
        z = -L / 2 + u * L
        a = np.clip(u / nose, 0, 1)
        b = np.clip((1 - u) / 0.12, 0, 1)
        half = W / 2 * np.sqrt(1 - (1 - a) ** 2) * (0.75 + 0.25 * np.sqrt(b))
        lift = 2.4 * (1 - a) ** 2 + 0.8 * (1 - b) ** 2
        y = low + v * (top + lift - low)
        flare = 0.8 + 0.2 * v
        flare = np.where(u < nose, 0.45 + 0.55 * v**0.8 + (0.2 * a), flare)
        return np.stack([half * np.minimum(flare, 1), y, z - (1 - a) * (v * 4 - 1.5)], 1)

    red = sheet(lambda u, v: side(u, v * 0.42), 30, 3, "paint", band)
    main = sheet(lambda u, v: side(u, 0.42 + v * 0.58), 30, 4, "rust", hull)
    out = []
    for p in (red, main):
        if (p.n[:, 0]).sum() < 0:
            p = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
        out += [p, p.mirror()]

    def deck(u, v):
        p = side(u, np.full_like(u, 0.93))
        p[:, 0] *= v * 2 - 1
        return p

    out.append(sheet(deck, 24, 2, "plate", "#6d5148", both=True))
    return join(out), side


def freighter():
    L, W = 62, 12
    h, side = shiphull(L, W, 8.4, -3.2, "#3b4a52", "#7d2f26")
    c = "#e2dccb"
    out = [h, box(11.4, 9.4, 1.0, "rust", 0, -2, L / 2 - 1.0, 0.1, "#3b4a52")]
    z = 20
    out += [box(10.4, 5, 10, "steel", 0, 7.6, z, 0.1, c), box(9.4, 3.2, 8, "steel", 0, 12.6, z, 0.1, c), box(11.4, 2.6, 4, "steel", 0, 15.6, z - 1.6, 0.1, c), box(11.8, 0.3, 4.6, "steel", 0, 18.2, z - 1.6, 0.05, "#7d2f26")]
    out += [box(11.0, 1.1, 0.12, "glass", 0, 16.4, z - 3.64, 0, glow=1, tint="#c98f45")] + [box(0.14, 1.1, 0.2, "steel", x, 16.4, z - 3.66, 0, c) for x in np.linspace(-5.4, 5.4, 9)]
    out += [drum(0.26, 0.12, "glass", sides=10, glow=1, tint="#c98f45").roll(90 * s).at(s * 5.25, 9.8, z + k) for s in (-1, 1) for k in (-3.6, -1.2, 1.2, 3.6)]
    out += [drum(1.7, 5, "steel", 0, 15.6, z + 3.4, 16, 1.5, tint=RED), drum(1.55, 0.9, "steel", 0, 20.4, z + 3.4, 16, tint="#24282b")]
    for zz in (-21, -7, 7):
        out += [box(7.4, 1.4, 9.4, "rust", 0, 7.4, zz, 0.08, "#5b6a5e"), box(7.8, 0.3, 9.8, "steel", 0, 8.8, zz, 0.05, "#4c5a50")]
    for zz in (-14, 0):
        out += [drum(0.5, 14, "steel", 0, 7.6, zz, 12, 0.35, tint="#d9a21f"), box(6, 0.5, 0.6, "steel", 0, 17.8, zz, 0.05, "#d9a21f")]
        for s in (-1, 1):
            out += [bar((s * 0.5, 10, zz), (s * 4.6, 18.4, zz - 7), 0.3, 0.3, "steel", "#d9a21f"), pipe([(s * 2.6, 18, zz), (s * 4.6, 18.4, zz - 7), (s * 4.6, 10.2, zz - 7)], 0.05, "iron", 4)]
    for s in (-1, 1):
        for k in np.linspace(0.08, 0.98, 26):
            p = side(np.array([k]), np.array([1.0]))[0]
            out.append(box(0.07, 1.1, 0.07, "steel", s * p[0], p[1] - 0.05, p[2], 0, c))
        P = side(np.linspace(0.05, 1, 16), np.ones(16)) * [s, 1, 1] + [0, 1.0, 0]
        out.append(pipe(P, 0.045, "steel", 4, c))
        out.append(join(drum(0.8, 4.2, "paint", y=-2.1, sides=10, tint="#d9762f").pitch(90)).at(s * 5.4, 13.6, z + 1))
        out.append(ball(0.25, "lamp", s * 6.0, 17.2, z - 1.6, 5, glow=2, tint="#ff5a4a" if s < 0 else "#59e08a"))
    return join(out)


def rig():
    out = []
    y = "#d9a21f"
    for x in (-14, 14):
        for z in (-14, 14):
            out += [drum(1.7, 27, "steel", x, -4, z, 16, tint=y), drum(1.76, 5, "rust", x, -4, z, 16)]
            for h in (4, 13):
                pass
    for a in (0, 90):
        for s in (-1, 1):
            # High braces only, so there is a way through below.
            out.append(join(bar((-14, 15.5, s * 14), (-5, 21.6, s * 14), 0.7, 0.7, "steel", y), bar((14, 15.5, s * 14), (5, 21.6, s * 14), 0.7, 0.7, "steel", y)).yaw(a))
    out += [box(34, 1.6, 34, "steel", y=22, bevel=0.1, tint="#7d8a86"), box(34.6, 0.5, 34.6, "plate", y=23.6, bevel=0.05, tint="#c9762f"), box(33.4, 0.1, 33.4, "plate", y=24.1, bevel=0)]
    for x in np.arange(-15, 16, 5):
        out += [bar((x, 21.8, -17), (x, 21.8, 17), 0.3, 0.7, "steel", "#5d6a66"), bar((-17, 21.8, x), (17, 21.8, x), 0.3, 0.6, "steel", "#5d6a66")]
    cab = "#d8d8d0"
    out += [box(12, 5.6, 9, "sheet", -9, 24.1, 10, 0.08, cab), box(9, 3.6, 7, "sheet", -9, 29.7, 10.5, 0.08, cab), box(8, 4.2, 6, "sheet", 11, 24.1, 12, 0.08, "#7d2f26"), drum(1.8, 6, "steel", -13, 24.1, -10, 14, tint=cab), drum(1.8, 6, "steel", -8.6, 24.1, -10, 14, tint=cab)]
    out += [window(1.4, 1.2, x, 26, 5.45, True, cab, (1, 1), sill=False) for x in (-13, -10.6, -8.2, -5.8)] + [window(1.2, 1.0, x, 31, 6.95, True, cab, (1, 1), sill=False) for x in (-12, -9, -6)]
    # Derrick.
    for x in (-1, 1):
        for z in (-1, 1):
            out.append(bar((8 + x * 3, 24, 6 + z * 3 - 6), (8 + x * 0.9, 52, z * 0.9), 0.32, 0.32, "steel", "#b5463c"))
    for i in range(7):
        a, b = i / 7, (i + 1) / 7
        wa, wb = 3 - 2.1 * a, 3 - 2.1 * b
        ya, yb = 24 + 28 * a, 24 + 28 * b
        for q in (0, 90, 180, 270):
            out.append(join(bar((-wa, ya, -wa), (wb, yb, -wb), 0.14, 0.14, "steel", "#b5463c"), bar((-wb, yb, -wb), (wb, yb, -wb), 0.16, 0.16, "steel", "#b5463c")).yaw(q).at(8, 0, 0))
    out += [ball(0.5, "lamp", 8, 52.6, 0, 6, glow=2, tint="#ff5a4a")]
    for s in (-1, 1):
        for a in (0, 90):
            q = [box(0.07, 1.1, 0.07, "steel", x, 24.1, s * 17, 0, y) for x in np.arange(-17, 17.1, 2.4)] + [box(34, 0.08, 0.08, "steel", 0, h, s * 17, 0, y) for h in (24.7, 25.2)]
            out.append(join(q).yaw(a))
        out += [turned([(0.4, 21.3), (0.15, 21.8)], "lamp", 8, x, 0, s * 15, glow=2) for x in (-9, 0, 9)]
    # Crane arm.
    out += [drum(1.2, 4, "steel", -14, 24, -14, 14, tint=y), bar((-14, 28, -14), (-24, 39, -26), 0.7, 0.9, "steel", y), pipe([(-24, 39, -26), (-24, 26, -26)], 0.06, "iron", 4)]
    return join(out)


def stack():
    return strata(lambda t: 6.3 - 1.7 * step(t, 0.52, 0.04) - 0.9 * t**3, 31, 21, "searock", rough=0.26, layer=3.4)


def wreck():
    """The front of a broken tanker, standing in the sea with her side torn open: a way through 17 wide, 15 high."""
    out = []
    a = np.radians(np.linspace(180, 0, 15))
    inner = [(-8.5, -4)] + [(8.5 * np.cos(q), 6.8 + 8.2 * np.sin(q)) for q in a] + [(8.5, -4)]
    outer = [(-17, -4), (-17.4, 6), (-16.4, 14), (-13.4, 19.4), (-6, 21), (0, 21.6), (6, 21), (13.4, 19.4), (16.4, 14), (17.4, 6), (17, -4)]
    r = np.random.default_rng(4)
    q = [(x + r.uniform(-0.35, 0.35), y + r.uniform(-0.3, 0.3)) for x, y in inner]
    face = outer[:1] + inner[:1] + q[1:-1] + inner[-1:] + outer[:0:-1]
    out.append(prism(face, 8, "rust", "#7a5140"))
    # Her plates: paint above, red lead below, laid over each other round the outside.
    O = np.array(outer)
    for i, (p, q_) in enumerate(zip(O, O[1:])):
        for k, z in enumerate((-2.7, 0, 2.7)):
            low = (p[1] + q_[1]) / 2 < 8
            c_ = ("#6b2f27", "#74352b") if low else ("#46606a", "#3d545d")
            m = (p + q_) / 2
            o = 0.06 + 0.05 * ((i + k) % 2)
            n = unit(np.array([m[0], (m[1] - 8) * 0.8]))
            out.append(bar((*(p + n * o), z), (*(q_ + n * o), z), 2.74, 0.12, "paint" if (i * 3 + k) % 4 else "rust", c_[k % 2]))
    # Ribs and torn plates round the hole.
    for z in (-4.2, -1.4, 1.4, 4.2):
        for p, k in zip(inner, inner[1:]):
            out.append(bar((p[0] * 1.03, p[1] * 1.01, z), (k[0] * 1.03, k[1] * 1.01, z), 0.3, 0.7, "rust", "#8c5a3c"))
    for i in range(16):
        q_ = a[r.integers(len(a))]
        x, y = 8.6 * np.cos(q_), 6.8 + 8.4 * np.sin(q_)
        w = r.uniform(0.6, 1.5)
        s = r.choice((-1, 1))
        out.append(made([(x - w, y, s * 4.0), (x + w, y + 0.4, s * 4.0), (x * 0.94, y - 0.1, s * (4.6 + w))], [(0, 1, 2), (0, 2, 1)], "rust"))
    for x in np.arange(-16, 17, 2.0):
        for y in np.arange(16.5, 20.5, 1.4):
            for z in (-4.02, 4.02):
                if y < 21 - abs(x) * 0.16 - (abs(x) > 12) * 1.8:
                    out.append(box(0.14, 0.14, 0.06, "rust", x, y, z, 0))
    # Deck gear, leaning.
    out += [box(18, 0.5, 8.6, "plate", 0, 21.3, 0, 0.05, "#6d5148"), drum(0.6, 13, "rust", 4, 21.5, 0, 12, 0.4).roll(0), bar((4, 32, 0), (-6, 25, 0), 0.3, 0.3, "rust"), drum(1.3, 2.2, "rust", -6, 21.6, 0, 12, tint="#7d2f26"), box(4.4, 3.4, 5, "rust", 9.5, 20.6, 0, 0.08, "#c9c0ab"), box(3.6, 0.9, 5.1, "glass", 9.5, 22.3, 0, 0, tint="#22282b")]
    for x in np.arange(-9, 10, 2):
        out += [box(0.08, 1.1, 0.08, "rust", x, 21.7, z, 0) for z in (-4.1, 4.1)]
    out += [bar((-9, 22.7, z), (9, 22.7, z), 0.06, 0.06, "rust") for z in (-4.1, 4.1)]
    for s in (-1, 1):
        out.append(ball(0.4, "lamp", s * 7.0, 14.8, -4.6, 6, glow=2, tint="#ff5a4a"))
    return join(out)


def buoy():
    out = [turned([(0, -1.2), (1.3, -0.8), (1.6, 0.2), (1.4, 0.7), (0, 0.8)], "paint", 16, tint=RED), turned([(0.9, 0.7), (0.35, 3.2)], "paint", 6, tint="#e8e6df"), drum(0.4, 0.2, "iron", 0, 3.2, 0, 10), turned([(0.22, 3.4), (0.26, 3.9), (0, 4.1)], "lamp", 8, glow=2, tint="#ff5a4a")]
    return join(out)


def lifeboat():
    from town import rowboat

    return join(rowboat().scale(1.5), box(2.0, 0.06, 1.6, "canvas", 0, 0.9, -1.4, 0, "#d9762f"))


# --- Sky -------------------------------------------------------------------------------


def balloon(cols):
    """Basket at the foot, envelope 7.4 m round about 13 m up."""
    n = 16
    out = []
    prof = [(1.0, 4.4), (2.6, 6.2), (5.2, 9.0), (6.9, 11.6), (7.4, 13.6), (7.0, 16.0), (5.4, 18.6), (2.8, 20.4), (0, 21.0)]
    for i in range(n):
        out.append(turned(prof, "canvas", 3, tint=cols[i % len(cols)], arc=(360 / n * i, 360 / n * (i + 1)), sharp=80))
        a = np.radians(360 / n * i)
        P = [((r + 0.03) * np.cos(a), y, (r + 0.03) * np.sin(a)) for r, y in prof]
        out.append(pipe(P, 0.045, "canvas", 4, "#d8cdb4", caps=False))
    out += [turned([(7.45, 13.0), (7.47, 14.0)], "canvas", 32, tint="#efe7d6"), turned([(1.2, 4.0), (1.0, 4.5)], "canvas", 14, tint="#4a4f52")]
    # Basket: woven, with a padded rim and the burner.
    out += [box(1.7, 1.2, 1.7, "canvas", y=0, bevel=0.1, tint="#9a6f3f"), ring(0.0, 0.0, "canvas", n=3, sides=3) if False else None]
    for a in range(4):
        out += [bar((-0.88, 1.22, -0.88), (0.88, 1.22, -0.88), 0.16, 0.16, "canvas", "#6b2f27", 0.05).yaw(90 * a), bar((-0.8, 1.2, -0.8), (-0.5, 2.7, -0.5), 0.05, 0.05, "iron").yaw(90 * a), pipe([(-0.5, 2.7, -0.5), (-0.95 * 0.72, 4.3, -0.95 * 0.72)], 0.02, "iron", 4).yaw(90 * a)]
        for k in (0.3, 0.6, 0.9):
            out.append(box(1.74, 0.05, 0.03, "canvas", 0, k, -0.86, 0, "#7d5a33").yaw(90 * a))
    out += [box(1.1, 0.08, 1.1, "iron", y=2.66), drum(0.16, 0.5, "metal", -0.22, 2.7, 0, 8), drum(0.16, 0.5, "metal", 0.22, 2.7, 0, 8), turned([(0.05, 3.2), (0.17, 3.5), (0, 4.5)], "hot", 7, glow=3)]
    return join(out)


def airship():
    L, R = 26, 8
    prof = [(R * np.sqrt(max(0, 1 - (abs(t) ** 2.3))), t * (L + 6)) for t in np.linspace(-1, 1, 27)]
    out = []
    for i in range(16):
        out.append(turned(prof, "canvas", 2, tint="#d9d2bf" if i % 2 else "#cfc6ae", arc=(22.5 * i, 22.5 * i + 22.5), sharp=80))
        a = np.radians(22.5 * i)
        out.append(pipe([((r + 0.02) * np.cos(a), y, (r + 0.02) * np.sin(a)) for r, y in prof], 0.05, "canvas", 4, "#a89f88", caps=False))
    hull = join(out).pitch(-90)
    k = 8.02
    out = [hull.at(0, 10, 0)]
    nose = turned([(p[0] + 0.03, p[1]) for p in prof[:6]], "steel", 32, tint="#8c5a3c", sharp=80).pitch(-90).at(0, 10, 0)
    out.append(nose)
    for a in (0, 90, 180, 270):
        fin = prism([(5.0, 20), (10.4, 25), (10.4, 31), (1.0, 31.4)], 0.4, "canvas", "#a8372c")
        fin = fin.turn([[1, 0, 0], [0, 0, 1], [0, 1, 0]]).roll(a)
        out.append(fin.at(0, 10, 0))
    # Gondola.
    out += [box(3.6, 2.4, 11, "wood", 0, 0.1, -2, 0.3, "#7a4a30"), box(3.8, 0.2, 11.4, "wood", 0, 2.5, -2, 0.05, "#5b3a26"), box(3.7, 0.18, 11.2, "brass", 0, 0.9, -2, 0.03)]
    for s in (-1, 1):
        out += [box(0.08, 0.95, 1.1, "glass", s * 1.82, 1.25, z, 0, glow=1, tint="#c98f45") for z in np.arange(-6.6, 3, 1.55)]
        out += [bar((s * 1.5, 2.6, z), (s * 3.0, 3.4, z), 0.12, 0.12, "steel") for z in (-6, 2)]
        out.append(join(drum(0.75, 2.6, "steel", y=-1.3, sides=14, tint="#8c5a3c", bevel=0.2).pitch(90), bar((0, 0, 0), (-s * 3.2, 2.0, 0), 0.2, 0.3, "steel"), drum(0.2, 0.5, "brass", y=0, sides=8).pitch(90).at(0, 0, 1.4)).at(s * 5.2, 1.4, 5))
    out += [box(2.6, 1.0, 0.1, "glass", 0, 1.25, -7.55, 0, glow=1, tint="#c98f45")]
    return join(out)


def prop():
    out = [ball(0.24, "brass", n=5)]
    for i in range(3):
        out.append(prism([(-0.12, 0.1), (0.12, 0.1), (0.24, 1.0), (0.1, 1.9), (-0.08, 1.9), (-0.14, 1.0)], 0.06, "wood").yaw(18).roll(120 * i))
    return join(out)


def peak():
    def f(u, v):
        th = u * 2 * np.pi
        h = 35 * v
        d = np.stack([np.cos(th), v * 3, np.sin(th)], 1)
        ridge = 1 - np.abs(fbm(d, 1.7, 5, 31))
        r = (12.6 - 5.0 * step(v, 0.26, 0.05) - 3.6 * step(v, 0.62, 0.06) - 3.4 * v**2) * (0.72 + 0.36 * ridge)
        r = r * np.sqrt(np.clip(1 - np.clip((v - 0.93) / 0.07, 0, 1) ** 2, 0, 1))
        return np.stack([np.cos(th) * r, h - 1 + 1.4 * fbm(d, 2.3, 3, 8) * v, np.sin(th) * r], 1)

    p = sheet(f, 40, 30, "searock", "#7c7f86")
    if (p.n * (p.v * [1, 0, 1])).sum() < 0:
        p = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
    # Snow lies where it isn't steep.
    snow = (p.n[p.t].mean(1)[:, 1] + 0.012 * (p.v[p.t].mean(1)[:, 1] - 16) + 0.22 * noise(p.v[p.t].mean(1), 0.5, 3)) > 0.36
    V = p.v[p.t].reshape(-1, 3)
    N = p.n[p.t].reshape(-1, 3)
    out = []
    for k, m in ((snow, "snow"), (~snow, "searock")):
        i = np.repeat(k, 3)
        n = i.sum()
        out.append(made(V[i], np.arange(n).reshape(-1, 3), m, N[i], tint=None if m == "snow" else "#6f737c"))
    return join(out)


def observatory():
    w = "#d9dcdc"
    base = join(drum(9, 8.6, "stone", sides=32, tint="#a9a79f"), box(0.1, 0.1, 0.1, "trim"), turned([(9.0, 8.2), (9.4, 8.6), (9.4, 9.1), (8.9, 9.1)], "trim", 32))
    out = [base]
    for i in range(12):
        out.append(join(window(1.2, 2.6, 0, 3.2, -8.95, i % 3 > 0, w, (1, 2), sill=False), box(0.5, 8.3, 0.5, "trim", 2.35, 0, -8.7, 0.05)).yaw(30 * i))
    a = np.linspace(0, np.pi / 2, 10)
    dome = turned([(9.0 * np.cos(q), 9 + 9.0 * np.sin(q)) for q in a], "metal", 28, tint="#b9c2c4", arc=(8, 352), sharp=80)
    out.append(dome.yaw(90))
    out += [pipe([(s * 1.2, 9 + 8.95 * np.sin(q), -8.95 * np.cos(q)) for q in np.linspace(0, np.pi * 0.62, 12)], 0.2, "steel", 6, w) for s in (-1, 1)]
    for i in range(1, 12):
        t = np.radians(30 * i)
        out.append(pipe([(9.05 * np.cos(q) * np.sin(t), 9 + 9.05 * np.sin(q), -9.05 * np.cos(q) * np.cos(t)) for q in a[:-1]], 0.07, "steel", 4, w, caps=False))
    scope = join(pipe([(0, 0, 0), (0, 0, -6.6)], [1.0, 1.0], "steel", 16, "#e8e6df"), pipe([(0, 0, -6.4), (0, 0, -7.4)], 1.12, "steel", 16, "#4a4f52"), pipe([(0, 0, 0.2), (0, 0, 2.2)], [0.95, 0.5], "brass", 14))
    out.append(scope.pitch(38).at(0, 11.5, 0))
    out += [boulder(10.6, 6, 9, "searock", 30, 0.25, "#6f737c").at(0, -3.2, 0)]
    return join(out)


def pylon():
    c = "#7d8a86"
    out = []
    for x in (-1, 1):
        for z in (-1, 1):
            out.append(bar((x * 1.6, -2, z * 1.6), (x * 0.7, 29, z * 0.7), 0.3, 0.3, "steel", c))
    for i in range(8):
        a, b = i / 8, (i + 1) / 8
        wa, wb = 1.6 - 0.9 * a, 1.6 - 0.9 * b
        for q in (0, 90, 180, 270):
            out.append(join(bar((-wa, -2 + 31 * a, -wa), (wb, -2 + 31 * b, -wb), 0.12, 0.12, "steel", c), bar((-wb, -2 + 31 * b, -wb), (wb, -2 + 31 * b, -wb), 0.12, 0.12, "steel", c)).yaw(q))
    out += [box(6, 0.5, 1.6, "steel", y=28.6, bevel=0.05, tint=RED), ball(0.35, "lamp", 0, 29.9, 0, 6, glow=2, tint="#ff5a4a")]
    out += [ring(0.6, 0.12, "iron", s * 2.7, 28.2, 0, 14, 6).yaw(90 * 0) for s in (-1, 1)]
    return join(out)


def kite():
    out = [made([(0, 1.2, 0), (0.8, 0.3, 0.15), (0, -1.4, 0), (-0.8, 0.3, 0.15)], [(0, 1, 2), (0, 2, 1), (0, 2, 3), (0, 3, 2)], "canvas", tint=RED)]
    out.append(pipe([(0, -1.4 - 0.5 * i, 0.3 * np.sin(i)) for i in range(8)], 0.02, "canvas", 4))
    out += [made([(-0.2, -1.6 - 0.8 * i, 0), (0.2, -1.5 - 0.8 * i, 0.1), (0.2, -1.75 - 0.8 * i, 0), (-0.2, -1.4 - 0.8 * i, 0.1)], [(0, 1, 2), (0, 2, 1), (0, 1, 3), (0, 3, 1)], "canvas", tint="#d9a21f") for i in range(4)]
    return join(out)


# --- Launch site ------------------------------------------------------------------------


def rocket():
    w, r = "#eeeae0", RED
    out = [
        turned([(4.0, 3), (4.4, 5), (4.4, 21)], "paint", 32, tint=w), turned([(4.42, 21), (4.42, 24)], "paint", 32, tint=r), turned([(4.4, 24), (4.4, 38), (3.6, 40.5)], "paint", 32, tint=w),
        turned([(3.62, 40.5), (3.62, 42)], "paint", 32, tint="#2a2c2d"), turned([(3.6, 42), (3.6, 53)], "paint", 32, tint=w), turned([(3.6, 53), (3.4, 56), (2.7, 60), (1.6, 64), (0.5, 66.8), (0, 67.4)], "paint", 32, tint=r, sharp=80),
        pipe([(0, 67, 0), (0, 70, 0)], [0.1, 0.03], "metal", 6),
    ]
    out += [ring(4.43, 0.07, "steel", n=32, sides=5).pitch(90).at(0, y, 0) for y in (9, 13, 17, 28, 33)]
    # Long panel lines, square patches, hatches.
    for i in range(8):
        a = 45 * i
        out += [box(0.12, 33, 0.08, "steel", 0, 5, -4.42, 0, "#c9c5ba").yaw(a), box(1.7, 3.5, 0.06, "paint", 0, 25.4 + 4.2 * (i % 2), -4.4, 0, "#2a2c2d").yaw(a + 22.5)]
    out += [join(ring(0.75, 0.12, "steel", 0, 48, -3.62, 18, 6), drum(0.7, 0.1, "glass", sides=16, glow=1, tint="#c98f45").pitch(-90).at(0, 48, -3.55)).yaw(a) for a in (0, 90, 180, 270)]
    for a in (45, 135, 225, 315):
        fin = prism([(4.2, 14), (4.2, 3), (8.8, -0.5), (8.8, 4.5)], 0.45, "paint", r)
        out.append(fin.yaw(a))
        out.append(drum(0.25, 5.2, "steel", 0, -0.6, -8.8, 8, tint="#2a2c2d").yaw(a + 90))
    for x, z in ((0, 0), (2.1, 0), (-2.1, 0), (0, 2.1), (0, -2.1)):
        out.append(turned([(0.5, 3.4), (0.62, 2.4), (1.0, 0.9), (1.15, 0.0), (1.05, 0.0), (0.55, 2.4)], "metal", 16, x, 0, z, tint="#8a7f74"))
    return join(out)


def gantry():
    c = "#b5463c"
    out = [box(12, 1.2, 12, "concrete", bevel=0.08)]
    for x in (-4, 4):
        for z in (-4, 4):
            out.append(bar((x, 1, z), (x, 65, z), 0.6, 0.6, "steel", c))
    for i in range(11):
        y = 4 + i * 6
        out += [box(8.8, 0.18, 8.8, "plate", y=y, bevel=0.03, tint="#8a8f8c")]
        for a in (0, 90, 180, 270):
            q = [bar((-4, y, -4), (4, y, -4), 0.35, 0.45, "steel", c), box(8.6, 0.07, 0.07, "steel", 0, y + 1.1, -4.3, 0, "#d9a21f")]
            if i < 10:
                q += [bar((-4, y, -4), (0, y + 6, -4), 0.18, 0.18, "steel", c), bar((4, y, -4), (0, y + 6, -4), 0.18, 0.18, "steel", c)]
            if i % 2 == a // 90 % 2:
                q.append(turned([(0.32, y - 0.7), (0.12, y - 0.2)], "lamp", 8, 0, 0, -3.6, glow=2))
            out.append(join(q).yaw(a))
    # Lift shaft, arms to the rocket, crane on top.
    out += [box(2.4, 60, 2.4, "sheet", -1.8, 1, 2.2, 0.05, "#9aa3a5")]
    for y in (22, 40, 52):
        out += [bar((4, y, 0), (10.5, y, 0), 1.6, 1.4, "steel", c), box(6.5, 0.08, 1.7, "plate", 7.2, y + 0.7, 0, 0), pipe([(4, y - 1, 0.6), (8, y - 2.2, 0.6), (11, y - 0.6, 0.6)], 0.16, "iron", 6)]
    out += [box(3, 3, 3, "steel", 0, 65, 0, 0.1, "#d9a21f"), bar((-7, 69, 0), (12, 69, 0), 0.8, 1.1, "steel", "#d9a21f"), pipe([(11, 68.6, 0), (11, 63, 0)], 0.05, "iron", 4), ball(0.6, "lamp", 0, 70.4, 0, 6, glow=3, tint="#ff5a4a")]
    return join(out)


def hangar():
    """A great assembly hall, open at both ends: way through 30 wide and 28 high, 60 long."""
    out = []
    w = "#d6d6ce"
    for s in (-1, 1):
        out += [box(17, 40, 60, "sheet", s * 23.5, 0, 0, 0.15, w), box(17.5, 3, 60.5, "concrete", s * 23.5, 0, 0, 0.1)]
        for z in (-30.2, 30.2):
            out += [box(1.4, 29, 1.2, "steel", s * 15.4, 0, z, 0.08, "#d9a21f"), box(9, 30, 0.8, "sheet", s * 21, 1, z, 0.06, "#7d8a86")] + [box(8.6, 0.3, 1.0, "steel", s * 21, y, z, 0, "#5d6a66") for y in (6, 12, 18, 24)]
        for z in np.arange(-25, 26, 10):
            out += [girder_((s * 14.7, 0, z), (s * 14.7, 28, z)), turned([(0.8, 22.6), (0.25, 23.3)], "lamp", 10, s * 13, 0, z, glow=2), bar((s * 14.7, 23.4, z), (s * 13, 23.4, z), 0.15, 0.15, "steel")]
            out += [box(0.2, 1.2, 7.0, "glass", s * 15.05, y, z, 0, glow=0.9, tint="#c98f45") for y in (8, 15)]
        for y in (7, 14, 21):
            out += [box(1.8, 0.14, 58, "plate", s * 14.2, y, 0, 0), box(0.07, 0.07, 58, "steel", s * 13.3, y + 1.1, 0, 0, "#d9a21f")]
    out += [box(64, 12, 60, "sheet", 0, 28, 0, 0.15, w), box(65, 1.0, 61, "steel", 0, 39.6, 0, 0.1, "#7d8a86")]
    for z in np.arange(-25, 26, 10):
        out.append(box(30, 1.2, 0.8, "steel", 0, 27, z, 0.05, "#5d6a66"))
    for z in (-30.3, 30.3):
        out += [box(31, 1.4, 1.2, "steel", 0, 28, z, 0.08, "#d9a21f"), box(13, 6.5, 0.4, "paint", 0, 31.4, z, 0.08, "#2f5a6b")] + [ball(0.3, "lamp", x, 29, z * 1.02, 5, glow=2) for x in np.linspace(-14, 14, 9)]
        # A painted ring and star on the front.
        out += [ring(2.4, 0.25, "paint", 0, 34.6, z * 1.008, 26, 6, tint="#eeeae0")]
        star = [((2.0 if i % 2 == 0 else 0.8) * np.sin(np.pi * i / 5), (2.0 if i % 2 == 0 else 0.8) * np.cos(np.pi * i / 5)) for i in range(10)]
        out.append(prism(star[::-1], 0.5, "paint", "#eeeae0").at(0, 34.6, z * 1.008))
    return join(out)


def girder_(a, b):
    return bar(a, b, 0.7, 0.9, "steel", "#5d6a66")


def mast():
    c = "#9aa3a5"
    out = [box(2.4, 0.8, 2.4, "concrete", bevel=0.05)]
    for x in (-0.6, 0.6):
        for z in (-0.6, 0.6):
            out.append(bar((x, 0.6, z), (x * 0.8, 30, z * 0.8), 0.14, 0.14, "steel", c))
    for i in range(14):
        y = 1 + i * 2.05
        for q in (0, 90, 180, 270):
            out.append(bar((-0.58, y, -0.58), (0.56, y + 2.05, -0.56), 0.07, 0.07, "steel", c).yaw(q))
    out.append(box(5.4, 3.2, 0.3, "steel", y=30, bevel=0.04, tint="#5d6a66"))
    for x in (-1.9, 0, 1.9):
        for y in (30.8, 32.3):
            for s in (-1, 1):
                out.append(join(drum(0.62, 0.5, "steel", sides=12, tint="#36423c").pitch(-90), drum(0.54, 0.08, "lamp", sides=12, glow=3).pitch(-90).at(0, 0, -0.5)).yaw(0 if s < 0 else 180).at(x, y, s * 0.2))
    return join(out)


def sphere():
    out = [ball(7.4, "paint", 0, 11, 0, 18, tint="#dfe2df"), ring(7.45, 0.14, "steel", n=40, sides=5).pitch(90).at(0, 11, 0), ring(7.45, 0.08, "steel", n=40, sides=5).at(0, 11, 0)]
    for i in range(8):
        a = np.radians(45 * i + 22.5)
        out += [pipe([(np.cos(a) * 7.3, 0, np.sin(a) * 7.3), (np.cos(a) * 7.1, 10.4, np.sin(a) * 7.1)], 0.32, "steel", 8, "#9aa3a5")]
        b = a + np.radians(45)
        out.append(pipe([(np.cos(a) * 7.3, 0.6, np.sin(a) * 7.3), (np.cos(b) * 7.2, 7.5, np.sin(b) * 7.2)], 0.08, "steel", 5, "#9aa3a5"))
    out += [pipe([(0, 18.3, 0), (0, 19.6, 0), (3, 19.6, 0), (8.6, 14, 0), (8.6, 0, 0)], 0.28, "brass", 8), box(1.6, 0.4, 1.6, "plate", 0, 18.3, 0), box(5, 2.2, 0.05, "paint", 0, 10, -7.46, 0, "#2f6b74")]
    return join(out)


def rack():
    """Pipes over the road: way through 15 wide, 13 high."""
    c = "#5d6a66"
    out = []
    for s in (-1, 1):
        for z in (-1.9, 1.9):
            out += [bar((s * 8.3, 0, z), (s * 8.3, 16.8, z), 0.7, 0.7, "steel", c), bar((s * 12.2, 0, z), (s * 12.2, 16.8, z), 0.7, 0.7, "steel", c)]
            out += [bar((s * 8.3, a, z), (s * 12.2, a + 4, z), 0.22, 0.22, "steel", c) for a in (0.5, 5, 9)]
        out += [box(1.8, 0.8, 5.6, "concrete", s * 8.3, 0, 0, 0.05), box(1.8, 0.8, 5.6, "concrete", s * 12.2, 0, 0, 0.05)]
        for y in np.arange(0.9, 6, 1.3):
            out.append(box(0.74, 0.65, 0.74, "paint", s * 8.3, y, -1.9, 0, "#d9a21f"))
    for z in (-1.9, 1.9):
        out += [bar((-13, 13.4, z), (13, 13.4, z), 0.6, 0.9, "steel", c), bar((-13, 16.6, z), (13, 16.6, z), 0.5, 0.7, "steel", c)] + [bar((x, 13.6, z), (x + 2.6, 16.4, z), 0.16, 0.16, "steel", c) for x in np.arange(-13, 12, 2.6)]
    for y, z, r, m, t in ((14.6, -0.9, 0.6, "metal", None), (14.5, 0.6, 0.45, "brass", None), (15.8, 0.2, 0.4, "steel", RED), (17.4, -0.6, 0.55, "paint", "#eeeae0"), (17.3, 0.8, 0.4, "steel", "#2f6b74")):
        out.append(pipe([(-14.5, y, z), (14.5, y, z)], r, m, 12, t))
        for x in (-9, 0, 9):
            out.append(drum(r + 0.13, 0.26, m, y=-0.13, sides=12, tint=t).roll(90).at(x, y, z))
    out += [turned([(0.4, 12.5), (0.14, 12.95)], "lamp", 8, x, 0, 0, glow=2) for x in (-5, 0, 5)]
    return join(out)


def dish():
    out = [drum(2.6, 0.8, "concrete", sides=18), turned([(1.9, 0.8), (1.4, 5), (1.4, 7)], "sheet", 16, tint="#d6d6ce"), box(3.6, 2.4, 2.6, "steel", y=6.6, bevel=0.1, tint="#9aa3a5")]
    a = np.linspace(0, 1, 9)
    bowl = turned([(7.0 * t, 2.6 * t * t) for t in a], "paint", 32, tint="#eeeae0", sharp=80)
    bowl = join(bowl, Part(bowl.v - [0, 0.12, 0], bowl.t[:, ::-1], -bowl.n, bowl.uv, bowl.col, bowl.mat), ring(7.0, 0.12, "steel", n=32, sides=5).pitch(90).at(0, 2.6, 0))
    bowl = join(bowl, [pipe([(np.cos(q) * 5.6, 1.7, np.sin(q) * 5.6), (0, 6.4, 0)], 0.09, "steel", 5) for q in np.radians((90, 210, 330))], drum(0.5, 0.9, "steel", y=5.9, sides=10, tint=RED), [pipe([(np.cos(q) * t * 7, 2.6 * t * t - 0.25, np.sin(q) * t * 7) for t in (0.1, 0.4, 0.7, 1)], 0.1, "steel", 4, "#9aa3a5") for q in np.radians(np.arange(0, 360, 30))])
    out.append(bowl.pitch(-48).at(0, 9.6, -0.6))
    return join(out)


def bunker():
    out = [prism([(-8, 0), (8, 0), (6.4, 5.4), (-6.4, 5.4)], 10, "concrete"), box(13.4, 0.6, 10.4, "concrete", y=5.3, bevel=0.08), box(9.4, 0.9, 0.3, "glass", 0, 3.3, -5.0, 0, glow=1.2, tint="#c98f45"), box(10, 0.3, 0.8, "concrete", 0, 4.3, -5.1, 0.05)]
    out += [box(1.4, 2.4, 0.2, "steel", 5.4, 0, -5.02, 0.03, "#d9a21f"), pipe([(-4, 5.8, 2), (-4, 11, 2)], 0.08, "steel", 6), box(1.4, 0.8, 0.1, "steel", -4, 9.8, 2, 0.02), drum(0.8, 0.8, "sheet", 3, 5.9, 2, 12)]
    return join(out)


def truck():
    out = [box(2.5, 0.4, 8.6, "steel", 0, 0.9, 0.5, 0.05, "#24282b"), box(2.5, 1.9, 2.1, "paint", 0, 1.0, -3.2, 0.18, "#d9a21f"), box(2.2, 0.8, 0.1, "glass", 0, 1.95, -4.25, 0.02), box(2.3, 0.6, 1.0, "paint", 0, 0.9, -4.6, 0.1, "#d9a21f"), pipe([(0, 2.4, -1.7), (0, 2.4, 4.6)], 1.15, "metal", 18), ring(1.18, 0.05, "steel", n=18, sides=4, z=0).at(0, 2.4, 0), ring(1.18, 0.05, "steel", n=18, sides=4, z=3).at(0, 2.4, 0)]
    for z in (-3.4, 2.4, 3.6):
        for s in (-1, 1):
            out += [drum(0.55, 0.4, "iron", y=-0.2, sides=16, tint="#1d1f20").roll(90).at(s * 1.15, 0.55, z), drum(0.26, 0.44, "metal", y=-0.22, sides=10).roll(90).at(s * 1.15, 0.55, z)]
    out += [box(0.4, 0.25, 0.05, "lamp", s * 0.8, 1.05, -5.11, 0, glow=2) for s in (-1, 1)]
    return join(out)


def cones():
    out = []
    for z in (-2, 0, 2):
        out.append(join(box(0.6, 0.06, 0.6, "paint", tint="#d9762f"), turned([(0.22, 0.05), (0.15, 0.3)], "paint", 10, tint="#d9762f"), turned([(0.15, 0.3), (0.1, 0.5)], "paint", 10, tint="#eeeae0"), turned([(0.1, 0.5), (0.03, 0.75)], "paint", 10, tint="#d9762f")).at(0, 0, z))
    return join(out)


# --- Rings, jumps and platforms, used everywhere ----------------------------------------


def gate():
    """The launch ring: magnets on a steel hoop, seven metres round, middle at the origin."""
    out = [ring(7.0, 0.32, "steel", n=56, sides=8, tint="#4a5350"), ring(7.0, 0.14, "brass", 0, 0, -0.42, 56, 6), ring(7.0, 0.14, "brass", 0, 0, 0.42, 56, 6)]
    for i in range(16):
        q = join(box(1.5, 0.75, 1.5, "steel", 0, 6.62, 0, 0.08, "#b5463c"), box(1.0, 0.1, 1.1, "lamp", 0, 6.52, 0, 0, "#ffd27a", glow=1.6), box(1.1, 0.2, 1.7, "brass", 0, 7.4, 0, 0.04))
        q = join(q, [pipe([(x, 7.6, -0.5), (x, 7.6, 0.5)], 0.13, "brass", 7) for x in (-0.4, 0, 0.4)])
        out.append(q.roll(22.5 * i))
    return join(out)


def hoop():
    """A bonus hoop, one metre round, to be scaled: striped, with bulbs."""
    out = []
    n = 24
    for i in range(n):
        a = np.linspace(2 * np.pi * i / n, 2 * np.pi * (i + 1) / n, 3)
        out.append(pipe(np.stack([np.cos(a), np.sin(a), a * 0], 1), 0.055, "paint", 7, "#b5463c" if i % 2 else "#efe7d6", caps=False))
        out.append(ball(0.032, "lamp", np.cos(a[0]) * 1.0, np.sin(a[0]) * 1.0, -0.06, 4, glow=2))
    return join(out)


def leap():
    """Two posts and a striped board where the rails must stop."""
    out = []
    for s in (-1, 1):
        out += [bar((s * 3.2, -8, 0), (s * 3.2, 4.6, 0), 0.4, 0.4, "wood"), turned([(0.18, 4.6), (0.3, 4.7), (0.3, 5.3), (0.1, 5.5)], "lamp", 8, s * 3.2, glow=2.4, tint="#ff5a4a")]
    for i in range(10):
        out.append(prism([(-0.5, 0), (0.0, 0), (0.5, 0.9), (0.0, 0.9)], 0.14, "paint", RED if i % 2 else "#efe7d6").at(-2.7 + 0.6 * i, 3.4, 0))
    return join(out)


SETS = {
    "canyon": {"spire": spire(), "stub": stub(), "arch": (arch(), {"reach": 8}), "rockgate": (rockgate(), {"reach": 8, "longest": 6}), "trestle": (trestle(), {"longest": 7}), "railway": (railway(), {"longest": 7, "floor": False}), "locomotive": (locomotive(), {"floor": False}), "coach": (coach(), {"floor": False}), "watertower": watertower(), "headframe": headframe(), "cactus": cactus(), "scrub": scrub(), "boulder": boulder(2.3, 1.7, 7, n=18), "buzzard": (bird("#3a2f28"), {"floor": False})},
    "storm": {"freighter": (freighter(), {"floor": False, "longest": 5}), "rig": (rig(), {"floor": False, "longest": 6}), "stack": stack(), "wreck": (wreck(), {"floor": False}), "buoy": (buoy(), {"floor": False}), "lifeboat": (lifeboat(), {"floor": False}), "rocklight": __import__("town").lighthouse(True)},
    "clouds": {"balloon-a": (balloon(["#b5463c", "#efe7d6"]), {"floor": False}), "balloon-b": (balloon(["#2f6b74", "#e0b33c", "#2f6b74", "#efe7d6"]), {"floor": False}), "balloon-c": (balloon(["#e0b33c", "#b5463c", "#efe7d6", "#2f6b74"]), {"floor": False}), "airship": (airship(), {"floor": False}), "airship-prop": (prop(), {"floor": False}), "peak": peak(), "observatory": observatory(), "pylon": pylon(), "kite": (kite(), {"floor": False}), "goose": (bird("#b8b2a6"), {"floor": False})},
    "launchpad": {"rocket": (rocket(), {"floor": False}), "gantry": (gantry(), {"longest": 7}), "hangar": (hangar(), {"longest": 7, "reach": 9}), "mast": (mast(), {"longest": 6}), "sphere": sphere(), "rack": (rack(), {"longest": 7}), "dish": dish(), "bunker": bunker(), "truck": truck(), "cones": cones()},
    "cab": __import__("train").CAB,
    "common": {**__import__("town").SHARED, **__import__("train").PARTS, **{k: (v, {"floor": False, "reach": 0.12, "longest": 9}) for k, v in __import__("people").hats().items()}, "gate": (gate(), {"floor": False}), "hoop": (hoop(), {"floor": False}), "leap": (leap(), {"floor": False}), "gull": (bird("#e8e8e4"), {"floor": False})},
}
if __name__ == "__main__":
    for name, m in SETS.items():
        if len(sys.argv) < 3 or name in sys.argv[2:]:
            print("==", name)
            finish(m, f"{sys.argv[1]}/{name}.glb")

"""Tidewick's buildings, put up stone by stone from the town's plan."""

import numpy as np
from field import fbm, smooth
from kit import *
from signs import SIGNS

STONE = "#c9c0ae"
WALLS = ["#f0dfc0", "#e7b9a6", "#bcd0c9", "#f3ead6", "#e3c98a", "#a9bccb", "#f5e6c8", "#5d6b70"]
WOODS = ["#2f5b63", "#7a2f28", "#f2ecdc", "#3f5a3a", "#24405e", "#8a5a2b", "#7a2f28", "#e9e2d0"]
BRICKS = ["#8a8078", "#7f7f7f", "#93857a", "#7a7a80", "#8f8a80", "#85807a"]


def wall(w, h, holes, layer, tint, lod, y0=0.0, reveal=0.16, x0=None):
    """A wall in the x-y plane facing +z at z=0, with square holes (x0, x1, y0, y1)."""
    x0 = -w / 2 if x0 is None else x0
    xs = sorted({x0, x0 + w, *[q for a in holes for q in a[:2]]})
    ys = sorted({y0, h, *[q for a in holes for q in a[2:4]]})
    V, T, N = [], [], []

    def quad(a, b, c, d, n):
        k = len(V)
        V.extend((a, b, c, d))
        N.extend([n] * 4)
        T.extend(((k, k + 1, k + 2), (k, k + 2, k + 3)))

    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            cx, cy = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            if any(a < cx < b and c < cy < d for a, b, c, d in holes):
                continue
            quad((xs[i], ys[j], 0), (xs[i + 1], ys[j], 0), (xs[i + 1], ys[j + 1], 0), (xs[i], ys[j + 1], 0), (0, 0, 1))
    if lod < 2:
        r = -reveal
        for a, b, c, d in holes:
            quad((a, c, r), (a, c, 0), (a, d, 0), (a, d, r), (1, 0, 0))
            quad((b, c, 0), (b, c, r), (b, d, r), (b, d, 0), (-1, 0, 0))
            quad((a, d, 0), (b, d, 0), (b, d, r), (a, d, r), (0, -1, 0))
            quad((a, c, r), (b, c, r), (b, c, 0), (a, c, 0), (0, 1, 0))
    return paint(fix(M(V, T, N)), layer, tint)


def window(x, y, w, h, wood, lod, rng, sill=True, bars=(2, 3), shutters=None, z=0.0):
    """Frame, bars, glass, curtains and a stone sill, set back into the wall."""
    out = []
    d = -0.1 + z
    glow = rng.uniform(0.35, 0.65)
    out.append(box(x - w / 2, x + w / 2, y, y + h, d - 0.06, d - 0.045, "glass", np.array([glow, glow, glow]), 0))
    if lod == 2:
        return join(out)
    f = 0.055
    b = 0.006 if lod == 0 else 0
    for a in (box(x - w / 2, x - w / 2 + f, y, y + h, d - 0.05, d + 0.02, "board", wood, b), box(x + w / 2 - f, x + w / 2, y, y + h, d - 0.05, d + 0.02, "board", wood, b),
              box(x - w / 2, x + w / 2, y, y + f, d - 0.05, d + 0.025, "board", wood, b), box(x - w / 2, x + w / 2, y + h - f, y + h, d - 0.05, d + 0.02, "board", wood, b)):
        out.append(a)
    if lod == 0:
        nx, ny = bars
        for i in range(1, nx):
            q = x - w / 2 + w * i / nx
            out.append(box(q - 0.013, q + 0.013, y + f, y + h - f, d - 0.042, d - 0.005, "board", wood, 0))
        for j in range(1, ny):
            q = y + h * j / ny
            t = 0.022 if j == ny // 2 and ny > 2 else 0.013
            out.append(box(x - w / 2 + f, x + w / 2 - f, q - t, q + t, d - 0.042, d - 0.002, "board", wood, 0))
        if rng.random() < 0.75:
            c = ["#e9dcc3", "#c98f7a", "#b9c7c2", "#d9c078"][rng.integers(4)]
            for s in (-1, 1):
                k = rng.uniform(0.16, 0.3) * w

                def drape(u, v, s=s, k=k):
                    return np.stack([x + s * (w / 2 - f - u * k * (1 - 0.35 * (1 - v) * v * 4)), y + f + v * (h - 2 * f), d - 0.04 + 0.012 * np.sin(u * 14)], 1)

                m = sheet(drape, 6, 3, "linen", c)
                if m.n[:, 2].mean() < 0:
                    m.t, m.n = m.t[:, ::-1], -m.n
                out.append(m)
    if sill:
        out.append(box(x - w / 2 - 0.08, x + w / 2 + 0.08, y - 0.09, y, d - 0.02, 0.07 + z, "stone", STONE, 0.012 if lod == 0 else 0))
    if shutters:
        for s in (-1, 1):
            q = x + s * (w / 2 + w * 0.26)
            out.append(box(q - w * 0.23, q + w * 0.23, y - 0.02, y + h + 0.02, 0.005 + z, 0.045 + z, "board", shutters, b, spin=0))
            if lod == 0:
                for k in range(2):
                    yy = y + h * (0.06 + 0.47 * k)
                    out.append(box(q - w * 0.17, q + w * 0.17, yy, yy + h * 0.38, 0.045 + z, 0.055 + z, "board", rgb(shutters) * 0.85, 0.006))
    return join(out)


def door(x, w, h, colour, lod, z=0.0, lights=True):
    d = -0.12 + z
    b = 0.008 if lod == 0 else 0
    out = [box(x - w / 2, x + w / 2, 0, h, d - 0.05, d, "board", colour, 0, spin=0)]
    if lod == 2:
        return join(out)
    for a in ((x - w / 2 - 0.07, x - w / 2), (x + w / 2, x + w / 2 + 0.07)):
        out.append(box(*a, 0, h + 0.07, d - 0.04, 0.03 + z, "board", "#efe8d8", b))
    out.append(box(x - w / 2 - 0.07, x + w / 2 + 0.07, h, h + 0.09, d - 0.04, 0.04 + z, "board", "#efe8d8", b))
    out.append(box(x - w / 2 - 0.12, x + w / 2 + 0.12, -0.12, 0.0, d - 0.05, 0.34 + z, "stone", STONE, 0.02 if lod == 0 else 0))
    if lod == 0:
        pw = w * 0.34
        for s in (-1, 1):
            q = x + s * w * 0.22
            for y0, y1 in ((0.16, h * 0.4), (h * 0.46, h * 0.68)):
                out.append(box(q - pw / 2, q + pw / 2, y0, y1, d - 0.005, d + 0.014, "board", rgb(colour) * 0.9, 0.012))
            if lights:
                out.append(box(q - pw / 2, q + pw / 2, h * 0.74, h * 0.94, d - 0.004, d + 0.004, "glass", PLAIN, 0))
            else:
                out.append(box(q - pw / 2, q + pw / 2, h * 0.74, h * 0.94, d - 0.005, d + 0.014, "board", rgb(colour) * 0.9, 0.012))
        out.append(lathe([(0, 0), (0.014, 0), (0.014, 0.02), (0.03, 0.035), (0.032, 0.05), (0.02, 0.066), (0, 0.07)], "metal", "#b98b3a", 10).turn(np.pi / 2, "x").move(x + w * 0.38, h * 0.45, d))
        out.append(box(x - 0.1, x + 0.1, h * 0.42, h * 0.445, d, d + 0.012, "metal", "#b98b3a", 0.003))
    return join(out)


def pitch(w, run, rise, layer, tint, lod, seed, sag=0.03):
    """One side of a roof, ridge at z=0, eaves at z=run, laid in courses."""
    n = {0: 13, 1: 5, 2: 1}[lod]
    m = {0: 7, 1: 2, 2: 1}[lod]
    L = np.hypot(run, rise)
    V, T, N, U = [], [], [], []
    xs = np.linspace(-w / 2, w / 2, m + 1)
    nz, ny = rise / L, run / L
    lift = 0.035 if lod == 0 else (0.05 if lod == 1 else 0)
    size = LAYERS[layer][1]
    rng = np.random.default_rng(seed)
    for i in range(n):
        k = len(V)
        a, b = i / n, (i + 1) / n
        for x in xs:
            dip = -sag * np.sin(np.pi * (x / w + 0.5)) - rng.uniform(0, 0.008 if lod == 0 else 0)
            for t, up in ((a, 0.0), (b, lift)):
                s = t * L
                V.append((x, -t * rise + ny * up + dip, t * run + nz * up))
                N.append((0, ny, nz))
                U.append((x / size, -s / size))
            V.append((x, -b * rise + dip, b * run))
            N.append((0, -0.5, 0.86))
            U.append((x / size, -b * L / size - lift / size))
            V.append(V[-2])
            N.append((0, -0.5, 0.86))
            U.append((x / size, -b * L / size))
        for j in range(m):
            p, q = k + j * 4, k + j * 4 + 4
            T += [(p, p + 1, q + 1), (p, q + 1, q)]
            if lift:
                T += [(p + 3, p + 2, q + 2), (p + 3, q + 2, q + 3)]
    o = fix(M(V, T, N, U))
    o.lay[:] = LAYERS[layer][0]
    o.col[:] = rgb(tint) if isinstance(tint, str) else tint
    return o


def pot(h=0.45, r=0.13, c="#b5653f"):
    return lathe([(r * 1.05, 0), (r * 1.05, 0.05), (r * 0.86, 0.07), (r * 0.78, h * 0.8), (r * 1.0, h * 0.84), (r * 1.0, h), (r * 0.8, h), (r * 0.74, h * 0.7)], "smooth", c, 12)


def chimney(w, d, h, lod, brick):
    out = [box(-w / 2, w / 2, -0.4, h - 0.22, -d / 2, d / 2, "brick", brick, 0.02 if lod == 0 else 0)]
    if lod < 2:
        out.append(box(-w / 2 - 0.05, w / 2 + 0.05, h - 0.3, h - 0.2, -d / 2 - 0.05, d / 2 + 0.05, "brick", brick, 0.012))
        out.append(box(-w / 2 - 0.03, w / 2 + 0.03, h - 0.2, h, -d / 2 - 0.03, d / 2 + 0.03, "stone", "#8d8678", 0.02))
    if lod == 0:
        for s in (-0.22, 0.22):
            out.append(pot().move(s * w, h - 0.02, 0))
    m = join(out)
    return over(m, "gravel", smooth(h - 0.9, h + 0.1, m.v[:, 1]) * 0.5)


def gutter(w, y, z, lod, drop=None):
    if lod == 2:
        return M()
    a = np.linspace(0, np.pi, 6 if lod == 0 else 4)
    r = 0.065

    def f(u, v):
        q = np.pi + v * np.pi
        return np.stack([-w / 2 + u * w, y + np.sin(q) * r, z + r + np.cos(q) * r], 1)

    out = [sheet(f, 1, len(a), "smooth", "#3a4448", two=True)]
    if drop is not None:
        x, h = drop
        out.append(tube([(x, y - 0.05, z + 0.06), (x, y - 0.22, z - 0.1), (x, y - 0.4, z - 0.13), (x, 0.12, z - 0.13), (x, 0.03, z - 0.03)], 0.042, "smooth", "#3a4448", 8 if lod == 0 else 5))
        if lod == 0:
            for q in np.arange(1.2, h, 1.9):
                out.append(box(x - 0.07, x + 0.07, q, q + 0.05, z - 0.19, z - 0.08, "iron", "#3a4448", 0.006))
    return join(out)


def shopfront(name, w, wood, lod, rng, x=0.0):
    """Stall riser, big panes, pilasters, a fascia with the name painted on it."""
    out = []
    b = 0.01 if lod == 0 else 0
    out.append(box(x - w / 2, x + w / 2, 0.0, 0.62, -0.04, 0.05, "board", wood, b, spin=0))
    g = rng.uniform(0.45, 0.6)
    out.append(box(x - w / 2, x + w / 2, 0.62, 2.35, -0.1, -0.08, "glass", np.array([g, g, g]), 0))
    n = max(2, round(w / 1.0))
    for i in range(n + 1):
        q = x - w / 2 + w * i / n
        t = 0.09 if i in (0, n) else 0.028
        out.append(box(q - t, q + t, 0.0 if i in (0, n) else 0.62, 2.35, -0.08, 0.08 if i in (0, n) else 0.02, "board", wood, b, spin=0))
    if lod == 0:
        out.append(box(x - w / 2, x + w / 2, 1.88, 1.93, -0.08, 0.015, "board", wood, 0.006))
        for i in range(n):
            q = x - w / 2 + w * (i + 0.5) / n
            out.append(box(q - w / n * 0.36, q + w / n * 0.36, 0.12, 0.5, 0.05, 0.065, "board", rgb(wood) * 0.85, 0.012))
    out.append(box(x - w / 2 - 0.1, x + w / 2 + 0.1, 0.6, 0.66, -0.08, 0.1, "stone", STONE, b))
    i = [s[0] for s in SIGNS].index(name.upper())
    f = box(x - w / 2 - 0.05, x + w / 2 + 0.05, 2.38, 2.8, -0.05, 0.1, "board", wood, b)
    face = sheet(lambda u, v: np.stack([x - w / 2 + u * w, 2.4 + v * 0.36, np.full_like(u, 0.105)], 1), 1, 1, "sign", PLAIN, uvmap=lambda u, v: np.stack([0.5 + (u - 0.5) * min(1, w * 16 / 16 / 5.7 * 0.36 / 0.36 * 1.0), 1 - (i + 1 - v) / 16]))
    if face.n[0, 2] < 0:
        face.t, face.n = face.t[:, ::-1], -face.n
    out += [f, face, box(x - w / 2 - 0.1, x + w / 2 + 0.1, 2.8, 2.88, -0.05, 0.17, "board", wood, b)]
    return join(out)


def awning(w, c, lod, y=2.32, out_=1.15):
    n = 14 if lod == 0 else 6

    def f(u, v):
        return np.stack([-w / 2 + u * w, y - v * 0.55 - 0.05 * np.sin(v * np.pi), 0.12 + v * out_], 1)

    m = sheet(f, n, 3, "linen", PLAIN, two=True)
    k = np.floor((m.v[:, 0] / w + 0.5) * n + 1e-3).astype(int) % 2
    m.col[:] = np.where(k[:, None] == 0, rgb(c), rgb("#f4ead6"))

    def g(u, v):
        return np.stack([-w / 2 + u * w, y - 0.55 - v * (0.13 + 0.05 * np.abs(np.sin(u * n * np.pi))), np.full_like(u, 0.12 + out_)], 1)

    e = sheet(g, n * 2, 1, "linen", rgb(c) * 0.9, two=True)
    rail = tube([(-w / 2, y - 0.55, 0.12 + out_), (w / 2, y - 0.55, 0.12 + out_)], 0.018, "iron", "#444444", 6)
    return join([m, e, rail])


def quoins(w, h, z, lod):
    if lod:
        return M()
    out = []
    y, i = 0.42, 0
    while y < h - 0.3:
        k = 0.34 if i % 2 else 0.22
        for s in (-1, 1):
            out.append(box(s * w / 2, s * (w / 2 - k), y, y + 0.29, z - 0.2, z + 0.025, "stone", STONE, 0.012))
        y += 0.3
        i += 1
    return join(out)


def house(h, lod=0):
    """One house, standing at the origin with its front to +z, floor at 0."""
    rng = np.random.default_rng(abs(hash(h["id"])) % 9999 if False else sum(ord(c) * (i + 7) for i, c in enumerate(h["id"])))
    w, d, e, r, st = h["w"], h["d"], h["eaves"], h["ridge"], h["style"]
    tint = h["tint"]
    wood = WOODS[tint % 8]
    layer = {"plaster": "plaster", "brick": "brick", "stone": "rubble", "board": "board"}[st]
    col = {"plaster": WALLS[tint % 8], "brick": BRICKS[tint % 6], "stone": "#8f8b84", "board": ["#33424a", "#4b3a33", "#7e8c84", "#5c4a3a", "#8a3b2e", "#e4ddcb", "#2f4a52", "#dfe3e0"][tint % 8]}[st]
    if st in ("brick", "stone"):
        col = rgb(col) / rgb(col).mean() * 0.5
    fl = 2.75
    front = d / 2
    parts, holes = [], []
    shop = h.get("shop")
    floors = h["floors"]
    dw = 0.95
    dx = (w / 2 - 0.95) * (1 if tint % 2 else -1)
    bakery = h["id"] == "bakery"
    if bakery:
        dx = 2.75
    # Openings.
    if shop and not bakery:
        sw = w - 2.5
        sx = -np.sign(dx) * 0.75
        holes.append((sx - sw / 2, sx + sw / 2, 0.0, 2.36))
        parts.append(shopfront(shop, sw, wood, lod, rng, sx).move(0, 0, front))
    if not bakery:
        holes.append((dx - dw / 2, dx + dw / 2, 0.0, 2.15))
        parts.append(door(dx, dw, 2.15, wood if rng.random() < 0.6 else WOODS[(tint + 3) % 8], lod).move(0, 0, front))
    shut = WOODS[(tint + 1) % 8] if st == "plaster" and tint % 3 != 1 else None
    ww, wh = (0.95, 1.35)
    n = max(2, int((w - 0.6) // 1.95))
    xs = (np.arange(n) - (n - 1) / 2) * (w - 1.0) / n
    spots = []
    if not shop:
        for x in xs:
            if abs(x - dx) > 1.15:
                spots.append((x, 0.85))
    for k in range(1, floors + (1 if e - fl * floors > 1.6 else 0)):
        y = fl * k + (0.62 if k < 2 else 0.45)
        if y + wh > e - 0.25:
            continue
        spots += [(x, y) for x in xs]
    for x, y in spots:
        holes.append((x - ww / 2, x + ww / 2, y, y + wh))
        parts.append(window(x, y, ww, wh, "#f1ebdc" if st != "plaster" or tint % 2 else wood, lod, rng, shutters=shut).move(0, 0, front))
        if lod == 0 and st in ("brick", "stone", "board"):
            parts.append(box(x - ww / 2 - 0.14, x + ww / 2 + 0.14, y + wh, y + wh + 0.22, front - 0.1, front + 0.03, "stone", STONE, 0.012))
        if lod == 0 and y > 2 and rng.random() < 0.3:
            parts.append(windowbox(ww, rng).move(x, y - 0.02, front + 0.1))
    if bakery:
        # The way in and the big window are real holes, with a room behind (interiors.py).
        holes += [(dx - 0.6, dx + 0.6, 0.0, 2.15), (-3.35, 0.85, 0.8, 2.4)]
        parts.append(shopsign("BAKERY", 5.4).move(-0.6, 2.55, front))
        parts.append(awning(4.5, "#a33a2c", lod, 2.5).move(-1.25, 0, front))
    parts.append(wall(w, e, holes, layer, col, lod).move(0, 0, front))
    # The other three sides.
    side = [(d, -np.pi / 2, w / 2), (d, np.pi / 2, w / 2), (w, np.pi, d / 2)]
    for sw, turn, off in side:
        hs = []
        if turn == np.pi and not bakery:
            for x in xs[:: 2 if n > 2 else 1]:
                hs.append((x - 0.45, x + 0.45, fl + 0.7, fl + 1.9))
        p = [wall(sw, e, hs, layer, col, lod)]
        for a, b, c_, f_ in hs:
            p.append(window((a + b) / 2, c_, b - a, f_ - c_, "#f1ebdc", max(lod, 1), rng))
        parts.append(join(p).move(0, 0, off).turn(-turn if False else turn))
    # Gable triangles.
    for s in (-1, 1):
        x = s * w / 2
        parts.append(paint(fix(M([(x, e, front), (x, e, -front), (x, e + r, 0)], [(0, 1, 2)], [(s, 0, 0)] * 3)), layer, col))
    # Plinth, bands, eaves.
    parts.append(box(-w / 2 - 0.02, w / 2 + 0.02, -3.0, 0.42, -front - 0.03, front + (0.03 if not (shop or bakery) else -0.02), "slab" if st != "stone" else "rubble", "#8f887b", 0.02 if lod == 0 else 0) if not bakery else M())
    if st in ("plaster", "brick") and lod < 2:
        parts.append(box(-w / 2, w / 2, fl + 0.1, fl + 0.24, front - 0.05, front + 0.045, "stone", STONE, 0.012 if lod == 0 else 0))
    parts.append(box(-w / 2, w / 2, e - 0.2, e, -front - 0.12, front + 0.12, "board", "#efe8d8", 0.012 if lod == 0 else 0))
    if tint % 2 == 0 and st == "plaster":
        parts.append(quoins(w, e, front, lod))
    roof = "clay" if tint in (0, 2, 4, 6) and st != "stone" else "slate"
    rc = np.array([0.5, 0.5, 0.5]) * (0.85 + 0.3 * rng.random())
    for s in (0, np.pi):
        parts.append(pitch(w + 0.06, front + 0.22, r + r * 0.22 / front, roof, rc, lod, rng.integers(999)).move(0, e + r + 0.02, 0).turn(s))
    ridge = [(-w / 2 - 0.03, e + r + 0.02, 0), (0, e + r - 0.01, 0), (w / 2 + 0.03, e + r + 0.02, 0)]
    parts.append(tube(ridge, 0.11, "smooth" if roof == "clay" else "slab", "#a5583a" if roof == "clay" else "#6a6f73", 8 if lod == 0 else 5))
    if lod < 2:
        for s in (-1, 1):
            for q in (-1, 1):
                a, b = np.array([s * (w / 2 + 0.03), e + r, 0]), np.array([s * (w / 2 + 0.03), e - 0.06, q * (front + 0.2)])
                k = tube([a, b], 0.05, "board", "#efe8d8", 4)
                parts.append(k)
    parts.append(gutter(w, e - 0.05, front + 0.14, lod, (-np.sign(dx) * (w / 2 - 0.12), e)))
    for u in h["chimneys"]:
        parts.append(chimney(0.8, 0.62, r + 0.95, lod, BRICKS[tint % 6]).move(u * (w / 2 - 0.45), e, -0.95))
    if shop and lod < 2 and not bakery and tint in (1, 2, 4):
        parts.append(awning(w - 2.3, ["#2f5b63", "#a33a2c", "#b98b3a"][tint % 3], lod, 2.4).move(-np.sign(dx) * 0.75, 0, front))
    m = join(parts)
    # Damp and moss climb from the ground; soot and rain run from the eaves.
    y = m.v[:, 1]
    q = fbm(m.v * 1.7 + 31 * tint, 4, 5)
    hold = np.isin(m.lay, [LAYERS[k][0] for k in ("plaster", "brick", "rubble", "slab", "slate", "clay", "stone")])
    damp = smooth(0.9, -0.1, y + q * 0.5) * 0.75 + smooth(e - 0.9, e - 0.1, y + q * 0.4) * (y < e - 0.05) * 0.3 + (y > e) * smooth(0.25, 0.9, q) * 0.7
    damp = damp * np.where(m.lay == LAYERS["plaster"][0], 0.55, 1)
    m.lb[:] = LAYERS["moss"][0]
    m.mx = (np.clip(damp, 0, 1) * hold).astype(F)
    return m


def shopsign(text, w, h=0.42):
    i = [s[0] for s in SIGNS].index(text)
    f = box(-w / 2 - 0.05, w / 2 + 0.05, 0, h, -0.02, 0.07, "board", SIGNS[i][1], 0.01)
    face = sheet(lambda u, v: np.stack([-w / 2 + u * w, 0.02 + v * (h - 0.04), np.full_like(u, 0.075)], 1), 1, 1, "sign", PLAIN, uvmap=lambda u, v: np.stack([u, 1 - (i + 1 - v) / 16]))
    if face.n[0, 2] < 0:
        face.t, face.n = face.t[:, ::-1], -face.n
    return join([f, face])


def leafy(n, size, spread, rng, tint, height=0.1):
    """A tuft of leaves: bent blades standing out from the middle."""
    V, T = [], []
    U = []
    for _ in range(n):
        a = rng.uniform(0, 6.28)
        r = np.sqrt(rng.uniform(0, 1))
        p = np.array([np.cos(a) * r * spread[0], rng.uniform(0, height), np.sin(a) * r * spread[1]])
        out = np.array([np.cos(a), 0, np.sin(a)])
        up = np.array([0, 1, 0])
        s = size * rng.uniform(0.6, 1.2)
        d = out * rng.uniform(0.2, 1) + up * rng.uniform(0.3, 1.2)
        d /= np.linalg.norm(d)
        side = np.cross(d, up + rng.normal(0, 0.4, 3))
        side /= np.linalg.norm(side) + 1e-6
        k = len(V)
        V += [p, p + d * s * 0.5 + side * s * 0.26, p + d * s * 0.5 - side * s * 0.26, p + d * s - up * s * 0.25]
        U += [(0.5, 0), (0.8, 0.5), (0.2, 0.5), (0.5, 1)]
        T += [(k, k + 1, k + 2), (k + 1, k + 3, k + 2), (k, k + 2, k + 1), (k + 1, k + 2, k + 3)]
    m = M(V, T, None, np.array(U) * 0.12)
    c = np.array(V)
    n_ = c - np.array([0, -spread[0] * 1.2, 0])
    m.n = (n_ / np.linalg.norm(n_, axis=1, keepdims=True)).astype(F)
    m.lay[:] = LAYERS["leaf"][0]
    m.col[:] = rgb(tint) * np.repeat(rng.uniform(0.7, 1.35, n), 4)[:, None]
    return m


def windowbox(w, rng):
    out = [box(-w / 2, w / 2, -0.16, 0.0, -0.02, 0.16, "board", ["#7a2f28", "#2f5b63", "#e9e2d0"][rng.integers(3)], 0.008)]
    out.append(leafy(38, 0.11, (w / 2 - 0.06, 0.07), rng, "#6f9a45").move(0, -0.02, 0.07))
    out.append(leafy(26, 0.05, (w / 2 - 0.06, 0.09), rng, ["#e0503f", "#f0c23c", "#e88fb0"][rng.integers(3)], 0.12).move(0, 0.05, 0.08))
    return join(out)


# --- The church --------------------------------------------------------------------


def arch(w, h, lod, glass=True):
    """A pointed window with a stone surround, facing +z."""
    n = 8 if lod == 0 else 4
    a = np.linspace(0, 1, n)
    spring = h - w * 0.8
    left = [(-w / 2, 0), (-w / 2, spring)] + [(-w / 2 + w / 2 * (1 - np.cos(q * np.pi / 2)) if False else -w / 2 + (w / 2) * q**1.6, spring + (h - spring) * np.sin(q * np.pi / 2)) for q in a[1:]]
    pts = left + [(-x, y) for x, y in left[::-1][1:]]
    P = np.array([(x, y, 0.02) for x, y in pts])
    out = []
    if glass:
        c = P.mean(0)
        V = np.concatenate([P, [c]])
        k = len(P)
        g = M(V, [(i, (i + 1) % k, k) for i in range(k)], np.tile([0, 0, 1], (k + 1, 1)))
        out.append(paint(fix(g), "glass", np.array([0.45, 0.45, 0.5])))
    out.append(tube(P, 0.09 if lod == 0 else 0.1, "stone", STONE, 6 if lod == 0 else 4))
    if lod == 0:
        out.append(box(-0.04, 0.04, 0, h * 0.96, 0.0, 0.07, "stone", STONE, 0.01))
        for y in np.arange(0.5, h * 0.8, 0.5):
            out.append(box(-w / 2, w / 2, y, y + 0.02, 0.02, 0.035, "iron", "#333333", 0))
    return join(out)


def dial(r, lod):
    """A clock face: painted copper, gold numerals as strokes."""
    out = [lathe([(0, 0), (r, 0), (r, 0.0), (r, 0.05), (r, 0.05), (r * 0.985, 0.075), (r * 0.94, 0.06), (r * 0.93, 0.045), (r * 0.93, 0.045), (0, 0.045)][::-1][::-1], "smooth", "#16303c", 40 if lod == 0 else 16).turn(np.pi / 2, "x")]
    gold = "#d6a548"
    out.append(lathe([(r * 0.62, 0.045), (r * 0.635, 0.055), (r * 0.65, 0.045)], "metal", gold, 40).turn(np.pi / 2, "x"))
    marks = {0: ["\\/", "|", "|"], 3: "3", 6: "6", 9: "9"}
    count = [3, 1, 2, 3, 3, 2, 3, 3, 4, 3, 2, 3]
    for i in range(12):
        a = i / 12 * 2 * np.pi
        for k in range(count[i] if lod == 0 else 1):
            o = (k - (count[i] - 1) / 2) * 0.062 * r / 1.3
            b = box(o - 0.016 * r, o + 0.016 * r, r * 0.68, r * 0.87, 0.045, 0.06, "metal", gold, 0.003)
            out.append(b.turn(-a, "z"))
    if lod == 0:
        for i in range(60):
            out.append(box(-0.005 * r, 0.005 * r, r * 0.895, r * 0.925, 0.045, 0.053, "metal", gold, 0).turn(-i / 60 * 2 * np.pi, "z"))
    return join(out)


def church(lod=0):
    """Tower at the origin (floor 0 = the green), nave running north, -z."""
    out = []
    st = np.array([0.52, 0.5, 0.46])
    b = 0.03 if lod == 0 else 0
    # Tower shaft: the clock room's walls are part of it, its floor at 13.8.
    for y0, y1, hw in ((-2, 1.0, 2.95), (1.0, 13.8, 2.8)):
        out.append(box(-hw, hw, y0, y1, -hw, hw, "rubble", st, b))
    for x0, x1, z0, z1 in ((-2.8, -2.2, -2.8, 2.8), (2.2, 2.8, -2.8, 2.8), (-2.2, 2.2, -2.8, -2.2), (-2.2, -0.18, 2.2, 2.8), (0.18, 2.2, 2.2, 2.8)):
        out.append(box(x0, x1, 13.8, 18, z0, z1, "rubble", st, 0))
    out.append(box(-0.18, 0.18, 14.16, 18, 2.2, 2.8, "rubble", st, 0))
    for y in (1.0, 6.4, 13.55, 18.0):
        out.append(box(-2.95, 2.95, y - 0.12, y + 0.12, -2.95, 2.95, "stone", STONE, 0.04 if lod == 0 else 0))
    out.append(box(-3, 3, 18, 18.8, -3, 3, "rubble", st, b))
    # Corner buttresses and battlements.
    if lod < 2:
        for sx in (-1, 1):
            for sz in (-1, 1):
                for y0, y1, o in ((-2, 5, 0.55), (5, 10, 0.4), (10, 13.4, 0.25)):
                    out.append(box(sx * 2.3, sx * (2.8 + o), y0, y1, sz * 2.35, sz * 2.95, "stone", STONE, b))
                    out.append(box(sx * 2.35, sx * 2.95, y0, y1, sz * 2.3, sz * (2.8 + o), "stone", STONE, b))
                out.append(box(sx * 2.4, sx * 3, 18.8, 20.4, sz * 2.4, sz * 3, "stone", STONE, b))
                out.append(lathe([(0.34, 0), (0.3, 0.1), (0.05, 1.0), (0.09, 1.08), (0, 1.2)], "stone", STONE, 8).move(sx * 2.7, 20.4, sz * 2.7))
        for k in (-1.4, 0, 1.4):
            for z in (-2.85, 2.85):
                out.append(box(k - 0.42, k + 0.42, 18.8, 19.55, z - 0.15, z + 0.15, "rubble", st, b))
                out.append(box(z - 0.15, z + 0.15, 18.8, 19.55, k - 0.42, k + 0.42, "rubble", st, b))
    # West door, windows, louvres, dials.
    south = [arch(1.5, 2.9, lod, False).move(0, 0.05, 2.97)]
    south.append(box(-0.72, 0.72, 0, 2.3, 2.9, 2.96, "plank", "#5a4632", 0))
    south.append(arch(0.9, 2.6, lod).move(0, 8.2, 2.8))
    for a in south:
        out.append(a)
    for t in (np.pi / 2, -np.pi / 2, np.pi):
        out.append(arch(0.9, 2.6, lod).move(0, 8.2, 2.8).turn(t))
        out.append(dial(1.35, lod).move(0, 16, 2.8).turn(t))
    out.append(dial(1.35, lod).move(0, 16, 2.8))
    out.append(box(-1.5, 1.5, 13.55, 13.8, 2.8, 3.5, "stone", STONE, b))
    if lod == 0:
        for s in (-1.1, 1.1):
            out.append(slab([(s - 0.12, 2.8), (s + 0.12, 2.8), (s + 0.12, 3.35), (s - 0.12, 3.35)], 13.2, 13.55, "stone", STONE, 0.03))
    # The vane's staff.
    out.append(tube([(0, 18.8, 0), (0, 23.3, 0)], [0.09, 0.04], "iron", "#3a3f42", 8))
    # Nave.
    n0, n1 = -18, -2.8
    out.append(box(-4.6, 4.6, -2, 5.95, n0, n1, "rubble", st, b))
    out.append(paint(fix(M([(-4.6, 5.9, n0), (4.6, 5.9, n0), (0, 10.3, n0)], [(0, 1, 2)], [(0, 0, -1)] * 3)), "rubble", st))
    for s in (1, -1):
        p = pitch(n1 - n0 + 0.1, 4.85, 4.45, "slate", np.array([0.5, 0.52, 0.55]), lod, 5, 0.05).turn(s * np.pi / 2)
        out.append(p.move(0, 10.42, (n0 + n1) / 2))
        for z in np.linspace(n0 + 1.8, n1 - 2.0, 4):
            out.append(arch(1.1, 3.4, lod).turn(s * np.pi / 2).move(s * 4.6, 1.6, z))
            if lod < 2:
                out.append(box(s * 4.55, s * 5.15, -1, 4.4, z + 1.55, z + 2.05, "stone", STONE, b))
    out.append(tube([(0, 10.42, n0), (0, 10.42, n1)], 0.13, "slab", "#7d7f80", 6))
    out.append(arch(2.2, 4.4, lod).turn(np.pi).move(0, 1.8, n0))
    m = join(out)
    q = fbm(m.v * 0.9 + 7, 4, 3)
    m.lb[:] = LAYERS["moss"][0]
    stone = np.isin(m.lay, [LAYERS[k][0] for k in ("rubble", "slab", "slate", "stone")])
    m.mx = (np.clip(smooth(1.6, -0.2, m.v[:, 1] + q) * 0.8 + smooth(0.35, 0.9, q) * 0.5, 0, 1) * stone).astype(F)
    return m


def lighthouse(lod=0):
    seg = 32 if lod == 0 else 14
    out = [lathe([(2.75, -2), (2.75, 0.3), (2.6, 0.5), (2.5, 0.6)], "stone", STONE, seg)]
    rs = [(0.6, 2.5), (3.0, 2.38), (5.4, 2.22), (7.8, 2.08), (10.2, 1.95), (11.5, 1.9)]
    for i in range(5):
        (y0, r0), (y1, r1) = rs[i], rs[i + 1]
        out.append(lathe([(r0, y0), (r1, y1)], "plaster", "#f4efe2" if i % 2 == 0 else "#a8322a", seg))
    out.append(lathe([(1.9, 11.3), (2.1, 11.38), (2.7, 11.4), (2.7, 11.4), (2.72, 11.6), (2.72, 11.6), (0, 11.6)], "stone", "#8f959a", seg))
    n = 16 if lod == 0 else 8
    if lod < 2:
        for i in range(n):
            a = i / n * 2 * np.pi
            out.append(tube([(np.cos(a) * 2.6, 11.6, np.sin(a) * 2.6), (np.cos(a) * 2.6, 12.55, np.sin(a) * 2.6)], 0.022, "iron", "#2f3639", 5))
        for y in (12.1, 12.55):
            c = np.linspace(0, 2 * np.pi, 33)
            out.append(tube(np.stack([np.cos(c) * 2.6, np.full(33, y), np.sin(c) * 2.6], 1), 0.026, "iron", "#2f3639", 5))
    out.append(lathe([(1.15, 11.6), (1.15, 12.2), (1.2, 12.25)], "smooth", "#a8322a", seg))
    out.append(lathe([(1.08, 12.2), (1.08, 13.9)], "glass", np.array([0.9, 0.9, 0.75]), seg))
    for i in range(8):
        a = i / 8 * 2 * np.pi
        out.append(tube([(np.cos(a) * 1.13, 12.2, np.sin(a) * 1.13), (np.cos(a) * 1.13, 13.9, np.sin(a) * 1.13)], 0.035, "iron", "#2f3639", 5))
    out.append(lathe([(1.4, 13.85), (1.42, 13.95), (1.2, 14.2), (0.75, 14.6), (0.2, 14.85), (0.12, 14.95), (0.16, 15.1), (0.0, 15.25)], "smooth", "#a8322a", seg))
    # Ladder fin on the east side.
    if lod < 2:
        for s in (-0.2, 0.2):
            out.append(tube([(2.88, -0.2, s), (2.88, 11.65, s)], 0.035, "iron", "#39434a", 6))
        for y in np.arange(0.1, 11.6, 0.3 if lod == 0 else 0.9):
            out.append(tube([(2.88, y, -0.2), (2.88, y, 0.2)], 0.018, "iron", "#5a646a", 5, cap=False))
        out.append(box(2.15, 2.84, -0.2, 11.4, -0.16, 0.16, "stone", "#9aa0a4", 0.02))
    # Door and small windows.
    out.append(door(0, 0.9, 1.95, "#24405e", lod, 0.0, False).move(0, 0.05, 2.62))
    if lod < 2:
        for y, a in ((4.2, 0.4), (7.0, 2.2), (9.6, 4.0)):
            r = np.interp(y, [q[0] for q in rs], [q[1] for q in rs])
            out.append(window(0, 0, 0.5, 0.8, "#f1ebdc", lod, np.random.default_rng(3), bars=(2, 2)).move(0, y, r + 0.02).turn(a))
    m = join(out)
    q = fbm(m.v * 1.2, 4, 9)
    m.lb[:] = LAYERS["moss"][0]
    m.mx = (np.clip(smooth(1.4, 0, m.v[:, 1] + q), 0, 0.8) * np.isin(m.lay, [LAYERS["stone"][0], LAYERS["plaster"][0]])).astype(F)
    return m

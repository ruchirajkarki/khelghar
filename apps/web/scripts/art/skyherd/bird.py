#!/usr/bin/env python3
"""The great bird and her shepherd: one skinned mesh, one pair of pictures.

  python bird.py <raw folder>

She is after the bearded vulture (long wedge tail, copper breast, pale head with
a dark mask) with an eagle's broad, fingered wings. Every flight feather and
covert is its own piece of mesh, hung on the wing bones the way they grow.
"""

import sys

from kit import *

OUT = sys.argv[1]
rng = np.random.default_rng(4)

SHOULDER, ELBOW, WRIST, TIP = V(0.40, 0.30, -0.62), V(1.62, 0.36, -0.12), V(2.92, 0.33, -0.86), V(4.02, 0.28, -0.62)
side = lambda n, p: [(n + ".r", p[0]), (n + ".l", p[0])]
flip = lambda p: (-p[0], p[1], p[2])
BONES = [("body", None, (0, 0, 0)), ("neck", "body", (0, 0.24, -0.98)), ("head", "neck", (0, 0.52, -1.55)), ("tail", "body", (0, 0.06, 1.15))]
for s, m in ((".r", lambda p: tuple(p)), (".l", flip)):
    BONES += [("arm" + s, "body", m(SHOULDER)), ("fore" + s, "arm" + s, m(ELBOW)), ("hand" + s, "fore" + s, m(WRIST)), ("tip" + s, "hand" + s, m(TIP)), ("leg" + s, "body", m((0.26, -0.34, 0.42))), ("foot" + s, "leg" + s, m((0.27, -0.52, 0.92)))]
BONES += [("seat", "body", (0, 0.55, -0.30)), ("chest", "seat", (0, 0.92, -0.30)), ("hood", "chest", (0, 1.40, -0.38)), ("cape", "chest", (0, 1.28, -0.14)), ("hem", "cape", (0, 0.92, 0.20)), ("scarf", "chest", (0, 1.34, -0.16)), ("scarf2", "scarf", (0, 1.30, 0.45))]
NAMES = [b[0] for b in BONES]

# --- Colours -----------------------------------------------------------------------

SLATE, SOOT, COPPER, CREAM = lin("#4a4644"), lin("#262427"), lin("#b8642c"), lin("#eadcc0")
HORN, AMBER = lin("#3c3a3a"), lin("#e8a51e")
FELT, FELT2, WOOL, WOOD, SKIN, HIDE = lin("#9a3b22"), lin("#5b2a22"), lin("#d9c7a0"), lin("#7a5632"), lin("#a8714c"), lin("#6b4a30")


def scales(p, size, axis_y=0.0):
    """Overlapping little feathers lying towards the tail: (height 0..1, how near its edge)."""
    a = np.arctan2(p[:, 0], p[:, 1] - axis_y)
    r = np.hypot(p[:, 0], p[:, 1] - axis_y)
    around = np.maximum(np.round(2 * np.pi * 0.42 / size), 6)
    u = a / (2 * np.pi) * around
    v = p[:, 2] / size * 0.8 + noise(p, 3.0, 5) * 0.25
    row = np.floor(v)
    best = np.zeros(len(p), F)
    edge = np.zeros(len(p), F)
    for k in (0, 1):
        j = row - k
        uu = u + 0.5 * (j % 2) + _jit(j) * 0.0
        du = uu - np.floor(uu) - 0.5
        along = (v - j) / 2.0
        tip = 0.96 - (du * 2) ** 2 * 0.42
        inside = along < tip
        h = np.where(inside, 0.30 + 0.70 * np.clip(along / tip, 0, 1) ** 1.5 * (1 - smooth(0.9, 1.0, along / tip) * 0.6), 0)
        near = np.where(inside, smooth(0.72, 1.0, along / tip), 0)
        take = (best <= 0) & inside
        best = np.where(take, h, best)
        edge = np.where(take, near, edge)
    return best * np.clip(r / 0.2, 0, 1), edge


def _jit(j):
    return np.sin(j * 12.9) * 0.5


# --- Body ---------------------------------------------------------------------------

bird = Body()
bird.add(egg((0, 0.02, -0.28), (0.52, 0.50, 1.02)), "body")
bird.add(egg((0, -0.10, -0.62), (0.44, 0.43, 0.62)), "body", 0.3)
bird.add(egg((0, 0.04, 0.72), (0.33, 0.28, 0.72)), "body", 0.35)
bird.add(egg((0, 0.07, 1.25), (0.22, 0.13, 0.42)), "tail", 0.2)
bird.add(egg((0.36, 0.22, -0.55), (0.24, 0.22, 0.46)), "body", 0.2, True)
bird.add(limb([(0, 0.12, -0.98), (0, 0.34, -1.32), (0, 0.50, -1.60)], (0.33, 0.235, 0.18)), "neck", 0.25)
bird.add(egg((0, 0.545, -1.70), (0.158, 0.155, 0.235), ((1, 0, 0), 8)), "head", 0.1)
bird.add(egg((0, 0.60, -1.76), (0.125, 0.07, 0.17)), "head", 0.05)
bird.add(egg((0.23, -0.30, 0.42), (0.19, 0.24, 0.36), ((1, 0, 0), 24)), "leg", 0.12, True)
bird.add(limb([(0.26, -0.40, 0.62), (0.27, -0.50, 0.90)], (0.10, 0.055)), "leg", 0.08, True)

legs = lambda p: smooth(-0.24, -0.36, p[:, 1]) * smooth(0.12, 0.3, p[:, 2])


def bird_detail(p):
    headish = smooth(-1.3, -1.55, p[:, 2])
    big, _ = scales(p, 0.17)
    small, _ = scales(p, 0.085, 0.2)
    k = np.where(p[:, 2] < -0.75, 1.0, 0.0)
    h = big * (1 - k) * 0.020 + small * k * 0.012 * (1 - headish * 0.75)
    fluff = fbm(p, (26, 26, 7), 3, 9) * (0.004 + 0.012 * legs(p) + 0.004 * headish)
    return h + fluff


bird.detail = bird_detail


def paint_bird(p, n):
    x, y, z = p.T
    low = smooth(0.16, -0.12, y + fbm(p, 5, 3, 3) * 0.05)
    s1, e1 = scales(p, 0.17)
    s2, e2 = scales(p, 0.085, 0.2)
    k = z < -0.75
    e = np.where(k, e2, e1)
    s = np.where(k, s2, s1)
    back = mix(SOOT, SLATE, 0.35 + 0.5 * s)
    back = mix(back, mix(SLATE, CREAM, 0.42), e * 0.85)
    breast = mix(COPPER * 0.62, COPPER * 1.15, s)
    breast = mix(breast, mix(COPPER, CREAM, 0.55), e * 0.55)
    c = mix(back, breast, low)
    neck = smooth(-0.95, -1.5, z + fbm(p, 4, 2, 8) * 0.12)
    c = mix(c, mix(COPPER * 1.1, CREAM, smooth(-1.15, -1.55, z)), neck)
    c = c * (0.86 + 0.24 * noise(p, 30, 2)[:, None])
    # The dark mask through the eye to the beak.
    band = np.exp(-(((y - 0.560 - (z + 1.8) * 0.12) / 0.030) ** 2)) * smooth(-1.62, -1.74, z) * smooth(0.05, 0.10, np.abs(x))
    c = mix(c, SOOT * 0.5, np.clip(band * 1.3, 0, 1))
    c = mix(c, mix(COPPER * 0.8, CREAM, 0.35), legs(p) * 0.85)
    return c, np.clip(0.78 - 0.1 * e, 0.3, 1)


print("body")
v, t = mesh_field(bird.field, (-0.8, -0.9, -2.15), (0.8, 0.95, 1.85), 0.022, 5200)
src, t2, uv = unwrap(v, t, 1024)
body = Mesh(v[src], t2, uv, gradient(bird.base, v[src], 0.01), None, bird.weights(v[src], NAMES, 0.09))
atlas = Atlas(2048)
atlas.bake(body, (0, 0, 0.5, 0.5), bird.field, paint_bird, 0.003, 0.22)

# --- Beak, eyes, feet: small hard things --------------------------------------------


def lathe(points, radii, sides, squash=(1, 1)):
    """A tube through points: rings of an ellipse."""
    P, R = np.asarray(points, F), np.asarray(radii, F)
    T = unit(np.gradient(P, axis=0))
    up = V(0, 1, 0) if abs(T[0][1]) < 0.9 else V(1, 0, 0)
    vs, us = [], []
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    for i in range(len(P)):
        a = unit(np.cross(up, T[i]))
        b = np.cross(T[i], a)
        th = np.linspace(0, 2 * np.pi, sides + 1)
        vs.append(P[i] + R[i] * (np.cos(th)[:, None] * a * squash[0] + np.sin(th)[:, None] * b * squash[1]))
        us.append(np.stack([np.linspace(0, 1, sides + 1), np.full(sides + 1, ln[i] / ln[-1])], 1))
    k = sides + 1
    f = []
    for i in range(len(P) - 1):
        for j in range(sides):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            f += [(a, b, c), (a, c, d)]
    v, t = np.concatenate(vs), np.array(f)
    # Sew the seam's normals together.
    m = Mesh(v, t, np.concatenate(us))
    for i in range(len(P)):
        s = m.n[i * k] + m.n[i * k + sides]
        m.n[i * k] = m.n[i * k + sides] = s / max(np.linalg.norm(s), 1e-9)
    mid = P.mean(0)
    if ((m.v - np.repeat(P, k, 0)) * m.n).sum() < 0:
        m.t, m.n = m.t[:, ::-1], -m.n
    return m


def cell(i, n=8):
    """One of the small plain swatches along the bottom of the picture."""
    x = 0.5 + (i % n) * 0.5 / n
    y = 0.94 + (i // n) * 0.03
    return (x, y, x + 0.5 / n, y + 0.03)


swatches = {}


def swatch(name, colour, rough, grain=(0, 1)):
    r = cell(len(swatches))
    h, w = 61, 128
    yy, xx = np.mgrid[0:h, 0:w]
    p = np.stack([xx.ravel() / w, yy.ravel() / h, np.zeros(h * w)], 1).astype(F)
    g = fbm(p, (6 + 40 * grain[1], 4 + 20 * grain[0], 1), 4, len(swatches) + 3)
    a = np.clip(np.asarray(colour)[None] * (1 + 0.35 * g[:, None]), 0, 1).reshape(h, w, 3)
    b = np.stack([0.5 + 0.12 * g, 0.5 + 0 * g, np.clip(rough + 0.1 * g, 0, 1)], 1).reshape(h, w, 3)
    atlas.put(r, a, b)
    swatches[name] = r


def on(m, name, bone):
    r = swatches[name]
    pad = 0.003
    m.uv = V(r[0] + pad, r[1] + pad) + np.clip(m.uv, 0, 1) * V(r[2] - r[0] - 2 * pad, r[3] - r[1] - 2 * pad)
    return m.bone(NAMES, bone)


swatch("horn", HORN, 0.35, (1, 0))
swatch("amber", AMBER, 0.12)
swatch("black", SOOT * 0.3, 0.1)
swatch("wood", WOOD, 0.6, (1, 0))
swatch("hide", HIDE, 0.7)
swatch("brass", lin("#c99a4a"), 0.3)
swatch("claw", lin("#55504a"), 0.45)
swatch("leather", lin("#3e2a1e"), 0.6)

bits = []
beak = lathe([(0, 0.545, -1.83), (0, 0.55, -1.93), (0, 0.54, -2.03), (0, 0.50, -2.105), (0, 0.435, -2.135), (0, 0.40, -2.125)], [0.078, 0.076, 0.062, 0.043, 0.02, 0.003], 10, (0.8, 1.05))
under = lathe([(0, 0.50, -1.82), (0, 0.492, -1.93), (0, 0.487, -2.02), (0, 0.487, -2.055)], [0.055, 0.046, 0.026, 0.004], 8, (0.85, 0.6))
bits += [on(beak, "horn", "head"), on(under, "horn", "head")]
ball = lathe([(0, 0, -1), (0, 0, -0.85), (0, 0, -0.4), (0, 0, 0.1), (0, 0, 0.6)], [0.01, 0.53, 0.92, 1.0, 0.8], 10)
for s in (1, -1):
    m = rot((0, 1, 0), -78 * s)
    bits.append(on(ball.moved(m, (0.118 * s, 0.578, -1.775), 0.044), "amber", "head"))
    bits.append(on(ball.moved(m, (0.137 * s, 0.578, -1.777), 0.023), "black", "head"))
    # Toes, folded back under her.
    for a in (-26, 0, 26, 180):
        d = rot((0, 1, 0), a) @ V(0, 0, 1)
        o = V(0.27 * s, -0.54, 0.98)
        q = [o, o + d * 0.10 + V(0, -0.03, 0), o + d * 0.19 + V(0, -0.075, 0), o + d * 0.235 + V(0, -0.14, 0)]
        toe = lathe(q, [0.032, 0.029, 0.021, 0.002], 6)
        bits.append(on(toe, "claw", "foot" + (".r" if s > 0 else ".l")))

# --- Feathers ------------------------------------------------------------------------

KINDS = {}


def feather_picture(name, i, base, edge, tip, bars=0.0, streak=0.0, soft=0.0):
    """A feather's own colours and barbs. Drawn once, worn by many."""
    w, h = 128, 512
    s, u = np.meshgrid((np.arange(h) + 0.5) / h, ((np.arange(w) + 0.5) / w) * 2 - 1, indexing="ij")
    p = np.stack([u.ravel() * 0.5, s.ravel() * 4, np.full(u.size, i * 3.1)], 1).astype(F)
    mott = fbm(p, 3, 4, 40 + i).reshape(h, w)
    barb = np.sin((s * 210 - np.abs(u) * 26 + mott * 1.6))
    c = mix(base, tip, smooth(0.62, 0.98, s + mott * 0.05))
    c = mix(c, edge, smooth(0.62, 0.98, np.abs(u) + mott * 0.12) * 0.8)
    if bars:
        c = mix(c, base * 0.45, smooth(0.2, 0.6, np.sin(s * 34 + mott)) * bars)
    c = c * (0.9 + 0.12 * barb[..., None] + 0.22 * mott[..., None])
    shaft = np.exp(-((u / 0.05) ** 2)) * (1 - s * 0.6)
    c = mix(c, mix(base, CREAM, 0.55) if not streak else CREAM, np.clip(shaft * (0.75 + streak), 0, 1))
    # Where the next feather lies over it, it is in shade.
    c = c * mix(0.5, 1.0, smooth(0.0, 0.42, s))[..., None]
    nx = 0.5 + 0.10 * barb * np.sign(u) + 0.35 * np.clip(-u / 0.05, -1, 1) * np.exp(-((u / 0.07) ** 2))
    ny = 0.5 + 0.13 * barb
    b = np.stack([nx, ny, np.clip(0.55 + 0.2 * mott + soft * 0.25, 0.2, 1)], -1)
    x = 0.5 + (i % 8) * 0.0625
    r = (x, 0.25, x + 0.0625, 0.5)
    atlas.put(r, c, b)
    KINDS[name] = r


feather_picture("primary", 0, lin("#3b3837"), lin("#5a534d"), lin("#19181b"), 0.0)
feather_picture("secondary", 1, lin("#46403c"), lin("#8a7a66"), lin("#5a5048"), 0.25)
feather_picture("covert", 2, lin("#50463f"), lin("#b59a74"), lin("#94785a"), 0, 0.2)
feather_picture("lesser", 3, lin("#6b4128"), lin("#c08a54"), lin("#a5693a"), 0, 0.3)
feather_picture("under", 4, lin("#a8937a"), lin("#e2d3b6"), lin("#d6c3a2"), 0, 0.0, 0.5)
feather_picture("tail", 5, lin("#3f3935"), lin("#6d6156"), lin("#d8c8a8"), 0.3)
feather_picture("ruff", 6, lin("#c98a52"), lin("#f0e2c4"), lin("#f2e8d2"), 0, 0.2, 0.6)
feather_picture("down", 7, lin("#b06a38"), lin("#e4c79c"), lin("#d8a870"), 0, 0.0, 0.6)


def feather(kind, root, along, up, length, width, bend=0.1, sweep=0.0, camber=0.10, rows=5, narrow=0.0):
    """One feather: `along` runs root to tip, `up` is its upper face."""
    z = unit(V(*along))
    x = unit(np.cross(V(*up), z))
    y = np.cross(z, x)
    s = np.linspace(0, 1, rows + 1) ** 0.85
    # A quill, then a full vane, then a rounded tip.
    w = np.minimum(smooth(-0.05, 0.22, s) * 0.7 + 0.3, 1) * np.sqrt(np.clip(1 - smooth(0.62, 1.03, s) ** 1.6, 0.012, 1))
    w = w * (1 - narrow * smooth(0.45, 0.75, s))
    r = KINDS[kind]
    vs, us = [], []
    for q, ww in zip(s, w):
        for a in (-1, 0, 1):
            off = a * ww * width / 2
            p = V(*root) + z * q * length + x * (off + sweep * q * q * length) + y * (-bend * q * q * length - camber * width * a * a * ww)
            vs.append(p)
            us.append((r[0] + (r[2] - r[0]) * (0.5 + 0.47 * a * (0.35 + 0.65 * ww)), r[1] + (r[3] - r[1]) * (0.01 + 0.98 * q)))
    f = []
    for i in range(rows):
        for j in (0, 1):
            k = i * 3 + j
            f += [(k, k + 3, k + 4), (k, k + 4, k + 1)]
    m = Mesh(vs, f, us)
    if (m.n * y).sum() < 0:
        m.t, m.n = m.t[:, ::-1], -m.n
    # Softened towards the wing's own surface, so they read as one wing.
    m.n = unit(m.n * 0.55 + unit(V(*up)) * 0.45)
    return m


def along_wing(q):
    """q 0..3: shoulder, elbow, wrist, tip."""
    P = [SHOULDER, ELBOW, WRIST, TIP]
    i = min(int(q), 2)
    return P[i] + (P[i + 1] - P[i]) * (q - i)


def held(m, q, reach=0.18):
    """Weights for something growing at q along the wing."""
    names = ["arm.r", "fore.r", "hand.r", "tip.r"]
    i = min(int(q), 2)
    f = q - i
    w = np.zeros(len(NAMES), F)
    if i < 2:
        k = smooth(1 - reach, 1.0, f) * 0.5
        j = smooth(reach, 0.0, f) * 0.5 if i else 0
        w[NAMES.index(names[i])] = 1 - k - j
        w[NAMES.index(names[i + 1])] = k
        if i:
            w[NAMES.index(names[i - 1])] = j
    else:
        k = smooth(0.45, 0.95, f)
        w[NAMES.index("hand.r")] = 1 - k
        w[NAMES.index("tip.r")] = k
    m.w = np.tile(w, (len(m.v), 1))
    return m


wing = []
up = V(0, 1, 0)
deg = np.deg2rad
# Ten primaries, fanned; the outer ones notched into fingers.
for i in range(10):
    f = i / 9
    q = 2.02 + f * 0.98
    a = deg(6 + 74 * f**1.15)
    length = 1.52 + 0.78 * np.sin(np.pi * (0.18 + 0.56 * f)) - 0.18 * f**4
    root = along_wing(q) + V(0, -0.022 - 0.010 * (9 - i) * 0.35, 0.05)
    m = feather("primary", root, (np.sin(a), -0.02, np.cos(a)), (0.05 * f, 1, 0), length, 0.40 - 0.05 * f, 0.035, -0.05, 0.10, 7, 0.42 * smooth(0.35, 0.8, f))
    wing.append(held(m, q))
# Thirteen secondaries and five tertials.
for i in range(13):
    f = i / 12
    q = 1.0 + f * 0.98
    a = deg(-3 + 8 * f)
    m = feather("secondary", along_wing(q) + V(0, -0.02 + 0.004 * i * 0.3, 0.06), (np.sin(a), -0.05, np.cos(a)), up, 1.22 + 0.10 * f, 0.31, 0.07, 0, 0.08, 5)
    wing.append(held(m, q))
for i in range(7):
    f = i / 6
    q = 0.16 + f * 0.78
    a = deg(-10 + 7 * f)
    m = feather("secondary", along_wing(q) + V(0, 0.0, 0.05), (np.sin(a), -0.09, np.cos(a)), up, 1.02 + 0.22 * f, 0.36, 0.08, 0, 0.08, 5)
    wing.append(held(m, q))
# Rows of coverts over the top and under the bottom, longest first.
ROWS = [("covert", 26, 0.80, 0.27, 0.040, 0.10), ("covert", 27, 0.56, 0.24, 0.062, 0.03), ("lesser", 28, 0.38, 0.22, 0.080, -0.04), ("lesser", 26, 0.27, 0.20, 0.088, -0.12)]
for kind, n, length, width, high, fore in ROWS:
    for i in range(n):
        q = 0.04 + (i + 0.5) / n * 2.92
        a = deg(-4 + 10 * smooth(0, 2, q) + 62 * smooth(2.0, 3.0, q) ** 1.3 + rng.normal(0, 2.2))
        g = 1 - 0.25 * smooth(2.2, 3, q)
        root = along_wing(q) + V(0, high - 0.03 * smooth(1.6, 3, q), fore + 0.02)
        m = feather(kind, root, (np.sin(a), -0.08, np.cos(a)), up, length * g * rng.uniform(0.93, 1.06), width, 0.10, 0, 0.10, 3)
        wing.append(held(m, q))
for n, length, low in ((22, 0.72, 0.075), (22, 0.44, 0.105)):
    for i in range(n):
        q = 0.05 + (i + 0.5) / n * 2.85
        a = deg(-3 + 9 * smooth(0, 2, q) + 58 * smooth(2.0, 3.0, q) ** 1.3)
        root = along_wing(q) - V(0, low * (1 - 0.45 * smooth(1.8, 3, q)), -0.02)
        m = feather("under", root, (np.sin(a), 0.05, np.cos(a)), up, length, 0.29, -0.05, 0, -0.06, 3)
        m.t, m.n = m.t[:, ::-1], -m.n
        wing.append(held(m, q))
wing = join(wing)

# The arm of the wing itself, with the skin that runs from shoulder to wrist.
arm = Body(lambda p: 0.010 * scales(np.stack([p[:, 1], p[:, 2], -p[:, 0]], 1), 0.12)[0] + fbm(p, 20, 2, 4) * 0.003)
arm.add(limb([SHOULDER, ELBOW], (0.17, 0.125), (1, 0.75, 1)), "arm.r")
arm.add(limb([ELBOW, WRIST], (0.125, 0.095), (1, 0.75, 1)), "fore.r", 0.12)
arm.add(limb([WRIST, TIP], (0.095, 0.035), (1, 0.7, 1)), "hand.r", 0.08)
arm.add(limb([SHOULDER + V(0.1, 0, -0.1), (SHOULDER + WRIST) / 2 + V(0, 0.02, -0.02), WRIST + V(0, 0, -0.03)], (0.085, 0.055, 0.06), (1, 0.8, 1.7)), "arm.r", 0.22)
# Skin fills the crook of the arm.
arm.add(limb([SHOULDER + V(0.42, 0.02, -0.02), ELBOW + V(0.02, 0.01, -0.34), WRIST + V(-0.40, 0, 0.12)], (0.20, 0.30, 0.17), (1, 0.13, 1)), "fore.r", 0.10)
arm.add(egg(WRIST + V(0.08, 0.01, -0.09), (0.18, 0.05, 0.08)), "hand.r", 0.05)


def paint_arm(p, n):
    s, e = scales(np.stack([p[:, 1], p[:, 2], -p[:, 0]], 1), 0.12)
    c = mix(lin("#5e3a26") * 0.7, lin("#8a5a34"), s)
    c = mix(c, lin("#d3a873"), e * 0.7)
    return mix(c, CREAM * 0.75, smooth(0.1, -0.5, n[:, 1])), 0.75


print("arm")
v, t = mesh_field(arm.field, (0.1, 0.0, -1.2), (4.3, 0.65, 0.3), 0.026, 1100)
src, t2, uv = unwrap(v, t, 512)
W = arm.weights(v[src], NAMES, 0.10)
armm = Mesh(v[src], t2, uv, gradient(arm.base, v[src], 0.012), None, W)
atlas.bake(armm, (0.5, 0, 0.75, 0.25), arm.field, paint_arm, 0.004, 0.12)
right = join([wing, armm])
left = right.moved(np.diag([-1.0, 1, 1]))
swap = [NAMES.index(n[:-1] + ("l" if n.endswith(".r") else "r")) if n[-2:] in (".r", ".l") else i for i, n in enumerate(NAMES)]
left.w = right.w[:, swap]

plumes = []
# The tail: a long wedge.
for i in range(12):
    f = (i - 5.5) / 5.5
    a = deg(27 * f)
    length = 1.98 - 0.62 * abs(f) ** 1.5
    m = feather("tail", (0.11 * f, 0.075 - 0.035 * abs(f), 1.12), (np.sin(a), -0.03, np.cos(a)), (0.10 * f, 1, 0), length, 0.31, 0.035, 0, 0.08, 6)
    plumes.append(m.bone(NAMES, "tail"))
for row, (n, length, y, z, spread, kind) in enumerate(((9, 0.95, 0.12, 0.92, 22, "covert"), (7, 0.62, 0.17, 0.80, 16, "covert"), (8, 0.7, -0.06, 0.95, 20, "down"))):
    for i in range(n):
        f = (i - (n - 1) / 2) / ((n - 1) / 2)
        a = deg(spread * f)
        m = feather(kind, (0.17 * f, y - 0.05 * f * f, z), (np.sin(a), -0.03 if y > 0 else 0.10, np.cos(a)), (0.35 * f, 1, 0), length, 0.27, 0.04, 0, 0.1, 4)
        if y < 0:
            m.t, m.n = m.t[:, ::-1], -m.n
        plumes.append(m.bone(NAMES, "tail"))
# Scapulars, laid over where the wing meets the back.
for s in (1, -1):
    for row in range(3):
        for i in range(5):
            f = i / 4
            root = V((0.25 + 0.10 * row) * s, 0.47 - 0.055 * row, -0.62 + 0.30 * f)
            m = feather("covert" if row else "lesser", root, (0.22 * s, -0.10, 1), (0.45 * s, 1, 0), 0.62 + 0.2 * f, 0.27, 0.10, 0, 0.1, 3)
            w = np.zeros(len(NAMES), F)
            w[NAMES.index("body")] = 0.75 - 0.15 * row
            w[NAMES.index("arm.r" if s > 0 else "arm.l")] = 0.25 + 0.15 * row
            m.w = np.tile(w, (len(m.v), 1))
            plumes.append(m)
# Mantle feathers down the back, so she isn't smooth where the shepherd looks.
for row in range(7):
    z0 = -0.15 + row * 0.155
    n = 9 - (row > 4)
    for i in range(n):
        th = (i - (n - 1) / 2 + 0.5 * (row % 2)) * 0.27
        ry = 0.50 - 0.030 * row - 0.008 * row * row * 0.5
        rx = 0.50 - 0.028 * row
        o = V(np.sin(th) * rx, np.cos(th) * ry, z0)
        up_ = unit(V(np.sin(th) / rx, np.cos(th) / ry, 0.10))
        m = feather("covert", o - up_ * 0.02, (0.05 * np.sin(th), -0.16, 1), up_, 0.46 * rng.uniform(0.9, 1.1), 0.21, 0.04, 0, 0.10, 3)
        w = np.zeros(len(NAMES), F)
        k = smooth(4, 7, row)
        w[NAMES.index("body")], w[NAMES.index("tail")] = 1 - k, k
        m.w = np.tile(w, (len(m.v), 1))
        plumes.append(m)
# A ruff round the neck, and a crest.
for row in range(4):
    n = 24 - 2 * row
    z0 = -1.02 - row * 0.115
    r0 = 0.345 - row * 0.036
    y0 = 0.15 + row * 0.082
    for i in range(n):
        th = 2 * np.pi * (i + 0.5 * (row % 2)) / n + rng.normal(0, 0.04)
        o = V(np.sin(th), np.cos(th), 0)
        m = feather("ruff" if row > 1 else "down", V(0, y0, z0) + o * r0 * 0.94, V(0, -0.42, 1) + o * 0.24, o, 0.46 * rng.uniform(0.85, 1.15), 0.17, 0.05, 0, 0.12, 3)
        w = np.zeros(len(NAMES), F)
        k = row / 3
        w[NAMES.index("neck")] = 0.4 + 0.6 * k
        w[NAMES.index("body")] = 0.6 - 0.6 * k
        m.w = np.tile(w, (len(m.v), 1))
        plumes.append(m)
for i in range(9):
    f = (i - 4) / 4
    m = feather("ruff", (0.055 * f, 0.675 - 0.02 * abs(f), -1.73 + 0.05 * abs(f)), (0.35 * f, 0.42 - 0.2 * abs(f), 1), (0.3 * f, 1, 0), 0.34 - 0.08 * abs(f), 0.075, 0.10, 0, 0.1, 3)
    plumes.append(m.bone(NAMES, "head"))
# Trousers.
for s in (1, -1):
    for i in range(11):
        th = 2 * np.pi * i / 11
        o = V(np.cos(th), 0.55 * np.sin(th), 0.0)
        m = feather("down", V(0.245 * s, -0.36, 0.56) + o * 0.13, V(0.02 * s, -0.42, 1) + o * 0.18, o, 0.42, 0.15, 0.05, 0, 0.1, 3)
        plumes.append(m.bone(NAMES, "leg.r" if s > 0 else "leg.l"))

# --- The shepherd ---------------------------------------------------------------------

rider = Body()
rider.add(egg((0, 0.70, -0.30), (0.24, 0.20, 0.23)), "seat")
rider.add(limb([(0, 0.78, -0.30), (0, 1.02, -0.32), (0, 1.22, -0.35)], (0.205, 0.215, 0.175), (1.1, 1, 0.9)), "chest", 0.14)
rider.add(limb([(0.13, 0.66, -0.36), (0.40, 0.50, -0.62), (0.47, 0.18, -0.42)], (0.125, 0.105, 0.075)), "seat", 0.08, True)
rider.add(limb([(0.47, 0.18, -0.42), (0.485, 0.085, -0.55)], (0.075, 0.055)), "seat", 0.04, True)
rider.add(limb([(0.20, 1.20, -0.36), (0.31, 1.00, -0.56), (0.17, 0.86, -0.84)], (0.098, 0.082, 0.058)), "chest", 0.08, True)
rider.add(egg((0.165, 0.85, -0.89), (0.052, 0.045, 0.066)), "chest", 0.02, True)
rider.add(egg((0, 1.475, -0.40), (0.158, 0.185, 0.175)), "hood", 0.10)
rider.add(egg((0, 1.50, -0.27), (0.12, 0.15, 0.14)), "hood", 0.08)
rider.cut(egg((0, 1.455, -0.565), (0.100, 0.130, 0.100)), 0.03)
rider.add(egg((0, 1.445, -0.485), (0.078, 0.108, 0.075)), "hood", 0.008)
rider.add(egg((0, 1.435, -0.560), (0.016, 0.026, 0.018)), "hood", 0.02)
# The cape falls over the shoulders and lies back along the bird.
rider.add(limb([(0, 1.27, -0.27), (0, 1.12, -0.10), (0, 0.90, 0.16)], (0.17, 0.215, 0.24), (1.35, 1, 0.42)), "cape", 0.12)
rider.add(limb([(0, 0.90, 0.16), (0, 0.72, 0.56)], (0.24, 0.27), (1.35, 0.5, 0.6)), "hem", 0.14)
rider.add(limb([(-0.13, 1.30, -0.36), (0.0, 1.27, -0.50), (0.13, 1.30, -0.36), (0, 1.33, -0.22), (-0.13, 1.30, -0.36)], 0.062), "chest", 0.02)
cloth = lambda p: smooth(-0.24, 0.0, p[:, 2]) * smooth(0.6, 0.8, p[:, 1])


def folds(p):
    x, y, z = p.T
    f = np.sin(x * 34 + np.sin(z * 5) * 1.4 + fbm(p, 4, 2, 6) * 2.4) * 0.016 * cloth(p)
    f = f + np.sin(y * 46 + x * 12 + fbm(p, 6, 2, 12) * 3) * 0.0045 * (1 - cloth(p))
    return f + fbm(p, 60, 2, 21) * 0.0016


rider.detail = folds


def paint_rider(p, n):
    x, y, z = p.T
    weave = np.sin(x * 420) * np.sin((y + z) * 420)
    c = np.tile(FELT, (len(p), 1)) * (0.92 + 0.10 * weave[:, None] + 0.35 * fbm(p, 9, 3, 2)[:, None])
    # Woven bands near the hem.
    along = z + (1.0 - y) * 0.6
    for at, w, col in ((0.62, 0.018, WOOL), (0.55, 0.009, WOOL), (0.72, 0.030, FELT2), (0.68, 0.007, WOOL)):
        zig = at + 0.012 * np.abs(((x * 14) % 2) - 1) * (w > 0.015)
        c = mix(c, col, np.exp(-(((along - zig) / w) ** 4)) * cloth(p))
    leg = smooth(0.70, 0.60, y) * smooth(0.12, 0.2, np.abs(x)) * (1 - cloth(p))
    c = mix(c, FELT2 * 1.25, leg)
    boot = smooth(0.30, 0.24, y)
    c = mix(c, HIDE * 0.7, boot)
    hand = np.exp(-((np.linalg.norm(np.stack([np.abs(x) - 0.165, y - 0.85, z + 0.89], 1), axis=1) / 0.062) ** 8))
    c = mix(c, SKIN, hand)
    face = smooth(0.100, 0.088, np.linalg.norm((p - V(0, 1.445, -0.50)) / V(1, 1.35, 1), axis=1)) * smooth(-0.44, -0.47, z)
    c = mix(c, SKIN, face)
    scarf = np.exp(-(((y - 1.295) / 0.055) ** 6)) * smooth(0.24, 0.20, np.hypot(x, z + 0.36))
    c = mix(c, WOOL * (0.9 + 0.2 * weave[:, None]), scarf)
    return c, 0.92 - 0.35 * face


print("shepherd")
v, t = mesh_field(rider.field, (-0.75, 0.0, -1.05), (0.75, 1.75, 0.95), 0.0135, 3600)
src, t2, uv = unwrap(v, t, 1024)
man = Mesh(v[src], t2, uv, gradient(rider.base, v[src], 0.008), None, rider.weights(v[src], NAMES, 0.05))
atlas.bake(man, (0, 0.5, 0.5, 1.0), rider.field, paint_rider, 0.0025, 0.14)

# The crook on the back, a strap, reins, a bell and a saddle blanket's edge.
o = V(-0.24, 0.62, 0.02)
d = unit(V(0.36, 0.92, -0.10))
hook = [o + d * s for s in np.linspace(0, 1.45, 6)]
top, fwd = hook[-1], unit(V(0.80, -0.32, 0.1))
for a in np.linspace(20, 235, 8):
    r = deg(a)
    hook.append(top + (1 - np.cos(r)) * 0.13 * fwd + np.sin(r) * 0.13 * d)
hook = [h + V(0, 0, 0.12) for h in hook]
bits.append(on(lathe(hook, [0.026] * 6 + list(np.linspace(0.026, 0.017, 8)), 7), "wood", "chest"))
bits.append(on(lathe([V(0.20, 1.27, -0.30), V(0.05, 1.12, -0.555), V(-0.16, 0.88, -0.50), V(-0.24, 0.74, -0.28)], [0.02] * 4, 5, (1.6, 0.6)), "hide", "chest"))
bits.append(on(lathe([V(-0.27, 0.80, -0.36), V(-0.33, 0.72, -0.30), V(-0.33, 0.60, -0.28), V(-0.28, 0.54, -0.28)], [0.02, 0.085, 0.09, 0.02], 8, (0.55, 1.2)), "hide", "seat"))
for s in (1, -1):
    bits.append(on(lathe([V(0.165 * s, 0.85, -0.90), V(0.22 * s, 0.70, -1.02), V(0.27 * s, 0.42, -1.10), V(0.24 * s, 0.16, -1.16)], [0.012] * 4, 4), "leather", "body"))
ring = [V(np.sin(a) * 0.415, 0.05 + np.cos(a) * 0.40, -0.92 - 0.10 * np.cos(a)) for a in np.linspace(0, 2 * np.pi, 21)]
bits.append(on(lathe(ring, [0.026] * 21, 5, (1.9, 0.5)), "leather", "body"))
bell = lathe([V(0, 0, 0), V(0, -0.02, 0), V(0, -0.09, 0), V(0, -0.135, 0), V(0, -0.14, 0)], [0.018, 0.042, 0.052, 0.072, 0.0], 10)
bits.append(on(bell.moved(None, (0, -0.345, -0.815)), "brass", "body"))
# Scarf ends that stream behind.
r = swatches["hide"]
for k, (x, drop) in enumerate(((-0.05, 0.0), (0.05, -0.05))):
    zs = np.linspace(0, 1, 9)
    vs = np.concatenate([[(x + e * 0.055, 1.33 + drop * z + 0.02 * np.sin(z * 9 + k), -0.17 + z * 1.05)] for z in zs for e in (-1, 1)])
    f = np.array([(2 * i, 2 * i + 2, 2 * i + 3) for i in range(8)] + [(2 * i, 2 * i + 3, 2 * i + 1) for i in range(8)])
    m = Mesh(vs, f, np.stack([np.tile([0.2, 0.8], 9), np.repeat(zs, 2)], 1))
    if m.n[:, 1].mean() < 0:
        m.t, m.n = m.t[:, ::-1], -m.n
    w = np.zeros((len(vs), len(NAMES)), F)
    k2 = smooth(0.25, 0.75, np.repeat(zs, 2))
    w[:, NAMES.index("scarf")], w[:, NAMES.index("scarf2")] = 1 - k2, k2
    if "wool" not in swatches:
        swatch("wool", WOOL, 0.95, (0, 1))
    rr = swatches["wool"]
    m.uv = V(rr[0] + 0.003, rr[1] + 0.003) + m.uv * V(rr[2] - rr[0] - 0.006, rr[3] - rr[1] - 0.006)
    m.w = w
    bits.append(m)

whole = join([body, right, left] + plumes + bits + [man])
atlas.save(f"{OUT}/bird")
g = Glb()
g.add("bird", whole, BONES)
g.save(f"{OUT}/bird.glb")

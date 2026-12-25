"""The giant: older than the hills it looks like. A long heavy tail, ribs that
show, a ridge of plates down its spine, wide ears, two long tusks and tines
like a stag's. Forest grows on its back.

  python giant.py <output folder> [draft]

x forward, y up. About 22 long; its feet stand at y = -3.
"""

import sys

import numpy as np
from kit import *

OUT = sys.argv[1]
DRAFT = len(sys.argv) > 2
SIZE = 512 if DRAFT else 1024
CORE = [("body", None, (0, 0.6, 0)), ("chest", "body", (2.4, 0.9, 0)), ("neck", "chest", (4.4, 1.5, 0)), ("neck2", "neck", (6.0, 2.2, 0)), ("head", "neck2", (7.4, 2.75, 0)),
        ("rump", "body", (-2.2, 0.7, 0)), ("tail1", "rump", (-4.2, 0.3, 0)), ("tail2", "tail1", (-6.2, -0.6, 0)), ("tail3", "tail2", (-8.2, -1.4, 0)), ("tail4", "tail3", (-10.2, -1.7, 0))]
SIDE = [("ear", "head", (7.5, 3.2, 0.62)), ("arm", "chest", (2.9, 0.5, 1.35)), ("fore", "arm", (3.0, -1.1, 1.5)), ("hand", "fore", (3.0, -2.45, 1.5)),
        ("thigh", "rump", (-2.6, 0.4, 1.35)), ("shin", "thigh", (-2.3, -1.1, 1.55)), ("foot", "shin", (-2.7, -2.4, 1.55))]
BONES = list(CORE)
for name, parent, at in SIDE:
    for tag, s in (("r", 1), ("l", -1)):
        paired = any(parent == b[0] for b in SIDE)
        BONES.append((f"{name}.{tag}", f"{parent}.{tag}" if paired else parent, (at[0], at[1], at[2] * s)))
NAMES = [b[0] for b in BONES]
EYE = np.array((8.32, 3.08, 0.6), F)


def spline(P, n):
    from scipy.interpolate import CubicSpline

    return CubicSpline(np.arange(len(P)), np.array(P, F))(np.linspace(0, len(P) - 1, n)).astype(F)


TUSK = spline([(8.9, 2.1, 0.42), (9.6, 1.5, 0.75), (10.6, 1.12, 0.98), (11.7, 1.3, 1.0), (12.45, 1.95, 0.85)], 13)


def body():
    b = Body()
    b.add(ellipsoid((0.2, 0.7, 0), (3.4, 1.75, 1.75), 0.05), "body")
    b.add(ellipsoid((2.5, 0.95, 0), (2.1, 1.7, 1.65), 0.2), "chest", 0.9)
    b.add(ellipsoid((-2.5, 0.75, 0), (2.2, 1.6, 1.6), -0.05), "rump", 0.9)
    b.add(ellipsoid((2.7, 1.75, 0.55), (1.2, 0.8, 0.6), 0.5), "chest", 0.6, True)
    b.add(limb([(3.6, 1.3, 0), (5.0, 1.8, 0), (6.2, 2.35, 0)], [1.35, 1.0, 0.8]), "neck", 0.8)
    b.add(limb([(6.0, 2.3, 0), (7.3, 2.8, 0)], [0.8, 0.72]), "neck2", 0.4)
    # Head: broad and long, a blunt soft muzzle, heavy brow, deep jaw.
    b.add(ellipsoid((7.7, 2.95, 0), (0.95, 0.72, 0.76), -0.12), "head", 0.4)
    b.add(limb([(8.2, 2.85, 0), (9.2, 2.45, 0), (9.65, 2.28, 0)], [0.58, 0.42, 0.34]), "head", 0.4)
    b.add(ellipsoid((9.55, 2.25, 0), (0.42, 0.36, 0.46)), "head", 0.25)
    b.add(limb([(7.7, 2.42, 0.2), (8.8, 2.05, 0.15), (9.4, 1.92, 0)], [0.36, 0.26, 0.2]), "head", 0.2, True)
    b.add(limb([(7.75, 3.42, 0.42), (8.35, 3.33, 0.56), (8.75, 3.0, 0.52)], [0.16, 0.15, 0.08]), "head", 0.18, True)
    b.add(ellipsoid(EYE - (0.0, 0.0, 0.06), (0.17, 0.16, 0.13)), "head", 0.05, True)
    b.cut(ellipsoid((9.88, 2.42, 0.17), (0.09, 0.06, 0.05), 0.5), 0.05, True)
    b.cut(limb([(9.95, 2.12, 0), (9.4, 2.12, 0.42), (8.6, 2.3, 0.62)], [0.02, 0.025, 0.02], 0.6), 0.06, True)
    # Ears like worn sails.
    b.add(limb([(7.4, 3.2, 0.6), (7.0, 3.35, 1.4), (6.55, 3.0, 2.15)], [0.1, 0.09, 0.05]), "ear", 0.1, True)
    ear = lambda p: np.maximum(np.maximum(np.abs((p[:, 0] - 7.35) + 0.42 * (p[:, 2] - 0.6) + 0.12 * np.sin(p[:, 1] * 3)) - 0.045, 0) , np.sqrt(((p[:, 1] - 2.75) / 1.0) ** 2 + ((p[:, 2] - 1.35) / 0.98) ** 2) - 0.95) * 0.8
    b.add(ear, "ear", 0.12, True)
    # Tusks sweep down, forward and up.
    b.add(limb(TUSK, np.interp(np.linspace(0, 1, len(TUSK)), [0, 0.3, 0.6, 0.85, 1], [0.17, 0.155, 0.12, 0.07, 0.012])), "head", 0.05, True)
    # Tines.
    b.add(limb([(7.5, 3.5, 0.3), (7.1, 4.2, 0.65), (7.15, 5.1, 0.95), (7.6, 5.9, 1.0)], [0.15, 0.115, 0.08, 0.015]), "head", 0.08, True)
    b.add(limb([(7.1, 4.2, 0.65), (7.7, 4.65, 0.95), (8.2, 5.2, 0.95)], [0.09, 0.07, 0.012]), "head", 0.05, True)
    b.add(limb([(7.12, 4.9, 0.88), (6.6, 5.4, 1.35), (6.55, 6.0, 1.5)], [0.07, 0.05, 0.012]), "head", 0.05, True)
    # Legs like old trees.
    b.add(limb([(2.8, 0.7, 1.05), (3.0, -1.1, 1.45)], [0.95, 0.62]), "arm", 0.5, True)
    b.add(limb([(3.0, -1.1, 1.45), (3.0, -2.5, 1.5)], [0.6, 0.55]), "fore", 0.3, True)
    b.add(ellipsoid((3.1, -2.75, 1.5), (0.72, 0.33, 0.68)), "hand", 0.2, True)
    b.add(limb([(-2.6, 0.5, 1.0), (-2.2, -1.1, 1.5)], [1.15, 0.66]), "thigh", 0.5, True)
    b.add(limb([(-2.2, -1.1, 1.5), (-2.7, -2.45, 1.55)], [0.62, 0.52]), "shin", 0.3, True)
    b.add(ellipsoid((-2.55, -2.75, 1.55), (0.72, 0.33, 0.66)), "foot", 0.2, True)
    for x, z in ((3.1, 1.5), (-2.55, 1.55)):
        for q in (-0.42, 0.0, 0.42):
            b.add(ellipsoid((x + 0.66 - 0.35 * q * q, -2.86, z + q), (0.2, 0.17, 0.16)), "hand" if x > 0 else "foot", 0.04, True)
    b.add(limb([(-4.0, 0.45, 0), (-6.2, -0.5, 0)], [1.15, 0.8]), "tail1", 0.7)
    b.add(limb([(-6.2, -0.5, 0), (-8.2, -1.35, 0)], [0.8, 0.55]), "tail2", 0.4)
    b.add(limb([(-8.2, -1.35, 0), (-10.2, -1.7, 0)], [0.55, 0.36]), "tail3", 0.3)
    b.add(limb([(-10.2, -1.7, 0), (-12.4, -1.35, 0)], [0.36, 0.14]), "tail4", 0.2)
    # The ridge of plates.
    for i in range(17):
        x = -6.0 + i * 0.68
        h = 0.55 * np.exp(-(((x - 0.6) / 4.2) ** 2)) + 0.12
        y = np.interp(x, [-6.2, -4, -2.5, 0.2, 2.6, 4, 5.2], [0.25, 1.4, 2.25, 2.42, 2.7, 2.6, 2.75])
        bone = "tail1" if x < -4.2 else "rump" if x < -1.5 else "body" if x < 1.5 else "chest" if x < 4.2 else "neck"
        b.add(limb([(x, y - 0.25, 0), (x - 0.22, y + h, 0)], [0.24, 0.03]), bone, 0.12)

    def detail(p):
        z = np.abs(p[:, 2])
        rib = np.cos((p[:, 0] + 0.35 * (p[:, 1] - 0.5)) * 5.2) * 0.075 * smooth(2.9, 1.6, np.abs(p[:, 0] - 0.4)) * smooth(-0.8, 0.0, p[:, 1]) * smooth(1.9, 1.2, p[:, 1]) * smooth(0.7, 1.2, z)
        q = p + noise(p, 1.6, 2)[:, None] * 0.12
        a, c = cells(q * (1, 1.5, 1), 3.2, 3)
        fold = smooth(0, 0.3, c - a) * 0.045
        a, c = cells(q, 9.5, 5)
        fine = smooth(0, 0.35, c - a) * 0.014
        horn = ivory(p)
        eye = np.linalg.norm(np.stack([p[:, 0], p[:, 1], z], 1) - EYE, axis=1)
        lids = 0.022 * np.cos(eye * 70) * smooth(0.2, 0.24, eye) * smooth(0.5, 0.3, eye)
        return ((fold + fine + rib + fbm(p, 1.1, 3, 8) * 0.07) * (1 - horn) + ridged(p, 5, 2, 4) * 0.012 * horn) * smooth(0.17, 0.26, eye) + lids

    b.detail = detail
    return b


def ivory(p):
    z = np.abs(p[:, 2])
    q = np.stack([p[:, 0], p[:, 1], z], 1)
    tusk = limb(TUSK[1:], [0.18] * (len(TUSK) - 1))(q)
    tine = np.where(p[:, 1] > 3.72, 0.0, 1.0)
    claw = np.minimum(np.linalg.norm((q - (3.72, -2.86, 1.5)) * (1.2, 1, 0.35), axis=1), np.linalg.norm((q - (-1.95, -2.86, 1.55)) * (1.2, 1, 0.35), axis=1)) - 0.17
    return np.maximum.reduce([smooth(0.05, -0.01, tusk) * smooth(9.0, 9.2, p[:, 0]), 1 - tine, smooth(0.03, -0.02, claw)])


def paint(p, n):
    z = np.abs(p[:, 2])
    q = p + noise(p, 1.6, 2)[:, None] * 0.12
    a, c = cells(q * (1, 1.5, 1), 3.2, 3)
    fold = smooth(0, 0.35, c - a)
    tone = np.clip(0.35 + 0.35 * fold + 0.5 * fbm(p, 0.8, 4, 3) + 0.2 * fbm(p, 6, 2, 5), 0, 1)
    rgb = mix(lin("#4a4238"), lin("#938774"), tone)
    # Moss and earth on everything that catches rain.
    top = np.clip(n[:, 1] * 1.2 + 0.35 * fbm(p, 1.3, 3, 9) - 0.12 + 0.35 * smooth(0.8, 2.0, p[:, 1]) * smooth(5, 3.5, p[:, 0]), 0, 1)
    top = top * smooth(-1.6, 0.3, p[:, 1]) * smooth(6.6, 5.4, p[:, 0])
    top = np.maximum(top, np.clip(n[:, 1] * 1.4 - 0.45 + 0.5 * fbm(p, 2.2, 2, 6), 0, 1) * 0.7 * smooth(8.8, 7.5, p[:, 0]) * smooth(-1.6, 0.3, p[:, 1]))
    moss = mix(lin("#2a3813"), lin("#6b7a2c"), np.clip(0.45 + fbm(p, 3.2, 3, 12) * 0.7, 0, 1))
    rgb = mix(rgb, moss, smooth(0.25, 0.65, top))
    rgb = mix(rgb, lin("#5a4a36"), smooth(-1.7, -2.6, p[:, 1]) * 0.55)
    muzzle = smooth(8.9, 9.7, p[:, 0]) * (1 - ivory(p))
    rgb = mix(rgb, lin("#7d6257"), muzzle * 0.5)
    iv = ivory(p)
    rgb = mix(rgb, mix(lin("#6d5638"), lin("#d9c9a4"), np.clip(0.6 + 0.4 * ridged(p, 5, 2, 4), 0, 1)), iv)
    e = np.stack([p[:, 0], p[:, 1], z], 1) - EYE
    r = np.linalg.norm(e, axis=1)
    ball = smooth(0.17, 0.15, r)
    look = np.sqrt(e[:, 0] ** 2 + e[:, 1] ** 2)
    iris = mix(lin("#c88a34"), lin("#5a3210"), smooth(0.03, 0.1, look))
    iris = mix(np.zeros(3) + 0.003, iris, smooth(0.035, 0.045, look))
    iris = mix(iris, lin("#1b120c"), smooth(0.1, 0.125, look))
    rgb = mix(rgb, iris, ball)
    rgb = rgb * (1 - 0.6 * smooth(0.24, 0.17, r) * (1 - ball))[:, None]
    rough = np.where(ball > 0.5, 0.08, 0.88 - 0.4 * iv - 0.12 * muzzle)
    return {"rgb": np.clip(rgb, 0, 1), "rough": rough, "thin": 0}


def forest(b, count=520):
    """Tufts of canopy on its back, as crossed cards from the sheet of leaves."""
    rng = np.random.default_rng(4)
    V, T, U, N, S, W = [], [], [], [], [], []
    got = 0
    while got < count:
        x = rng.uniform(-9.5, 5.6)
        half = np.interp(x, [-10, -6, -2.5, 2.5, 4, 6], [0.25, 0.6, 1.4, 1.4, 1.0, 0.5])
        z = rng.normal(0, 0.55) * half
        y = 4.0
        p = np.array([[x, y, z]], F)
        for _ in range(40):
            d = float(b.base(p)[0])
            p[0, 1] -= d * 0.8
            if d < 0.01:
                break
        if abs(z) > half * 1.25 or p[0, 1] < -2:
            continue
        got += 1
        s = rng.uniform(0.34, 0.62) * (0.65 if x < -5 or x > 4.5 else 1)
        w = b.weights(p, NAMES, 0.2)[0]
        c = p[0] + np.array((0, s * 0.25, 0))
        shade = rng.uniform(0.55, 1.0)
        for k in range(3):
            a = rng.uniform(0, np.pi)
            d = np.array((np.cos(a), 0, np.sin(a)))
            tilt = np.array((0, 1, 0)) if k < 2 else np.array((-np.sin(a) * 0.95, 0.3, np.cos(a) * 0.95))
            i0 = len(V)
            for q, (u, v) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
                V.append(c + d * u * s * 0.62 + tilt * v * s * (0.5 if k < 2 else 0.6))
                U.append(((u * 0.47 + 0.5) * 0.5, 1 - (0.5 - v * 0.47) * 0.5))
                N.append((d[0] * u * 0.4, 0.8, d[2] * u * 0.4))
                S.append(shade * (0.75 + 0.25 * v))
                W.append(w)
            T += [(i0, i0 + 1, i0 + 2), (i0, i0 + 2, i0 + 3)]
    n = np.array(N, F)
    m = Mesh(V, T, U, n / np.linalg.norm(n, axis=1, keepdims=True), np.array(W, F), S)
    m.sway = np.full(len(V), 0.1, F)
    return m


def main():
    b = body()
    v, t = mesh_field(b.field, (-12.8, -3.3, -2.9), (12.7, 6.3, 2.9), 0.085 if DRAFT else 0.062, 9000)
    print("meshed", flush=True)
    vm, idx, uv = unwrap(np.where((v[:, :1] > 7.0) & (v[:, 1:2] < 3.7), v * 1.9, v), t, SIZE)
    m = Mesh(v[vm], idx, uv, gradient(b.base, v[vm], 0.01))
    m.w = b.weights(m.v, NAMES, 0.18)
    a, s, _ = bake(m, SIZE, b.field, paint, reach=0.9)
    save_maps(OUT, "giant", a, s)
    f = forest(b)
    g = Gltf()
    g.mesh("giant", [(m, "giant"), (f, "leaves")], BONES)
    g.save(f"{OUT}/giant.glb")
    print("giant", len(m.t), "forest", len(f.t))


main()

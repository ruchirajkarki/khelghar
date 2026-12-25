"""The snag and the eel: two blind things with too many teeth.

The snag is after a moray in its crack, with a viperfish's fangs and the bare,
folded skin of something that never sees light. The eel is slick and slender,
after the olm and the moray, with one long fin.

  python serpents.py <output folder>
"""

import sys

import numpy as np
from sculpt import *

OUT = sys.argv[1]
SIZE = 1024
A = lambda *v: np.array(v, F)


def serpent(name, gltf, o):
    n = o["joints"]
    gap = o["length"] / n
    names = ["head", "jaw"] + [f"s{i}" for i in range(n)]
    # The spine runs back from the skull. s0 sits right behind it.
    bones = [("s0", None, (-0.12, 0, 0)), ("head", "s0", (0.0, 0, 0)), ("jaw", "head", (0.06, -0.05, 0))]
    bones += [(f"s{i}", f"s{i - 1}", (-0.12 - gap * i, 0, 0)) for i in range(1, n)]
    names = [b[0] for b in bones]
    k = o["bulk"]
    jl = o["snout"]

    b = Body()
    b.add(ellipsoid((0.02, 0.05, 0), (0.33, 0.215 * k, 0.2 * k), 0.12), "head")
    b.add(ellipsoid((-0.12, 0.09 * k, 0), (0.26, 0.2 * k, 0.17 * k)), "head", 0.12)
    b.add(limb([(0.1, 0.09, 0), (0.42 * jl, 0.085, 0), (0.86 * jl, 0.05, 0)], [0.17 * k, 0.125 * k, 0.068 * k], 0.86), "head", 0.1)
    # Brow ridges, the lumps where eyes would be, tube nostrils.
    b.add(limb([(0.18, 0.2 * k, 0.09 * k), (0.45 * jl, 0.165 * k, 0.085 * k), (0.72 * jl, 0.11 * k, 0.05)], [0.045, 0.036, 0.02]), "head", 0.05, True)
    b.add(ellipsoid((0.4 * jl, 0.115 * k, 0.12 * k), (0.052, 0.042, 0.03)), "head", 0.035, True)
    b.add(limb([(0.82 * jl, 0.09, 0.035), (0.87 * jl, 0.125, 0.045)], [0.017, 0.011]), "head", 0.015, True)
    # Upper lip, thick and loose.
    b.add(limb([(0.08, -0.01, 0.17 * k), (0.4 * jl, 0.012, 0.135 * k), (0.72 * jl, 0.012, 0.075 * k), (0.88 * jl, 0.015, 0.0)], [0.045, 0.036, 0.03, 0.03]), "head", 0.045, True)
    # Lower jaw, with a heavy hinge muscle.
    drop = o["gape"]
    b.add(limb([(-0.04, -0.09, 0.09 * k), (0.4 * jl, -0.1 - drop * 0.45, 0.095 * k), (0.8 * jl, -0.075 - drop, 0.0)], [0.09 * k, 0.052, 0.042], 0.9), "jaw", 0.07, True)
    b.add(ellipsoid((0.35 * jl, -0.13 - drop * 0.4, 0), (0.33 * jl, 0.035, 0.085 * k), -drop), "jaw", 0.07)
    b.add(ellipsoid((-0.02, -0.04, 0.12 * k), (0.15, 0.13 * k, 0.075 * k)), "head", 0.09, True)
    # Throat and the start of the neck.
    b.add(limb([(-0.05, 0.0, 0), (-0.35, 0.0, 0), (-0.75, 0, 0)], [0.2 * k, 0.215 * k, 0.21 * k]), "s0", 0.12)
    # The mouth itself.
    b.cut(limb([(-0.1, -0.03, 0), (0.25 * jl, -0.035 - drop * 0.18, 0), (0.95 * jl, -0.022 - drop * 0.55, 0)], [0.05, 0.075, 0.04 + drop * 0.4], 0.62 + drop * 2), 0.03)
    b.cut(limb([(0.1, -0.03, 0.06 * k), (0.55 * jl, -0.03 - drop * 0.35, 0.05 * k), (0.92 * jl, -0.022 - drop * 0.5, 0.0)], [0.045, 0.036 + drop * 0.25, 0.03 + drop * 0.35], 0.7), 0.02, True)
    # Gill slits.
    for i in range(3):
        x = -0.27 - i * 0.075
        b.cut(limb([(x, 0.06, 0.225 * k), (x - 0.03, -0.09, 0.2 * k)], [0.012, 0.012]), 0.025, True)

    def fold(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        back = smooth(0.35, -0.15, x)
        a = np.arctan2(y, z)
        rings = ridged(np.stack([x * 11 + fbm(p, 5, 2, 3) * 0.8, np.cos(a) * 1.4, np.sin(a) * 1.4], 1), 1.0, 3, 5)
        fine = ridged(p, (26, 11, 11), 3, 8)
        pores = cells(p, 38, 4)[0]
        lip = np.exp(-((np.abs(y + 0.02) / 0.09) ** 2)) * smooth(-0.1, 0.1, x)
        ups = ridged(np.stack([x * 30, y * 6, z * 6], 1), 1.0, 2, 12) * lip * 0.0045
        return o["folds"] * (rings * o["rolls"] * back + fine * o["fine"]) - smooth(0.3, 0.1, pores) * 0.0016 + ups + fbm(p, 60, 2, 2) * 0.0008

    b.detail = fold
    c = {q: lin(h) for q, h in o["colour"].items()}
    whole, cuts = b.base, b.cuts

    def inside(p):
        keep, b.cuts = b.cuts, []
        d = whole(p)
        b.cuts = keep
        return smooth(0.006, 0.03, -d)

    def paint(p, nn):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        m_ = np.clip(0.5 + fbm(p, 5.5, 4, 31) * 0.75, 0, 1)
        top = smooth(-0.12, 0.16, y + fbm(p, 7, 2, 3) * 0.05)
        rgb = mix(c["belly"], c["back"], top)
        rgb = mix(rgb, c["spot"], smooth(0.55, 0.8, m_) * (0.35 + 0.5 * top) * o["mottle"])
        blood = np.exp(-(((y + 0.02) / 0.075) ** 2)) * smooth(0.0, 0.2, x)
        rgb = mix(rgb, c["lip"], np.clip(blood * 0.75, 0, 1))
        f = fold(p)
        rgb = rgb * np.clip(0.95 + f * 22, 0.55, 1.2)[:, None]
        veins = smooth(0.8, 1.25, ridged(p, 7, 3, 44)) * 0.35 * o["veins"]
        rgb = mix(rgb, c["vein"], veins)
        i = inside(p)
        throat = smooth(0.35, -0.05, x)
        rgb = mix(rgb, mix(c["gum"], c["gum"] * 0.25, throat), i)
        eye = np.linalg.norm(np.stack([x - 0.4 * jl, y - 0.12 * k, np.abs(z) - 0.14 * k], 1), axis=1)
        rgb = mix(rgb, c["eye"], smooth(0.045, 0.02, eye) * 0.7)
        rough = np.clip(o["rough"] + fbm(p, 24, 2, 6) * 0.1, 0.12, 0.9)
        rough = rough * (1 - i * 0.62) * (1 - blood * 0.35)
        return {"rgb": np.clip(rgb, 0, 1), "rough": np.clip(rough, 0.07, 1), "thin": o["glow"] * (1 - i * 0.5)}

    at = Atlas(SIZE)
    head = sculpt_mesh(b, (-0.62, -0.5, -0.42), (0.98, 0.42, 0.42), 0.0125, o["faces"], names, 640, 0.045)
    at.add(head, (0, 0, 0.62, 0.62), field=b.field, paint=paint, reach=0.16)
    parts = [head]

    # The long body, one tube, thinner towards the tail.
    m_ = o["rings"]
    s = np.linspace(0, 1, m_)
    x = -0.42 - s * (o["length"] - 0.3)
    r = 0.212 * k * o["taper"](s)
    tb = tube(np.stack([x, np.zeros(m_), np.zeros(m_)], 1), r, o["sides"])
    # Deeper than it is wide, towards the tail.
    deep = 1 + o["deep"] * s[np.repeat(np.arange(m_), o["sides"] + 1)]
    tb.v[:, 1] *= deep
    tb.v[:, 2] /= 1 + (deep - 1) * 0.6
    long = o["length"]
    tb.w = np.zeros((len(tb.v), len(names)), F)
    where = (-0.12 - tb.v[:, 0]) / gap
    lo = np.clip(np.floor(where - 0.5), 0, n - 1).astype(int)
    hi = np.clip(lo + 1, 0, n - 1)
    t = smooth(0, 1, np.clip(where - 0.5 - lo, 0, 1))
    for i in range(len(tb.v)):
        tb.w[i, names.index(f"s{lo[i]}")] += 1 - t[i]
        tb.w[i, names.index(f"s{hi[i]}")] += t[i]
    # The skin repeats every so often down the body, mirrored so no seam shows.
    turns = o["turns"]
    v_ = tb.uv[:, 1] * turns
    tb.uv[:, 1] = 1 - np.abs((v_ % 2) - 1) if turns > 1 else tb.uv[:, 1]
    patch = tube(np.stack([-0.42 - np.linspace(0, 1, 40) * long / turns, np.zeros(40), np.zeros(40)], 1), 0.212 * k, 48)
    at.add(patch, (0.63, 0, 1, 0.62), bend=fold, paint=paint)
    rect = (0.63, 0, 1, 0.62)
    pad = 2 / SIZE
    tb.uv = np.stack([rect[0] + pad + tb.uv[:, 0] * (rect[2] - rect[0] - 2 * pad), 1 - rect[3] + pad + tb.uv[:, 1] * (rect[3] - rect[1] - 2 * pad)], 1)
    parts.append(tb)

    # Fangs: long, thin, glassy, none quite like its neighbour.
    uv = at.flat((0.0, 0.94, 0.06, 1.0), c["tooth"], 0.12, 0.22)
    rng = np.random.default_rng(o["seed"])
    for upper in (True, False):
        for side in (1, -1):
            for i in range(o["teeth"]):
                u = (i + 0.5 + rng.uniform(-0.25, 0.25)) / o["teeth"]
                xx = (0.2 + 0.66 * u) * jl
                zz = np.interp(u, [0, 0.6, 1], [0.125 * k, 0.092 * k, 0.022]) * side * (1.0 if upper else 0.86)
                L = o["fang"] * rng.uniform(0.45, 1.0) * (0.55 + 0.9 * u) * (1.0 if upper else 1.08)
                y0 = 0.0 if upper else np.interp(u, [0, 1], [-0.075 - drop * 0.3, -0.05 - drop * 0.92])
                s_ = -1 if upper else 1
                lean = rng.uniform(-0.03, 0.05)
                # The longest hang outside the other lip, as a viperfish's do.
                proud = L > o["fang"] * 0.72
                if proud and not upper:
                    L = min(L, 0.17)
                if proud:
                    zz = zz + side * 0.026
                else:
                    L = min(L, 0.05 + drop * (0.4 + 0.75 * u))
                root = A(xx, y0 - s_ * 0.022, zz)
                pts = [root, root + A(lean * 0.3 - L * 0.06, s_ * L * 0.5, side * 0.006), root + A(-L * 0.24 + lean, s_ * L, -side * 0.012)]
                th = tube(pts, [0.0125 * o["thick"], 0.0085 * o["thick"], 0.0007], 6)
                th.uv[:] = uv
                th.shade = np.clip(0.55 + 0.55 * np.repeat([0, 0.6, 1.0], 7), 0, 1).astype(F)
                parts.append(skin(th, names, "head" if upper else "jaw"))
    # Tongue, a low wet ridge.
    tg = tube([(0.02, -0.075 - drop * 0.1, 0), (0.3 * jl, -0.085 - drop * 0.35, 0), (0.58 * jl, -0.07 - drop * 0.65, 0)], [0.06 * k, 0.05 * k, 0.014], 9, 0.4)
    tg.uv[:] = at.flat((0.08, 0.94, 0.14, 1.0), c["gum"] * 0.8, 0.14, 0.1)
    parts.append(skin(tg, names, "jaw"))

    if o["fin"]:
        # One fin over the back, round the tail and along the belly.
        m2 = 46
        V, U, w = [], [], []
        for side_, (a0, h0) in {1: (0.08, 0.2), -1: (0.36, 0.13)}.items():
            for i in range(m2):
                u = a0 + (1 - a0) * i / (m2 - 1)
                xx = -0.42 - u * (long - 0.3)
                rr = 0.212 * k * o["taper"](u) * (1 + o["deep"] * u)
                hh = h0 * smooth(a0 - 0.02, a0 + 0.14, u) * (1 - 0.45 * smooth(0.6, 1.0, u)) + 0.02
                rag = 0.86 + 0.14 * np.sin(i * 2.3) * np.sin(i * 0.9)
                for j, h in enumerate((0, 0.5, 1)):
                    V.append((xx - h * hh * 0.5, side_ * (rr * 0.93 + h * hh * rag), 0.006 * np.sin(i * 1.3) * h))
                    U.append((i / (m2 - 1) * 6 % 1.0001 if False else i / (m2 - 1), h))
        V = np.array(V, F)
        T = []
        for q in range(2):
            base = q * m2 * 3
            for i in range(m2 - 1):
                for j in range(2):
                    a, b_, c_, d = base + i * 3 + j, base + i * 3 + j + 1, base + i * 3 + j + 4, base + i * 3 + j + 3
                    T += [(a, b_, c_), (a, c_, d)]
        f = Mesh(V, T, U)
        f.n = np.tile(A(0, 0, 1), (len(V), 1))
        h_, w_ = int(0.3 * SIZE), SIZE
        X, Y = np.meshgrid(np.arange(w_) / w_, np.arange(h_) / h_)
        ray = 0.5 + 0.5 * np.cos((X * 118 + Y * 1.5) * 2 * np.pi)
        ray = ray**6
        q = np.stack([X.ravel() * 9, Y.ravel(), np.zeros(X.size)], 1).astype(F)
        blot = fbm(q, 3, 3, 5).reshape(h_, w_)
        out_ = 1 - Y
        rgb = mix(np.broadcast_to(c["fin"], (h_, w_, 3)), c["back"], np.clip(ray * 0.7 + (1 - out_) * 0.5, 0, 1))
        rgb = mix(rgb, c["lip"], np.clip(0.35 * (1 - out_) + 0.2 * blot, 0, 1))
        gx = np.gradient(ray, axis=1) * 6
        y0 = int(0.63 * SIZE)
        at.a[y0 : y0 + h_] = np.concatenate([rgb, np.clip(0.6 - ray * 0.4 - (1 - out_) ** 2 * 0.5, 0, 1)[..., None]], -1)
        at.b[y0 : y0 + h_] = np.stack([0.5 - np.clip(gx, -0.35, 0.35), np.full_like(gx, 0.5), np.full_like(gx, 0.28), 0.6 + 0.4 * out_], -1)
        at.done[y0 : y0 + h_] = True
        f.uv = np.stack([np.array(U)[:, 0], 1 - 0.93 + 0.003 + np.array(U)[:, 1] * 0.294], 1).astype(F)
        f.w = np.zeros((len(V), len(names)), F)
        where = np.clip((-0.12 - V[:, 0]) / gap, 0, n - 1)
        for i in range(len(V)):
            a = int(where[i])
            z_ = min(n - 1, a + 1)
            f.w[i, names.index(f"s{a}")] += 1 - (where[i] - a)
            f.w[i, names.index(f"s{z_}")] += where[i] - a
        parts.append(f)
    m = join(*parts)
    print(name, "tris", len(m.t), "verts", len(m.v))
    gltf.mesh(name, [(m, name)], bones)
    at.save(OUT, name)


g = Gltf()
serpent("snag", g, dict(
    joints=9, length=5.6, bulk=1.24, snout=0.86, gape=0.17, folds=1.0, rolls=0.0115, fine=0.0021, mottle=0.45, veins=1.0, rough=0.42, glow=0.16, faces=6200,
    rings=54, sides=16, deep=0.0, turns=3, taper=lambda s: 1 + 0.05 * np.sin(s * 14), seed=5, teeth=9, fang=0.31, thick=1.2, fin=False,
    colour=dict(back="#a58878", belly="#c9b2a0", spot="#74564c", lip="#a4574e", vein="#8a5a5e", gum="#8e3134", eye="#5a464a", tooth="#e8dfc6"),
))
serpent("eel", g, dict(
    joints=14, length=5.4, bulk=0.92, snout=0.8, gape=0.055, folds=0.42, rolls=0.011, fine=0.0045, mottle=1.0, veins=0.5, rough=0.2, glow=0.22, faces=4600,
    rings=60, sides=14, deep=0.5, turns=2, taper=lambda s: 1.02 - 0.12 * s - 0.72 * s**3.2, seed=9, teeth=12, fang=0.105, thick=0.75, fin=True,
    colour=dict(back="#6f6a66", belly="#cdbdb0", spot="#3a3836", lip="#a7776c", vein="#8d6a68", gum="#9c4a48", eye="#8f97a0", tooth="#eee8d8", fin="#8a7a72"),
))
g.save(f"{OUT}/serpents.glb")

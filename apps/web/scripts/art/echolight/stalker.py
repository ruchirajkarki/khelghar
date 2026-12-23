"""The stalker: a cave whip spider (Amblypygi), grown far too large. Flat
shield, ribbed belly, folded spined arms, six long legs to walk on and two
whips, longer still, to feel its way with.

  python stalker.py <output folder>
"""

import sys

import numpy as np
from sculpt import *

OUT = sys.argv[1]
SIZE = 1024
A = lambda *v: np.array(v, F)
C = {k: lin(v) for k, v in dict(shell="#5b4a40", dark="#2f2622", pale="#a58f78", joint="#96806c", red="#6b4535", spine="#1f1815", mouth="#6b3a34").items()}

# Bones: legs lie flat and straight out sideways; the game bends them.
FEMUR, TIBIA, TARSUS = 1.62, 1.72, 0.52
BONES = [("body", None, (0, 0, 0)), ("belly", "body", (-0.3, 0.02, 0))]
LEGS = {}
for tag, s in (("r", 1), ("l", -1)):
    BONES.append((f"arm1.{tag}", "body", (0.34, -0.02, 0.2 * s)))
    BONES.append((f"arm2.{tag}", f"arm1.{tag}", (0.42, -0.02, 0.62 * s)))
    BONES.append((f"arm3.{tag}", f"arm2.{tag}", (0.86, -0.02, 0.6 * s)))
    for i, x in enumerate((0.14, -0.05, -0.23)):
        hip = A(x, 0.0, (0.4, 0.44, 0.38)[i] * s)
        LEGS[f"{i}{tag}"] = hip
        BONES.append((f"femur{i}.{tag}", "body", tuple(hip)))
        BONES.append((f"tibia{i}.{tag}", f"femur{i}.{tag}", tuple(hip + A(0, 0, FEMUR * s))))
        BONES.append((f"tarsus{i}.{tag}", f"tibia{i}.{tag}", tuple(hip + A(0, 0, (FEMUR + TIBIA) * s))))
    hip = A(0.28, 0.0, 0.33 * s)
    for j in range(7):
        BONES.append((f"whip{j}.{tag}", "body" if j == 0 else f"whip{j - 1}.{tag}", tuple(hip + A(0, 0, (0.0, 0.8, 1.6, 2.2, 2.8, 3.4, 4.0)[j] * s))))
NAMES = [b[0] for b in BONES]


def granules(p, size=1.0):
    n, m = cells(p, 26 / size, 3)
    n2, _ = cells(p, 60 / size, 8)
    return smooth(0.42, 0.12, n) * 0.0065 * size + smooth(0.4, 0.1, n2) * 0.0022 * size + fbm(p, 9 / size, 3, 5) * 0.004 * size


# --- Shield and belly -----------------------------------------------------------

b = Body()
b.add(ellipsoid((0.06, 0.02, 0), (0.42, 0.115, 0.5)), "body")
b.add(ellipsoid((0.16, 0.05, 0), (0.24, 0.1, 0.26)), "body", 0.08)
b.add(ellipsoid((-0.02, -0.05, 0), (0.33, 0.09, 0.36)), "body", 0.08)
b.add(limb([(0.4, -0.02, 0.09), (0.56, -0.05, 0.07)], [0.09, 0.05]), "body", 0.03, True)
b.add(limb([(0.56, -0.05, 0.07), (0.62, -0.1, 0.045)], [0.032, 0.008]), "body", 0.01, True)
b.add(limb([(-0.24, 0.0, 0), (-0.36, 0.0, 0)], [0.1, 0.13], 0.7), "body", 0.03)
for i in range(9):
    u = i / 8
    x = -0.4 - 0.93 * u
    r = np.sin(np.pi * (0.27 + 0.68 * u)) ** 0.75
    b.add(ellipsoid((x, 0.03, 0), (0.092, 0.175 * r + 0.02, 0.36 * r + 0.02)), "belly", 0.018)
b.add(ellipsoid((0.33, 0.115, 0), (0.035, 0.028, 0.05)), "body", 0.02)
for x, z in ((0.14, 0.4), (-0.05, 0.44), (-0.23, 0.38), (0.28, 0.33)):
    b.add(limb([(x * 0.7, -0.05, z * 0.55), (x, -0.005, z + 0.03)], [0.085, 0.07]), "body", 0.025, True)


def shell(p):
    x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
    front = smooth(-0.34, -0.26, x)
    a = np.arctan2(z, x - 0.02)
    # Furrows run from the middle of the shield to each leg.
    furrow = 0
    for q in (0.75, 1.35, 1.95, 2.5):
        furrow = furrow + np.exp(-(((a - q) / 0.07) ** 2)) * smooth(0.1, 0.2, np.hypot(x - 0.02, z)) * smooth(0.5, 0.34, np.hypot(x - 0.02, z))
    mid = np.exp(-((z / 0.014) ** 2)) * smooth(0.3, 0.18, x) * smooth(-0.3, -0.1, x)
    pit = np.exp(-(((x + 0.03) / 0.03) ** 2 + (z / 0.03) ** 2))
    top = smooth(-0.02, 0.04, y)
    dots = 0
    for i in range(9):
        cx = -0.4 - 0.93 * i / 8
        dots = dots + np.exp(-((x - cx) ** 2 + (z - 0.12) ** 2) / 0.0005)
    return granules(p) - (furrow * 0.02 + mid * 0.012 + pit * 0.03) * front * top - dots * 0.012 * top * (1 - front)


b.detail = shell


def paint_shell(p, n):
    x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
    g = granules(p)
    rgb = mix(C["shell"], C["dark"], np.clip(0.42 + fbm(p, 4, 4, 7) * 0.6, 0, 1))
    rgb = mix(rgb, C["pale"], smooth(0.004, 0.011, g) * 0.14)
    under = smooth(0.0, -0.08, y)
    rgb = mix(rgb, C["pale"], under * 0.55)
    seam = 0
    for i in range(9):
        cx = -0.4 - 0.93 * (i + 0.5) / 8
        seam = seam + np.exp(-(((x - cx) / 0.017) ** 2))
    seam = np.clip(seam, 0, 1) * smooth(-0.34, -0.4, x)
    rgb = mix(rgb, C["joint"], seam * 0.6)
    spots = np.clip(sum(np.exp(-((x - (-0.4 - 0.93 * i / 8)) ** 2 / 0.0016 + (z - 0.2) ** 2 / 0.002)) for i in range(9)), 0, 1)
    rgb = mix(rgb, C["red"], spots * 0.45 * smooth(0, 0.06, y))
    rim = smooth(0.42, 0.48, np.hypot((x - 0.06) / 0.86, z)) * smooth(-0.3, -0.2, x)
    rgb = mix(rgb, C["joint"], rim * 0.4)
    return {"rgb": rgb, "rough": np.clip(0.46 + fbm(p, 20, 2, 3) * 0.16 + seam * 0.2, 0.2, 0.8), "thin": 0.0}


at = Atlas(SIZE)
trunk = sculpt_mesh(b, (-1.5, -0.24, -0.6), (0.72, 0.28, 0.6), 0.014, 6000, NAMES, 700, 0.03)
at.add(trunk, (0, 0, 0.66, 0.66), field=b.field, paint=paint_shell, reach=0.12)
parts = [trunk]

# --- Limbs: one painted segment, used by every leg. Fatter and spinier for arms. -


def segment(length, r0, r1, sides=9, rings=9, bow=0.0):
    u = np.linspace(0, 1, rings)
    swell = 1 + 0.32 * np.exp(-((u / 0.05) ** 2)) + 0.42 * np.exp(-(((1 - u) / 0.045) ** 2)) + 0.12 * np.sin(np.pi * u)
    u2 = np.where(u == 0, 0, u)
    r = (r0 + (r1 - r0) * u) * swell
    # Rounded ends, so joints look solid from any side.
    P = np.stack([np.zeros(rings), bow * np.sin(np.pi * u), u2 * length], 1)
    P = np.concatenate([[P[0] - (0, 0, r[0] * 0.55)], P, [P[-1] + (0, 0, r[-1] * 0.55)]])
    return tube(P, np.concatenate([[r[0] * 0.3], r, [r[-1] * 0.3]]), sides, 1.18)


def leg_bend(p):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    keel = ridged(np.stack([np.arctan2(x, y) * 1.6, z * 0.5, np.zeros(len(p))], 1), 1.0, 2, 4) * 0.006
    return granules(p, 0.7) + keel


def paint_leg(p, n):
    z = p[:, 2]
    g = granules(p, 0.7)
    rgb = mix(C["dark"], C["shell"], np.clip(0.35 + fbm(p, (6, 6, 2.5), 3, 9) * 0.6, 0, 1))
    rgb = mix(rgb, C["pale"], smooth(0.003, 0.008, g) * 0.12)
    band = np.exp(-(((z - 0.03) / 0.045) ** 2)) + np.exp(-(((z - 0.97) / 0.05) ** 2)) + 0.45 * np.exp(-(((z - 0.55) / 0.06) ** 2))
    rgb = mix(rgb, C["joint"], np.clip(band, 0, 1) * 0.65)
    rgb = mix(rgb, C["red"], smooth(0.75, 0.95, z) * 0.35)
    return {"rgb": rgb, "rough": np.clip(0.46 + fbm(p, 14, 2, 2) * 0.16, 0.2, 0.7), "thin": 0.05}


LEG = (0.67, 0, 0.85, 0.66)
proto = segment(1.0, 0.085, 0.07, 40, 40)
at.add(proto, LEG, bend=leg_bend, paint=paint_leg)
pad = 2 / SIZE


def put(uv):
    return np.stack([LEG[0] + pad + uv[:, 0] * (LEG[2] - LEG[0] - 2 * pad), 1 - LEG[3] + pad + uv[:, 1] * (LEG[3] - LEG[1] - 2 * pad)], 1).astype(F)


thorn = at.flat((0.0, 0.94, 0.06, 1.0), C["spine"], 0.22, 0.1)
whip_uv = (0.87, 0, 0.99, 0.66)


def along(m, a, b_):
    """Stand a z-long part between two points."""
    a, b_ = np.asarray(a, float), np.asarray(b_, float)
    z = (b_ - a) / np.linalg.norm(b_ - a)
    x = np.cross([0, 1, 0], z)
    x /= np.linalg.norm(x)
    y = np.cross(z, x)
    return m.moved(np.stack([x, y, z], 1), a)


def spine(at_, d, L, r, bone):
    d = np.asarray(d, float) / np.linalg.norm(d)
    p0 = np.asarray(at_, float)
    m = tube([p0 - d * 0.02, p0 + d * L * 0.55, p0 + d * L + A(0, -0.12 * L, 0)], [r, r * 0.62, 0.0008], 5)
    m.uv[:] = thorn
    parts.append(skin(m, NAMES, bone))


rng = np.random.default_rng(3)
HEADS = {n: A(*h) for n, _, h in BONES}
for tag, s in (("r", 1), ("l", -1)):
    for i in range(3):
        thick = (0.066, 0.07, 0.067)[i]
        for bone, L, r0, r1, rings in ((f"femur{i}.{tag}", FEMUR, thick, thick * 0.72, 10), (f"tibia{i}.{tag}", TIBIA, thick * 0.6, thick * 0.34, 9), (f"tarsus{i}.{tag}", TARSUS, thick * 0.32, thick * 0.16, 6)):
            h = HEADS[bone]
            m = segment(L, r0, r1, 8, rings)
            m.uv = put(m.uv)
            m = along(m, h, h + A(0, 0, L * s))
            parts.append(skin(m, NAMES, bone))
            # Stiff hairs, and a row of thorns under the thigh.
            for q in range(7 if "femur" in bone else 5):
                u = (q + 0.6) / (7 if "femur" in bone else 5) * 0.94
                a = rng.uniform(-0.9, 0.9) + (np.pi if "femur" in bone and q % 2 else 0)
                rr = r0 + (r1 - r0) * u
                d = A(np.sin(a), np.cos(a), 0.45 * s)
                spine(h + A(np.sin(a) * rr * 0.8, np.cos(a) * rr * 0.95, u * L * s), d, 0.085 if "femur" in bone else 0.06, 0.007, bone)
        for d in (0.07, -0.07):
            spine(HEADS[f"tarsus{i}.{tag}"] + A(0, 0, (TARSUS - 0.015) * s), A(d, -0.05, 0.12 * s), 0.1, 0.011, f"tarsus{i}.{tag}")
    # Whips: many-jointed and as thin as string by the end.
    joints = [HEADS[f"whip{j}.{tag}"] for j in range(7)] + [HEADS[f"whip6.{tag}"] + A(0, 0, 0.9 * s)]
    P, R, own = [], [], []
    for j in range(7):
        for u in (0, 0.33, 0.66):
            P.append(joints[j] + (joints[j + 1] - joints[j]) * u)
            q = (j + u) / 7
            knob = 1.3 if u == 0 and j < 3 else 1
            R.append((0.05 * (1 - q) ** 1.5 + 0.0085) * knob)
            own.append((j, u))
    P.append(joints[-1]); R.append(0.005); own.append((6, 1))
    w = tube(P, R, 6)
    w.uv = put(w.uv)
    w.w = np.zeros((len(w.v), len(NAMES)), F)
    for r_, (j, u) in enumerate(own):
        sl = slice(r_ * 7, r_ * 7 + 7)
        k = 0.5 if u == 0 and j else (0.15 if u < 0.4 and j else 0)
        w.w[sl, NAMES.index(f"whip{j}.{tag}")] = 1 - k
        if j:
            w.w[sl, NAMES.index(f"whip{j - 1}.{tag}")] = k
    parts.append(w)
    # Folded arms, armed along the inner edge.
    a1, a2, a3 = (HEADS[f"arm{q}.{tag}"] for q in (1, 2, 3))
    tip = A(0.98, -0.03, 0.26 * s)
    for bone, p0, p1, r0, r1 in ((f"arm1.{tag}", a1, a2, 0.1, 0.105), (f"arm2.{tag}", a2, a3, 0.11, 0.09), (f"arm3.{tag}", a3, tip, 0.07, 0.03)):
        m = segment(np.linalg.norm(p1 - p0), r0, r1, 10, 9, 0.0)
        m.uv = put(m.uv)
        parts.append(skin(along(m, p0, p1), NAMES, bone))
    for q in range(6):
        u = 0.18 + 0.15 * q
        spine(a2 + (a3 - a2) * u + A(0, 0.02, -0.075 * s), A(0.35, 0.22, -1.0 * s), (0.13, 0.19, 0.15, 0.27, 0.2, 0.31)[q], 0.018, f"arm2.{tag}")
    for q in range(4):
        u = 0.25 + 0.2 * q
        spine(a1 + (a2 - a1) * u + A(0.08, 0.02, 0), A(1.0, 0.2, 0), (0.09, 0.15, 0.11, 0.17)[q], 0.016, f"arm1.{tag}")
    spine(tip, A(0.1, -0.04, -1.0 * s), 0.17, 0.028, f"arm3.{tag}")

m = join(*parts)
print("stalker tris", len(m.t), "verts", len(m.v), "bones", len(BONES))
g = Gltf()
g.mesh("stalker", [(m, "stalker")], BONES)
at.save(OUT, "stalker")
g.save(f"{OUT}/stalker.glb")

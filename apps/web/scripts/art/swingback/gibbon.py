"""The young gibbon and its family (after the lar gibbon, Hylobates lar): long
arms, hook hands, a bare dark face in a ring of white fur, white hands and
feet. No tail: gibbons are apes.

  python gibbon.py <output folder> [draft]

Units are the game's: hanging by one hand it is about 2.4 from hand to belly.
"""

import sys

import numpy as np
from kit import *

OUT = sys.argv[1]
DRAFT = len(sys.argv) > 2
SIZE = 512 if DRAFT else 1024

CORE = [
    ("hips", None, (0.0, 0.05, 0)),
    ("spine", "hips", (0.0, 0.38, 0)),
    ("chest", "spine", (0.02, 0.74, 0)),
    ("neck", "chest", (0.03, 1.12, 0)),
    ("head", "neck", (0.07, 1.27, 0)),
    ("jaw", "head", (0.17, 1.3, 0)),
]
SIDE = [
    ("collar", "chest", (0.03, 1.02, 0.08)),
    ("arm", "collar", (0.0, 1.0, 0.27)),
    ("fore", "arm", (-0.02, 1.0, 1.2)),
    ("hand", "fore", (0.0, 1.0, 2.24)),
    ("grip", "hand", (0.0, 1.0, 2.5)),
    ("tips", "grip", (0.0, 0.99, 2.7)),
    ("thigh", "hips", (0.01, 0.02, 0.15)),
    ("shin", "thigh", (0.05, -0.6, 0.19)),
    ("foot", "shin", (0.0, -1.2, 0.19)),
    ("toes", "foot", (0.25, -1.3, 0.19)),
]
BONES = list(CORE)
for name, parent, at in SIDE:
    for tag, s in (("r", 1), ("l", -1)):
        paired = any(parent == b[0] for b in SIDE)
        BONES.append((f"{name}.{tag}", f"{parent}.{tag}" if paired else parent, (at[0], at[1], at[2] * s)))
NAMES = [b[0] for b in BONES]

HEAD = np.array((0.1, 1.46, 0), F)
EYE = np.array((0.318, 1.485, 0.083), F)


def body():
    b = Body()
    # Barrel chest, narrow waist, small hips.
    b.add(ellipsoid((0.0, 0.05, 0), (0.17, 0.2, 0.19)), "hips")
    b.add(ellipsoid((0.02, 0.36, 0), (0.18, 0.26, 0.19)), "spine", 0.14)
    b.add(ellipsoid((0.03, 0.76, 0), (0.23, 0.33, 0.25)), "chest", 0.16)
    b.add(limb([(-0.02, 0.98, 0.05), (0.0, 1.0, 0.27)], [0.16, 0.135]), "collar", 0.12, True)
    b.add(limb([(0.02, 1.0, 0), (0.06, 1.28, 0)], [0.17, 0.15]), "neck", 0.1)
    # Skull: round, a flat face, brow, short muzzle.
    b.add(ellipsoid(HEAD, (0.235, 0.235, 0.215)), "head", 0.08)
    b.add(ellipsoid((0.21, 1.45, 0), (0.115, 0.155, 0.155)), "head", 0.05)
    b.add(limb([(0.285, 1.555, 0.03), (0.275, 1.545, 0.135)], [0.036, 0.03]), "head", 0.045, True)
    b.add(ellipsoid((0.285, 1.385, 0), (0.085, 0.066, 0.085), -0.1), "head", 0.05)
    b.add(ellipsoid((0.355, 1.418, 0), (0.026, 0.024, 0.042)), "head", 0.03)
    b.add(ellipsoid((0.27, 1.325, 0), (0.075, 0.036, 0.068), 0.1), "jaw", 0.035)
    # Cheeks and the ears, nearly lost in fur.
    b.add(ellipsoid((0.25, 1.41, 0.09), (0.07, 0.065, 0.05)), "head", 0.05, True)
    b.add(ellipsoid((0.09, 1.46, 0.215), (0.05, 0.07, 0.025)), "head", 0.03, True)
    # Eyes: set a little forward in their sockets.
    b.cut(ellipsoid(EYE + (0.022, 0.002, 0), (0.038, 0.038, 0.05)), 0.035, True)
    b.add(ellipsoid(EYE - (0.006, 0, 0), (0.05, 0.05, 0.051)), "head", 0.006, True)
    b.add(limb([EYE + (-0.012, 0.047, -0.05), EYE + (0.022, 0.044, 0.0), EYE + (-0.02, 0.038, 0.05)], [0.017, 0.019, 0.015]), "head", 0.012, True)
    b.add(limb([EYE + (-0.008, -0.045, -0.045), EYE + (0.018, -0.044, 0.0), EYE + (-0.02, -0.036, 0.048)], [0.014, 0.014, 0.012]), "head", 0.012, True)
    # Arms: long, sinewy under long fur.
    b.add(limb([(0.0, 1.0, 0.27), (-0.015, 1.0, 0.7), (-0.02, 1.0, 1.2)], [0.135, 0.108, 0.08]), "arm", 0.09, True)
    b.add(limb([(-0.02, 1.0, 1.2), (-0.01, 1.0, 1.5), (0.0, 1.0, 2.2)], [0.086, 0.098, 0.048]), "fore", 0.06, True)
    # Hook hands: a long palm, four long fingers side by side, a small thumb set far back.
    b.add(limb([(0.0, 1.0, 2.2), (0.0, 1.0, 2.36), (0.0, 1.0, 2.49)], [0.05, 0.062, 0.066], 0.55), "hand", 0.04, True)
    for k, (x, l) in enumerate(((-0.066, 0.36), (-0.022, 0.41), (0.022, 0.4), (0.064, 0.33))):
        z = 2.49
        b.add(limb([(x * 0.8, 1.0, z - 0.04), (x, 0.995, z + l * 0.5)], [0.026, 0.023]), "grip", 0.012, True)
        b.add(limb([(x, 0.995, z + l * 0.5), (x, 0.98, z + l)], [0.023, 0.018]), "tips", 0.008, True)
    b.add(limb([(0.045, 0.985, 2.28), (0.105, 0.965, 2.37), (0.12, 0.955, 2.47)], [0.026, 0.021, 0.016]), "hand", 0.02, True)
    # Legs, and feet like second hands.
    b.add(limb([(0.01, 0.0, 0.14), (0.04, -0.3, 0.18), (0.05, -0.6, 0.19)], [0.15, 0.12, 0.08]), "thigh", 0.1, True)
    b.add(limb([(0.05, -0.6, 0.19), (0.01, -0.82, 0.19), (0.0, -1.2, 0.19)], [0.08, 0.082, 0.046]), "shin", 0.05, True)
    b.add(limb([(-0.05, -1.24, 0.19), (0.1, -1.29, 0.19), (0.25, -1.31, 0.19)], [0.05, 0.055, 0.058], 0.62), "foot", 0.04, True)
    for k, (z, l) in enumerate(((-0.045, 0.17), (-0.015, 0.21), (0.015, 0.2), (0.045, 0.16))):
        b.add(limb([(0.24, -1.31, 0.19 + z), (0.25 + l * 0.5, -1.312, 0.19 + z * 1.15), (0.25 + l, -1.325, 0.19 + z * 1.2)], [0.022, 0.019, 0.015]), "toes", 0.01, True)
    b.add(limb([(0.06, -1.29, 0.13), (0.15, -1.3, 0.065), (0.22, -1.315, 0.05)], [0.028, 0.024, 0.018]), "foot", 0.02, True)
    # Mouth and nostrils.
    b.cut(limb([(0.36, 1.352, 0), (0.335, 1.352, 0.05), (0.28, 1.36, 0.088)], [0.007, 0.007, 0.005], 0.7), 0.012, True)
    b.cut(ellipsoid((0.381, 1.412, 0.017), (0.012, 0.009, 0.007)), 0.006, True)

    def detail(p):
        bare = bareness(p)
        q = np.stack([p[:, 0] * 24, p[:, 1] * 24, p[:, 2] * 24], 1)
        tuft = ridged(q * (1, 0.35, 1), 1.0, 2, 5) * 0.006 + fbm(p, 9, 2, 3) * 0.012
        crease = ridged(p, 34, 2, 9) * 0.0007 + fbm(p, 60, 2, 4) * 0.0009
        z = np.abs(p[:, 2])
        eye = np.linalg.norm(p * (1, 1, 0) + np.stack([0 * z, 0 * z, z], 1) - EYE, axis=1)
        return (tuft * (1 - bare) + crease * bare) * smooth(0.05, 0.08, eye)

    b.detail = detail
    return b


def face(p):
    """1 on the bare face, falling to 0 in the ring of white fur."""
    q = p - np.array((0.33, 1.435, 0), F)
    z = np.abs(p[:, 2])
    r = np.sqrt((q[:, 1] / 0.155) ** 2 + (z / 0.148) ** 2)
    r = r + 0.1 * np.exp(-((z / 0.05) ** 2)) * smooth(0.0, 0.14, q[:, 1])  # a widow's peak
    return smooth(1.05, 0.9, r + fbm(p, 22, 2, 7) * 0.05) * smooth(0.12, 0.2, p[:, 0])


def palms(p):
    z = np.abs(p[:, 2])
    hand = smooth(2.3, 2.38, z) * smooth(1.004, 0.985, p[:, 1])
    fingers = smooth(2.56, 2.62, z)
    foot = smooth(-1.2, -1.24, p[:, 1]) * smooth(-1.3, -1.325, p[:, 1])
    toes = smooth(-1.2, -1.24, p[:, 1]) * smooth(0.27, 0.31, p[:, 0])
    return np.clip(np.maximum.reduce([hand, fingers, foot, toes]), 0, 1)


def bareness(p):
    return np.maximum(face(p), palms(p))


def white(p):
    """The white parts: a ring round the face, hands, feet."""
    z = np.abs(p[:, 2])
    q = p - np.array((0.27, 1.44, 0), F)
    r = np.sqrt((q[:, 1] / 0.225) ** 2 + (z / 0.215) ** 2)
    ring = smooth(1.1, 0.92, r + fbm(p, 14, 2, 8) * 0.12) * smooth(0.1, 0.17, p[:, 0])
    hands = smooth(2.14, 2.24, z + fbm(p, 9, 2, 5) * 0.05)
    feet = smooth(-1.1, -1.19, p[:, 1] + fbm(p, 9, 2, 6) * 0.05)
    return np.clip(np.maximum.reduce([ring, hands, feet]), 0, 1)


SKIN, SKIN2 = lin("#2a211f"), lin("#4a3a36")
WHITE = lin("#f3ece0")
# The coat is stored as light grey: the game gives each of the family its colour.
COAT, COAT2 = lin("#dcd6cc"), lin("#a49c90")


def paint(p, n):
    z = np.abs(p[:, 2])
    streak = fbm(p * (30, 12, 30), 1.0, 3, 21)
    coat = mix(COAT, COAT2, np.clip(0.4 + streak * 0.5 + fbm(p, 3, 2, 4) * 0.25, 0, 1))
    w = white(p)
    rgb = mix(coat, WHITE * (0.93 + 0.1 * streak[:, None]), w)
    bare = bareness(p)
    skin = mix(SKIN, SKIN2, np.clip(0.4 + fbm(p, 18, 3, 6) * 0.6, 0, 1))
    # Muzzle and round the eyes: a little paler and warmer.
    muzzle = np.exp(-(((p[:, 1] - 1.375) / 0.05) ** 2) - (z / 0.07) ** 2) * face(p)
    skin = mix(skin, lin("#7a5a50"), muzzle * 0.5)
    rgb = mix(rgb, skin, bare)
    q = np.stack([p[:, 0], p[:, 1], z], 1) - EYE
    eye = np.linalg.norm(q, axis=1)
    look = np.sqrt(q[:, 1] ** 2 + (q[:, 2] - 0.0) ** 2)
    ball = smooth(0.056, 0.0515, eye) * smooth(0.046, 0.04, look) * smooth(0.3, 0.305, p[:, 0])
    iris = mix(lin("#472711"), lin("#1c0e07"), smooth(0.014, 0.036, look))
    iris = mix(iris, lin("#120a06"), smooth(0.036, 0.044, look))
    iris = mix(np.zeros(3) + 0.004, iris, smooth(0.021, 0.025, look))
    rgb = mix(rgb, iris, ball)
    rim = smooth(0.075, 0.056, eye) * (1 - ball) * face(p)
    rgb = mix(rgb, lin("#17110f"), rim * 0.45)
    rough = 0.95 - bare * 0.4
    rough = np.where(ball > 0.5, 0.08, rough)
    # How much of the family's colour goes here.
    return {"rgb": np.clip(rgb, 0, 1), "rough": rough, "thin": (1 - w) * (1 - bare)}


def comb(p, n):
    """Which way the fur lies."""
    z = p[:, 2]
    a = np.abs(z)
    out = np.zeros_like(p)
    out[:, 1] = -1
    out[:, 0] = -0.25
    arm = smooth(0.3, 0.55, a)
    along = np.sign(z)
    out[:, 2] = np.where(a > 1.2, -along * 0.5, along) * arm * 1.4
    out[:, 1] *= 1 - arm * 0.45
    # Away from the face all round, and back over the crown.
    h = smooth(1.2, 1.32, p[:, 1]) * smooth(0.4, 0.3, a)
    away = p - np.array((0.36, 1.43, 0), F)
    away = away / np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-6)
    out = mix(out, away * (0.9, 1.0, 1.0), h)
    return out


def length(p):
    a = np.abs(p[:, 2])
    l = np.full(len(p), 0.15, F)
    l = np.where((a > 0.35) & (a < 2.1), 0.145 - 0.03 * smooth(1.2, 2.1, a), l)
    head = smooth(1.22, 1.32, p[:, 1]) * (a < 0.4)
    l = l * (1 - head * 0.5)
    l = np.where((a > 2.1), 0.07, l)
    l = np.where(p[:, 1] < -1.0, 0.07, l)
    return l * (1 - 0.65 * face(p))


def main():
    import time

    t0 = time.time()
    say = lambda w: print(w, round(time.time() - t0), "s", flush=True)
    b = body()
    faces = 5000 if DRAFT else 8600
    v, t = mesh_field(b.field, (-0.5, -1.45, -2.98), (0.6, 1.85, 2.98), 0.022 if DRAFT else 0.016, 60000)
    say('meshed')
    # Keep more triangles in the face and hands than in what fur hides.
    import fast_simplification

    v, t = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - faces / len(t), agg=3)
    v = v.astype(F)
    for _ in range(2):
        v = v - gradient(b.field, v) * np.clip(b.field(v), -0.02, 0.02)[:, None]
    n = gradient(b.base, v)
    # The face gets most of the texture, then the hands and feet.
    w_ = v * 0.62
    head = (np.abs(v[:, 2]) < 0.42) & (v[:, 1] > 1.2)
    w_[head] = (v[head] - HEAD) * 2.1 + HEAD
    vm, idx, uv = unwrap(w_, t, SIZE)
    m = Mesh(v[vm], idx, uv, n[vm])
    m.w = b.weights(m.v, NAMES, 0.035)
    c = m.v[m.t].mean(1)
    fn = np.cross(m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]])
    if (np.einsum("ij,ij->i", fn, gradient(b.base, c)) > 0).mean() < 0.5:
        m.t = m.t[:, ::-1]
    say('unwrapped')
    look = paint
    a, s, _ = bake(m, SIZE, b.field, look, reach=0.16)
    say("baked")
    save_maps(OUT, "gibbon", a, s)

    g = Gltf()
    joints = None
    for name, count, wide in (("gibbon", 9000 if DRAFT else 26000, 0.0095), ("gibbon-far", 6000, 0.019)):
        keep = lambda q: (1 - bareness(q)) * (1 + 1.5 * smooth(1.2, 1.35, q[:, 1]) * (np.abs(q[:, 2]) < 0.4)) + 1e-6
        fur, root = hairs(m.v, m.n, m.t, m.w, count, length, wide, comb, 3, keep, lift=0.2, fine=True)
        # Fur takes its colour from the skin under it: borrow the nearest vertex's place in the texture.
        near = cKDTree(m.v).query(root)[1]
        fur.uv = m.uv[near]
        body_m = m
        gg = Gltf()
        gg.mesh(name, [(body_m, "gibbon"), (fur, "gibbon-fur")], BONES)
        gg.save(f"{OUT}/{name}.glb")
        print(name, len(body_m.t), "skin", len(fur.t), "fur triangles")


main()

"""The night shift: Mr Pell, the guard, and Dot, the cleaner. Sculpted as
fields of cloth, skin and hair over a skeleton.

  python folk.py <output folder> [draft]
"""

import sys

from kit import *

OUT = sys.argv[1]
DRAFT = len(sys.argv) > 2
SIZE = 512 if DRAFT else 1024

CORE = [("hips", None, (0, 0.95, 0)), ("spine", "hips", (0, 1.08, 0)), ("chest", "spine", (0, 1.26, 0)), ("neck", "chest", (0, 1.49, 0)), ("head", "neck", (0.015, 1.57, 0)), ("jaw", "head", (0.04, 1.6, 0))]
SIDE = [("arm", "chest", (0, 1.43, 0.185)), ("fore", "arm", (-0.01, 1.215, 0.36)), ("hand", "fore", (0.03, 1.02, 0.53)), ("fingers", "hand", (0.05, 0.965, 0.585)), ("thigh", "hips", (0, 0.92, 0.1)), ("shin", "thigh", (0.01, 0.5, 0.115)), ("foot", "shin", (-0.015, 0.1, 0.12)), ("toe", "foot", (0.12, 0.045, 0.125))]
BONES = list(CORE)
for name, parent, at in SIDE:
    for tag, s in (("r", 1), ("l", -1)):
        BONES.append((f"{name}.{tag}", f"{parent}.{tag}" if any(parent == q[0] for q in SIDE) else parent, (at[0], at[1], at[2] * s)))
NAMES = [b[0] for b in BONES]
P = {b[0]: A(*b[2]) for b in BONES}


class Person:
    """Parts keep a material each; the texture asks which one is nearest."""

    def __init__(self):
        self.body = Body(self.detail)
        self.mats = []

    def add(self, shape, bone, mat, melt=0.03, both=False):
        self.body.add(shape, bone, melt, both)
        self.mats.append(mat)
        return self

    def which(self, p):
        best = np.full(len(p), 9, F)
        who = np.zeros(len(p), np.int32)
        kinds = sorted(set(self.mats))
        for (shape, _, _, both), m in zip(self.body.parts, self.mats):
            d = self.body._two(shape, both)(p)
            near = d < best
            best = np.where(near, d, best)
            who = np.where(near, kinds.index(m), who)
        return who, kinds

    def detail(self, p):
        who, kinds = self.which(p)
        out = np.zeros(len(p), F)
        # Cloth folds gather at the elbows, knees, waist and ankles.
        bend = np.zeros(len(p), F)
        for j, r in (("fore.r", 0.13), ("shin.r", 0.16), ("hips", 0.17), ("foot.r", 0.12), ("arm.r", 0.14)):
            q = p * A(1, 1, 1)
            q = np.stack([q[:, 0], q[:, 1], np.abs(q[:, 2])], 1) - P[j]
            bend = np.maximum(bend, smooth(r, 0.0, np.linalg.norm(q, axis=1)))
        fold = ridged(p * A(1, 1.6, 1) + 0.03 * np.stack([noise(p, 9, s) for s in (1, 2, 3)], 1), 13, 2, 5)
        weave = noise(p, 260, 8)
        for k, name in enumerate(kinds):
            m = who == k
            if not m.any():
                continue
            if name in ("shirt", "trousers", "apron"):
                out[m] = (0.0018 + 0.0062 * bend[m]) * fold[m] + 0.0002 * weave[m]
            elif name == "jumper":
                a = np.arctan2(p[m][:, 2], p[m][:, 0])
                rib = np.sin(np.linalg.norm(p[m][:, [0, 2]], axis=1) * 700 + a * 60)
                out[m] = (0.002 + 0.006 * bend[m]) * fold[m] + 0.0005 * np.sin(p[m][:, 1] * 620) * (0.6 + 0.4 * rib)
            elif name == "hair":
                out[m] = 0.004 * ridged(p[m] * A(1, 0.35, 1), 60, 2, 9)
            elif name == "skin":
                out[m] = 0.0006 * noise(p[m], 140, 3) + 0.0012 * fbm(p[m], 40, 2, 4)
            elif name in ("shoe", "belt", "cap"):
                out[m] = 0.0006 * noise(p[m], 90, 6)
        return out


def frame(who, belly=0.0, narrow=1.0, bust=0.0):
    """Trunk and limbs under clothes."""
    top, legs = who.top, who.legs
    who.add(egg((-0.005, 0.95, 0), (0.125 + belly * 0.2, 0.13, 0.165 * narrow)), "hips", legs, 0.05)
    who.add(egg((0.015 + belly * 0.35, 1.1, 0), (0.125 + belly, 0.17, 0.155 + belly * 0.4)), "spine", top, 0.07)
    who.add(egg((0.0, 1.3, 0), (0.125, 0.2, 0.175 * narrow)), "chest", top, 0.08)
    if bust:
        who.add(egg((0.09, 1.29, 0.065), (0.055, 0.06, 0.06)), "chest", top, 0.06, True)
    who.add(limb([(0, 1.44, 0.06), (0, 1.435, 0.17 * narrow)], [0.068, 0.07]), "chest", top, 0.06, True)
    a, b, c = P["arm.r"] * A(1, 1, narrow), P["fore.r"], P["hand.r"]
    who.add(limb([a, b], [0.064, 0.052]), "arm", top, 0.05, True)
    who.add(limb([b, b + (c - b) * 0.9], [0.054, 0.042]), "fore", who.sleeve, 0.03, True)
    who.add(limb([b + (c - b) * 0.84, b + (c - b) * 0.93], [0.049, 0.046]), "fore", who.cuff, 0.012, True)
    t, s, f = P["thigh.r"], P["shin.r"], P["foot.r"]
    who.add(limb([t + A(0, -0.02, 0.0), t + (s - t) * 0.5, s], [0.098, 0.088, 0.066]), "thigh", legs, 0.05, True)
    who.add(limb([s, s + (f - s) * 0.4, f + A(0, 0.03, 0)], [0.068, 0.066, 0.062]), "shin", legs, 0.04, True)
    # Shoes.
    who.add(limb([f + A(-0.03, -0.035, 0), f + A(0.06, -0.045, 0.002), f + A(0.16, -0.058, 0.004)], [0.05, 0.047, 0.04], (1, 0.95, 0.95)), "foot", "shoe", 0.03, True)
    who.add(egg(f + A(0.17, -0.055, 0.004), (0.06, 0.036, 0.047)), "toe", "shoe", 0.03, True)
    who.add(block(f + A(0.07, -0.089, 0.003), (0.145, 0.011, 0.044), 0.01), "foot", "sole", 0.006, True)
    # Hands, a little curled.
    w = P["hand.r"]
    d = A(0.18, -0.62, 0.52)
    d /= np.linalg.norm(d)
    side = A(1, 0.1, -0.2)
    side = side - d * (side @ d)
    side /= np.linalg.norm(side)
    palm = np.cross(d, side)
    who.add(limb([w - d * 0.02, w + d * 0.045], [0.03, 0.036], (1, 1, 0.9)), "hand", who.glove, 0.02, True)
    for k in range(4):
        o = w + d * 0.07 + side * (0.028 - 0.018 * k)
        l = (0.036, 0.04, 0.037, 0.03)[k]
        who.add(limb([o, o + d * l + palm * -0.006, o + d * l * 1.6 + palm * -0.03], [0.0118, 0.0105, 0.009]), "fingers", who.glove, 0.008, True)
    o = w + side * 0.03 + d * 0.015
    who.add(limb([o, o + side * 0.028 + d * 0.025 - palm * 0.01, o + side * 0.03 + d * 0.055 - palm * 0.022], [0.014, 0.0125, 0.01]), "hand", who.glove, 0.012, True)


def face(who, jaw=1.0, nose=1.0, age=0.0):
    c = P["head"]
    who.add(limb([(0.0, 1.44, 0), (0.01, 1.57, 0)], [0.058 * jaw, 0.054 * jaw]), "neck", "skin", 0.03)
    who.add(egg((-0.005, 1.685, 0), (0.098, 0.105, 0.078)), "head", "skin", 0.03)
    who.add(egg((0.035, 1.615, 0), (0.066, 0.066 * jaw, 0.058 * jaw)), "head", "skin", 0.05)
    who.add(egg((0.068, 1.567, 0), (0.03, 0.022, 0.028 * jaw)), "jaw", "skin", 0.035)
    # Cheeks, brow, nose, lips, ears.
    who.add(egg((0.066, 1.63, 0.034), (0.026, 0.024, 0.024 * jaw)), "head", "skin", 0.025, True)
    who.add(limb([(0.082, 1.7, 0.012), (0.074, 1.703, 0.046)], [0.0125, 0.009]), "head", "skin", 0.016, True)
    who.add(limb([(0.087, 1.69, 0), (0.108 + 0.006 * nose, 1.648, 0)], [0.009, 0.0145 * nose]), "head", "skin", 0.014)
    who.add(egg((0.095, 1.643, 0.013 * nose), (0.012, 0.009, 0.0085 * nose)), "head", "skin", 0.01, True)
    who.add(limb([(0.0955, 1.6055, 0), (0.0925, 1.606, 0.012), (0.083, 1.603, 0.0255)], [0.0052, 0.005, 0.0022], (1, 0.8, 1)), "head", "lips", 0.004, True)
    who.add(limb([(0.0945, 1.5975, 0), (0.091, 1.5975, 0.012), (0.082, 1.6015, 0.0245)], [0.006, 0.0055, 0.0022], (1, 0.85, 1)), "jaw", "lips", 0.005, True)
    who.add(egg((-0.008, 1.665, 0.08), (0.021, 0.032, 0.009), 0.25), "head", "skin", 0.008, True)
    who.body.cut(egg((0.0, 1.667, 0.09), (0.011, 0.02, 0.006), 0.25), 0.006, True)
    who.body.cut(egg((0.089, 1.681, 0.031), (0.013, 0.0125, 0.0185)), 0.014, True)
    who.add(egg((0.07, 1.68, 0.031), (0.0155, 0.0155, 0.0155)), "head", "eye", 0.002, True)
    # Heavy lids, half way down.
    who.add(egg((0.0705, 1.6845 - 0.001 * age, 0.031), (0.0172, 0.0125, 0.0175), -0.25), "head", "skin", 0.004, True)


COLORS = dict(
    skin="#b9795a", lips="#a35a4a", eye="#bdb4a6", hair="#4a4038", shoe="#1d1a18", sole="#2e2a28", belt="#241c16", metal="#b9b3a4",
)


def painter(who, colors):
    C = {k: lin(v) for k, v in {**COLORS, **colors}.items()}

    def paint(p, n):
        idx, kinds = who.which(p)
        rgb = np.stack([C[k] for k in kinds])[idx]
        rough = np.array([dict(skin=0.5, eye=0.12, shoe=0.35, metal=0.3, cap=0.7, lips=0.4, rubber=0.4).get(k, 0.86) for k in kinds], F)[idx]
        v = fbm(p, 14, 3, 5)
        rgb = rgb * (1 + 0.16 * v)[:, None]
        is_ = lambda k: (idx == kinds.index(k)) if k in kinds else np.zeros(len(p), bool)
        sk = is_("skin")
        # Warmth in the nose, cheeks, ears and knuckles.
        q = np.stack([p[:, 0], p[:, 1], np.abs(p[:, 2])], 1)
        warm = np.maximum.reduce([smooth(0.03, 0.0, np.linalg.norm(q - A(0.108, 1.648, 0), axis=1)), 0.8 * smooth(0.034, 0.0, np.linalg.norm(q - A(0.085, 1.632, 0.038), axis=1)), 0.8 * smooth(0.04, 0.01, np.linalg.norm(q - A(-0.008, 1.665, 0.085), axis=1))])
        rgb = np.where(sk[:, None], mix(rgb, C["lips"] * 1.25, warm * 0.5), rgb)
        e = is_("eye")
        d = np.linalg.norm((q - A(0.0855, 1.679, 0.031)) * A(0.3, 1, 1), axis=1)
        eye = mix(np.broadcast_to(C["eye"], rgb.shape), lin(who.iris), smooth(0.0078, 0.0068, d))
        eye = mix(eye, lin("#0a0808"), smooth(0.0038, 0.0032, d))
        rgb = np.where(e[:, None], eye, rgb)
        if hasattr(who, "marks"):
            rgb = who.marks(p, n, rgb, is_)
        # Dirt low on the trousers and shoes.
        rgb = rgb * (1 - 0.25 * smooth(0.35, 0.02, p[:, 1]))[:, None]
        return dict(rgb=rgb, rough=rough + 0.05 * v, spare=sk.astype(F))

    return paint


def make(who, name, colors, tris):
    v, t = polygonise(who.body.field, (-0.36, -0.02, -0.72), (0.36, 1.92, 0.72), 0.011 if DRAFT else 0.0065, tris)
    n = gradient(who.body.field, v, 0.004)
    w = who.body.weights(v, NAMES, 0.035)
    at = Atlas(SIZE)
    how = dict(field=who.body.field, paint=painter(who, colors), reach=0.09, slide=0.02)
    # The face gets a quarter of the texture to itself.
    up = v[t][:, :, 1].min(1) > 1.5
    ms = []
    for pick, rect in ((up, (0, 0, 0.5, 0.5)), (~up, (0, 0.5, 1, 1))):
        q = t[pick]
        ids = np.unique(q)
        src, t2, uv = unwrap(v[ids], np.searchsorted(ids, q), SIZE // 2, 3)
        m = Mesh(v[ids][src], t2, uv, n[ids][src], w[ids][src])
        ms.append(at.add(m, rect, **how))
    at.save(OUT, name)
    g = Glb()
    g.mesh(name, [(join(*ms), name)], BONES)
    g.save(f"{OUT}/{name}.glb")


# --- Mr Pell ---------------------------------------------------------------------

pell = Person()
pell.top, pell.legs, pell.sleeve, pell.cuff, pell.glove, pell.iris = "jumper", "trousers", "jumper", "ribbing", "skin", "#5a6a6c"
frame(pell, belly=0.075)
face(pell, jaw=1.14, nose=1.35, age=1)
pell.add(limb([(0.0, 1.475, 0.0), (0.02, 1.5, 0.0)], [0.078, 0.07]), "neck", "shirt", 0.02)
pell.add(limb([(0.064, 1.492, 0.0), (0.079, 1.46, 0.0), (0.13, 1.36, 0.0)], [0.014, 0.018, 0.026], (0.6, 1, 1)), "chest", "tie", 0.008)
# Moustache, eyebrows, hair at the sides.
pell.add(limb([(0.108, 1.622, 0.004), (0.098, 1.613, 0.026), (0.08, 1.597, 0.043)], [0.0115, 0.011, 0.005]), "head", "hair", 0.006, True)
pell.add(limb([(0.094, 1.708, 0.012), (0.087, 1.713, 0.032), (0.07, 1.704, 0.051)], [0.006, 0.0075, 0.004]), "head", "hair", 0.005, True)
pell.add(egg((-0.05, 1.675, 0), (0.066, 0.062, 0.083)), "head", "hair", 0.01)
# Cap: a crown, a band and a shiny peak.
pell.add(egg((-0.006, 1.762, 0), (0.118, 0.042, 0.104), 0.1), "head", "cap", 0.012)
pell.add(egg((-0.004, 1.79, 0), (0.125, 0.026, 0.112), 0.12), "head", "cap", 0.02)
pell.add(limb([(-0.095, 1.735, 0.0), (-0.07, 1.735, 0.066), (0.0, 1.735, 0.088), (0.07, 1.737, 0.062), (0.095, 1.738, 0)], 0.0125, (1, 1.5, 1)), "head", "band", 0.006, True)
pell.add(egg((0.115, 1.728, 0), (0.06, 0.0085, 0.066), -0.35), "head", "peak", 0.008)
pell.add(egg((0.107, 1.765, 0), (0.008, 0.015, 0.012)), "head", "metal", 0.003)
# Belt, buckle, epaulettes, name badge, radio.
ring = [(np.cos(a) * 0.165 + 0.022, 1.0 - 0.02 * np.cos(a), np.sin(a) * 0.187) for a in np.linspace(0, np.pi, 9)]
pell.add(limb(ring, 0.016, (1, 1.3, 1)), "hips", "belt", 0.006, True)
pell.add(block((0.193, 0.982, 0), (0.008, 0.02, 0.024), 0.005), "hips", "metal", 0.003)
pell.add(block((0.0, 1.505, 0.135), (0.032, 0.008, 0.045), 0.006), "chest", "cap", 0.006, True)
pell.add(block((0.137, 1.37, 0.08), (0.008, 0.013, 0.028), 0.003, 0.35), "chest", "metal", 0.003)
pell.add(block((0.03, 0.98, 0.21), (0.026, 0.06, 0.02), 0.008), "hips", "belt", 0.004)
pell.body.cut(limb([(0.13, 1.602, 0), (0.09, 1.6015, 0.022)], 0.0022), 0.003, True)


def pell_marks(p, n, rgb, is_):
    # Leather patches on shoulders and elbows, and stubble.
    q = np.stack([p[:, 0], p[:, 1], np.abs(p[:, 2])], 1)
    patch = np.maximum(smooth(0.075, 0.068, np.linalg.norm(q - A(-0.045, 1.21, 0.365), axis=1)), smooth(0.1, 0.09, np.linalg.norm((q - A(0.0, 1.49, 0.14)) * A(1, 1, 1.1), axis=1)))
    rgb = np.where(is_("jumper")[:, None], mix(rgb, lin("#5b4a36"), patch), rgb)
    chin = smooth(1.625, 1.6, p[:, 1]) * smooth(0.0, 0.04, p[:, 0]) * (0.5 + 0.5 * noise(p, 400, 2))
    return np.where(is_("skin")[:, None], mix(rgb, lin("#6f5a50"), 0.45 * chin), rgb)


pell.marks = pell_marks
make(pell, "guard", dict(jumper="#24384a", ribbing="#1c2c3c", trousers="#23262b", shirt="#b9c2c6", tie="#2a1f2c", hair="#a49c92", cap="#1b2733", band="#0e1319", peak="#0c0d10", skin="#c08a6c", lips="#a86c56"), 9000)

# --- Dot -------------------------------------------------------------------------

dot_ = Person()
dot_.top, dot_.legs, dot_.sleeve, dot_.cuff, dot_.glove, dot_.iris = "shirt", "trousers", "shirt", "rubber", "rubber", "#3a2a1c"
frame(dot_, belly=0.015, narrow=0.92, bust=1)
face(dot_, jaw=0.94, nose=0.95)
# Tabard with a pocket.
trunk = Body()
for shape, bone, melt, both in dot_.body.parts[:5]:
    trunk.add(shape, bone, melt, both)
# It lies over whatever is underneath, front and back, open at the sides.
tabard = lambda p: np.maximum(trunk.base(p) - 0.013 - 0.02 * smooth(1.0, 0.8, p[:, 1]), np.maximum(np.maximum(0.8 - p[:, 1], p[:, 1] - 1.41 - 0.06 * smooth(0.05, 0.1, np.abs(p[:, 2]))), np.abs(p[:, 2]) - 0.135) * 0.9)
dot_.add(tabard, "spine", "apron", 0.006)
dot_.add(block((0.15, 1.02, 0), (0.014, 0.06, 0.09), 0.012), "spine", "apron", 0.01)
# Hair in a bun, fringe, and big headphones.
dot_.add(egg((-0.03, 1.715, 0), (0.098, 0.097, 0.09)), "head", "hair", 0.012)
dot_.add(egg((0.05, 1.752, 0.02), (0.05, 0.026, 0.05), -0.5), "head", "hair", 0.02, True)
dot_.add(egg((-0.095, 1.79, 0), (0.05, 0.047, 0.05)), "head", "hair", 0.012)
band_ = [(-0.012, 1.69 + 0.135 * np.sin(a), 0.108 * np.cos(a)) for a in np.linspace(0, np.pi / 2, 7)]
dot_.add(limb(band_, 0.0085, (2, 1, 1)), "head", "cans", 0.003, True)
dot_.add(egg((-0.008, 1.668, 0.099), (0.04, 0.044, 0.019)), "head", "cans", 0.004, True)
dot_.add(egg((-0.008, 1.668, 0.116), (0.026, 0.029, 0.007)), "head", "canlight", 0.003, True)
dot_.add(limb([(0.09, 1.706, 0.012), (0.085, 1.712, 0.032), (0.07, 1.703, 0.048)], [0.003, 0.0042, 0.0022]), "head", "hair", 0.003, True)
dot_.body.cut(limb([(0.13, 1.602, 0), (0.09, 1.603, 0.022)], 0.002), 0.003, True)


def dot_marks(p, n, rgb, is_):
    logo = smooth(0.034, 0.03, np.hypot(p[:, 1] - 1.3, p[:, 2] - 0.07)) * smooth(0.1, 0.12, p[:, 0])
    trim = smooth(0.008, 0.004, np.abs(p[:, 1] - 1.095)) * smooth(0.11, 0.095, np.abs(p[:, 2])) * smooth(0.12, 0.14, p[:, 0])
    rgb = np.where(is_("apron")[:, None], mix(mix(rgb, lin("#e8e2d0"), logo), lin("#e8e2d0"), trim), rgb)
    stripes = smooth(-0.1, 0.1, np.sin(p[:, 1] * 180))
    return np.where(is_("shirt")[:, None], mix(rgb, lin("#e4ded2"), stripes * 0.7), rgb)


dot_.marks = dot_marks
make(dot_, "cleaner", dict(shirt="#8a3f4a", apron="#1f6a6e", trousers="#33383f", rubber="#e0b32a", hair="#1c1412", cans="#d8d4cc", canlight="#d0532c", shoe="#c9c4ba", sole="#efeae0", skin="#8a5236", lips="#6e302c"), 8500)

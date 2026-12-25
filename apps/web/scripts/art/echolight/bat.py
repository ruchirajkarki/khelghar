"""The bat you fly, and the pups: a big-eared bat (after Corynorhinus and
Myotis), with fur, ribbed ears, and wing skin thin enough for light to show
its veins.

  python bat.py <output folder> [draft]
"""

import sys

import numpy as np
from matplotlib.path import Path as Poly
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import Delaunay
from sculpt import *

OUT = sys.argv[1]
DRAFT = len(sys.argv) > 2
SIZE = 512 if DRAFT else 1024
A = lambda *v: np.array(v, F)

# --- Skeleton: name, parent, where it starts. Mirrored parts end in .r and .l.

CORE = [
    ("chest", None, (0.02, 0.0, 0)),
    ("pelvis", "chest", (-0.16, -0.01, 0)),
    ("neck", "chest", (0.2, 0.04, 0)),
    ("head", "neck", (0.33, 0.1, 0)),
    ("jaw", "head", (0.4, 0.075, 0)),
    ("tail1", "pelvis", (-0.34, -0.03, 0)),
    ("tail2", "tail1", (-0.62, -0.04, 0)),
]
SIDE = [
    ("ear1", "head", (0.37, 0.22, 0.075)),
    ("ear2", "ear1", (0.33, 0.44, 0.17)),
    ("arm", "chest", (0.1, 0.03, 0.16)),
    ("fore", "arm", (-0.1, 0.02, 0.44)),
    ("d3a", "fore", (0.3, 0.03, 0.8)),
    ("d3b", "d3a", (0.4, 0.02, 1.22)),
    ("d3c", "d3b", (0.36, 0.01, 1.52)),
    ("d4a", "fore", (0.29, 0.03, 0.8)),
    ("d4b", "d4a", (0.1, 0.02, 1.24)),
    ("d5a", "fore", (0.28, 0.03, 0.79)),
    ("d5b", "d5a", (-0.14, 0.02, 1.02)),
    ("thigh", "pelvis", (-0.3, -0.04, 0.08)),
    ("shin", "thigh", (-0.42, -0.06, 0.2)),
    ("foot", "shin", (-0.62, -0.06, 0.2)),
]
BONES = list(CORE)
for name, parent, at in SIDE:
    for tag, s in (("r", 1), ("l", -1)):
        paired = any(parent == b[0] for b in SIDE)
        BONES.append((f"{name}.{tag}", f"{parent}.{tag}" if paired else parent, (at[0], at[1], at[2] * s)))
NAMES = [b[0] for b in BONES]
HEAD = {b[0]: A(*b[2]) for b in BONES}
TIPS = {"d3c": (0.27, 0.0, 1.78), "d4b2": (-0.12, 0.0, 1.5), "d5b2": (-0.46, 0.0, 1.1)}

# Where each part lives in the texture, as x0, y0, x1, y1 with y down.
R_BODY = (0.0, 0.5, 0.56, 1.0)
R_EAR = (0.57, 0.505, 0.82, 0.995)
R_TUBE = (0.83, 0.505, 0.995, 0.86)
R_TOOTH = (0.84, 0.88, 0.9, 0.98)
R_CLAW = (0.93, 0.88, 0.99, 0.98)


def region(uv, r):
    return np.stack([r[0] + uv[:, 0] * (r[2] - r[0]), 1 - r[3] + uv[:, 1] * (r[3] - r[1])], 1)


def wing_uv(x, z):
    return np.stack([z / 1.84 * 0.99 + 0.005, 1 - (0.5 - (x + 0.96) / 1.44 * 0.49 + -0.005)], 1)


# --- Body ---------------------------------------------------------------------


def body(pup):
    k = 1.0
    b = Body()
    cheek = 0.02 if pup else 0.0
    b.add(ellipsoid((0.04, 0.0, 0), (0.27, 0.185, 0.185), 0.05), "chest")
    b.add(ellipsoid((0.06, 0.06, 0), (0.2, 0.15, 0.15), -0.1), "chest", 0.08)
    b.add(ellipsoid((-0.12, -0.02, 0), (0.24, 0.165, 0.165)), "pelvis", 0.1)
    b.add(ellipsoid((-0.28, -0.03, 0), (0.12, 0.105, 0.11)), "pelvis", 0.08)
    b.add(limb([(0.06, 0.02, 0.1), (0.1, 0.03, 0.2)], [0.12, 0.075]), "chest", 0.08, True)
    b.add(limb([(0.12, 0.04, 0), (0.33, 0.1, 0)], [0.15, 0.125]), "neck", 0.09)
    # Skull, cheeks, brow, and the swollen glands either side of the nose.
    b.add(ellipsoid((0.375, 0.135, 0), (0.125, 0.115, 0.115 + cheek), 0.1), "head", 0.07)
    b.add(ellipsoid((0.415, 0.09, 0.055), (0.075, 0.055, 0.05 + cheek)), "head", 0.05, True)
    s = 0.74 if pup else 1.0
    nose = 0.4 + 0.185 * s
    b.add(limb([(0.42, 0.12, 0), (nose - 0.03, 0.102, 0)], [0.075, 0.041]), "head", 0.06)
    b.add(ellipsoid((nose - 0.075, 0.137, 0.036), (0.045, 0.026, 0.024), -0.3), "head", 0.025, True)
    b.add(ellipsoid((nose - 0.012, 0.108, 0), (0.026, 0.026, 0.034)), "head", 0.02)
    b.add(ellipsoid((nose - 0.002, 0.106, 0.018), (0.015, 0.017, 0.014)), "head", 0.012, True)
    # Upper lips hang a little over the jaw.
    b.add(limb([(0.43, 0.076, 0.052), (nose - 0.06, 0.082, 0.034), (nose - 0.018, 0.088, 0.012)], [0.02, 0.019, 0.016]), "head", 0.022, True)
    b.add(limb([(0.39, 0.03, 0.045), (0.46, 0.022, 0.034), (nose - 0.035, 0.03, 0.0)], [0.026, 0.021, 0.02]), "jaw", 0.03, True)
    b.add(ellipsoid((0.455, 0.024, 0), (0.06, 0.018, 0.032)), "jaw", 0.03)
    # Eyes: small, dull and unused.
    e = 0.026 if pup else 0.018
    b.add(ellipsoid((0.468, 0.15, 0.07), (0.028, 0.022, 0.014)), "head", 0.02, True)
    b.add(ellipsoid((0.474, 0.149, 0.079), (e, e, e * 0.75)), "head", 0.004, True)
    # Ear roots, hips, feet.
    b.add(limb([(0.36, 0.2, 0.06), (0.35, 0.26, 0.09)], [0.05, 0.03]), "ear1", 0.05, True)
    b.add(limb([(-0.27, -0.04, 0.05), (-0.42, -0.06, 0.2)], [0.062, 0.028]), "thigh", 0.06, True)
    b.add(limb([(-0.42, -0.06, 0.2), (-0.62, -0.06, 0.2)], [0.027, 0.018]), "shin", 0.02, True)
    b.add(ellipsoid((-0.655, -0.064, 0.2), (0.04, 0.017, 0.026)), "foot", 0.02, True)
    # The mouth, open a crack, and nostrils.
    if not pup:
        b.cut(limb([(0.4, 0.052, 0), (nose + 0.02, 0.063, 0)], [0.03, 0.024], 0.75), 0.012)
    b.cut(limb([(0.43, 0.056, 0.028), (nose - 0.02, 0.062, 0.02)], [0.013, 0.012] if not pup else [0.005, 0.004], 0.8), 0.01, True)
    b.cut(ellipsoid((nose + 0.012, 0.112, 0.017), (0.014, 0.008, 0.006), 0.5), 0.004, True)

    def detail(p):
        x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
        face = smooth(0.42, 0.5, x) * smooth(-0.02, 0.02, y)
        limbs = smooth(-0.36, -0.42, x) * smooth(0.1, 0.16, z)
        fur = (1 - face) * (1 - limbs)
        # Tufts of fur, combed back; bare skin is creased across instead.
        q = np.stack([x * 9 + y * 2, y * 34, z * 34], 1)
        tuft = ridged(q, 1.0, 3, 5) * 0.006 + fbm(p, 14, 2, 3) * 0.006
        crease = ridged(np.stack([x * 60, y * 14, z * 14], 1), 1.0, 2, 9) * 0.0016 + fbm(p, 90, 2, 4) * 0.0008
        eye = np.linalg.norm(np.stack([x - 0.474, y - 0.149, z - 0.079], 1), axis=1)
        return (tuft * fur + crease * (1 - fur)) * smooth(0.018, 0.034, eye)

    b.detail = detail
    b.nose = nose
    return b


C = {k: lin(v) for k, v in {
    "back": "#8b6b4c", "back2": "#5c432f", "belly": "#c4ab86", "skin": "#8a5c4b", "skin2": "#5c3a30",
    "lip": "#a86a5c", "gum": "#a5484a", "eye": "#0c0807", "wing": "#4a3a31", "wing2": "#2b221e",
    "vein": "#5e2720", "bone": "#7a5a4a", "ear": "#8a6e5e", "ear2": "#64493d",
}.items()}


def paint_body(b, pup):
    def paint(p, n):
        x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
        under = smooth(0.02, -0.12, y + fbm(p, 9, 2, 8) * 0.03)
        streak = fbm(np.stack([x * 12, y * 70, z * 70], 1), 1.0, 3, 21)
        fur = mix(C["back"], C["back2"], np.clip(0.45 + streak * 0.55, 0, 1))
        fur = mix(fur, C["belly"], under * 0.85)
        fur = fur * (0.86 + 0.24 * fbm(p, 6, 2, 2)[:, None] + 0.14 * streak[:, None])
        if pup:
            g = fur.mean(1, keepdims=True)
            fur = fur * 0.55 + g * np.array([1.02, 0.98, 0.95]) * 0.62
        face = smooth(0.435, 0.5, x + fbm(p, 24, 2, 4) * 0.02)
        limbs = smooth(-0.36, -0.44, x) * smooth(0.09, 0.15, z)
        bare = np.maximum(face, limbs)
        skin = mix(C["skin"], C["skin2"], np.clip(0.5 + fbm(p, 30, 3, 6) * 0.6, 0, 1))
        skin = mix(skin, C["lip"], smooth(0.02, 0.0, np.abs(y - 0.075)) * face * 0.7)
        rgb = mix(fur, skin, bare)
        eye = np.linalg.norm(np.stack([x - 0.474, y - 0.149, z - 0.079], 1), axis=1)
        iseye = smooth(0.029 if pup else 0.0205, 0.022 if pup else 0.0155, eye)
        rgb = mix(rgb, C["eye"], np.maximum(iseye, smooth(0.034, 0.022, eye) * 0.5))
        inside = smooth(0.004, 0.012, -b_base_uncut(b, p))
        rgb = mix(rgb, C["gum"], inside)
        rough = 0.92 - bare * 0.36
        rough = np.where(iseye > 0.5, 0.06, rough)
        rough = np.where(inside > 0.4, 0.16, rough)
        nosewet = smooth(b.nose - 0.03, b.nose, x)
        rough = rough - nosewet * 0.25 * bare
        return {"rgb": np.clip(rgb, 0, 1), "rough": rough, "thin": bare * 0.12}

    return paint


def b_base_uncut(b, p):
    cuts, b.cuts = b.cuts, []
    d = b.base(p)
    b.cuts = cuts
    return d


# --- Wings --------------------------------------------------------------------

S, E, W = (0.12, 0.165), (-0.1, 0.44), (0.3, 0.8)
FINGERS = {
    "d2": [W, (0.43, 1.2)],
    "d3": [W, (0.4, 1.22), (0.36, 1.52), (0.27, 1.78)],
    "d4": [W, (0.1, 1.24), (-0.02, 1.42), (-0.12, 1.5)],
    "d5": [W, (-0.14, 1.02), (-0.32, 1.09), (-0.46, 1.1)],
}


def scallop(a, b, depth, n=9, to=(-0.1, 0.7)):
    a, b = np.array(a), np.array(b)
    t = np.linspace(0, 1, n)[1:-1, None]
    c = np.array(to) - (a + b) / 2
    c /= np.linalg.norm(c)
    return (a + (b - a) * t + c * depth * np.sin(np.pi * t)).tolist()


def wing_outline():
    o = [(0.12, 0.13), (0.2, 0.3), (0.29, 0.55), (0.345, 0.79), (0.415, 1.0), (0.445, 1.2), (0.42, 1.4), (0.375, 1.55), FINGERS["d3"][-1]]
    o += scallop(o[-1], FINGERS["d4"][-1], 0.075)
    o += [FINGERS["d4"][-1]] + scallop(FINGERS["d4"][-1], FINGERS["d5"][-1], 0.085)
    o += [FINGERS["d5"][-1]] + scallop(FINGERS["d5"][-1], (-0.63, 0.205), 0.12, 12)
    o += [(-0.63, 0.205)] + scallop((-0.63, 0.205), (-0.92, 0.0), 0.04, 5, (-0.4, 0.05))
    o += [(-0.92, 0.0), (-0.32, 0.0), (-0.28, 0.07), (0.0, 0.12)]
    return np.array(o)


def seg_dist(p, a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ab = b - a
    t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1), t


SEGS = [
    ("arm", S, E), ("fore", E, W),
    ("d3a", W, FINGERS["d3"][1]), ("d3b", *FINGERS["d3"][1:3]), ("d3c", *FINGERS["d3"][2:4]), ("d3a", *FINGERS["d2"]),
    ("d4a", W, FINGERS["d4"][1]), ("d4b", *FINGERS["d4"][1:3]), ("d4b", *FINGERS["d4"][2:4]),
    ("d5a", W, FINGERS["d5"][1]), ("d5b", *FINGERS["d5"][1:3]), ("d5b", *FINGERS["d5"][2:4]),
    ("chest", (0.14, 0.08), (-0.05, 0.1)), ("pelvis", (-0.05, 0.1), (-0.32, 0.04)),
    ("thigh", (-0.3, 0.08), (-0.42, 0.2)), ("shin", (-0.42, 0.2), (-0.63, 0.2)),
    ("tail1", (-0.34, 0), (-0.62, 0)), ("tail2", (-0.62, 0), (-0.92, 0)),
]


def wing_weights(q, tag, power=3.4):
    W_ = np.zeros((len(q), len(NAMES)), F)
    for bone, a, b in SEGS:
        d, _ = seg_dist(q, a, b)
        key = bone if bone in NAMES else f"{bone}.{tag}"
        w = 1 / (d + 0.025) ** power
        W_[:, NAMES.index(key)] = np.maximum(W_[:, NAMES.index(key)], w)
    return W_ / W_.sum(1, keepdims=True)


def bone_gap(q):
    return np.min([seg_dist(q, a, b)[0] for bone, a, b in SEGS if bone not in ("chest", "pelvis")], 0)


def wing(tag):
    o = wing_outline()
    rng = np.random.default_rng(4)
    edge = []
    for a, b in zip(o, np.roll(o, -1, 0)):
        n = max(1, round(np.linalg.norm(b - a) / 0.04))
        edge += [a + (b - a) * t for t in np.arange(n) / n]
    bones = []
    for _, a, b in SEGS:
        n = max(2, int(np.linalg.norm(np.subtract(b, a)) / 0.06))
        bones += [np.array(a) + np.subtract(b, a) * t for t in np.linspace(0, 1, n)]
    g = np.stack(np.meshgrid(np.arange(-0.95, 0.5, 0.062), np.arange(0, 1.8, 0.062), indexing="ij"), -1).reshape(-1, 2)
    g = g + rng.uniform(-0.016, 0.016, g.shape)
    poly = Poly(o)
    inner = np.array([p for p in np.concatenate([np.array(bones), g]) if poly.contains_point(p, radius=-0.015) or poly.contains_point(p, radius=0.015)])
    pts = [*edge]
    for p in inner:
        if min((np.linalg.norm(p - q) for q in pts), default=1) > 0.036:
            pts.append(p)
    pts = np.array(pts)
    t = Delaunay(pts).simplices
    t = t[poly.contains_points(pts[t].mean(1), radius=0.004)]
    gap = bone_gap(pts)
    y = -0.055 * smooth(0, 0.16, gap) * smooth(0.02, 0.2, pts[:, 1]) + 0.02
    y = y - 0.05 * smooth(-0.3, -0.7, pts[:, 0])
    s = 1 if tag == "r" else -1
    v = np.stack([pts[:, 0], y, pts[:, 1] * s], 1)
    m = Mesh(v, t, wing_uv(pts[:, 0], pts[:, 1]), None, wing_weights(pts, tag))
    if m.n[:, 1].mean() < 0:
        m.t = m.t[:, ::-1]
        m.n = -m.n
    parts = [m]
    # The bones stand proud of the skin, with knuckles at the joints.
    def strut(bone_pts, radii, names):
        P = np.array([(x, 0.02 + h, z * s) for x, z, h in bone_pts], F)
        fine, R, own = [], [], []
        for i in range(len(P) - 1):
            n = 4
            for u in np.linspace(0, 1, n, endpoint=False):
                fine.append(P[i] + (P[i + 1] - P[i]) * u)
                knuckle = 1 + 0.45 * np.exp(-((u * 7) ** 2)) + 0.35 * np.exp(-(((1 - u) * 7) ** 2)) * (i < len(P) - 2)
                R.append((radii[i] + (radii[i + 1] - radii[i]) * u) * knuckle)
                own.append((names[i], names[max(0, i - 1)], u))
        fine.append(P[-1]); R.append(radii[-1]); own.append((names[-1], names[-1], 1))
        tb = tube(fine, R, 6, uv=(0.0, 0.0, 1.0, 1.0))
        tb.uv = region(tb.uv, R_TUBE)
        w = np.zeros((len(tb.v), len(NAMES)), F)
        for r_, (now, before, u) in enumerate(own):
            blend = 0.5 * np.exp(-u * 5)
            sl = slice(r_ * 7, r_ * 7 + 7)
            for nm, ww in ((now, 1 - blend), (before, blend)):
                key = nm if nm in NAMES else f"{nm}.{tag}"
                w[sl, NAMES.index(key)] += ww
        tb.w = w
        parts.append(tb)
    h = 0.006
    strut([(0.1, 0.17, 0), (0.0, 0.31, h), (*E, h)], [0.042, 0.03, 0.026], ["arm", "arm"])
    strut([(*E, h), (0.1, 0.62, h), (*W, h)], [0.028, 0.021, 0.02], ["fore", "fore"])
    f = FINGERS
    strut([(*W, h), (*f["d2"][1], 0)], [0.013, 0.005], ["d3a"])
    strut([(*q, h) for q in f["d3"]], [0.015, 0.011, 0.008, 0.003], ["d3a", "d3b", "d3c"])
    strut([(*q, h) for q in f["d4"]], [0.014, 0.01, 0.006, 0.003], ["d4a", "d4b", "d4b"])
    strut([(*q, h) for q in f["d5"]], [0.014, 0.01, 0.006, 0.003], ["d5a", "d5b", "d5b"])
    strut([(*W, h), (0.36, 0.79, 0.03), (0.41, 0.8, 0.035)], [0.014, 0.011, 0.009], ["fore", "fore"])
    one = lambda mm, bone: setattr(mm, "w", np.eye(len(NAMES), dtype=F)[[NAMES.index(f"{bone}.{tag}")]].repeat(len(mm.v), 0)) or mm
    claw = lambda pts, r, bone: parts.append(one(_claw([(x, y, z * s) for x, y, z in pts], r), bone))
    claw([(0.405, 0.055, 0.8), (0.445, 0.055, 0.803), (0.465, 0.03, 0.805)], [0.01, 0.007, 0.001], "fore")
    for i in range(5):
        z = 0.176 + i * 0.012
        parts.append(one(_toe([(-0.67, -0.062, z * s), (-0.715, -0.066, (0.2 + (z - 0.2) * 1.7) * s), (-0.75, -0.075, (0.2 + (z - 0.2) * 2) * s)]), "foot"))
        zz = 0.2 + (z - 0.2) * 2
        claw([(-0.748, -0.074, zz), (-0.775, -0.085, zz), (-0.783, -0.108, zz)], [0.0065, 0.005, 0.0008], "foot")
    return parts


def _claw(pts, r):
    m = tube(pts, r, 5)
    m.uv = region(m.uv, R_CLAW)
    return m


def _toe(pts):
    m = tube(pts, [0.009, 0.0075, 0.007], 5)
    m.uv = region(m.uv, R_TUBE)
    return m


def wing_maps(size):
    """Skin, elastic bands, veins and creases, painted flat at the wing's own scale."""
    w, h = size * 2, size  # Worked at twice the size of the half-atlas it fills.
    X, Y = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    z = (X - 0.005) / 0.99 * 1.84
    x = ((1 - Y) * 0.5 - 0.005) / 0.49 * 1.44 - 0.96
    # Match wing_uv: v = 1 - (0.5 - (x+.96)/1.44*.49 - .005) -> image y = 0.495 - ...
    x = (0.495 - Y * 0.5) / 0.49 * 1.44 - 0.96
    px = lambda q: ((q[1] / 1.84 * 0.99 + 0.005) * w, (0.495 - (q[0] + 0.96) / 1.44 * 0.49) * 2 * h)
    rng = np.random.default_rng(11)
    img = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(img)

    def vein(at, ang, r, left):
        at = np.array(at, float)
        while left > 0 and r > 0.0007:
            to = at + np.array([np.cos(ang), np.sin(ang)]) * 0.018
            d.line([px(at), px(to)], fill=int(90 + 165 * min(1, r / 0.006)), width=max(1, int(r / 1.84 * w * 1.6)))
            at = to
            ang += rng.normal(0, 0.16)
            left -= 0.018
            r *= 0.985
            if rng.random() < 0.13:
                s_ = rng.choice([-1, 1])
                vein(at, ang + s_ * rng.uniform(0.5, 1.0), r * 0.68, left * 0.7)
                ang -= s_ * 0.12

    for at, a, r, l in [((0.0, 0.16), 2.0, 0.006, 0.9), ((-0.12, 0.42), 2.5, 0.005, 0.8), ((-0.05, 0.5), 2.0, 0.005, 0.8), ((0.1, 0.6), 1.9, 0.005, 0.8), ((0.24, 0.78), 1.7, 0.0045, 0.8), ((0.27, 0.8), 1.45, 0.0045, 0.8), ((-0.25, 0.12), 2.4, 0.005, 0.7), ((0.27, 0.8), 1.98, 0.004, 0.7), ((-0.4, 0.05), 2.7, 0.004, 0.4), ((0.14, 0.3), 1.0, 0.003, 0.4)]:
        vein(at, a, r, l)
    veins = np.asarray(img.filter(ImageFilter.GaussianBlur(w / 1400)), F) / 255
    q = np.stack([x.ravel(), z.ravel(), np.zeros(w * h)], 1).astype(F)
    gap = np.min([seg_dist(q[:, :2], a, b)[0] for bone, a, b in SEGS if bone not in ("chest", "pelvis")], 0).reshape(h, w)
    # Elastic bands run out from the wrist, creases gather against the bones.
    dx, dz = q[:, 0] - W[0], q[:, 1] - W[1]
    ang, rad = np.arctan2(dx, dz), np.hypot(dx, dz)
    polar = np.stack([ang * 3.0, rad * 26, np.zeros_like(rad)], 1)
    chord = np.stack([q[:, 0] * 5, q[:, 1] * 40, np.zeros_like(rad)], 1)
    outer = smooth(0.7, 0.95, q[:, 1])
    bands = (ridged(polar, 1.0, 3, 3) * outer + ridged(chord, 1.0, 3, 7) * (1 - outer)).reshape(h, w)
    crepe = cells(q * 70, 1.0, 5)
    crepe = (crepe[1] - crepe[0]).reshape(h, w)
    pores = fbm(q, 60, 3, 2).reshape(h, w)
    height = bands * 0.0028 + crepe * 0.0011 + veins * 0.0045 + pores * 0.0006
    near = np.exp(-((gap / 0.018) ** 2))
    height = height * (1 - near * 0.6) + near * 0.004
    step = 1.84 / 0.99 / w
    gy, gx = np.gradient(gaussian_filter(height, 0.8), step)
    nx, ny = -gx, gy
    l_ = np.sqrt(nx**2 + ny**2 + 1)
    blot = fbm(q, 4, 3, 13).reshape(h, w)
    rgb = mix(np.broadcast_to(C["wing"], (h, w, 3)), C["wing2"], np.clip(0.4 + blot * 0.5 + bands * 0.12, 0, 1))
    rgb = mix(rgb, C["bone"], near * 0.5)
    rgb = mix(rgb, C["vein"], veins * 0.75)
    rgb = rgb * (0.85 + 0.25 * crepe[..., None])
    thin = np.clip(0.92 - bands * 0.12 - veins * 0.62 - near * 0.8 + blot * 0.1, 0.05, 1)
    rough = np.clip(0.62 + pores * 0.1 - bands * 0.05, 0.42, 0.85)
    a = np.concatenate([rgb, thin[..., None]], -1)
    b = np.stack([nx / l_ * 0.5 + 0.5, ny / l_ * 0.5 + 0.5, rough, np.clip(0.75 + bands * 0.12 + 0.15 * smooth(0, 0.03, gap), 0, 1)], -1)
    half = lambda m: m.reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3))
    return half(a), half(b)


# --- Ears ---------------------------------------------------------------------


def leaf(tag, length, width, root, lean, cup, n=16, m=10, tragus=False):
    s_ = np.linspace(0, 1, n)
    u_ = np.linspace(-1, 1, m)
    V, U, w = [], [], []
    root = A(*root)
    up, out, back = lean
    for s in s_:
        wd = width * np.sin(np.pi * (0.16 + 0.84 * s) ** 0.78) ** 0.72 if s < 1 else 0.0
        mid = root + A(-back * np.sin(s * 1.5) + 0.05 * s**3, up * length * s, out * length * s)
        for u in u_:
            fold = cup * wd * (1 - u * u) * (1 - 0.35 * s)
            # The inner edge rolls forward, the outer one flares.
            p = mid + A(-fold + 0.25 * wd * u * u, 0, u * wd * 0.9) + A(0, 0, 0.1 * wd * (1 - u * u))
            V.append(p)
            U.append((u * 0.5 + 0.5, s))
            w.append(s)
    k = m
    T = []
    for i in range(n - 1):
        for j in range(m - 1):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            T += [(a, c, b), (a, d, c)]
    V = np.array(V, F)
    side = 1 if tag == "r" else -1
    V[:, 2] *= side
    T = np.array(T)
    me = Mesh(V, T if side > 0 else T[:, ::-1])
    if me.n[:, 0].mean() < 0:
        me.t, me.n = me.t[:, ::-1], -me.n
    uv = np.array(U, F)
    if tragus:
        uv = uv * (0.36, 0.3) + (0.32, 0.02)
    me.uv = region(uv, R_EAR)
    W_ = np.zeros((len(V), len(NAMES)), F)
    w = np.array(w)
    b2 = smooth(0.25, 0.75, w) * (0 if tragus else 1)
    hd = smooth(0.12, 0.0, w)
    W_[:, NAMES.index(f"ear2.{tag}")] = b2 * (1 - hd)
    W_[:, NAMES.index(f"ear1.{tag}")] = (1 - b2) * (1 - hd)
    W_[:, NAMES.index("head")] = hd
    me.w = W_
    return me


def ear_maps(w, h):
    X, Y = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    s, u = 1 - Y, X * 2 - 1
    q = np.stack([X.ravel(), s.ravel() * 2, np.zeros(w * h)], 1).astype(F)
    # Cross-ribs, strongest towards the outer edge, as in the living ear.
    bow = s - 0.1 * u * u
    ribs = 0.5 + 0.5 * np.cos(bow * 2 * np.pi * 15 + fbm(q, 5, 2, 3).reshape(h, w) * 0.8)
    ribs = ribs**2 * smooth(-0.5, 0.45, u) * smooth(0.12, 0.3, s) * smooth(1.0, 0.8, s)
    rng = np.random.default_rng(5)
    img = Image.new("L", (w * 2, h * 2), 0)
    d = ImageDraw.Draw(img)

    def vein(x, y, a, r, left):
        while left > 0 and r > 0.4:
            nx, ny = x + np.cos(a) * 9, y - np.sin(a) * 9
            d.line([(x, y), (nx, ny)], fill=int(110 + 40 * min(3, r)), width=max(1, int(r)))
            x, y, a, left, r = nx, ny, a + rng.normal(0, 0.12), left - 9, r * 0.992
            if rng.random() < 0.1:
                vein(x, y, a + rng.choice([-1, 1]) * rng.uniform(0.4, 0.9), r * 0.65, left * 0.55)

    for x in (0.36, 0.5, 0.63):
        vein(x * w * 2, h * 1.95, np.pi / 2 + (0.5 - x) * 0.6, 4.4 * w / 256, h * 1.7)
    veins = np.asarray(img.resize((w, h), Image.LANCZOS), F) / 255
    hgt = ribs * 0.006 + veins * 0.003 + fbm(q, 40, 3, 6).reshape(h, w) * 0.0008
    gy, gx = np.gradient(gaussian_filter(hgt, 0.7), 0.62 / h)
    l_ = np.sqrt(gx**2 + gy**2 + 1)
    rgb = mix(np.broadcast_to(C["ear"], (h, w, 3)), C["ear2"], np.clip(0.35 + fbm(q, 6, 3, 9).reshape(h, w) * 0.5 + np.abs(u) ** 6 * 0.4, 0, 1))
    rgb = mix(rgb, C["ear2"] * 0.8, ribs * 0.35)
    rgb = mix(rgb, C["vein"], veins * 0.6)
    thin = np.clip(0.85 - ribs * 0.35 - veins * 0.5 - smooth(0.2, 0.0, s) * 0.6 - np.abs(u) ** 8 * 0.4, 0.05, 1)
    a = np.concatenate([rgb, thin[..., None]], -1)
    b = np.stack([-gx / l_ * 0.5 + 0.5, gy / l_ * 0.5 + 0.5, np.full((h, w), 0.52), np.clip(0.55 + s * 0.6, 0, 1)], -1)
    return a, b


def build(name, pup, faces, fur, gltf, maps):
    b = body(pup)
    v, t = mesh_field(b.field, (-0.78, -0.3, -0.36), (0.72, 0.36, 0.36), 0.0085 if not DRAFT else 0.013, faces)
    src, t2, uv = unwrap(v, t, SIZE // 2, 3)
    n = gradient(b.field, v, 0.006)
    m = Mesh(v[src], t2, uv, n[src], b.weights(v[src], NAMES))
    r = (0.0, 0.5, 0.56, 1.0)
    wb, hb = int(SIZE * 0.56), SIZE // 2
    # Bake square, then fit the body's rectangle.
    a, s, _ = bake(m, 384 if DRAFT else 768, b.field, paint_body(b, pup), reach=0.09)
    fit = lambda im: np.stack([np.asarray(Image.fromarray(im[..., c]).resize((wb, hb), Image.LANCZOS)) for c in range(4)], -1)
    ea, es = ear_maps(int(SIZE * 0.25), int(SIZE * 0.49))
    A_ = np.zeros((SIZE, SIZE, 4), F)
    B_ = np.zeros((SIZE, SIZE, 4), F)
    wa, ws = wing_maps(SIZE)
    A_[: SIZE // 2], B_[: SIZE // 2] = wa, ws
    A_[SIZE // 2 :, :wb], B_[SIZE // 2 :, :wb] = fit(a), fit(s)
    x0, y0 = int(0.57 * SIZE), int(0.505 * SIZE)
    A_[SIZE // 2 :, int(0.562 * SIZE) : int(0.826 * SIZE)] = (*C["ear2"], 0.4)
    B_[SIZE // 2 :, int(0.562 * SIZE) :] = (0.5, 0.5, 0.5, 1)
    A_[y0 : y0 + ea.shape[0], x0 : x0 + ea.shape[1]] = ea
    B_[y0 : y0 + ea.shape[0], x0 : x0 + ea.shape[1]] = es
    # Thin limbs: dry creased skin. Teeth and claws.
    x1, x2 = int(0.826 * SIZE), SIZE
    hh, ww = SIZE // 2, x2 - x1
    q = np.stack(np.meshgrid(np.linspace(0, 6, ww), np.linspace(0, 14, hh)), -1).reshape(-1, 2)
    q = np.concatenate([q, np.zeros((len(q), 1))], 1).astype(F)
    g = fbm(q, (1.0, 3.0, 1), 4, 3).reshape(hh, ww)
    A_[SIZE // 2 :, x1:, :3] = mix(np.broadcast_to(C["skin2"], (hh, ww, 3)), C["bone"], np.clip(0.55 + g * 0.6, 0, 1))
    A_[SIZE // 2 :, x1:, 3] = 0.15
    gy, gx = np.gradient(g)
    B_[SIZE // 2 :, x1:, 0], B_[SIZE // 2 :, x1:, 1] = 0.5 - np.clip(gx * 0.9, -0.3, 0.3), 0.5 + np.clip(gy * 0.9, -0.3, 0.3)
    yy = int(0.87 * SIZE)
    A_[yy:, x1 : int(0.915 * SIZE)] = (*lin("#e6dac0"), 0.3)
    B_[yy:, x1:] = (0.5, 0.5, 0.18, 1)
    A_[yy:, int(0.915 * SIZE) :] = (*lin("#2a201b"), 0.05)
    save_maps(OUT, name, A_, B_)

    m.uv = region(m.uv, r)
    parts = [m]
    ns = 0.74 if pup else 1.0
    for tag in ("r", "l"):
        z = 1 if tag == "r" else -1
        size = 0.72 if pup else 1.0
        parts.append(leaf(tag, 0.56 * size, 0.135 * (size + 0.12 if pup else 1), (0.385, 0.2, 0.072), (0.93, 0.42 if not pup else 0.62, 0.12), 0.75))
        parts.append(leaf(tag, 0.17 * size, 0.036, (0.425, 0.2, 0.085), (0.95, 0.3, 0.02), 0.4, 7, 5, True))
        parts += wing(tag)
        # Needle teeth: canines first.
        nose = 0.4 + 0.185 * ns
        rows = [(nose - 0.03, 0.02, 0.026), (nose - 0.052, 0.028, 0.013), (nose - 0.074, 0.033, 0.016), (nose - 0.096, 0.036, 0.014)]
        for x, zz, tall in rows if not pup else []:
            for upper in (True, False):
                y0_ = 0.082 if upper else 0.04
                tip = y0_ + (-tall if upper else tall * 0.8)
                xx = x if upper else x - 0.01
                c = tube([(xx, y0_, zz * z), (xx - 0.002, (y0_ + tip) / 2, zz * z), (xx - 0.005, tip, zz * z * 0.97)], [0.0058, 0.0042, 0.0006], 5)
                c.uv = region(c.uv, R_TOOTH)
                c.w = np.eye(len(NAMES), dtype=F)[[NAMES.index("head" if upper else "jaw")]].repeat(len(c.v), 0)
                parts.append(c)
    # Tongue.
    tg = tube([(0.41, 0.05, 0), (0.47, 0.052, 0), (nose - 0.045, 0.05, 0)], [0.018, 0.017, 0.007], 7, 0.45)
    tg.uv[:] = 0
    tg.uv = np.tile(m.uv[[0]], (len(tg.v), 1))
    tg.w = np.eye(len(NAMES), dtype=F)[[NAMES.index("jaw")]].repeat(len(tg.v), 0)
    gum = np.argmin(((m.v - (0.44, 0.066, 0)) ** 2).sum(1))
    tg.uv[:] = m.uv[gum]
    parts.append(tg)

    def furry(p):
        x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
        top = smooth(0.09, 0.15, y) * 0.055
        return smooth(0.485, 0.43, x - top) * np.maximum(smooth(-0.42, -0.36, x), smooth(0.12, 0.08, z)) * (1 - smooth(0.012, -0.004, np.abs(y - 0.055)) * smooth(0.39, 0.41, x)) * smooth(-0.44, -0.38, x)

    def lay(p, n):
        d = np.tile(A(-1, -0.12, 0), (len(p), 1))
        ruff = smooth(0.05, 0.3, p[:, 0])[:, None]
        return d + n * 0.35 * ruff + np.stack([np.zeros(len(p)), np.zeros(len(p)), np.sign(p[:, 2]) * 0.25], 1)

    long = lambda p: (0.052 + 0.035 * smooth(0.05, 0.25, p[:, 0]) * smooth(0.42, 0.33, p[:, 0]) - 0.03 * smooth(0.36, 0.46, p[:, 0])) * (1.05 if pup else 1.0)
    tree = cKDTree(m.v)
    for fine, count, wide, more in ((True, fur, 0.0046 if not pup else 0.0075, 0.92), (False, fur // 9, 0.0036, 1.3)):
        h, roots = hairs(m.v, m.n, m.t, m.w, count, lambda p: long(p) * more, wide * (1.2 if pup else 1), lay, 3 + fine, furry, 0.5 if pup else 0.34, fine=fine)
        h.uv = m.uv[tree.query(roots)[1]]
        parts.append(h)
    # Whiskers, and hair inside the ears' lower edge.
    ho, ro = hairs(m.v, m.n, m.t, m.w, 26, 0.07, 0.0016, lambda p, n: np.tile(A(0.5, -0.3, 0), (len(p), 1)), 8, lambda p: smooth(0.5, 0.53, p[:, 0]) * smooth(0.06, 0.08, p[:, 1]), 1.0)
    ho.uv = m.uv[tree.query(ro)[1]]
    parts.append(ho)
    whole = join(*parts)
    print(name, "tris", len(whole.t), "verts", len(whole.v))
    gltf.mesh(name, [(whole, name)], BONES)


g = Gltf()
build("bat", False, 4000, 5600, g, None)
if not DRAFT:
    build("pup", True, 1500, 1500, g, None)
g.save(f"{OUT}/bat.glb")

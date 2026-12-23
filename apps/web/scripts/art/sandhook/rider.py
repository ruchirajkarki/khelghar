"""The dune rider, and the raiders on the yachts.

  python rider.py <raw folder> [rider raider] [--draft]

A grown person, 1.74 m, wrapped against the sand: head cloth, goggles, a
quilted coat with a sash, baggy trousers bound at the shin, boots, gloves.
Stands at the origin facing +x with arms held out to be posed.
"""

import sys

import numpy as np
from kit import *
from view import shoot

RAW = sys.argv[1]
DRAFT = "--draft" in sys.argv
ONLY = [a for a in sys.argv[2:] if not a.startswith("--")]
SIZE = 512 if DRAFT else 1024

SH, EL, WR = A(0, 1.43, 0.175), A(-0.02, 1.225, 0.385), A(0.02, 1.02, 0.585)
HIP, KNEE, ANK = A(0, 0.93, 0.095), A(0.03, 0.5, 0.125), A(-0.02, 0.1, 0.135)
BONES = [("hips", None, (0, 0.95, 0)), ("spine", "hips", (0, 1.1, 0)), ("chest", "spine", (0, 1.28, 0)), ("head", "chest", (0, 1.52, 0))]
for t, k in ((".r", 1), (".l", -1)):
    m = A(1, 1, k)
    BONES += [("arm1" + t, "chest", tuple(SH * m)), ("arm2" + t, "arm1" + t, tuple(EL * m)), ("hand" + t, "arm2" + t, tuple(WR * m))]
    BONES += [("leg1" + t, "hips", tuple(HIP * m)), ("leg2" + t, "leg1" + t, tuple(KNEE * m)), ("foot" + t, "leg2" + t, tuple(ANK * m))]
NAMES = [b[0] for b in BONES]


def build(name, c, raider=False):
    b = Body(0.14, 0.012)
    # Trunk under a quilted coat.
    b.add(egg((0.0, 1.33, 0), (0.125, 0.19, 0.185)), "chest", 0.08, skin="coat")
    b.add(egg((-0.005, 1.13, 0), (0.115, 0.17, 0.15)), "spine", 0.1, skin="coat")
    b.add(egg((-0.01, 0.96, 0), (0.125, 0.13, 0.165)), "hips", 0.08, skin="coat")
    b.add(limb([(0, 1.44, 0.03), (0, 1.445, 0.17)], [0.085, 0.082]), "chest", 0.06, True, "coat")
    # Coat skirts: they flare out over the trousers and swing with the thighs.
    long = 0.60 if raider else 0.70

    def skirt(p):
        y = np.clip((0.99 - p[:, 1]) / (0.99 - long), 0, 1)
        w = 0.022 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 9 + 1.2) * y
        r = np.hypot((p[:, 0] + 0.012 + 0.02 * y) / 0.86, p[:, 2]) - (0.158 + 0.088 * y + w)
        d = np.maximum(np.abs(r) - 0.011, np.maximum(long + 0.012 * np.sin(p[:, 2] * 30) - p[:, 1], p[:, 1] - 1.0))
        # Open down the front and up the back.
        return (np.maximum(d, 0.012 + 0.05 * y - np.abs(p[:, 2]) + np.where(p[:, 0] > 0, 0, 9)) * 0.85).astype(F)

    skirt.bound = (A(-0.02, 0.8, 0), 0.36)

    def sway(p, names):
        """The skirt follows whichever leg is under it, less near the belt."""
        W = np.zeros((len(p), len(names)), F)
        t = smooth(0.96, 0.72, p[:, 1]) * 0.62
        right = smooth(-0.09, 0.09, p[:, 2])
        W[:, names.index("hips")] = 1 - t
        W[:, names.index("leg1.r")] = t * right
        W[:, names.index("leg1.l")] = t * (1 - right)
        return W

    b.add(skirt, sway, 0.004, skin="coat")
    # Sash, wound round, with a tail.
    b.add(limb([(0.115 * np.cos(a), 1.055 + 0.014 * np.sin(a * 2), 0.155 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 17)], 0.036, (1, 1.25, 1)), "spine", 0.02, skin="sash")
    b.add(limb([(0.075, 1.04, 0.125), (0.085, 0.93, 0.155), (0.06, 0.8, 0.17)], [0.03, 0.036, 0.022], (0.45, 1, 1)), "hips", 0.02, skin="sash")
    # Neck and a real face.
    b.add(limb([(-0.005, 1.43, 0), (0.008, 1.56, 0)], [0.066, 0.052]), "head", 0.04, skin="face")
    b.add(egg((0.012, 1.655, 0), (0.094, 0.115, 0.075)), "head", 0.03, skin="face")
    b.add(egg((0.052, 1.585, 0), (0.05, 0.042, 0.047)), "head", 0.035, skin="face")
    b.add(egg((0.06, 1.625, 0.036), (0.032, 0.03, 0.028)), "head", 0.03, True, "face")
    b.add(limb([(0.098, 1.668, 0), (0.121, 1.628, 0)], [0.0125, 0.0165], (1, 1, 0.9)), "head", 0.014, skin="face")
    b.add(egg((0.108, 1.622, 0.012), (0.013, 0.01, 0.0095)), "head", 0.01, True, "face")
    b.add(egg((0.092, 1.5985, 0), (0.0145, 0.0065, 0.025)), "head", 0.008, skin="lip")
    b.add(egg((0.09, 1.5885, 0), (0.0145, 0.0075, 0.021)), "head", 0.008, skin="lip")
    b.cut(limb([(0.108, 1.5935, 0), (0.09, 1.5945, 0.026)], 0.0022), 0.004, True)
    # Head cloth, wound fat and low over the ears.
    if raider:
        b.add(egg((-0.01, 1.735, 0), (0.124, 0.075, 0.108)), "head", 0.01, skin="leather")
        b.add(egg((0.098, 1.722, 0), (0.07, 0.012, 0.082), (0, 0, -14)), "head", 0.01, skin="leather")
        b.add(limb([(-0.095, 1.7, 0.0), (-0.12, 1.55, 0)], [0.05, 0.062], (0.4, 1, 1.6)), "head", 0.015, skin="leather")
        b.add(limb([(-0.03, 1.7, 0.092), (-0.02, 1.59, 0.086)], [0.034, 0.024], (1, 1, 0.45)), "head", 0.012, True, "leather")
    else:
        b.add(egg((-0.022, 1.725, 0), (0.118, 0.085, 0.105)), "head", 0.01, skin="wrap")
        for i, (y, tilt, r, fat) in enumerate(((1.7, 0.1, 0.112, 0.024), (1.722, -0.16, 0.114, 0.026), (1.745, 0.2, 0.107, 0.026), (1.77, -0.1, 0.092, 0.024))):
            pts = [(r * np.cos(a) - 0.012 - 0.004 * i, y + 0.03 * np.cos(a) + tilt * 0.12 * np.sin(a), (r - 0.01) * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 19)]
            b.add(limb(pts, fat), "head", 0.006, skin="wrap")
        b.add(limb([(-0.1, 1.72, 0.03), (-0.135, 1.62, 0.045), (-0.15, 1.5, 0.05)], [0.026, 0.03, 0.02], (0.5, 1, 1.3)), "head", 0.012, skin="wrap")
        b.add(limb([(-0.03, 1.7, 0.098), (-0.015, 1.63, 0.088)], [0.022, 0.012], (1, 1, 0.5)), "head", 0.01, True, "wrap")
    # Scarf, loose round the neck; the game adds the long tails.
    for i, y in enumerate((1.462, 1.492, 1.52)):
        pts = [((0.108 - i * 0.01) * np.cos(a) + 0.008, y + 0.014 * np.sin(a * 2 + i) - 0.012 * np.cos(a), (0.112 - i * 0.012) * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 17)]
        b.add(limb(pts, 0.031 - i * 0.003), "chest" if i == 0 else "head", 0.012, skin="scarf")
    # Goggles: one wide curved pane in a stitched leather frame.
    def goggle(grow, x0):
        def f(p):
            z, y = p[:, 2], p[:, 1] - 1.6715
            r = np.hypot(p[:, 0] - 0.008, z)
            face = 0.104 + x0
            half = 0.0235 + 0.004 * np.cos(z * 45) + grow
            wide = 0.074 + grow
            box_ = np.maximum(np.abs(y) - half, np.abs(np.arctan2(z, p[:, 0] - 0.008)) * 0.1 - wide)
            return (np.maximum(np.maximum(np.abs(r - face) - 0.0085, box_), -p[:, 0]) * 0.85).astype(F)

        f.bound = (A(0.07, 1.67, 0), 0.12)
        return f

    b.add(goggle(0.007, 0.0), "head", 0.004, skin="leather")
    b.add(goggle(-0.002, 0.0055), "head", 0.0006, skin="lens")
    b.add(limb([(0.075, 1.672, 0.08), (0.02, 1.682, 0.106), (-0.05, 1.695, 0.108)], 0.0085, (1, 1.8, 0.6)), "head", 0.004, True, "leather")
    # Arms: loose sleeves, bound forearms, gloves.
    b.add(limb([SH, EL], [0.078, 0.066]), "arm1", 0.04, True, "coat")
    b.add(limb([EL, (EL + WR) / 2, WR - (WR - EL) * 0.14], [0.06, 0.05, 0.036]), "arm2", 0.03, True, "bind")
    d = (WR - EL) / np.linalg.norm(WR - EL)
    f = A(1, 0.0, 0.0)
    b.add(egg(WR + d * 0.045, (0.03, 0.05, 0.044), (45, 0, 0)), "hand", 0.03, True, "glove")
    for i, o in enumerate((0.034, 0.012, -0.011, -0.033)):
        k = WR + d * 0.085 + f * o
        b.add(limb([k, k + d * 0.03 + A(0, -0.012, -0.01), k + d * 0.036 + A(0, -0.03, -0.034)], [0.0125, 0.0115, 0.0095]), "hand", 0.008, True, "glove")
    b.add(limb([WR + d * 0.025 + f * 0.035, WR + d * 0.055 + f * 0.062 + A(0, -0.02, -0.01)], [0.014, 0.011]), "hand", 0.012, True, "glove")
    # Baggy trousers gathered at the shin, bindings, boots.
    b.add(limb([HIP, (HIP + KNEE) / 2 + A(-0.01, 0, 0.012), KNEE], [0.1, 0.098, 0.082]), "leg1", 0.06, True, "trouser")
    b.add(limb([KNEE, KNEE + (ANK - KNEE) * 0.42], [0.083, 0.072]), "leg2", 0.05, True, "trouser")
    b.add(limb([KNEE + (ANK - KNEE) * 0.4, ANK + A(0, 0.06, 0)], [0.058, 0.044]), "leg2", 0.025, True, "bind")
    b.add(limb([ANK + A(0, 0.075, 0), ANK + A(0.0, -0.03, 0)], [0.05, 0.047]), "foot", 0.02, True, "leather")
    b.add(egg(ANK + A(0.075, -0.055, 0.004), (0.135, 0.044, 0.05)), "foot", 0.03, True, "leather")
    b.add(box(ANK + A(0.072, -0.086, 0.004), (0.13, 0.012, 0.046), 0.011), "foot", 0.004, True, "sole")
    if raider:
        b.add(egg((-0.01, 1.47, 0.2), (0.1, 0.055, 0.085), (18, 0, 0)), "arm1", 0.012, True, "leather")
    else:
        # A coil of rope at the hip and a small pack.
        for r in (0.062, 0.078, 0.094):
            b.add(limb([(-0.03 + 0.012 * np.sin(a * 3), 0.93 + r * np.cos(a), -0.178 - 0.02 * np.cos(a * 2) + 0.18 * (r - 0.07)) if False else (-0.02 + r * np.sin(a), 0.9 + r * 1.25 * np.cos(a), -0.182) for a in np.linspace(0, 2 * np.pi, 15)], 0.0095), "hips", 0.004, skin="rope")
        b.add(box((-0.145, 1.27, 0), (0.05, 0.1, 0.1), 0.035), "chest", 0.012, skin="leather")
        b.add(limb([(-0.13, 1.4, 0.075), (0.02, 1.48, 0.095), (0.125, 1.3, 0.1), (0.04, 1.14, 0.155)], 0.013, (1, 1, 1.6)), "chest", 0.006, True, "leather")

    def detail(p, k, fine):
        cloth = k.get("coat", 0) + k.get("trouser", 0)
        if not fine:
            return np.asarray(cloth * fbm(p, (9, 5, 9), 2, 3) * 0.009, F)
        wrap = k.get("wrap", 0) + k.get("scarf", 0) + k.get("sash", 0)
        # Creases fan out from elbows, knees and the belt.
        fold = fbm(p, (9, 5, 9), 3, 3) * 0.009 + ridged(p, (6, 17, 6), 3, 9) * 0.0042
        d = cloth * fold
        d += k.get("coat", 0) * -0.0045 * np.exp(-((np.abs(np.sin(p[:, 1] * 62 + p[:, 2] * 8)) / 0.12) ** 2))
        d += k.get("trouser", 0) * 0.008 * np.sin(p[:, 1] * 74 + 3 * fbm(p, 7, 2, 12)) * smooth(0.62, 0.42, p[:, 1])
        d += wrap * (ridged(p, (10, 34, 10), 3, 15) * 0.0042 + fbm(p, 16, 2, 18) * 0.003)
        d += k.get("bind", 0) * 0.0045 * (np.abs(np.sin(p[:, 1] * 88 + p[:, 0] * 22)) - 0.5)
        d += k.get("leather", 0) * (fbm(p, 60, 3, 22) * 0.0012 + fbm(p, 14, 2, 23) * 0.002)
        d += k.get("face", 0) * fbm(p, 90, 2, 27) * 0.0003
        d += k.get("rope", 0) * 0.0015 * np.sin((p[:, 0] + p[:, 1]) * 420)
        return np.asarray(d, F)

    b.detail = detail

    def paint(p, n, o, k):
        weave = 0.93 + 0.1 * np.sin(p[:, 1] * 1500) * np.sin((p[:, 0] + p[:, 2]) * 1500) + 0.09 * fbm(p, 30, 3, 31)
        worn = np.clip(0.5 + 0.7 * fbm(p, 6, 4, 33), 0, 1)
        rgb = np.zeros((len(p), 3), F)
        for part, col in c.items():
            if part in k:
                q = np.broadcast_to(lin(col), (len(p), 3)).copy()
                rgb += q * k[part][:, None]
        # A woven border on scarf and sash.
        band = (k.get("sash", 0) + k.get("scarf", 0)) * smooth(0.72, 0.9, np.sin(p[:, 1] * 260 + 5 * np.arctan2(p[:, 2], p[:, 0])))
        rgb = mix(rgb, lin(c["trim"]), np.clip(band * 0.55, 0, 1))
        seam = k.get("coat", 0) * np.exp(-((p[:, 2] / 0.012) ** 2)) * (n[:, 0] > 0.3)
        rgb = mix(rgb, lin(c["trim"]), np.clip(seam, 0, 1) * 0.8)
        lens = k.get("lens", 0) + k.get("face", 0) + k.get("lip", 0)
        rgb = rgb * (weave * (1 - lens) + lens)[:, None]
        rgb = mix(rgb, rgb * 1.35 + 0.02, worn * 0.4 * (1 - lens))
        # Sand up to the knees, and in every crease.
        sand = np.clip(smooth(0.62, 0.02, p[:, 1]) * 0.55 + (1 - smooth(0.3, 0.8, o)) * 0.3 + smooth(0.6, 1, n[:, 1]) * 0.18, 0, 0.75) * (1 - lens)
        rgb = mix(rgb, lin("#c79c69"), sand * (0.6 + 0.4 * worn))
        rgb = rgb * (0.42 + 0.58 * o)[:, None]
        rgb = rgb * (1 + k.get("face", 0) * 0.16 * fbm(p, 24, 3, 35))[:, None]
        glass = k.get("lens", 0)
        rough = 0.92 - 0.36 * (k.get("face", 0) + k.get("lip", 0)) - 0.38 * k.get("leather", 0) - 0.3 * k.get("glove", 0) - 0.84 * glass
        return dict(rgb=np.clip(rgb, 0, 1), rough=rough)

    m = sculpt(b, (-0.32, -0.03, -0.78), (0.36, 1.83, 0.78), 0.0125 if DRAFT else 0.007, 7200, NAMES, SIZE, spread=0.02)
    print(name, len(m.t), flush=True)
    at = Atlas(SIZE)
    at.add(m, (0, 0, 1), field=b.field, plain=b.bulk, paint=lambda p, n, o: paint(p, n, o, b.kind(p)), reach=0.09, fine=0.0016)
    at.save(RAW, name)
    g = Gltf()
    g.mesh(name, m, name, BONES)
    g.save(f"{RAW}/{name}.glb")
    np.savez(f"{RAW}/{name}.npz", v=m.v, t=m.t, uv=m.uv, n=m.n, shade=m.shade)
    shoot(m, f"{RAW}/{name}_a.png", f"{RAW}/{name}_b.png", f"{RAW}/{name}.png", [(28, 8, 1.15), (200, 14, 1.15), (25, 4, 4.2, 0.02, 1.62, 0), (95, 5, 1.15)], size=(620, 760))


LOOKS = dict(
    rider=dict(face="#8a5a3c", lip="#7d4536", coat="#8e3a26", trouser="#3d4757", wrap="#c9b48a", scarf="#d08a2a", sash="#26656a", bind="#cdb88f", leather="#5c3820", glove="#6b4326", sole="#2a1c12", lens="#7a4a12", rope="#c2a878", trim="#ecd9a0"),
    raider=dict(face="#9a6a48", lip="#7d4536", coat="#3f3f42", trouser="#5a4634", wrap="#7c705f", scarf="#7d2420", sash="#6b5a3a", bind="#8d7c60", leather="#33241a", glove="#2c211a", sole="#1d1510", lens="#281505", rope="#9b8763", trim="#a89a7c"),
)
if __name__ == "__main__":
    for n, c in LOOKS.items():
        if not ONLY or n in ONLY:
            build(n, c, n == "raider")

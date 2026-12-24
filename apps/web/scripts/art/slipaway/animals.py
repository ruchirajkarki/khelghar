"""Everyone else in the building: penguin, crab, sea lion, whale shark, gull,
two kinds of small fish, and the friends in tanks.

  python animals.py <output folder> [draft] [name ...]
"""

import sys

from kit import *

OUT = sys.argv[1]
DRAFT = "draft" in sys.argv
ONLY = [a for a in sys.argv[2:] if a != "draft"]
NOISE = lambda p, f, s: np.stack([noise(p, f, s + k) for k in range(3)], 1)


def save(name, body, box, step, tris, bones, paint, size, reach=0.05, spread=0.03, slide=0.012):
    if ONLY and name not in ONLY:
        return
    names = [b[0] for b in bones]
    if DRAFT:
        step, size = step * 1.6, size // 2
    m = sculpt(body, *box, step, tris, names, size, spread)
    at = Atlas(size)
    at.add(m, (0, 0, 1, 1), field=body.field, paint=paint, reach=reach, slide=slide)
    at.save(OUT, name)
    g = Glb()
    g.mesh(name, [(m, name)], bones)
    g.save(f"{OUT}/{name}.glb")


def two(bones):
    out = []
    paired = {b[0] for b in bones if len(b) > 3}
    for b in bones:
        if len(b) > 3:
            for tag, s in (("r", 1), ("l", -1)):
                out.append((f"{b[0]}.{tag}", f"{b[1]}.{tag}" if b[1] in paired else b[1], (b[2][0], b[2][1], b[2][2] * s)))
        else:
            out.append(b)
    return out


mirror = lambda p: np.stack([p[:, 0], p[:, 1], np.abs(p[:, 2])], 1)
ball = lambda p, c, r0, r1: smooth(r1, r0, np.linalg.norm(p - np.asarray(c, F), axis=1))


# --- Humboldt penguin, about half a metre tall -------------------------------------


def penguin():
    bones = two([("body", None, (0, 0.16, 0)), ("chest", "body", (0, 0.27, 0)), ("neck", "chest", (0.01, 0.38, 0)), ("head", "neck", (0.02, 0.45, 0)), ("jaw", "head", (0.06, 0.462, 0)), ("wing", "chest", (0.0, 0.335, 0.078), 1), ("foot", "body", (0.0, 0.04, 0.045), 1), ("tail", "body", (-0.075, 0.09, 0))])
    feather = lambda p: 0.0011 * ridged(p * A(1, 0.35, 1) + 0.01 * NOISE(p, 20, 1), 90, 2, 3) + 0.0008 * noise(p, 60, 5)
    b = Body(feather)
    b.add(egg((0.0, 0.17, 0), (0.092, 0.135, 0.09)), "body", 0.05)
    b.add(egg((0.008, 0.28, 0), (0.08, 0.12, 0.08)), "chest", 0.06)
    b.add(limb([(0.005, 0.36, 0), (0.018, 0.45, 0)], [0.052, 0.045]), "neck", 0.04)
    b.add(egg((0.026, 0.473, 0), (0.05, 0.043, 0.04)), "head", 0.03)
    b.add(limb([(0.06, 0.472, 0), (0.1, 0.468, 0), (0.121, 0.456, 0)], [0.0165, 0.012, 0.004], (1, 1.15, 0.75)), "head", 0.012)
    b.add(limb([(0.058, 0.458, 0), (0.096, 0.455, 0), (0.108, 0.453, 0)], [0.0125, 0.008, 0.004], (1, 0.9, 0.75)), "jaw", 0.008)
    b.add(egg((0.044, 0.483, 0.033), (0.0085, 0.0085, 0.0075)), "head", 0.003, True)
    b.add(limb([(0.002, 0.345, 0.07), (-0.012, 0.26, 0.098), (-0.03, 0.165, 0.112)], [0.025, 0.027, 0.011], (1, 1, 0.32)), "wing", 0.014, True)
    b.add(limb([(-0.05, 0.1, 0), (-0.115, 0.045, 0)], [0.032, 0.01], (1, 1, 1.5)), "tail", 0.03)
    b.add(limb([(0.0, 0.06, 0.045), (0.004, 0.02, 0.047)], [0.022, 0.018]), "foot", 0.02, True)
    for z in (-0.02, 0, 0.02):
        b.add(limb([(0.01, 0.014, 0.047 + z * 0.4), (0.075, 0.009, 0.05 + z * 1.25)], [0.013, 0.007], (1, 0.8, 1.25)), "foot", 0.012, True)

    def paint(p, n):
        q = mirror(p)
        black, white, pink, bill = lin("#1b1d22"), lin("#e9e6de"), lin("#d38d86"), lin("#2c2624")
        wob = 0.006 * noise(p, 30, 7)
        front = smooth(0.012, 0.03, p[:, 0] + wob - 0.33 * np.abs(p[:, 2]) + 0.02) * smooth(0.395, 0.385, p[:, 1] + wob)
        c = mix(black, white, front)
        # The black horseshoe over the chest, and speckles.
        arch = np.hypot(p[:, 2] * 1.0, np.maximum(p[:, 1] - 0.24, 0)) + np.where(p[:, 1] < 0.24, 0, 0)
        shoe = smooth(0.0075, 0.004, np.abs(np.where(p[:, 1] > 0.24, arch, np.abs(p[:, 2])) - 0.063 + wob * 0.5)) * smooth(0.02, 0.05, p[:, 0] + 0.05)
        c = mix(c, black, shoe)
        c = mix(c, black, 0.9 * front * smooth(0.13, 0.08, cells(p, 42, 9)[0]) * smooth(0.0, 0.3, noise(p, 12, 2)))
        # White loop round the face.
        loop = smooth(0.0085, 0.0045, np.abs(np.hypot((p[:, 0] - 0.04) * 0.9, p[:, 1] - 0.466) - 0.04)) * smooth(0.014, 0.022, np.abs(p[:, 2])) * smooth(0.055, 0.04, p[:, 0])
        c = mix(c, white, loop)
        face = smooth(0.054, 0.062, p[:, 0]) * smooth(0.435, 0.445, p[:, 1])
        c = mix(c, pink, smooth(0.047, 0.056, p[:, 0]) * smooth(0.44, 0.45, p[:, 1]) * (1 - smooth(0.066, 0.074, p[:, 0])))
        c = mix(c, bill, smooth(0.066, 0.074, p[:, 0]) * face)
        c = mix(c, lin("#b8aca0"), smooth(0.004, 0.002, np.abs(p[:, 0] - 0.097)) * face)
        foot = smooth(0.05, 0.035, p[:, 1])
        c = mix(c, lin("#2a2626"), foot)
        eye = ball(q, (0.047, 0.484, 0.038), 0.0062, 0.0075)
        c = mix(c, lin("#6b2f18"), eye)
        c = mix(c, lin("#050505"), ball(q, (0.049, 0.484, 0.0405), 0.0036, 0.0046))
        return dict(rgb=c, rough=mix(0.62, 0.1, eye) - 0.2 * foot - 0.2 * face)

    save("penguin", b, ((-0.15, -0.01, -0.16), (0.15, 0.55, 0.16)), 0.0034, 3000, bones, paint, 512, 0.04, 0.012)


# --- Bosun, a spider crab with something to guard -----------------------------------


def crab():
    raw = [("shell", None, (0, 0.13, 0)), ("eye", "shell", (0.1, 0.17, 0.03), 1), ("claw1", "shell", (0.075, 0.12, 0.09), 1), ("claw2", "claw1", (0.15, 0.13, 0.19), 1), ("claw3", "claw2", (0.255, 0.115, 0.13), 1)]
    legs = []
    for i, (x, tx) in enumerate([(0.04, 0.12), (0.0, 0.03), (-0.04, -0.07), (-0.075, -0.18)]):
        raw += [(f"leg{i}a", "shell", (x, 0.115, 0.1), 1), (f"leg{i}b", f"leg{i}a", (tx * 0.8, 0.225, 0.245), 1), (f"leg{i}c", f"leg{i}b", (tx * 1.15, 0.13, 0.36), 1)]
        legs.append([A(x, 0.115, 0.08), A(tx * 0.8, 0.225, 0.245), A(tx * 1.15, 0.13, 0.36), A(tx * 1.4, 0.0, 0.42)])
    bones = two(raw)

    def bumps(p):
        a, _ = cells(p, 46, 2)
        top = smooth(0.12, 0.16, p[:, 1]) * smooth(0.16, 0.12, np.abs(p[:, 2]))
        return 0.0065 * np.clip(0.5 - a, 0, 1) * (0.45 + 1.2 * top) + 0.0012 * fbm(p, 70, 2, 4)

    b = Body(bumps)
    b.add(egg((-0.005, 0.135, 0), (0.13, 0.062, 0.122)), "shell", 0.03)
    b.add(egg((-0.03, 0.155, 0), (0.09, 0.055, 0.085)), "shell", 0.03)
    b.add(limb([(0.09, 0.14, 0.012), (0.15, 0.15, 0.026)], [0.014, 0.004]), "shell", 0.012, True)
    for k in range(7):
        a = 0.5 + k * 0.38
        b.add(limb([(np.cos(a) * 0.105, 0.145, np.sin(a) * 0.1), (np.cos(a) * 0.152, 0.16, np.sin(a) * 0.147)], [0.013, 0.003]), "shell", 0.01, True)
    b.add(limb([(0.1, 0.15, 0.03), (0.128, 0.182, 0.036)], [0.0085, 0.0075]), "eye", 0.006, True)
    b.add(egg((0.133, 0.19, 0.037), (0.0125, 0.0125, 0.0125)), "eye", 0.002, True)
    for i, (r, k, f, t) in enumerate(legs):
        b.add(limb([r, k], [0.02, 0.0165]), f"leg{i}a", 0.012, True)
        b.add(limb([k, f], [0.0175, 0.0135]), f"leg{i}b", 0.008, True)
        b.add(limb([f, t], [0.013, 0.003]), f"leg{i}c", 0.008, True)
    b.add(limb([(0.07, 0.115, 0.085), (0.15, 0.13, 0.19)], [0.025, 0.027]), "claw1", 0.012, True)
    b.add(egg((0.205, 0.125, 0.165), (0.07, 0.04, 0.036), 0.0, 0.5), "claw2", 0.02, True)
    b.add(limb([(0.24, 0.135, 0.135), (0.3, 0.14, 0.09), (0.325, 0.12, 0.062)], [0.024, 0.016, 0.005]), "claw2", 0.015, True)
    b.add(limb([(0.25, 0.11, 0.13), (0.3, 0.098, 0.09), (0.32, 0.108, 0.064)], [0.017, 0.013, 0.004]), "claw3", 0.008, True)

    def paint(p, n):
        q = mirror(p)
        c = mix(lin("#a4512c"), lin("#6d2a1a"), smooth(-0.3, 0.5, fbm(p, 18, 3, 3)))
        c = mix(c, lin("#d9a873"), 0.7 * smooth(0.25, 0.08, cells(p, 46, 2)[0]))
        c = mix(c, lin("#e3cda6"), smooth(0.1, 0.05, p[:, 1]) * smooth(0.14, 0.1, np.abs(p[:, 2])))
        c = mix(c, lin("#e9dcc4"), smooth(0.28, 0.32, p[:, 0]))
        # Weed and barnacles on the back: he has been here a while.
        moss = smooth(0.15, 0.45, noise(p, 22, 14)) * smooth(0.15, 0.18, p[:, 1]) * smooth(0.13, 0.1, np.abs(p[:, 2]))
        c = mix(c, lin("#5c6a35"), 0.8 * moss)
        eye = ball(q, (0.133, 0.19, 0.037), 0.0125, 0.015)
        c = mix(c, lin("#0c0a0c"), eye)
        return dict(rgb=c, rough=mix(0.5 + 0.3 * moss, 0.08, eye))

    save("crab", b, ((-0.3, -0.01, -0.45), (0.35, 0.27, 0.45)), 0.005, 5200, bones, paint, 512, 0.05, 0.012)


# --- Marlin, a California sea lion, two metres of appetite --------------------------


def sealion():
    bones = two([("hips", None, (-0.45, 0.24, 0)), ("belly", "hips", (-0.15, 0.3, 0)), ("chest", "belly", (0.18, 0.4, 0)), ("neck", "chest", (0.38, 0.62, 0)), ("neck2", "neck", (0.46, 0.8, 0)), ("head", "neck2", (0.52, 0.97, 0)), ("jaw", "head", (0.58, 0.96, 0)), ("arm", "chest", (0.24, 0.3, 0.16), 1), ("hand", "arm", (0.24, 0.1, 0.32), 1), ("tail", "hips", (-0.72, 0.17, 0)), ("foot", "tail", (-0.86, 0.11, 0.06), 1)])

    def coat(p):
        roll = np.sin((p[:, 0] * 0.6 + p[:, 1]) * 52 + 2 * noise(p, 4, 2)) * 0.0035 * smooth(0.3, 0.5, p[:, 0]) * smooth(0.95, 0.8, p[:, 1])
        return roll + 0.0012 * ridged(p * A(0.3, 1, 1), 46, 2, 5) + 0.002 * fbm(p, 9, 3, 7)

    b = Body(coat)
    b.add(limb([(-0.74, 0.16, 0), (-0.5, 0.23, 0), (-0.18, 0.3, 0)], [0.1, 0.19, 0.265]), "hips", 0.1)
    b.add(egg((-0.05, 0.31, 0), (0.42, 0.275, 0.27), 0.12), "belly", 0.1)
    b.add(egg((0.22, 0.42, 0), (0.27, 0.27, 0.235), 0.7), "chest", 0.12)
    b.add(limb([(0.28, 0.5, 0), (0.42, 0.72, 0)], [0.205, 0.15]), "neck", 0.1)
    b.add(limb([(0.42, 0.72, 0), (0.5, 0.95, 0)], [0.15, 0.105]), "neck2", 0.08)
    b.add(egg((0.54, 0.985, 0), (0.115, 0.088, 0.085), 0.1), "head", 0.05)
    b.add(egg((0.5, 1.03, 0), (0.07, 0.055, 0.06)), "head", 0.05)
    b.add(limb([(0.6, 0.985, 0), (0.7, 0.975, 0)], [0.056, 0.043]), "head", 0.04)
    b.add(egg((0.705, 0.968, 0.02), (0.032, 0.027, 0.026)), "head", 0.015, True)
    b.add(egg((0.74, 0.99, 0), (0.014, 0.012, 0.018)), "head", 0.008)
    b.add(limb([(0.58, 0.945, 0), (0.69, 0.937, 0)], [0.036, 0.02]), "jaw", 0.012)
    b.add(limb([(0.475, 1.01, 0.078), (0.445, 0.985, 0.095)], [0.0095, 0.006]), "head", 0.006, True)
    b.add(egg((0.603, 1.02, 0.056), (0.019, 0.019, 0.015)), "head", 0.004, True)
    b.add(limb([(0.24, 0.33, 0.13), (0.24, 0.12, 0.31)], [0.115, 0.06], (1, 1, 0.75)), "arm", 0.06, True)
    b.add(limb([(0.25, 0.1, 0.32), (0.17, 0.028, 0.46), (0.02, 0.018, 0.56)], [0.07, 0.075, 0.022], (1.35, 0.42, 1)), "hand", 0.03, True)
    b.add(limb([(-0.72, 0.15, 0.04), (-0.86, 0.09, 0.07), (-1.04, 0.03, 0.14)], [0.062, 0.055, 0.03], (1, 0.5, 1.3)), "foot", 0.03, True)

    def paint(p, n):
        q = mirror(p)
        c = mix(lin("#5a4030"), lin("#8a6a4c"), smooth(-0.6, 0.9, fbm(p, 7, 3, 3)) * 0.45 + 0.4 * smooth(0.0, -0.8, n[:, 1]))
        c = mix(c, lin("#2a1d18"), np.maximum(smooth(0.13, 0.05, p[:, 1]) * smooth(0.25, 0.34, np.abs(p[:, 2])), smooth(-0.8, -0.95, p[:, 0])))
        c = mix(c, lin("#9c8062"), 0.6 * smooth(0.62, 0.7, p[:, 0]))
        c = mix(c, lin("#120d0c"), ball(p, (0.746, 0.992, 0), 0.016, 0.022))
        dots = smooth(0.2, 0.1, cells(p, 70, 5)[0]) * ball(q, (0.715, 0.965, 0.04), 0.02, 0.035)
        c = mix(c, lin("#1a1210"), dots)
        eye = ball(q, (0.608, 1.022, 0.06), 0.0175, 0.02)
        c = mix(c, lin("#0c0806"), np.maximum(eye, 0.6 * ball(q, (0.608, 1.022, 0.06), 0.02, 0.032)))
        return dict(rgb=c, rough=mix(0.36 + 0.14 * noise(p, 30, 3), 0.05, eye))

    save("sealion", b, ((-1.12, -0.03, -0.62), (0.8, 1.12, 0.62)), 0.013, 6500, bones, paint, 1024, 0.14, 0.05, 0.03)


# --- The whale shark: six metres, spots and all ------------------------------------------


def whaleshark():
    bones = two([("body", None, (0, 0, 0)), ("head", "body", (1.3, 0, 0)), ("jaw", "head", (1.7, -0.15, 0)), ("tail1", "body", (-0.9, 0.05, 0)), ("tail2", "tail1", (-1.7, 0.08, 0)), ("tail3", "tail2", (-2.4, 0.1, 0)), ("fin", "body", (0.95, -0.28, 0.5), 1), ("fin2", "fin", (0.55, -0.42, 1.05), 1)])

    def hide(p):
        out = 0.004 * fbm(p, 4, 3, 2)
        for z in (0.22, 0.42, 0.62):
            # Ridges down the back, the shape a whale shark is known by.
            y = 0.62 - z * 0.75
            d = np.hypot(p[:, 1] - (y - 0.09 * (p[:, 0] * 0.4) ** 2), np.abs(p[:, 2]) - z * (1 - 0.1 * p[:, 0] ** 2))
            out = out + 0.03 * smooth(0.07, 0.0, d) * smooth(-2.2, -1.2, p[:, 0]) * smooth(1.5, 0.8, p[:, 0])
        for x in (1.02, 1.12, 1.22, 1.32, 1.42):
            out = out - 0.035 * smooth(0.02, 0.004, np.abs(p[:, 0] - x + 0.15 * (p[:, 1]) ** 2)) * smooth(-0.32, -0.2, p[:, 1]) * smooth(0.28, 0.15, p[:, 1]) * smooth(0.4, 0.5, np.abs(p[:, 2]))
        return out

    b = Body(hide)
    b.add(limb([(1.75, 0.02, 0), (1.2, 0.03, 0), (0.4, 0.05, 0)], [0.4, 0.56, 0.68], (1, 0.9, 1.08)), "body", 0.2)
    b.add(limb([(0.4, 0.05, 0), (-0.6, 0.07, 0), (-1.2, 0.08, 0)], [0.68, 0.52, 0.36], (1, 1, 0.98)), "body", 0.2)
    b.add(limb([(-1.2, 0.08, 0), (-1.8, 0.09, 0)], [0.36, 0.22], (1, 1, 0.95)), "tail1", 0.1)
    b.add(limb([(-1.8, 0.09, 0), (-2.45, 0.1, 0)], [0.22, 0.13], (1, 1, 1)), "tail2", 0.08)
    b.add(egg((1.75, 0.03, 0), (0.36, 0.28, 0.6)), "head", 0.2)
    b.add(egg((1.86, -0.12, 0), (0.24, 0.085, 0.52)), "jaw", 0.06)
    b.add(limb([(-0.55, 0.45, 0), (-0.85, 0.85, 0), (-1.02, 1.0, 0)], [0.28, 0.14, 0.03], (1.3, 1, 0.22)), "body", 0.08)
    b.add(limb([(-1.75, 0.22, 0), (-1.98, 0.42, 0)], [0.12, 0.03], (1.2, 1, 0.3)), "tail1", 0.05)
    b.add(limb([(0.95, -0.3, 0.42), (0.6, -0.42, 1.0), (0.1, -0.5, 1.45)], [0.24, 0.17, 0.03], (1.35, 0.27, 1)), "fin", 0.08, True)
    b.add(limb([(-2.35, 0.1, 0), (-2.7, 0.6, 0), (-3.12, 1.1, 0)], [0.17, 0.16, 0.03], (1.25, 1, 0.2)), "tail3", 0.06)
    b.add(limb([(-2.4, 0.06, 0), (-2.66, -0.3, 0), (-2.82, -0.5, 0)], [0.14, 0.1, 0.02], (1.25, 1, 0.2)), "tail3", 0.06)
    b.add(limb([(-1.35, -0.18, 0.12), (-1.62, -0.38, 0.32)], [0.11, 0.02], (1.3, 0.35, 1)), "tail1", 0.04, True)
    # The wide mouth.
    b.cut(egg((2.12, -0.045, 0), (0.26, 0.052, 0.47)), 0.05)
    b.cut(egg((1.86, 0.02, 0.605), (0.045, 0.04, 0.04)), 0.02, True)
    b.add(egg((1.86, 0.02, 0.572), (0.034, 0.034, 0.03)), "head", 0.006, True)

    def paint(p, n):
        q = mirror(p)
        top = smooth(-0.28, 0.02, p[:, 1] + 0.03 * noise(p, 5, 3) + 0.12 * smooth(0.9, 1.5, np.abs(p[:, 2])))
        c = mix(lin("#d5d6cc"), lin("#2f4858"), top)
        c = c * (1 + 0.2 * fbm(p, 3, 3, 8))[:, None]
        # Rows of pale spots between pale bars.
        g = 4.4 + 2.2 * smooth(0.8, 1.7, p[:, 0])
        s = np.arctan2(p[:, 1] + 0.3, np.abs(p[:, 2])) if False else p[:, 1] * 0.9 + np.abs(p[:, 2]) * 0.0
        u = np.stack([p[:, 0] * g * 0.62, (np.arctan2(q[:, 2], p[:, 1] + 0.12)) * 3.1, 0 * p[:, 0]], 1).astype(F)
        k = np.floor(u + 0.5)
        jitter = 0.3 * np.stack([noise(k.astype(F) + 0.5, 0.77, 3), noise(k.astype(F) + 0.5, 0.77, 6), 0 * p[:, 0]], 1)
        d = np.linalg.norm(u - k - jitter, axis=1)
        dots = smooth(0.0, 0.06, 0.2 + 0.09 * noise(k.astype(F) + 0.5, 0.77, 9) - d)
        bars = smooth(0.1, 0.04, np.abs((p[:, 0] * g * 0.62) % 1.0 - 0.5 + 0.06 * noise(p, 6, 4))) * 0.45
        c = mix(c, lin("#d9e0d6"), np.maximum(dots, bars) * top * 0.9)
        gill = smooth(0.022, 0.006, np.min([np.abs(p[:, 0] - x + 0.15 * p[:, 1] ** 2) for x in (1.02, 1.12, 1.22, 1.32, 1.42)], axis=0)) * smooth(0.4, 0.5, np.abs(p[:, 2])) * smooth(-0.32, -0.2, p[:, 1]) * smooth(0.28, 0.15, p[:, 1])
        c = mix(c, lin("#141c22"), 0.8 * gill)
        mouth = smooth(0.06, 0.02, np.abs(p[:, 1] + 0.045)) * smooth(1.84, 1.92, p[:, 0]) * smooth(0.2, -0.3, n[:, 0])
        c = mix(c, lin("#1a1014"), mouth)
        eye = ball(q, (1.86, 0.02, 0.59), 0.024, 0.03)
        c = mix(c, lin("#080a0c"), eye)
        return dict(rgb=c, rough=mix(0.46, 0.08, eye))

    save("whaleshark", b, ((-3.2, -0.75, -1.55), (2.3, 1.2, 1.55)), 0.03, 6500, bones, paint, 1024, 0.35, 0.16, 0.025)


# --- A herring gull, off duty -------------------------------------------------------------


def gull():
    bones = two([("body", None, (0, 0.2, 0)), ("neck", "body", (0.1, 0.25, 0)), ("head", "neck", (0.15, 0.33, 0)), ("wing", "body", (0.05, 0.25, 0.055), 1), ("wing2", "wing", (0.03, 0.26, 0.28), 1), ("leg", "body", (0.0, 0.14, 0.03), 1)])
    b = Body(lambda p: 0.0011 * ridged(p * A(0.4, 1, 1), 70, 2, 3))
    b.add(egg((0.0, 0.205, 0), (0.165, 0.075, 0.075), 0.12), "body", 0.04)
    b.add(limb([(-0.12, 0.195, 0), (-0.25, 0.185, 0)], [0.045, 0.02], (1, 0.5, 1.5)), "body", 0.03)
    b.add(limb([(0.09, 0.235, 0), (0.15, 0.315, 0)], [0.055, 0.042]), "neck", 0.04)
    b.add(egg((0.165, 0.335, 0), (0.047, 0.04, 0.037)), "head", 0.02)
    b.add(limb([(0.2, 0.332, 0), (0.255, 0.325, 0), (0.268, 0.312, 0)], [0.0145, 0.0105, 0.004], (1, 1.1, 0.7)), "head", 0.008)
    b.add(egg((0.182, 0.346, 0.03), (0.0075, 0.0075, 0.006)), "head", 0.002, True)
    b.add(limb([(0.07, 0.25, 0.05), (0.03, 0.262, 0.28)], [0.05, 0.045], (1.4, 0.2, 1)), "wing", 0.02, True)
    b.add(limb([(0.03, 0.262, 0.28), (-0.06, 0.265, 0.46), (-0.18, 0.262, 0.62)], [0.045, 0.036, 0.008], (1.4, 0.18, 1)), "wing2", 0.02, True)
    b.add(limb([(0.0, 0.15, 0.03), (0.005, 0.01, 0.032)], [0.011, 0.0055]), "leg", 0.01, True)
    b.add(limb([(0.0, 0.008, 0.032), (0.055, 0.006, 0.034)], [0.006, 0.01], (1, 0.5, 2.2)), "leg", 0.008, True)

    def paint(p, n):
        q = mirror(p)
        c = np.broadcast_to(lin("#e6e6e2"), (len(p), 3))
        wing = smooth(0.055, 0.07, np.abs(p[:, 2])) + smooth(0.25, 0.262, p[:, 1]) * smooth(0.09, 0.06, p[:, 0])
        c = mix(c, lin("#868e96"), np.clip(wing, 0, 1) * smooth(-0.2, 0.3, n[:, 1]))
        c = mix(c, lin("#17181a"), smooth(0.47, 0.5, np.abs(p[:, 2])))
        c = mix(c, lin("#d8a62c"), smooth(0.203, 0.21, p[:, 0]))
        c = mix(c, lin("#b8321e"), ball(p, (0.248, 0.315, 0), 0.006, 0.01))
        c = mix(c, lin("#c89a86"), smooth(0.13, 0.12, p[:, 1]))
        eye = ball(q, (0.184, 0.346, 0.034), 0.006, 0.0075)
        c = mix(mix(c, lin("#d8c25a"), eye), lin("#050505"), ball(q, (0.185, 0.346, 0.037), 0.003, 0.004))
        return dict(rgb=c, rough=0.6)

    save("gull", b, ((-0.3, -0.01, -0.66), (0.3, 0.4, 0.66)), 0.0055, 1800, bones, paint, 256, 0.04, 0.02, 0.004)


# --- Small things that live in tanks, packed on one texture -------------------------------


def small():
    if ONLY and "small" not in ONLY:
        return
    size = 512 if DRAFT else 1024
    at = Atlas(size)
    g = Glb()
    scale = 1.6 if DRAFT else 1
    root = [("root", None, (0, 0, 0))]

    def put(name, body, box, step, tris, rect, paint, reach=0.03, whole=True):
        m = sculpt(body, *box, step * scale, tris, None, int(size * (rect[2] - rect[0])), whole=whole)
        # How far it is along the body, so the game can make it swim.
        lo, hi = m.v[:, 0].min(), m.v[:, 0].max()
        m.c[:, 0] = (m.v[:, 0] - lo) / (hi - lo)
        at.add(m, rect, field=body.field, paint=paint, reach=reach, slide=0.0025)
        g.mesh(name, [(m, "small")])

    # A yellow tang and a banded wrasse.
    b = Body(lambda p: 0.0006 * ridged(p * A(0.3, 1, 1), 90, 2, 2))
    b.add(egg((0, 0, 0), (0.075, 0.056, 0.014)), "root")
    b.add(limb([(0.05, -0.005, 0), (0.092, -0.012, 0)], [0.018, 0.006], (1, 1, 0.6)), "root", 0.02)
    b.add(limb([(0.03, 0.045, 0), (-0.05, 0.052, 0)], [0.017, 0.012], (1, 1.5, 0.14)), "root", 0.008)
    b.add(limb([(0.01, -0.045, 0), (-0.05, -0.05, 0)], [0.012, 0.011], (1, 1.5, 0.14)), "root", 0.008)
    b.add(limb([(-0.07, 0, 0), (-0.115, 0.034, 0)], [0.009, 0.008], (1, 1, 0.3)), "root", 0.006)
    b.add(limb([(-0.07, 0, 0), (-0.115, -0.034, 0)], [0.009, 0.008], (1, 1, 0.3)), "root", 0.006)
    b.add(egg((0.055, 0.012, 0.0085), (0.0065, 0.0065, 0.004)), "root", 0.001, True)
    eye_ = lambda p, c, x, y, z, r: mix(mix(c, lin("#f0ead8"), ball(mirror(p), (x, y, z), r, r * 1.2)), lin("#050505"), ball(mirror(p), (x, y, z + r * 0.5), r * 0.62, r * 0.75))
    put("tang", b, ((-0.13, -0.08, -0.025), (0.1, 0.08, 0.025)), 0.002, 760, (0, 0, 0.3, 0.3), lambda p, n: dict(rgb=eye_(p, mix(lin("#e8b81c"), lin("#c98a10"), smooth(-0.2, 0.5, fbm(p, 40, 2, 2))), 0.055, 0.012, 0.0125, 0.0055), rough=0.4))
    b = Body(lambda p: 0.0005 * noise(p, 140, 2))
    b.add(limb([(0.08, 0, 0), (0.02, 0.002, 0), (-0.08, 0, 0)], [0.012, 0.022, 0.011], (1, 1, 0.62)), "root", 0.01)
    b.add(limb([(0.03, 0.022, 0), (-0.06, 0.02, 0)], [0.009, 0.008], (1, 1.4, 0.2)), "root", 0.006)
    b.add(limb([(-0.08, 0, 0), (-0.115, 0, 0)], [0.012, 0.019], (0.8, 1, 0.16)), "root", 0.006)
    b.add(egg((0.066, 0.007, 0.0075), (0.0045, 0.0045, 0.003)), "root", 0.001, True)
    put("wrasse", b, ((-0.14, -0.04, -0.02), (0.1, 0.04, 0.02)), 0.0016, 640, (0.3, 0, 0.55, 0.25), lambda p, n: dict(rgb=eye_(p, mix(mix(lin("#2a8f9c"), lin("#e88038"), smooth(-0.1, 0.1, np.sin(p[:, 0] * 130 + 1.5 * noise(p, 40, 2)))), lin("#e8e0d0"), smooth(0.0, -0.9, n[:, 1]) * 0.6), 0.066, 0.007, 0.0095, 0.004), rough=0.35))

    # Seahorses.
    ang = np.linspace(0, 1, 26)
    line = []
    for u in ang:
        if u < 0.5:
            line.append((0.012 * np.sin(u * 7), 0.075 - u * 0.17, 0))
        else:
            q = (u - 0.5) * 2
            a, r = q * 7.5, 0.021 * (1 - 0.72 * q)
            line.append((0.0 + 0.012 * np.sin(3.5) + 0.021 - np.cos(a) * r, -0.01 - 0.036 - np.sin(a) * r - q * 0.012, 0))
    rad = [0.011 + 0.008 * np.sin(np.pi * min(1, u * 2.1)) if u < 0.47 else 0.0085 * (1.02 - u) / 0.53 + 0.0014 for u in ang]
    b = Body(lambda p: 0.0014 * np.abs(np.sin(p[:, 1] * 330)) + 0.0004 * noise(p, 200, 1))
    b.add(limb(line, rad, (1, 1, 0.8)), "root", 0.004)
    b.add(egg((0.012, 0.088, 0), (0.017, 0.0145, 0.0105)), "root", 0.01)
    b.add(limb([(0.022, 0.086, 0), (0.05, 0.073, 0)], [0.0065, 0.0052]), "root", 0.005)
    b.add(limb([(0.004, 0.098, 0), (0.0, 0.112, 0)], [0.005, 0.0025]), "root", 0.004)
    b.add(limb([(-0.012, 0.045, 0), (-0.028, 0.03, 0)], [0.011, 0.008], (1, 1.3, 0.16)), "root", 0.004)
    b.add(egg((0.02, 0.091, 0.0085), (0.0042, 0.0042, 0.003)), "root", 0.001, True)
    put("seahorse", b, ((-0.05, -0.1, -0.02), (0.06, 0.12, 0.02)), 0.0014, 1500, (0.55, 0, 0.8, 0.25), lambda p, n: dict(rgb=eye_(p, mix(lin("#d88a2c"), lin("#8a3a18"), smooth(0.1, 0.8, np.abs(np.sin(p[:, 1] * 330))) * 0.6), 0.02, 0.091, 0.0112, 0.0036), rough=0.55))

    # Puffer, half inflated and unimpressed.
    def spikes(p):
        a, _ = cells(p, 30, 5)
        return 0.011 * np.clip(0.3 - a, 0, 1) ** 1.2 / 0.24 * smooth(0.07, 0.03, p[:, 0])

    b = Body(spikes)
    b.add(egg((0, 0, 0), (0.078, 0.066, 0.066)), "root")
    b.add(limb([(0.055, 0.005, 0), (0.09, 0.0, 0)], [0.03, 0.017]), "root", 0.03)
    b.add(limb([(0.092, 0.006, 0.0), (0.09, 0.005, 0.012)], [0.0065, 0.004]), "root", 0.004, True)
    b.add(limb([(0.09, -0.008, 0.0), (0.088, -0.007, 0.011)], [0.0065, 0.004]), "root", 0.004, True)
    b.add(limb([(-0.06, 0, 0), (-0.1, 0.002, 0), (-0.125, 0.002, 0)], [0.022, 0.01, 0.018], (1, 1, 0.4)), "root", 0.012)
    b.add(limb([(0.01, 0.0, 0.06), (-0.018, 0.004, 0.092)], [0.012, 0.019], (0.35, 1, 1)), "root", 0.006, True)
    b.add(egg((0.052, 0.026, 0.043), (0.017, 0.017, 0.013)), "root", 0.004, True)
    put("puffer", b, ((-0.15, -0.09, -0.12), (0.11, 0.09, 0.12)), 0.0028, 1100, (0, 0.3, 0.35, 0.65), lambda p, n: dict(rgb=eye_(p, mix(mix(lin("#b8933c"), lin("#f0ead8"), smooth(0.01, -0.025, p[:, 1])), lin("#4a3618"), smooth(0.16, 0.05, np.abs(cells(p, 17, 8)[0] - 0.28)) * smooth(-0.02, 0.02, p[:, 1])), 0.056, 0.028, 0.05, 0.0125), rough=0.4), 0.05)

    # Lobster, claws once strapped.
    b = Body(lambda p: 0.0014 * fbm(p, 60, 2, 3) + 0.0018 * np.clip(0.4 - cells(p, 60, 4)[0], 0, 1))
    b.add(limb([(0.07, 0.035, 0), (0.0, 0.038, 0)], [0.022, 0.03]), "root", 0.02)
    for k in range(6):
        b.add(egg((-0.028 - k * 0.0245, 0.033 - 0.0022 * k, 0), (0.0165, 0.025 - 0.0016 * k, 0.029 - 0.0022 * k), 0.3), "root", 0.004)
    for z in (0, 0.018):
        b.add(limb([(-0.17, 0.02, z * 0.5), (-0.205, 0.014, z * 1.5)], [0.012, 0.014], (1, 0.35, 0.9)), "root", 0.004, True)
    b.add(limb([(0.06, 0.03, 0.022), (0.105, 0.032, 0.06), (0.135, 0.034, 0.06)], [0.0085, 0.0105, 0.013]), "root", 0.006, True)
    b.add(egg((0.165, 0.036, 0.055), (0.038, 0.014, 0.021)), "root", 0.008, True)
    b.add(limb([(0.185, 0.037, 0.062), (0.225, 0.037, 0.05)], [0.013, 0.004], (1, 0.8, 1)), "root", 0.006, True)
    b.add(limb([(0.18, 0.037, 0.038), (0.215, 0.037, 0.04)], [0.0085, 0.003], (1, 0.8, 1)), "root", 0.005, True)
    for x in (0.045, 0.025, 0.005, -0.012):
        b.add(limb([(x, 0.025, 0.022), (x * 1.3, 0.04, 0.058), (x * 1.6, 0.0, 0.085)], [0.0055, 0.0045, 0.002]), "root", 0.004, True)
    b.add(limb([(0.09, 0.05, 0.008), (0.17, 0.095, 0.03), (0.13, 0.14, 0.06)], [0.0028, 0.0022, 0.0016]), "root", 0.003, True)
    b.add(egg((0.086, 0.047, 0.013), (0.006, 0.006, 0.006)), "root", 0.002, True)
    put("lobster", b, ((-0.23, -0.01, -0.1), (0.24, 0.15, 0.1)), 0.0028, 2000, (0.35, 0.3, 0.7, 0.65), lambda p, n: dict(rgb=mix(mix(lin("#28343e"), lin("#8a3a1e"), smooth(-0.1, 0.4, fbm(p, 26, 3, 3)) * 0.75), lin("#060606"), ball(mirror(p), (0.087, 0.048, 0.014), 0.007, 0.0085)), rough=0.36), 0.04)

    # A young green turtle.
    def plates(p):
        a, c = cells(p * A(1, 0.4, 1), 11, 7)
        top = smooth(0.05, 0.065, p[:, 1]) * smooth(0.16, 0.13, np.hypot(p[:, 0], p[:, 2] * 1.1))
        x, y = cells(p, 60, 9)
        return -0.004 * smooth(0.1, 0.0, c - a) * top - 0.0015 * smooth(0.12, 0.0, y - x) * (1 - top)

    b = Body(plates)
    b.add(egg((0, 0.05, 0), (0.17, 0.05, 0.135)), "root")
    b.add(egg((0, 0.035, 0), (0.15, 0.03, 0.115)), "root", 0.02)
    b.add(limb([(0.14, 0.05, 0), (0.2, 0.066, 0)], [0.034, 0.034]), "root", 0.02)
    b.add(egg((0.225, 0.07, 0), (0.042, 0.032, 0.03)), "root", 0.015)
    b.add(egg((0.238, 0.08, 0.0245), (0.0095, 0.0085, 0.006)), "root", 0.002, True)
    b.add(limb([(0.11, 0.04, 0.09), (0.11, 0.035, 0.18), (0.02, 0.025, 0.28)], [0.035, 0.034, 0.012], (1.25, 0.3, 1)), "root", 0.014, True)
    b.add(limb([(-0.12, 0.035, 0.07), (-0.2, 0.025, 0.12)], [0.027, 0.022], (1.2, 0.3, 1.2)), "root", 0.012, True)
    put("turtle", b, ((-0.25, -0.01, -0.3), (0.28, 0.12, 0.3)), 0.0052, 1700, (0, 0.65, 0.35, 1), lambda p, n: dict(rgb=mix(mix(mix(lin("#5f6a34"), lin("#8a6a34"), smooth(-0.3, 0.5, fbm(p, 16, 3, 3))), lin("#d8cfa0"), np.maximum(smooth(0.2, -0.5, n[:, 1]), (lambda a, c: smooth(0.16, 0.04, c - a))(*cells(p, 60, 9)) * smooth(0.14, 0.17, np.hypot(p[:, 0], p[:, 2] * 1.1)))), lin("#050505"), ball(mirror(p), (0.24, 0.081, 0.027), 0.0085, 0.01)), rough=0.42), 0.06)
    at.save(OUT, "small")
    g.save(f"{OUT}/small.glb")


for f in (penguin, crab, sealion, whaleshark, gull, small):
    if not ONLY or f.__name__ in ONLY:
        print(f.__name__, flush=True)
        f()

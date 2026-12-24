"""The big bird that will carry you: a long-legged stork of our own, white with
black flight feathers and a heavy ivory bill. You hang from its feet.

  python bird.py <output folder>

x forward, y up, z to its right. The feet hang at (−0.5, −3.4, 0): hands go there.
"""

import sys

import numpy as np
from kit import *

OUT = sys.argv[1]
SIZE = 1024
CORE = [("body", None, (0, 0, 0)), ("neck", "body", (1.0, 0.25, 0)), ("neck2", "neck", (1.7, 0.75, 0)), ("head", "neck2", (2.3, 0.95, 0)),
        ("tail", "body", (-1.25, 0.05, 0)), ("legs", "body", (-0.45, -0.45, 0)), ("feet", "legs", (-0.55, -1.95, 0))]
SIDE = [("wing", "body", (0.25, 0.4, 0.4)), ("fore", "wing", (0.45, 0.45, 1.9)), ("tip", "fore", (0.15, 0.45, 3.7))]
BONES = list(CORE)
for name, parent, at in SIDE:
    for tag, s in (("r", 1), ("l", -1)):
        BONES.append((f"{name}.{tag}", parent if parent == "body" else f"{parent}.{tag}", (at[0], at[1], at[2] * s)))
NAMES = [b[0] for b in BONES]

R_BODY = (0.0, 0.0, 0.72, 1.0)
R_WHITE, R_BLACK, R_GREY = (0.735, 0.01, 0.81, 0.99), (0.825, 0.01, 0.9, 0.99), (0.915, 0.01, 0.99, 0.99)


def body():
    b = Body()
    b.add(ellipsoid((0.0, 0, 0), (1.15, 0.52, 0.5), 0.06), "body")
    b.add(ellipsoid((0.55, 0.0, 0), (0.62, 0.5, 0.48), 0.2), "body", 0.2)
    b.add(limb([(-0.7, 0.0, 0), (-1.45, 0.08, 0)], [0.33, 0.12]), "body", 0.2)
    b.add(limb([(0.8, 0.12, 0), (1.35, 0.4, 0), (1.75, 0.75, 0)], [0.34, 0.2, 0.15]), "neck", 0.2)
    b.add(limb([(1.75, 0.75, 0), (2.1, 0.98, 0), (2.35, 0.97, 0)], [0.15, 0.135, 0.14]), "neck2", 0.1)
    b.add(ellipsoid((2.42, 0.97, 0), (0.27, 0.19, 0.17)), "head", 0.1)
    # A deep, slightly upturned bill, open a crack.
    b.add(limb([(2.6, 0.98, 0), (3.1, 0.93, 0), (3.75, 0.98, 0)], [0.115, 0.085, 0.012]), "head", 0.04)
    b.add(limb([(2.58, 0.88, 0), (3.05, 0.82, 0), (3.6, 0.9, 0)], [0.075, 0.055, 0.01]), "head", 0.02)
    b.add(ellipsoid((2.5, 1.02, 0.135), (0.052, 0.052, 0.045)), "head", 0.006, True)
    b.add(limb([(0.25, 0.38, 0.35), (0.4, 0.43, 1.0), (0.45, 0.45, 1.9)], [0.2, 0.12, 0.075]), "wing", 0.12, True)
    b.add(limb([(0.45, 0.45, 1.9), (0.35, 0.47, 2.8), (0.15, 0.45, 3.7)], [0.075, 0.07, 0.045]), "fore", 0.05, True)
    b.add(limb([(0.15, 0.45, 3.7), (-0.1, 0.45, 4.3)], [0.045, 0.02]), "tip", 0.03, True)
    # Legs together, trailing down for you.
    b.add(limb([(-0.4, -0.3, 0.14), (-0.45, -0.85, 0.13)], [0.2, 0.09]), "legs", 0.12, True)
    b.add(limb([(-0.45, -0.85, 0.13), (-0.55, -1.95, 0.11)], [0.075, 0.062]), "legs", 0.05, True)
    b.add(ellipsoid((-0.55, -1.95, 0.11), (0.085, 0.085, 0.08)), "legs", 0.03, True)
    b.add(limb([(-0.55, -1.95, 0.11), (-0.5, -3.15, 0.1)], [0.06, 0.052]), "feet", 0.03, True)
    for a, l in ((0.0, 0.42), (0.7, 0.34), (-0.7, 0.34), (3.14, 0.22)):
        d = np.array((np.cos(a), -0.45, np.sin(a)))
        b.add(limb([(-0.5, -3.15, 0.1), tuple(np.array((-0.5, -3.15, 0.1)) + d * l), tuple(np.array((-0.5, -3.3, 0.1)) + d * l * 1.5)], [0.052, 0.045, 0.014]), "feet", 0.02, True)

    def detail(p):
        z = np.abs(p[:, 2])
        plume = ridged(np.stack([p[:, 0] * 5, p[:, 1] * 15, p[:, 2] * 15], 1), 1, 3, 4) * 0.004 + fbm(p, 5, 2, 3) * 0.012 + scallops(p) * 0.007
        horn = np.maximum(smooth(2.55, 2.62, p[:, 0]), smooth(-0.8, -0.95, p[:, 1]))
        scale = ridged(p * (4, 26, 4), 1, 1, 2) * 0.004 * smooth(-0.9, -1.1, p[:, 1])
        return plume * (1 - horn) * smooth(4, 3.4, z) + scale

    b.detail = detail
    return b


def scallops(p):
    """Small feathers lying over each other, from head to tail. 0 at the edge of each, 1 on its back."""
    a = np.arctan2(p[:, 2], p[:, 1] - 0.1)
    u = p[:, 0] * 7.5
    row = np.floor(u)
    v = a * 6.5 + (row % 2) * 0.5
    f, g = u - row, v - np.floor(v) - 0.5
    return np.clip(1 - np.abs((1 - f) - 1.6 * g * g) * 1.3, 0, 1)


def paint(p, n):
    x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
    streak = fbm(p * (6, 24, 24), 1, 3, 2)[:, None]
    rgb = np.tile(lin("#ece6da"), (len(p), 1)) * (0.9 + 0.14 * streak)
    rgb = mix(rgb, lin("#cdbfa8"), smooth(0.1, -0.5, y) * 0.5)
    rgb = rgb * (0.86 + 0.18 * scallops(p))[:, None]
    neck = smooth(1.9, 2.15, x + 0.06 * streak[:, 0]) * smooth(2.62, 2.56, x)
    rgb = mix(rgb, lin("#1c1d22"), neck * 0.0)
    face = smooth(2.38, 2.44, x + 0.03 * streak[:, 0]) * smooth(2.66, 2.6, x)
    rgb = mix(rgb, mix(lin("#7d2f22"), lin("#b4604a"), np.clip(0.5 + fbm(p, 26, 3, 3) * 0.7, 0, 1)), face)
    bill = smooth(2.58, 2.64, x)
    horn = mix(lin("#3c3227"), lin("#d9c08a"), np.clip(smooth(2.6, 3.1, x) * 0.9 + 0.15 * fbm(p * (3, 30, 30), 1, 2, 5), 0, 1))
    rgb = mix(rgb, horn, bill)
    leg = smooth(-0.78, -0.95, y)
    rgb = mix(rgb, mix(lin("#9a3b2c"), lin("#6b2a22"), np.clip(0.5 + fbm(p, 9, 2, 6), 0, 1)), leg)
    eye = np.linalg.norm(np.stack([x - 2.5, y - 1.02, z - 0.155], 1), axis=1)
    rgb = mix(rgb, lin("#e8d9a0"), smooth(0.056, 0.05, eye))
    rgb = mix(rgb, lin("#080808"), smooth(0.034, 0.029, np.hypot(x - 2.51, y - 1.025)) * (eye < 0.07))
    rough = np.where(eye < 0.052, 0.1, 0.85 - 0.4 * np.maximum(bill, leg))
    return {"rgb": np.clip(rgb, 0, 1), "rough": rough, "thin": 0}


def feather(a, along, face, long, wide, r, w, bend=0.12):
    """One feather: a slim leaf shape, vane either side of the quill."""
    along = along / np.linalg.norm(along)
    side = np.cross(face, along)
    side /= np.linalg.norm(side)
    up = np.cross(along, side)
    T = np.array([0, 0.25, 0.6, 0.88, 1.0])
    W = np.array([0.35, 0.85, 1.0, 0.75, 0.12])
    V, U = [], []
    for t, k in zip(T, W):
        c = a + along * long * t - up * bend * long * t * t
        for s in (-1, 0, 1):
            V.append(c + side * s * wide * k * 0.5 - up * abs(s) * wide * 0.09)
            U.append((r[0] + (r[2] - r[0]) * (0.5 + 0.5 * s * k), 1 - (r[1] + (r[3] - r[1]) * t)))
    t = []
    for i in range(4):
        for j in range(2):
            q = i * 3 + j
            t += [(q, q + 1, q + 4), (q, q + 4, q + 3)]
    m = Mesh(V, t, U)
    m.w = np.tile(w, (len(V), 1)).astype(F)
    if m.n[:, 1].mean() * up[1] < 0:
        m.n = -m.n
    return m


def feathers():
    out = []
    up = np.array((0, 1.0, 0))
    B = {b[0]: np.array(b[2], float) for b in BONES}

    def weight(z, tag):
        w = np.zeros(len(NAMES))
        a = smooth(1.6, 2.2, z)
        c = smooth(3.4, 3.9, z)
        w[NAMES.index(f"wing.{tag}")] = 1 - a
        w[NAMES.index(f"fore.{tag}")] = a * (1 - c)
        w[NAMES.index(f"tip.{tag}")] = a * c
        return w

    for tag, s in (("r", 1), ("l", -1)):
        z0 = np.array([0.35, 1.0, 1.9, 2.8, 3.7, 4.3])
        spine = lambda z: np.array((np.interp(z, z0, [0.25, 0.4, 0.45, 0.35, 0.15, -0.1]), 0.44, z))
        # Flight feathers: long black fingers at the tip, then the trailing edge.
        for i in range(25):
            z = 0.55 + 3.75 * (i / 24) ** 0.92
            fan = np.clip((z - 3.1) / 1.2, 0, 1)
            d = np.array((-1.0 + 0.95 * fan**1.5, -0.02, 0.05 + 1.0 * fan))
            long = np.interp(z, [0.5, 2, 3.3, 3.9, 4.3], [1.35, 1.5, 1.75, 1.95, 1.7])
            a = spine(z) + (0, -0.03 + 0.002 * i, 0)
            out.append(feather(a * (1, 1, s), d * (1, 1, s), up, long, 0.36, R_BLACK, weight(z, tag), 0.08 + 0.06 * fan))
        for row, (n, long, y, r) in enumerate(((19, 0.95, 0.02, R_WHITE), (15, 0.62, 0.06, R_WHITE))):
            for i in range(n):
                z = 0.45 + 3.5 * i / (n - 1)
                fan = np.clip((z - 3.0) / 1.3, 0, 1)
                d = np.array((-1.0 + 0.7 * fan, -0.03, 0.05 + 0.7 * fan))
                a = spine(z) + (0.06, y, 0)
                out.append(feather(a * (1, 1, s), d * (1, 1, s), up, long, 0.34, r if z < 3.4 or row else R_GREY, weight(z, tag), 0.1))
    w = np.zeros(len(NAMES))
    w[NAMES.index("tail")] = 1
    for i in range(11):
        a = (i - 5) / 5
        out.append(feather(np.array((-1.2, 0.08 - 0.01 * abs(i - 5), a * 0.12)), np.array((-1, -0.04, a * 0.55)), up, 1.15, 0.3, R_WHITE if i % 2 else R_GREY, w))
    return out


def main():
    b = body()
    v, t = mesh_field(b.field, (-1.8, -3.8, -4.6), (3.9, 1.4, 4.6), 0.03, 4600)
    vm, idx, uv = unwrap(np.where(v[:, :1] > 1.95, (v - (2.4, 0.95, 0)) * 2.3 + (2.4, 0.95, 0), v), t, SIZE)
    m = Mesh(v[vm], idx, uv, gradient(b.base, v[vm]))
    m.w = b.weights(m.v, NAMES, 0.06)
    A = Atlas(SIZE)
    A.add(m, R_BODY, field=b.field, paint=paint)
    # Feathers: quill, barbs, a few splits.
    y, x = np.mgrid[0:1:1024j, 0:1:80j]
    q = np.stack([x.ravel(), y.ravel(), 0 * x.ravel()], 1).astype(F)
    barb = ridged(np.stack([q[:, 0] * 0, q[:, 1] * 60 + np.abs(q[:, 0] - 0.5) * 26, q[:, 0] * 0], 1), 1, 2, 3).reshape(x.shape)
    quill = np.exp(-(((x - 0.5) / 0.05) ** 2))
    for r, dark, pale in ((R_WHITE, "#b9ac96", "#f1ebdf"), (R_BLACK, "#0f1013", "#33343c"), (R_GREY, "#4d4843", "#a59d92")):
        x0, y0, x1, y1 = [int(round(k * SIZE)) for k in r]
        tone = np.clip(0.55 + 0.2 * barb + 0.25 * (1 - y), 0, 1)
        c = mix(lin(dark), lin(pale), tone.ravel()).reshape(*x.shape, 3)
        c = c * (1 - 0.25 * quill[..., None]) + quill[..., None] * 0.12
        fit = lambda im: np.asarray(Image.fromarray(im.astype(F)).resize((x1 - x0, y1 - y0), Image.BILINEAR))
        for k in range(3):
            A.a[y0:y1, x0:x1, k] = fit(c[..., k])
        A.b[y0:y1, x0:x1] = (0.5, 0.5, 0.7, 1)
        A.b[y0:y1, x0:x1, 0] = fit(0.5 + 0.1 * np.sign(x - 0.5) * (1 - quill))
        A.done[y0:y1, x0:x1] = True
    save_maps(OUT, "bird", spread_out(A.a, A.done), spread_out(A.b, A.done))
    g = Gltf()
    f = join(*feathers())
    g.mesh("bird", [(m, "bird"), (f, "bird")], BONES)
    g.save(f"{OUT}/bird.glb")
    print("bird", len(m.t), "+", len(f.t))


main()

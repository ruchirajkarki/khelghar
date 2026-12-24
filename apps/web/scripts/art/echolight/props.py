"""What grows in the caves: dripstone, straws, curtains, crystals, moss,
mushrooms, roots, bones, and rubble.

Dripstone and rubble carry no texture of their own: the game lays the cave's
photographed rock over them (materials "stone"). The rest share one texture
("props"). Rubble is thinned from CC0 scans by Poly Haven.

  python props.py <output folder> <folder of scans>
"""

import glob
import sys

import numpy as np
import trimesh
from scipy import ndimage
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from sculpt import *

OUT, SCANS = sys.argv[1:3]
SIZE = 1024
A = lambda *v: np.array(v, F)
g = Gltf()
at = Atlas(SIZE)


def occlusion(f, v, n, reach):
    o = np.zeros(len(v), F)
    for k, h in enumerate((0.15, 0.4, 0.8)):
        o += np.clip(h * reach - f(v + n * h * reach), 0, None) / (h * reach) * (0.5, 0.35, 0.25)[k]
    return np.clip(1 - o, 0.25, 1)


def stone(name, field, lo, hi, step, faces, reach=0.25):
    v, t = mesh_field(field, lo, hi, step, faces)
    n = gradient(field, v, step * 0.4)
    m = Mesh(v, t, None, n, None, occlusion(field, v, n, reach))
    print(name, len(m.t))
    g.mesh(name, [(m, "stone")])


# --- Dripstone: hangs from y = 0 ------------------------------------------------


def drip_field(tall, wide, seed, lean=0.05, arms=()):
    def f(p):
        y = -p[:, 1]
        u = np.clip(y / tall, -0.2, 1.05)
        bx = lean * tall * u**2 + 0.05 * wide * np.sin(u * 7 + seed)
        bz = 0.04 * wide * np.cos(u * 5 + seed * 2)
        x, z = p[:, 0] - bx, p[:, 2] - bz
        a = np.arctan2(z, x)
        r = np.hypot(x, z)
        body = wide * ((1 - np.clip(u, 0, 1)) ** 1.18 * 0.84 + 0.055)
        flare = wide * 0.75 * np.exp(-np.clip(y, 0, None) / (0.13 * tall))
        # Ledges where it grew in pulses, and flutes where the water ran.
        rib = 0.085 * wide * (0.5 + 0.5 * np.sin(u * 33 + 2 * np.sin(u * 9 + seed) + 0.7 * np.sin(a * 2 + seed))) ** 2.4 * (1.05 - np.clip(u, 0, 1))
        flute = 0.055 * wide * np.cos(a * 7 + seed + 1.2 * np.sin(u * 6)) * smooth(0.0, 0.3, u) * (1 - u * 0.7)
        d = (r - body - flare - rib - flute) * 0.72
        d = np.maximum(d, y - tall)
        d = np.maximum(d, -y - 0.12)
        for ax, az, t2, w2 in arms:
            uu = np.clip(y / t2, 0, 1)
            rr = np.hypot(p[:, 0] - ax, p[:, 2] - az)
            e = (rr - w2 * ((1 - uu) ** 1.1 * 0.85 + 0.07) - w2 * 0.6 * np.exp(-np.clip(y, 0, None) / (0.12 * t2))) * 0.75
            e = np.maximum(e, y - t2)
            e = np.maximum(e, -y - 0.12)
            h = np.maximum(0.12 - np.abs(d - e), 0) / 0.12
            d = np.minimum(d, e) - h * h * 0.03
        return d - fbm(p, 3.2 / wide, 3, int(seed * 7)) * 0.022 * wide

    return f


R = 0.62
stone("drip_a", drip_field(2.6, 0.4, 1.0, arms=[(0.36, 0.1, 1.1, 0.17)]), (-R, -2.75, -R), (R + 0.2, 0.1, R), 0.032, 900)
stone("drip_b", drip_field(1.6, 0.3, 4.0, 0.03, [(-0.26, 0.1, 0.8, 0.13), (0.2, -0.22, 0.55, 0.12)]), (-R, -1.75, -R), (R, 0.1, R), 0.026, 760)
stone("drip_c", drip_field(0.9, 0.17, 7.0, -0.04), (-0.4, -1, -0.4), (0.4, 0.1, 0.4), 0.018, 340)


def mound_field(tall, wide, seed):
    """A stalagmite: blunt, stacked, spreading at the foot. Stands on y = 0."""

    def f(p):
        y = p[:, 1]
        u = np.clip(y / tall, -0.1, 1)
        a = np.arctan2(p[:, 2], p[:, 0])
        r = np.hypot(p[:, 0] - 0.05 * wide * np.sin(u * 5 + seed), p[:, 2])
        step_ = 0.5 + 0.5 * np.sin(u * 21 + np.sin(a * 2 + seed) * 0.8)
        body = wide * (0.72 * (1 - np.clip(u, 0, 1) ** 2.2) ** 0.75 * (1 - 0.45 * u) + 0.75 * np.exp(-np.clip(y, 0, None) / (0.14 * tall)))
        d = (r - body - 0.09 * wide * step_**2 - 0.045 * wide * np.cos(a * 9 + 2 * np.sin(u * 7))) * 0.72
        d = np.maximum(d, -y - 0.15)
        return d - fbm(p, 3 / wide, 3, int(seed * 5)) * 0.03 * wide

    return f


stone("mound_a", mound_field(1.7, 0.4, 2.0), (-0.95, -0.12, -0.95), (0.95, 1.8, 0.95), 0.036, 820)
stone("mound_b", mound_field(0.75, 0.34, 5.0), (-0.85, -0.12, -0.85), (0.85, 0.95, 0.85), 0.03, 520)


def column(p):
    """Where a stalactite met its stalagmite. 4 tall, waist in the middle."""
    u = (p[:, 1] + 2) / 4
    a = np.arctan2(p[:, 2], p[:, 0])
    r = np.hypot(p[:, 0] - 0.07 * np.sin(u * 6), p[:, 2] - 0.05 * np.cos(u * 5))
    w = 0.27 + 0.62 * np.abs(u - 0.5) ** 2.6 * 5 + 0.05 * np.sin(u * 26 + np.sin(a * 2)) ** 2
    w = w + 0.05 * np.cos(a * 8 + 1.5 * np.sin(u * 9)) + 0.02 * np.cos(a * 17 + u * 8)
    d = (r - w) * 0.62
    d = np.maximum(d, np.abs(p[:, 1]) - 2.1)
    return d - fbm(p, 5, 3, 9) * 0.014


stone("column", column, (-1.35, -2.15, -1.35), (1.35, 2.15, 1.35), 0.055, 1500, 0.4)

# Soda straws: hollow, glassy, each with a drop on its way.
rng = np.random.default_rng(6)
parts = []
for i in range(12):
    a, r = rng.uniform(0, 6.28), 0.42 * rng.random() ** 0.6
    L, w = rng.uniform(0.35, 1.25), rng.uniform(0.013, 0.021)
    x, z = np.cos(a) * r, np.sin(a) * r
    lean = rng.normal(0, 0.012, 2)
    pts = [(x + lean[0] * u * L, 0.06 - u * L, z + lean[1] * u * L) for u in np.linspace(0, 1, 5)]
    parts.append(tube(pts, w * np.array([1.9, 1.12, 1, 1.06, 0.95]), 4))
    parts.append(tube([(pts[-1][0], pts[-1][1] + 0.004, pts[-1][2]), (pts[-1][0], pts[-1][1] - w * 0.9, pts[-1][2]), (pts[-1][0], pts[-1][1] - w * 1.9, pts[-1][2])], [w * 0.95, w * 1.0, w * 0.15], 4))
m = join(*parts)
m.shade[:] = 1
m.thin = 0.75
g.mesh("straws", [(m, "stone")])
print("straws", len(m.t))


def drape(name, wide, tall, seed):
    """A curtain of calcite: a thin folded sheet hanging along a line."""
    n, k = 34, 7
    V, sh = [], []
    for side in (1, -1):
        for i in range(n):
            u = i / (n - 1)
            x = (u - 0.5) * wide
            for j in range(k):
                v = j / (k - 1)
                hem = tall * (0.55 + 0.45 * np.sin(u * 3.0 + seed) ** 2) * (0.35 + 0.65 * np.sin(np.pi * np.clip(u * 0.96 + 0.02, 0, 1)) ** 0.5)
                hem += 0.05 * np.sin(u * 41 + seed) * tall
                fold = (0.05 + 0.13 * v) * np.sin(u * 23 + seed + 0.9 * np.sin(u * 7)) + 0.05 * np.sin(u * 51 + seed)
                thick = 0.035 * (1 - 0.55 * v) + 0.12 * np.exp(-v * 9)
                V.append((x + 0.03 * np.cos(u * 23) * v, 0.08 - v * hem, fold * tall * 0.55 + side * thick))
                sh.append(1.0 - 0.45 * np.exp(-v * 7))
    T = []
    for s in range(2):
        b0 = s * n * k
        for i in range(n - 1):
            for j in range(k - 1):
                a, b_, c, d = b0 + i * k + j, b0 + i * k + j + 1, b0 + (i + 1) * k + j + 1, b0 + (i + 1) * k + j
                T += [(a, b_, c), (a, c, d)] if s == 0 else [(a, c, b_), (a, d, c)]
    for i in range(n - 1):
        a, b_ = i * k + k - 1, (i + 1) * k + k - 1
        c, d = n * k + b_, n * k + a
        T += [(a, d, c), (a, c, b_)]
    m = Mesh(np.array(V), T, None, None, None, sh, 0.7)
    print(name, len(m.t))
    g.mesh(name, [(m, "stone")])


drape("curtain_a", 2.2, 1.5, 1.0)
drape("curtain_b", 1.4, 0.95, 3.4)

# --- Rubble, from scans -----------------------------------------------------------

for i, (path, faces) in enumerate(zip(["namaqualand_boulder_02", "rock_07", "namaqualand_boulder_04", "rock_09", "namaqualand_boulder_06"], [620, 460, 520, 380, 420])):
    s = trimesh.load(f"{SCANS}/{path}/{path}.gltf", force="mesh", process=True)
    # Scans are open underneath and split along uv seams: fill them solid and skin that anew.
    size = np.ptp(s.vertices, 0).max()
    pitch = size / 52
    spots = trimesh.sample.sample_surface(s, 120000, seed=1)[0]
    low = spots.min(0) - pitch * 5
    n = np.ceil((np.ptp(spots, 0) + pitch * 10) / pitch).astype(int)
    solid = np.zeros(n, bool)
    solid[tuple(((spots - low) / pitch).astype(int).T)] = True
    solid = ndimage.binary_closing(solid, iterations=3)
    for axis in range(3):
        solid |= np.stack([ndimage.binary_fill_holes(k) for k in np.moveaxis(solid, axis, 0)], 0).transpose(np.argsort([axis] + [q for q in range(3) if q != axis]))
    soft = ndimage.gaussian_filter(solid.astype(F), 1.1)
    v, t, _, _ = marching_cubes(soft, 0.5, spacing=(pitch,) * 3)
    v, t = biggest((v + low + pitch / 2).astype(F), t[:, ::-1].astype(np.int64))
    while len(t) > faces * 1.05:
        before = len(t)
        v, t = fast_simplification.simplify(v.astype(F), t.astype(np.int32), target_reduction=1 - faces / len(t), agg=5)
        if len(t) == before:
            break
    # Back onto the scan itself, for its broken edges.
    near, which = cKDTree(spots).query(v)
    v = np.where((near < pitch * 1.6)[:, None], spots[which], v).astype(F)
    if trimesh.Trimesh(v, t, process=False).volume < 0:
        t = t[:, ::-1]
    v = v - (v.max(0) + v.min(0)) / 2
    v = v / np.ptp(v, 0).max() * 1.6
    v[:, 1] -= v[:, 1].min() * 0.72
    n = normals(v, t)
    m = Mesh(v, t, None, n, None, np.clip(0.45 + 0.6 * smooth(-0.1, 0.4, v[:, 1]), 0, 1))
    print("rubble", i, len(m.t))
    g.mesh(f"rubble_{i}", [(m, "stone")])


def loose(p):
    """The stone that hangs by a crack: a broken-off plug of the roof."""
    d = ellipsoid((0, -0.02, 0), (0.42, 0.56, 0.4))(p)
    r2 = np.random.default_rng(12)
    for _ in range(16):
        q = r2.normal(0, 1, 3)
        q /= np.linalg.norm(q)
        h = p @ q.astype(F) - (0.33 + 0.13 * r2.random())
        k = np.maximum(0.03 - np.abs(d - h), 0) / 0.03
        d = np.maximum(d, h) + k * k * 0.0075
    return d - fbm(p, 6, 4, 2) * 0.014 + smooth(0.5, 0.9, ridged(p, 3.1, 2, 5)) * 0.018


stone("stone", loose, (-0.5, -0.65, -0.5), (0.5, 0.65, 0.5), 0.02, 640)

# --- Things with a texture of their own ---------------------------------------------

C = {k: lin(v) for k, v in dict(
    cap="#cdb493", cap2="#8d6a45", gill="#d9c7a8", stem="#c9b494", bark="#6a503a", bark2="#3b2b20", wood="#a98a63",
    bone="#cfc0a0", bone2="#8b7552", dirt="#4e3d2c", quartz="#f2dcd6", quartz2="#d9a79c",
).items()}


def toadstool(p, x, z, h, r, tilt):
    q = p - A(x, 0, z)
    q = np.stack([q[:, 0] - tilt * q[:, 1] ** 2, q[:, 1], q[:, 2]], 1)
    rad = np.hypot(q[:, 0], q[:, 2])
    a = np.arctan2(q[:, 2], q[:, 0])
    u = np.clip(q[:, 1] / h, 0, 1)
    stem_ = np.maximum(rad - (0.034 + 0.03 * np.exp(-u * 7)) * (r / 0.24), np.abs(q[:, 1] - h * 0.5) - h * 0.5 - r * 0.42)
    # A thin bell, domed above, gilled below.
    y = q[:, 1] - h
    dome = r * 0.62 * np.sqrt(np.clip(1 - (rad / r) ** 2, 0, 1)) + 0.02 * np.exp(-((rad / 0.05) ** 2))
    under = dome - 0.05 - 0.1 * r * smooth(0, r, rad) * 0 - 0.045 * smooth(r, 0, rad)
    gill = 0.012 * np.cos(a * 34) * smooth(0.04, 0.09, rad)
    cap_ = np.maximum(np.maximum(y - dome, under + gill - y - 0.012), rad - r) * 0.7
    k = np.maximum(0.03 - np.abs(stem_ - cap_), 0) / 0.03
    return np.minimum(stem_, cap_) - k * k * 0.0075, cap_ < stem_, rad / r, a, y - dome


CAPS = [(0, 0, 0.62, 0.25, 0.1), (0.27, 0.12, 0.4, 0.18, 0.35), (-0.24, 0.08, 0.31, 0.15, -0.4), (0.06, -0.22, 0.24, 0.115, 0.2), (-0.1, 0.24, 0.17, 0.08, -0.2)]


def shrooms(p):
    d = np.min([toadstool(p, *c)[0] for c in CAPS], 0)
    base = ellipsoid((0, -0.05, 0), (0.36, 0.1, 0.32))(p)
    k = np.maximum(0.06 - np.abs(d - base), 0) / 0.06
    return np.minimum(d, base) - k * k * 0.015 - fbm(p, 22, 2, 4) * 0.0025


def paint_shrooms(p, n):
    all_ = [toadstool(p, *c) for c in CAPS]
    i = np.argmin([q[0] for q in all_], 0)
    take = lambda k: np.choose(i, [q[k] for q in all_])
    iscap, rr, a, top = take(1), take(2), take(3), take(4)
    fib = fbm(p, (40, 4, 40), 3, 3)
    rgb = mix(C["stem"], C["cap2"], np.clip(0.2 + fib * 0.3, 0, 1))
    line = 0.5 + 0.5 * np.cos(a * 34)
    cap_ = mix(C["cap2"], C["cap"], np.clip(rr * 1.1 + fbm(p, 14, 2, 8) * 0.2 - line * smooth(0.4, 1, rr) * 0.25, 0, 1))
    low = n[:, 1] < -0.05
    cap_ = np.where(low[:, None], mix(C["gill"], C["cap2"], line * 0.5), cap_)
    rgb = np.where(iscap[:, None], cap_, rgb)
    dirt = smooth(0.05, -0.02, p[:, 1])
    return {"rgb": mix(rgb, C["dirt"], dirt), "rough": np.where(iscap & ~low, 0.3, 0.65), "thin": np.where(iscap, 0.75, 0.3) * (1 - dirt)}


def solid(name, field, lo, hi, step, faces, rect, paint, reach=0.08, tex=512, whole=True):
    v, t = mesh_field(field, lo, hi, step, faces, whole)
    src, t2, uv = unwrap(v, t, tex, 3)
    n = gradient(field, v, step * 0.5)
    m = at.add(Mesh(v[src], t2, uv, n[src]), rect, field=field, paint=paint, reach=reach)
    return m


m = solid("mushrooms", shrooms, (-0.5, -0.08, -0.42), (0.55, 0.88, 0.45), 0.0125, 1000, (0, 0, 0.36, 0.36), paint_shrooms)
print("mushrooms", len(m.t))
g.mesh("mushrooms", [(m, "props")])

# A root through the roof, bent to a bar: worn smooth where bats hang.
ROOT = Body()
ROOT.add(limb([(-0.72, 1.05, 0.08), (-0.66, 0.5, 0.02), (-0.5, 0.13, 0.0), (-0.2, 0.0, 0.0), (0.12, -0.02, 0.0), (0.44, 0.06, 0.0), (0.62, 0.36, 0.02), (0.72, 1.05, 0.08)], [0.15, 0.105, 0.092, 0.078, 0.076, 0.083, 0.095, 0.14]), "r", 0.03)
for pts, rr in (
    ([(-0.52, 0.16, 0), (-0.72, -0.05, 0.08), (-0.76, -0.38, 0.12), (-0.7, -0.62, 0.1)], [0.055, 0.036, 0.02, 0.005]),
    ([(0.5, 0.12, 0), (0.7, -0.06, -0.06), (0.86, -0.3, -0.05)], [0.05, 0.03, 0.006]),
    ([(0.1, -0.02, 0), (0.17, -0.2, 0.05), (0.12, -0.46, 0.07)], [0.034, 0.022, 0.005]),
    ([(-0.66, 0.5, 0.02), (-0.9, 0.4, 0.1), (-1.02, 0.16, 0.12)], [0.055, 0.032, 0.006]),
    ([(0.62, 0.36, 0.02), (0.5, 0.62, 0.12), (0.3, 1.05, 0.16)], [0.06, 0.055, 0.075]),
):
    ROOT.add(limb(pts, rr), "r", 0.045)


def bark(p):
    along = np.stack([p[:, 0] * 3 + p[:, 1] * 3, p[:, 2] * 17 + p[:, 1] * 6 * np.sign(p[:, 0]), p[:, 1] * 15 - p[:, 0] * 2], 1)
    worn = np.exp(-((p[:, 0] / 0.3) ** 2)) * smooth(0.2, 0.05, np.abs(p[:, 1]))
    return ridged(along, 1.0, 4, 6) * 0.0125 * (1 - worn * 0.75) + fbm(p, 9, 2, 2) * 0.012


ROOT.detail = bark


def paint_root(p, n):
    b_ = bark(p)
    worn = np.exp(-((p[:, 0] / 0.3) ** 2)) * smooth(0.25, 0.05, np.abs(p[:, 1]))
    rgb = mix(C["bark2"], C["bark"], np.clip(0.45 + b_ * 38, 0, 1))
    rgb = mix(rgb, C["wood"], worn * 0.7)
    return {"rgb": rgb, "rough": 0.88 - worn * 0.35, "thin": 0.0}


m = solid("perch", ROOT.field, (-1.15, -0.72, -0.25), (1.0, 1.0, 0.35), 0.0175, 1200, (0.36, 0, 0.78, 0.42), paint_root)
print("perch", len(m.t))
g.mesh("perch", [(m, "props")])

# What the snag left: a small skull, a spine, ribs, long bones, half in the silt.
BONE = Body()
for i in range(13):
    x = -0.55 + i * 0.1
    y = 0.1 + 0.05 * np.sin(i * 0.5)
    BONE.add(ellipsoid((x, y, 0), (0.04, 0.036, 0.04)), "r", 0.012)
    BONE.add(limb([(x, y, 0), (x - 0.03, y + 0.085, 0)], [0.018, 0.009]), "r", 0.012)
for i in range(8):
    x = -0.42 + i * 0.1
    s_ = np.sin(np.pi * (0.24 + 0.62 * i / 7))
    BONE.add(limb([(x, 0.12, 0.03), (x + 0.02, 0.13 + 0.1 * s_, 0.2 * s_), (x + 0.05, 0.02 + 0.06 * s_, 0.34 * s_), (x + 0.09, -0.12, 0.32 * s_)], [0.017, 0.016, 0.0145, 0.012]), "r", 0.012, i not in (2, 5))
BONE.add(ellipsoid((0.93, 0.13, 0.05), (0.17, 0.115, 0.115)), "r", 0.02)
BONE.add(limb([(1.0, 0.1, 0.05), (1.26, 0.055, 0.06)], [0.075, 0.034]), "r", 0.05)
BONE.add(limb([(0.98, 0.1, 0.15), (1.12, 0.07, 0.13)], [0.016, 0.016]), "r", 0.02)
BONE.add(limb([(0.86, -0.02, 0.24), (1.08, -0.03, 0.2), (1.22, -0.015, 0.13)], [0.03, 0.022, 0.018]), "r", 0.02)
for a_, b_ in (((-0.7, 0.03, 0.36), (-0.2, 0.02, 0.52)), ((0.3, 0.01, -0.42), (0.75, 0.03, -0.3)), ((-0.6, 0.02, -0.3), (-0.95, 0.03, -0.1))):
    BONE.add(limb([a_, tuple(np.add(a_, b_) / 2 + (0, 0.012, 0)), b_], [0.026, 0.018, 0.026]), "r", 0.02)
    for e in (a_, b_):
        for dz in (0.018, -0.018):
            BONE.add(ellipsoid(np.add(e, (0, 0, dz)), (0.032, 0.03, 0.026)), "r", 0.014)
BONE.cut(ellipsoid((1.02, 0.155, 0.14), (0.05, 0.042, 0.045)), 0.012)
BONE.cut(ellipsoid((1.02, 0.155, -0.04), (0.05, 0.042, 0.045)), 0.012)
BONE.cut(ellipsoid((1.265, 0.075, 0.06), (0.03, 0.018, 0.02)), 0.008)
BONE.detail = lambda p: fbm(p, 16, 3, 3) * 0.004 - smooth(0.55, 0.9, ridged(p, 13, 2, 7)) * 0.004


def paint_bone(p, n):
    stain = np.clip(0.35 + fbm(p, 5, 4, 5) * 0.6 + smooth(0.08, -0.04, p[:, 1]) * 0.6, 0, 1)
    rgb = mix(C["bone"], C["bone2"], stain)
    rgb = mix(rgb, C["dirt"], smooth(0.02, -0.05, p[:, 1]) * 0.8 + smooth(0.6, 1.0, ridged(p, 13, 2, 7)) * 0.35)
    return {"rgb": rgb, "rough": 0.62 + stain * 0.25, "thin": 0.05}


m = solid("bones", BONE.field, (-1.05, -0.1, -0.5), (1.35, 0.36, 0.6), 0.0145, 1700, (0, 0.44, 0.52, 0.96), paint_bone, whole=False)
print("bones", len(m.t))
g.mesh("bones", [(m, "props")])

# Quartz: six sides, never equal, striped across, with veils inside.
h_, w_ = int(0.42 * SIZE), int(0.42 * SIZE)
X, Y = np.meshgrid(np.arange(w_) / w_, np.arange(h_) / h_)
q = np.stack([X.ravel() * 6, Y.ravel() * 3, np.zeros(X.size)], 1).astype(F)
stripe = ridged(q * (0.25, 26, 1), 1.0, 3, 3).reshape(h_, w_)
veil = smooth(0.1, 0.9, fbm(q, (1.1, 1.6, 1), 5, 8)).reshape(h_, w_)
crack = smooth(1.35, 1.6, ridged(q, 1.0, 4, 21)).reshape(h_, w_)
rgb = mix(np.broadcast_to(C["quartz"], (h_, w_, 3)), C["quartz2"], np.clip(0.75 * Y + 0.2 * veil, 0, 1)[..., None][..., 0])
rgb = rgb * (0.72 + 0.35 * veil + 0.25 * crack)[..., None]
gy, gx = np.gradient(stripe * 0.6 + crack * 0.6)
x0, y0 = int(0.54 * SIZE), int(0.5 * SIZE)
at.a[y0 : y0 + h_, x0 : x0 + w_] = np.concatenate([np.clip(rgb, 0, 1), np.clip(0.95 - veil * 0.4, 0, 1)[..., None]], -1)
at.b[y0 : y0 + h_, x0 : x0 + w_] = np.stack([0.5 - np.clip(gx, -0.3, 0.3), 0.5 + np.clip(gy, -0.3, 0.3), 0.07 + 0.2 * veil, 0.55 + 0.45 * (1 - Y)], -1)
at.done[y0 : y0 + h_, x0 : x0 + w_] = True


def crystal(seed, count, tall):
    r2 = np.random.default_rng(seed)
    out = []
    for i in range(count):
        lean = 0 if i == 0 else r2.uniform(0.25, 1.05)
        turn = 2 * np.pi * i / max(1, count - 1) + r2.uniform(-0.3, 0.3)
        L = tall if i == 0 else tall * r2.uniform(0.3, 0.8)
        w = L * r2.uniform(0.1, 0.15)
        ang = np.arange(6) * np.pi / 3 + r2.uniform(-0.12, 0.12, 6)
        rad = w * r2.uniform(0.82, 1.16, 6)
        up = A(np.sin(lean) * np.cos(turn), np.cos(lean), np.sin(lean) * np.sin(turn))
        sx = np.cross(up, [0.3, 0.1, 1.0]); sx /= np.linalg.norm(sx)
        sz = np.cross(sx, up)
        ring = lambda y, s: np.array([up * y + sx * np.cos(a) * r * s + sz * np.sin(a) * r * s for a, r in zip(ang, rad)])
        shoulders = L * (0.76 + 0.1 * r2.random(6) * np.array([1, 0.2] * 3))
        base = ring(-0.12, 0.9)
        top = np.array([up * y + sx * np.cos(a) * r + sz * np.sin(a) * r for y, a, r in zip(shoulders, ang, rad)])
        tip = up * L + sx * w * r2.uniform(-0.25, 0.25)
        V, T, U = [], [], []
        off = r2.random() * 0.4
        for k in range(6):
            j = (k + 1) % 6
            n0 = len(V)
            V += [base[k], base[j], top[j], top[k], top[k], top[j], tip]
            u0, u1 = off + k * 0.1, off + (k + 1) * 0.1
            U += [(u0, 0), (u1, 0), (u1, 0.78), (u0, 0.78), (u0, 0.78), (u1, 0.78), ((u0 + u1) / 2, 1)]
            T += [(n0, n0 + 2, n0 + 1), (n0, n0 + 3, n0 + 2), (n0 + 4, n0 + 6, n0 + 5)]
        m = Mesh(np.array(V), T, U)
        c = m.v[m.t].mean(1) - up * L * 0.4
        fn = np.cross(m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]])
        if np.einsum("ij,ij->i", fn, c).sum() < 0:
            m.t = m.t[:, ::-1]
        m.n = normals(m.v, m.t)
        m.uv = np.stack([0.54 + 0.004 + m.uv[:, 0] % 1.0001 * 0.41, 1 - 0.92 + 0.004 + m.uv[:, 1] * 0.41], 1).astype(F)
        out.append(m)
    return join(*out)


for name, seed, count, tall in (("crystal_a", 3, 11, 1.65), ("crystal_b", 11, 8, 1.1), ("crystal_c", 23, 7, 0.55)):
    m = crystal(seed, count, tall)
    print(name, len(m.t))
    g.mesh(name, [(m, "crystal")])

# --- Moss: a cushion of fronds. Colour comes from the game's moss. --------------------

for name, seed, wide, count in (("moss_a", 3, 0.62, 120), ("moss_b", 5, 0.4, 66)):
    cushion = lambda p: ellipsoid((0, -0.09, 0), (wide, 0.2, wide * 0.9))(p) - fbm(p, 5, 3, seed) * 0.05
    v, t = mesh_field(cushion, (-0.8, -0.05, -0.8), (0.8, 0.35, 0.8), 0.05, 90)
    n = gradient(cushion, v, 0.02)
    base = Mesh(v, t, None, n, None, np.full(len(v), 0.55))
    r2 = np.random.default_rng(seed)
    h, _ = hairs(v, n, t, None, count, 0.17, 0.026, lambda p, nn: r2.normal(0, 1, p.shape), seed, lambda p: smooth(-0.02, 0.05, p[:, 1]), 1.25)
    m = join(base, h)
    print(name, len(m.t))
    g.mesh(name, [(m, "moss")])

at.save(OUT, "props")
g.save(f"{OUT}/props.glb")

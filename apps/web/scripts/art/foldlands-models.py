"""Model Foldlands' paper pop-ups, its people and the mapmaker's desk, all from scratch.

Usage: blender -b --factory-startup -P apps/web/scripts/art/foldlands-models.py [-- output file]
       add a second argument (a .png) to also render a contact sheet for checking.

Everything looks cut and folded from card: flat facets, with a thin pale line
where the card is cut (a bevel in the paper's own lighter colour). Soft contact
shadows are baked into the colours, so the game needs no textures and no lights
of its own for them. One map cell is 1 wide; z is up, y away from the player.

The output is one small binary: a JSON header, then for each model its points
(3 x int16), colours (4 x uint8; alpha 0 marks parts that glow) and triangles
(uint16). `models.ts` reads it.
"""

import json
import math
import pathlib
import random
import struct
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = pathlib.Path(
    ARGS[0]
    if ARGS
    else pathlib.Path(__file__).resolve().parents[2] / "public/models/foldlands.bin"
)
SHEET = ARGS[1] if len(ARGS) > 1 else None
TAU = math.tau

# Papers, as the eye sees them (sRGB). A * marks a paper that glows when lit.
PAPER = {
    "cream": "f3e8d0", "white": "fbf7ec", "sand": "d9bd8a", "ochre": "d99a3d", "yellow": "efc25a",
    "brick": "c4543a", "red": "cf3f32", "wine": "7d2f3a", "brown": "7a5537", "bark": "5b4231",
    "leaf": "6f9a4e", "moss": "4f7d46", "pine": "35674f", "lime": "a3b956", "rock": "a89c8c",
    "slate": "7e8794", "stone": "93908c", "blue": "3f6f94", "navy": "27405e", "sky": "8db7c4",
    "ink": "1f2430", "night": "343c63", "thorn": "262b4c", "pink": "e08a86", "skin": "d9a273",
    "beard": "e4ddd0", "brass": "c79a45", "lead": "4b4a4f", "wood": "e0a63f", "eraser": "d3817a",
    "*window": "ffd27a", "*lamp": "ffe6a6",
}  # fmt: skip
MODELS = []


def srgb(name):
    h = PAPER[name]
    return [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]


class Model:
    """Collects parts, each a bmesh in one paper, then bakes and stores them."""

    def __init__(self, name, seed=1, edge=0.007):
        self.name, self.edge = name, edge
        self.tris = []  # (three points, colour, glows)
        random.seed(seed)

    def add(self, bm, paper, edge=None, vary=0.05, faces=None):
        """`faces` may map a face to another paper, by its centre and normal."""
        edge = self.edge if edge is None else edge
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()
        for f in bm.faces:
            f.material_index = 0
        names = [paper]
        if faces:
            for f in bm.faces:
                p = faces(f.calc_center_median(), f.normal) or paper
                if p not in names:
                    names.append(p)
                f.material_index = names.index(p)
        if edge:
            sharp = [e for e in bm.edges if e.is_boundary or (len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.3)]
            for f in bm.faces:
                f.smooth = False
            old = set(bm.faces)
            made = bmesh.ops.bevel(
                bm, geom=[e for e in sharp if not e.is_boundary], offset=edge, segments=1,
                affect="EDGES", profile=0.5, clamp_overlap=True, material=99,
            )  # fmt: skip
            del old, made
        bmesh.ops.triangulate(bm, faces=bm.faces)
        tint = {}
        for f in bm.faces:
            cut = f.material_index == 99
            name = names[0] if cut else names[f.material_index]
            rgb = srgb(name)
            if cut and not name.startswith("*"):
                rgb = [c + (1 - c) * 0.42 for c in rgb]
            else:
                key = tuple(round(c, 1) for c in f.normal)
                k = tint.setdefault(key, 1 + random.uniform(-vary, vary))
                rgb = [min(1, c * k) for c in rgb]
            self.tris.append(([v.co.copy() for v in f.verts], rgb, name.startswith("*")))
        bm.free()
        return self

    def done(self, ground=True, reach=0.5):
        """Bake soft shadow into the corners, then store."""
        points = [p for t in self.tris for p in t[0]]
        tree = BVHTree.FromPolygons(points, [(i, i + 1, i + 2) for i in range(0, len(points), 3)])
        rays = []
        for i in range(40):
            z = (i + 0.5) / 40
            a = i * 2.39996
            r = math.sqrt(1 - z * z)
            rays.append(Vector((r * math.cos(a), r * math.sin(a), z)))
        index, verts, cols, tris = {}, [], [], []
        for (a, b, c), rgb, glow in self.tris:
            n = (b - a).cross(c - a)
            if n.length < 1e-10:
                continue
            n.normalize()
            turn = Vector((0, 0, 1)).rotation_difference(n).to_matrix()
            mid = (a + b + c) / 3
            tri = []
            for p in (a, b, c):
                q = p.lerp(mid, 0.08) + n * 0.004
                hit = 0
                for r in rays:
                    d = turn @ r
                    far = tree.ray_cast(q, d, reach)[3]
                    if ground and d.z < 0 and q.z > 0:
                        down = -q.z / d.z
                        if down < reach and (far is None or down < far):
                            far = down
                    if far is not None:
                        hit += 1 - far / reach
                shade = 1 if glow else 1 - 0.62 * hit / len(rays)
                col = tuple(int(round(255 * min(1, x * shade))) // 4 * 4 for x in rgb) + ((0 if glow else 255),)
                key = (*(round(x, 4) for x in p), col)
                if key not in index:
                    index[key] = len(verts)
                    verts.append(p)
                    cols.append(col)
                tri.append(index[key])
            tris.append(tri)
        MODELS.append((self.name, verts, cols, tris))
        print("MODEL", self.name, len(verts), len(tris))


# ---------- shapes ----------


def box(w, d, h, at=(0, 0, 0), taper=1.0, turn=0.0, lean=(0, 0)):
    """Stands on `at`; `taper` narrows the top."""
    bm = bmesh.new()
    low = [bm.verts.new((x * w / 2, y * d / 2, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    top = [
        bm.verts.new((x * w / 2 * taper + lean[0], y * d / 2 * taper + lean[1], h))
        for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))
    ]
    bm.faces.new(low[::-1])
    bm.faces.new(top)
    for i in range(4):
        bm.faces.new((low[i], low[(i + 1) % 4], top[(i + 1) % 4], top[i]))
    return place(bm, at, turn)


def place(bm, at=(0, 0, 0), turn=0.0, tilt=0.0, roll=0.0):
    m = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Rotation(roll, 4, "Y")
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def lathe(profile, seg, at=(0, 0, 0), pleat=0.0, turn=0.0, jitter=0.0, squash=1.0):
    """Spin (radius, height) pairs. `pleat` pulls in every second rib, like folded paper."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
            continue
        ring = []
        for i in range(seg):
            a = TAU * i / seg + turn
            k = r * (1 - (pleat if i % 2 else 0)) * (1 + random.uniform(-jitter, jitter))
            ring.append(bm.verts.new((k * math.cos(a), k * math.sin(a) * squash, z)))
        rings.append(ring)
    for lo, hi in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(lo) == 1 and len(hi) == 1:
                continue
            if len(lo) == 1:
                bm.faces.new((lo[0], hi[j], hi[i]))
            elif len(hi) == 1:
                bm.faces.new((lo[i], lo[j], hi[0]))
            else:
                bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        if len(ring) > 2:
            bm.faces.new(ring[::-1] if flip else ring)
    return place(bm, at)


def crumple(radius, at, seed, squash=0.8, detail=1, rough=0.35):
    """A ball of screwed-up paper."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=radius)
    for v in bm.verts:
        k = 1 + rough * noise.noise(v.co * (2.2 / radius) + Vector((seed * 7.3, 0, 0)))
        v.co = Vector((v.co.x * k, v.co.y * k, max(-radius * 0.5, v.co.z * k * squash)))
    return place(bm, at, seed)


def card(points, thick, at=(0, 0, 0), turn=0.0, tilt=0.0, roll=0.0):
    """A flat shape cut from card, drawn in x and z, facing the player."""
    bm = bmesh.new()
    front = [bm.verts.new((x, -thick / 2, z)) for x, z in points]
    back = [bm.verts.new((x, thick / 2, z)) for x, z in points]
    bm.faces.new(front)
    bm.faces.new(back[::-1])
    n = len(points)
    for i in range(n):
        bm.faces.new((front[(i + 1) % n], front[i], back[i], back[(i + 1) % n]))
    return place(bm, at, turn, tilt, roll)


def gable(w, d, h, over, thick, at):
    """A folded card roof: ridge along x, with the card's own thickness."""
    bm = bmesh.new()
    y, drop = d / 2 + over, over * h / (d / 2)
    ring = [(-y, -drop), (0, h), (y, -drop), (y, -drop - thick), (0, h - thick * 1.4), (-y, -drop - thick)]
    ends = [[bm.verts.new((s * (w / 2 + over), p, z)) for p, z in ring] for s in (-1, 1)]
    for i in range(6):
        j = (i + 1) % 6
        bm.faces.new((ends[0][i], ends[0][j], ends[1][j], ends[1][i]))
    for e in ends:
        bm.faces.new((e[0], e[1], e[4], e[5]))
        bm.faces.new((e[1], e[2], e[3], e[4]))
    return place(bm, at)


def house_walls(w, d, h, rise, at=(0, 0, 0)):
    """Walls with gable ends, closed on top so the shadow bake sees a solid house."""
    bm = bmesh.new()
    sides = []
    for s in (-1, 1):
        x = s * w / 2
        sides.append([bm.verts.new((x, y, z)) for y, z in ((-d / 2, 0), (d / 2, 0), (d / 2, h), (0, h + rise), (-d / 2, h))])
    for s in sides:
        bm.faces.new(s)
    for i in range(5):
        j = (i + 1) % 5
        bm.faces.new((sides[0][i], sides[0][j], sides[1][j], sides[1][i]))
    return place(bm, at)


# ---------- the land ----------


def mountain(name, seed, height, width, snow, papers):
    m = Model(name, seed, edge=0.009)
    seg = 9
    bm = bmesh.new()
    rings = []
    for k, (r, z) in enumerate(((1, 0), (0.7, 0.3), (0.36, 0.66), (0.12, 0.92))):
        ring = []
        for i in range(seg):
            a = TAU * (i + 0.5 * (k % 2)) / seg
            ridge = 1 + (0.2 if i % 3 == 0 else -0.1) + random.uniform(-0.09, 0.09)
            ring.append(bm.verts.new((
                width / 2 * r * ridge * math.cos(a), width / 2 * r * ridge * math.sin(a) * 0.86,
                height * (z + (random.uniform(-0.05, 0.05) if k else 0)),
            )))  # fmt: skip
        rings.append(ring)
    tip = bm.verts.new((0.02, 0.01, height))
    for lo, hi in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((lo[i], lo[j], hi[i]))
            bm.faces.new((lo[j], hi[j], hi[i]))
    for i in range(seg):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % seg], tip))
    bm.faces.new(rings[0][::-1])

    def paint(c, n):
        if c.z > height * (snow + 0.07 * math.sin(7 * math.atan2(c.y, c.x))):
            return "white"
        if n.z > 0.62:
            return papers[1]
        return papers[0] if n.x < 0.25 else papers[2]

    m.add(bm, papers[0], faces=paint, vary=0.09)
    m.done()


mountain("mountain", 4, 0.92, 0.9, 0.56, ("rock", "sand", "stone"))
mountain("peak", 9, 0.74, 0.8, 0.6, ("slate", "rock", "stone"))
mountain("hill", 13, 0.34, 0.84, 2, ("leaf", "lime", "moss"))


def tree(name, seed, leaf, height=0.46):
    m = Model(name, seed, edge=0.005)
    m.add(lathe([(0.035, 0), (0.024, height * 0.5)], 5), "bark")
    r = height * 0.42
    ball = [(r * math.sin(a), height * 0.68 - r * 1.1 * math.cos(a)) for a in (0.0, 0.5, 1.0, 1.57, 2.1, 2.65, math.pi)]
    m.add(lathe(ball, 14, pleat=0.2, turn=0.2), leaf, vary=0.1)
    m.done()


tree("tree", 2, "leaf")
tree("blossom", 5, "pink", 0.38)
m = Model("pine", 3, edge=0.005)
m.add(lathe([(0.03, 0), (0.024, 0.14)], 5), "bark")
for r, z, h in ((0.17, 0.1, 0.24), (0.135, 0.23, 0.22), (0.095, 0.36, 0.2)):
    m.add(lathe([(r * 0.5, z + 0.02), (r, z), (0, z + h)], 12, pleat=0.24, turn=z), "pine", vary=0.1)
m.done()
m = Model("bush", 6, edge=0.005)
for x, y, r in ((-0.06, 0, 0.085), (0.07, 0.03, 0.07), (0.01, -0.07, 0.055)):
    m.add(lathe([(r * 0.7, 0), (r, r * 0.6), (r * 0.7, r * 1.25), (0, r * 1.5)], 10, (x, y, 0), pleat=0.18), "moss", vary=0.1)
m.done()
m = Model("flowers", 7, edge=0)
for i in range(6):
    x, y, h = random.uniform(-0.13, 0.13), random.uniform(-0.1, 0.1), random.uniform(0.07, 0.13)
    m.add(box(0.008, 0.008, h, (x, y, 0)), "moss")
    m.add(lathe([(0.005, h - 0.01), (0.032, h + 0.014), (0, h + 0.006)], 10, (x, y, 0), pleat=0.4), ("red", "yellow", "white")[i % 3])
m.done()
m = Model("sheep", 8, edge=0.004)
m.add(lathe([(0.03, 0.05), (0.075, 0.075), (0.085, 0.11), (0.06, 0.15), (0, 0.165)], 12, pleat=0.14, squash=0.72), "white")
for x in (-0.045, 0.045):
    for y in (-0.025, 0.025):
        m.add(box(0.014, 0.014, 0.07, (x, y, 0)), "ink", 0)
m.add(place(box(0.05, 0.042, 0.055, taper=0.75), (0.092, 0, 0.09), 0, 0, 0.5), "ink", 0.003)
m.done()
m = Model("windmill", 10, edge=0.006)
m.add(lathe([(0.15, 0), (0.095, 0.4)], 8), "cream", faces=lambda c, n: "sand" if c.z < 0.02 else None)
m.add(lathe([(0.12, 0.39), (0.1, 0.44), (0, 0.56)], 8), "brick")
m.add(card([(-0.035, 0), (0.035, 0), (0.035, 0.1), (0, 0.13), (-0.035, 0.1)], 0.02, (0, -0.142, 0)), "brown", 0.003)
m.add(box(0.03, 0.09, 0.03, (0, -0.12, 0.4)), "brown", 0)
for i in range(4):
    a = i * TAU / 4 + 0.4
    m.add(card([(-0.008, 0), (0.008, 0), (0.05, 0.08), (0.05, 0.27), (-0.008, 0.27)], 0.008, (0, -0.165, 0.415), 0, 0, a), "white", 0.002)
m.done()
m = Model("stones", 11, edge=0.007)
for i in range(5):
    a = i * TAU / 5 + 0.3
    h = random.uniform(0.16, 0.28)
    m.add(box(0.085, 0.055, h, (0.2 * math.cos(a), 0.17 * math.sin(a), 0), 0.72, a + 1.57, (0.012, 0)), "stone", vary=0.1)
m.done()
m = Model("bare", 12, edge=0.004)
m.add(lathe([(0.035, 0), (0.02, 0.2), (0.008, 0.42)], 5), "bark")
for i, (z, l) in enumerate(((0.15, 0.2), (0.2, 0.19), (0.26, 0.15), (0.31, 0.12), (0.36, 0.09))):
    m.add(place(lathe([(0.014, 0), (0.003, l)], 4), (0, 0, z), i * 2.4, 0.95), "bark", 0)
m.done()

# ---------- what matters on the road ----------

m = Model("cottage", 20)
m.add(house_walls(0.4, 0.3, 0.2, 0.15), "yellow")
m.add(gable(0.4, 0.3, 0.15, 0.045, 0.022, (0, 0, 0.215)), "brick")
m.add(box(0.06, 0.06, 0.17, (0.12, 0.06, 0.24)), "brown")
m.add(box(0.075, 0.075, 0.02, (0.12, 0.06, 0.41)), "cream", 0.003)
m.add(card([(-0.04, 0), (0.04, 0), (0.04, 0.12), (0, 0.145), (-0.04, 0.12)], 0.016, (0, -0.154, 0)), "wine", 0.003)
for x in (-0.12, 0.12):
    m.add(box(0.082, 0.012, 0.082, (x, -0.15, 0.075)), "white", 0.002)
    m.add(box(0.062, 0.016, 0.062, (x, -0.152, 0.085)), "*window", 0)
    m.add(box(0.09, 0.03, 0.024, (x, -0.165, 0.05)), "brown", 0.002)
    for k in range(3):
        m.add(crumple(0.017, (x - 0.028 + 0.028 * k, -0.168, 0.082), k + x, 1), ("red", "pink", "white")[k], 0)
m.add(box(0.016, 0.062, 0.062, (0.2, 0, 0.085)), "*window", 0)
m.add(box(0.016, 0.062, 0.062, (-0.2, 0, 0.085)), "*window", 0)
for i in range(7):
    m.add(card([(-0.014, 0), (0.014, 0), (0.014, 0.06), (0, 0.078), (-0.014, 0.06)], 0.008, (-0.33 + 0.035 * i, -0.25, 0)), "white", 0)
    if i > 1:
        m.add(card([(-0.014, 0), (0.014, 0), (0.014, 0.06), (0, 0.078), (-0.014, 0.06)], 0.008, (0.05 + 0.035 * i, -0.25, 0)), "white", 0)
m.done()

m = Model("lighthouse", 21)
R = lambda z: 0.135 - 0.055 * z / 0.56  # noqa: E731
for i in range(4):
    a, b = 0.03 + i * 0.1325, 0.03 + (i + 1) * 0.1325
    m.add(lathe([(R(a), a), (R(b), b)], 10), "white" if i % 2 else "red", 0.004)
m.add(lathe([(0.2, 0), (0.185, 0.03)], 10), "stone")
m.add(lathe([(0.085, 0.545), (0.118, 0.565), (0.118, 0.58)], 10), "navy", 0.004)
m.add(lathe([(0.062, 0.58), (0.062, 0.67)], 8), "*lamp", 0)
for i in range(8):
    a = i * TAU / 8
    m.add(box(0.01, 0.01, 0.09, (0.066 * math.cos(a), 0.066 * math.sin(a), 0.58)), "navy", 0)
    m.add(box(0.007, 0.007, 0.05, (0.11 * math.cos(a), 0.11 * math.sin(a), 0.58)), "navy", 0)
m.add(lathe([(0.1, 0.665), (0.09, 0.685), (0, 0.79)], 10), "red", 0.004)
m.add(card([(-0.036, 0), (0.036, 0), (0.036, 0.1), (0, 0.125), (-0.036, 0.1)], 0.02, (0, -0.133, 0.03)), "navy", 0.003)
for z in (0.24, 0.4):
    m.add(box(0.034, 0.02, 0.045, (0, -R(z) * 0.95, z)), "*window", 0)
m.done()

m = Model("cabin", 22)
m.add(card([(-0.17, 0), (0.17, 0), (0, 0.36)], 0.3), "cream")
for s in (-1, 1):
    m.add(card([(-0.235 * s, -0.02), (-0.2 * s, -0.02), (0.012 * s, 0.41), (0, 0.43), (-0.012 * s, 0.41)], 0.38), "blue")
m.add(card([(-0.035, 0), (0.035, 0), (0.035, 0.11), (-0.035, 0.11)], 0.016, (0, -0.155, 0)), "brown", 0.003)
m.add(card([(-0.035, 0), (0.035, 0), (0.024, 0.05), (-0.024, 0.05)], 0.016, (0, -0.155, 0.16)), "*window", 0)
m.done()

m = Model("rock", 23, edge=0.006)
for x, y, r in ((-0.13, 0.03, 0.16), (0.12, 0.07, 0.14), (0.02, -0.12, 0.13), (0.2, -0.1, 0.08), (-0.2, -0.13, 0.075), (0, 0.06, 0.17)):
    m.add(crumple(r, (x, y, r * 0.45), x * 9 + y, 0.95, 2 if r > 0.1 else 1, 0.5), "stone" if x > 0 else "rock", vary=0.12)
m.done()

m = Model("thicket", 24, edge=0.004)
for x, y, h in ((-0.27, 0.2, 0.42), (-0.05, 0.27, 0.5), (0.2, 0.22, 0.44), (-0.3, -0.12, 0.34), (0.29, -0.06, 0.38), (0.05, 0.03, 0.46), (-0.12, -0.26, 0.3), (0.2, -0.28, 0.32)):
    m.add(lathe([(0.012, 0), (0.1, 0.05), (0.05, h * 0.55), (0, h)], 10, (x, y, 0), pleat=0.42, turn=h * 9), "thorn" if h > 0.35 else "night", vary=0.12)
m.done()

m = Model("lantern", 25, edge=0.004)
m.add(lathe([(0.05, 0), (0.035, 0.025), (0.013, 0.04), (0.011, 0.36)], 6), "ink")
m.add(box(0.13, 0.016, 0.016, (0.055, 0, 0.35)), "ink", 0)
m.add(lathe([(0.026, 0.185), (0.044, 0.2), (0.044, 0.285), (0.026, 0.3)], 8, (0.1, 0, 0)), "*lamp", 0)
m.add(lathe([(0.056, 0.3), (0, 0.345)], 8, (0.1, 0, 0)), "brass", 0.003)
m.add(lathe([(0.05, 0.172), (0.05, 0.188)], 8, (0.1, 0, 0)), "brass", 0)
m.done()

m = Model("jetty", 26, edge=0.003)
for i in range(6):
    m.add(box(0.055, 0.2, 0.014, (-0.17 + i * 0.066, random.uniform(-0.008, 0.008), 0.045), 1, random.uniform(-0.05, 0.05)), "sand", vary=0.12)
for x in (-0.17, 0.16):
    for y in (-0.1, 0.1):
        m.add(lathe([(0.013, 0), (0.011, 0.11)], 5, (x, y, 0)), "bark", 0)
m.done()

m = Model("boat", 27, edge=0.005)
bm = bmesh.new()
L, B, H = 0.27, 0.11, 0.1
rim = [bm.verts.new(p) for p in ((-L, 0, H * 1.45), (0, -B, H), (L, 0, H * 1.45), (0, B, H))]
keel = [bm.verts.new(p) for p in ((-L * 0.55, 0, 0), (L * 0.55, 0, 0))]
bm.faces.new((rim[0], keel[0], keel[1], rim[1]))
bm.faces.new((rim[1], keel[1], rim[2]))
bm.faces.new((rim[2], keel[1], keel[0], rim[3]))
bm.faces.new((rim[3], keel[0], rim[0]))
floor = [bm.verts.new(p) for p in ((-L * 0.7, 0, H * 0.75), (0, -B * 0.6, H * 0.55), (L * 0.7, 0, H * 0.75), (0, B * 0.6, H * 0.55))]
for i in range(4):
    bm.faces.new((rim[i], rim[(i + 1) % 4], floor[(i + 1) % 4], floor[i]))
bm.faces.new(floor)
m.add(bm, "white", faces=lambda c, n: "sky" if c.z < H * 0.45 else None)
m.done()

m = Model("letter", 28, edge=0.004)
m.add(card([(-0.12, -0.08), (0.12, -0.08), (0.12, 0.08), (-0.12, 0.08)], 0.014), "white")
for s in (-1, 1):
    m.add(card([(-0.115, 0.077), (0.115, 0.077), (0, -0.012)], 0.012, (0, 0.009 * s, 0)), "cream", 0.004)
    m.add(place(lathe([(0.032, -0.006), (0.032, 0.004), (0.024, 0.009)], 12, jitter=0.06), (0, 0.016 * s, -0.005), 0, 1.5708 * -s), "red", 0.002)
m.done(ground=False)


# ---------- people ----------


def person(name, coat, trim, hat, hat_paper, skin="skin", beard=None, bag=False, apron=None):
    """A folded-card figure, about a third of a cell tall, facing the player (-y)."""
    m = Model(name, 30, edge=0.004)
    m.add(lathe([(0.066, 0.075), (0.078, 0.07), (0.05, 0.16), (0.034, 0.215)], 10, pleat=0.1, squash=0.8), coat, vary=0.08)
    m.add(lathe([(0.042, 0.2), (0.046, 0.214), (0.036, 0.232)], 10, squash=0.9), trim, 0.003)
    m.add(lathe([(0.026, 0.225), (0.045, 0.245), (0.047, 0.28), (0.028, 0.31)], 8, squash=0.95), skin, 0.003)
    for x in (-0.016, 0.016):
        m.add(box(0.008, 0.006, 0.012, (x, -0.044, 0.262)), "ink", 0)
    m.add(box(0.01, 0.014, 0.012, (0, -0.046, 0.25)), skin, 0)
    if beard:
        m.add(card([(-0.034, 0.03), (0.034, 0.03), (0.026, -0.02), (0, -0.045), (-0.026, -0.02)], 0.018, (0, -0.042, 0.222)), beard, 0.003)
    if hat == "wide":
        m.add(lathe([(0.088, 0.294), (0.09, 0.3), (0.045, 0.306), (0.038, 0.345), (0.022, 0.352)], 12), hat_paper, 0.003)
        m.add(lathe([(0.047, 0.303), (0.045, 0.316)], 12), trim, 0)
    elif hat == "cap":
        m.add(lathe([(0.05, 0.285), (0.052, 0.305), (0.036, 0.335), (0, 0.348)], 10, pleat=0.08), hat_paper, 0.003)
        m.add(crumple(0.014, (0, 0, 0.35), 3, 1), "white", 0)
    for s in (-1, 1):
        m.add(place(lathe([(0.016, -0.1), (0.02, 0)], 6), (s * 0.044, 0, 0.198), 0, 0.12, s * -0.36), coat, 0.003)
        m.add(crumple(0.014, (s * 0.08, -0.012, 0.1), s, 1), skin, 0)
    if apron:
        m.add(card([(-0.04, 0), (0.04, 0), (0.026, 0.1), (-0.026, 0.1)], 0.008, (0, -0.062, 0.078), 0, -0.22), apron, 0.003)
    if bag:
        m.add(place(box(0.07, 0.03, 0.055), (0.07, -0.005, 0.085), 1.35), "brown", 0.004)
        m.add(place(box(0.074, 0.035, 0.024), (0.071, -0.005, 0.12), 1.35), "sand", 0.003)
        m.add(place(box(0.011, 0.105, 0.01), (0.008, -0.001, 0.19), 1.57, 0.95), "sand", 0)
        m.add(card([(0, 0), (0.026, 0.008), (0.045, -0.09), (0.012, -0.095)], 0.007, (0.008, 0.05, 0.215), 0, 0.3), trim, 0.002)
    m.done()


person("courier", "blue", "red", "wide", "navy", bag=True)
person("gardener", "ochre", "leaf", "wide", "sand", apron="moss")
person("keeper", "navy", "white", "cap", "red", beard="beard")
m = Model("leg", 31, edge=0.003)
m.add(lathe([(0.015, -0.07), (0.018, 0)], 6), "ink")
m.add(place(box(0.03, 0.052, 0.018, taper=0.8), (0, -0.01, -0.085)), "bark", 0.003)
m.done(ground=False)

# ---------- the mapmaker's desk ----------

m = Model("pencil", 40, edge=0.004)
m.add(place(lathe([(0.06, 0.2), (0.06, 2.1)], 6), (0, 0, 0.055), 0, 1.5708), "red")
m.add(place(lathe([(0.012, 0.045), (0.06, 0.2)], 6), (0, 0, 0.055), 0, 1.5708), "wood", 0)
m.add(place(lathe([(0, 0), (0.012, 0.045)], 6), (0, 0, 0.055), 0, 1.5708), "lead", 0)
m.add(place(lathe([(0.062, 2.1), (0.062, 2.22)], 10), (0, 0, 0.055), 0, 1.5708), "brass")
m.add(place(lathe([(0.056, 2.22), (0.056, 2.33), (0.03, 2.37)], 10), (0, 0, 0.055), 0, 1.5708), "eraser")
m.done()
m = Model("inkpot", 41, edge=0.012)
m.add(lathe([(0.3, 0), (0.31, 0.05), (0.3, 0.24), (0.16, 0.34), (0.15, 0.4)], 8), "navy")
m.add(lathe([(0.185, 0.39), (0.19, 0.42), (0.19, 0.5), (0.165, 0.53)], 16), "brass")
m.add(place(box(0.3, 0.012, 0.15), (0, -0.295, 0.06), 0, 0), "cream", 0.004)
m.done()
m = Model("envelopes", 42, edge=0.006)
for i, (t, paper) in enumerate(((0.12, "cream"), (-0.16, "white"), (0.04, "sand"))):
    m.add(box(1.15, 0.78, 0.022, (0.02 * i, -0.02 * i, 0.024 * i), 1, t), paper)
m.add(place(card([(-0.56, 0.37), (0.56, 0.37), (0, -0.09)], 0.008), (0.04, -0.04, 0.076), 0.04, -1.5708), "cream", 0.005)
m.add(lathe([(0.1, 0.072), (0.1, 0.095), (0.075, 0.106)], 14, (0.045, 0.045, 0), jitter=0.07), "red", 0.004)
m.done()
m = Model("dividers", 43, edge=0.006)
for s in (-1, 1):
    m.add(place(lathe([(0.004, 0), (0.026, 0.3), (0.03, 1.25), (0.022, 1.3)], 6), (0, 0, 0.035), s * 0.2, 1.5708), "brass" if s > 0 else "brass")
m.add(lathe([(0.075, 0.0), (0.075, 0.08), (0.05, 0.095)], 12, (0, -1.27, 0)), "brass")
m.done()

# ---------- write ----------

blob, head, at = b"", {}, 0
for name, verts, cols, tris in MODELS:
    size = max(max(abs(c) for c in v) for v in verts)
    data = b"".join(struct.pack("<3h", *(int(round(c / size * 32767)) for c in (v.x, v.z, -v.y))) for v in verts)
    data += b"\0" * (-len(data) % 4)
    data += b"".join(struct.pack("<4B", *c) for c in cols)
    data += b"".join(struct.pack("<3H", *t) for t in tris)
    data += b"\0" * (-len(data) % 4)
    head[name] = {"at": at, "verts": len(verts), "tris": len(tris), "size": round(size, 5)}
    blob += data
    at += len(data)
text = json.dumps(head, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_bytes(struct.pack("<I", len(text)) + text + blob)
print("SAVED", OUT, OUT.stat().st_size, "bytes,", sum(len(t) for *_, t in MODELS), "triangles")

if SHEET:
    mat = bpy.data.materials.new("paper")
    mat.use_nodes = True
    nodes = mat.node_tree
    attr = nodes.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "col"
    nodes.links.new(attr.outputs[0], nodes.nodes["Principled BSDF"].inputs["Base Color"])
    nodes.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    bpy.ops.wm.read_factory_settings(use_empty=True) if False else None
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    for i, (name, verts, cols, tris) in enumerate(MODELS):
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], tris)
        layer = me.color_attributes.new("col", "BYTE_COLOR", "POINT")
        for j, c in enumerate(cols):
            layer.data[j].color_srgb = (c[0] / 255, c[1] / 255, c[2] / 255, 1)
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        size = max(max(abs(c) for c in v) for v in verts)
        k = min(2.2, 0.55 / size)
        ob.scale = (k, k, k)
        ob.location = ((i % 8) * 1.35, -(i // 8) * 1.5, 0)
        bpy.context.scene.collection.objects.link(ob)
    scene = bpy.context.scene
    rows = (len(MODELS) + 7) // 8
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", 11.2
    cam.rotation_euler = (math.radians(52), 0, 0)
    mid = Vector((4.7, -(rows - 1) * 0.75, 0.2))
    cam.location = mid + Vector((0, -12 * math.sin(math.radians(52)), 12 * math.cos(math.radians(52))))
    scene.collection.objects.link(cam)
    scene.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.rotation_euler = 3.2, (0.7, -0.5, 0)
    scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new("w")
    scene.world.color = (0.5, 0.5, 0.5)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = 1500, 1050
    scene.render.filepath = SHEET
    bpy.ops.render.render(write_still=True)

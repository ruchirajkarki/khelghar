"""Model the plants, rocks and camp things on Wobblekin's islands.

Usage: blender -b --factory-startup -P apps/web/scripts/art/wobblekin-models.py -- <output folder>

Everything is made here, nothing is imported. Colours and soft contact shadows
go into the vertices, so the game needs no textures and draws every prop with
one material. The game (props.ts) finds props by object name.
Blender is Z-up: x is the way creatures run, y is away from the player.
"""

import math
import pathlib
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

OUT = pathlib.Path(sys.argv[sys.argv.index("--") + 1])
TAU = math.tau


def rgb(h):
    """sRGB hex to linear."""
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return Vector([x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c])


BARK, BARK_LIGHT, WOOD = rgb(0x6B4A3A), rgb(0x9A7257), rgb(0xD9B083)
MOSS, LEAF, LEAF_DARK = rgb(0x8DA449), rgb(0x5F8F55), rgb(0x3E6B4D)
CORAL, CORAL_DARK, CREAM = rgb(0xE27D60), rgb(0xB4523F), rgb(0xF6E7CB)
STONE, STONE_LIGHT, STONE_DARK = rgb(0x8E8A83), rgb(0xBDB5A6), rgb(0x615D5C)
STRAW, STRAW_DARK = rgb(0xD8B36A), rgb(0x9C7238)
PLUM, OCHRE, TEAL, ROPE = rgb(0x7D4E6B), rgb(0xDE9A3C), rgb(0x2F7F7B), rgb(0xCDB48C)
CLAY, CLAY_DARK = rgb(0xC9785A), rgb(0x9A5540)


class Prop:
    """Parts gathered into one mesh, each face corner coloured by a function of position."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.verts.layers.float_vector.new("paint")

    def add(self, verts, faces, paint):
        new = []
        for v in verts:
            b = self.bm.verts.new(v)
            b[self.col] = paint(Vector(v)) if callable(paint) else paint
            new.append(b)
        for f in faces:
            idx = list(dict.fromkeys(f))
            if len(idx) > 2:
                try:
                    self.bm.faces.new([new[i] for i in idx])
                except ValueError:
                    pass

    def tube(self, pts, radii, paint, seg=8, cap=True, squash=1.0):
        pts = [Vector(p) for p in pts]
        verts, faces = [], []
        side = None
        for i, p in enumerate(pts):
            along = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if side is None:
                side = along.cross(Vector((0, 0, 1) if abs(along.z) < 0.9 else (1, 0, 0))).normalized()
            else:
                side = (side - along * side.dot(along)).normalized()
            up = side.cross(along)
            r = radii[i] if isinstance(radii, (list, tuple)) else radii
            for k in range(seg):
                a = TAU * k / seg
                verts.append(p + r * (math.cos(a) * side + squash * math.sin(a) * up))
        for i in range(len(pts) - 1):
            for k in range(seg):
                j = (k + 1) % seg
                faces.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
        if cap:
            for end in (0, len(pts) - 1):
                verts.append(pts[end])
                c = len(verts) - 1
                for k in range(seg):
                    faces.append((end * seg + k, end * seg + (k + 1) % seg, c))
        self.add(verts, faces, paint)

    def lathe(self, profile, paint, seg=20, at=(0, 0, 0), wobble=0.0, tilt=None, freq=2.0):
        at = Vector(at)
        rot = tilt or Matrix.Identity(3)
        verts, faces = [], []
        for r, z in profile:
            for k in range(seg):
                a = TAU * k / seg
                p = Vector((r * math.cos(a), r * math.sin(a), z))
                if wobble:
                    p *= 1 + wobble * noise.noise(p * freq + at)
                verts.append(rot @ p + at)
        for i in range(len(profile) - 1):
            for k in range(seg):
                j = (k + 1) % seg
                faces.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
        self.add(verts, faces, paint)

    def ball(self, at, size, paint, wobble=0.0, freq=1.5, level=3, floor=None):
        t = bmesh.new()
        bmesh.ops.create_icosphere(t, subdivisions=level, radius=1)
        at, size = Vector(at), Vector(size if isinstance(size, (tuple, list)) else (size,) * 3)
        verts = []
        for v in t.verts:
            p = v.co * (1 + wobble * noise.noise(v.co * freq + at * 3))
            q = Vector((p.x * size.x, p.y * size.y, p.z * size.z)) + at
            if floor is not None:
                q.z = max(q.z, floor)
            verts.append(q)
        t.verts.index_update()
        faces = [[v.index for v in f.verts] for f in t.faces]
        t.free()
        self.add(verts, faces, paint)

    def blade(self, base, tip, bend, width, low, high, steps=5):
        """A tapering leaf, bent sideways, with a crease down the middle."""
        base, tip, bend = Vector(base), Vector(tip), Vector(bend)
        across = (tip - base).cross(bend if bend.length > 0.01 else Vector((1, 0, 0))).normalized()
        verts, faces, paints = [], [], []
        for i in range(steps + 1):
            t = i / steps
            p = base.lerp(tip, t) + bend * (t * t)
            w = width * (1 - t) ** 0.7 * (0.55 + 0.9 * math.sin(math.pi * min(1, t + 0.25)))
            lift = bend.normalized() * w * 0.35 if bend.length > 0.01 else Vector()
            verts += [p - across * w, p - lift, p + across * w]
            paints += [low.lerp(high, t)] * 3
        for i in range(steps):
            a = i * 3
            faces += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
        # Both sides, so it can be drawn single-sided.
        n = len(verts)
        faces += [tuple(j + n for j in reversed(f)) for f in faces]
        lookup = {}
        for v, c in zip(verts, paints):
            lookup[tuple(round(x, 5) for x in v)] = c
        self.add(verts + verts, faces, lambda v: lookup.get(tuple(round(x, 5) for x in v), high))

    def finish(self, smooth=50, rays=20, reach=1.2, shade=0.62, ground=True):
        bm = self.bm
        bm.normal_update()
        closed = [f for f in bm.faces]
        bmesh.ops.recalc_face_normals(bm, faces=closed) if self.name not in LEAFY else None
        bm.normal_update()
        tree = BVHTree.FromBMesh(bm)
        rng = random.Random(3)
        dirs = []
        for i in range(rays):
            z = 1 - (i + 0.5) / rays
            a = i * 2.399963
            r = math.sqrt(1 - z * z)
            dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
        paint = {}
        for v in bm.verts:
            n = v.normal
            q = n.to_track_quat("Z", "Y")
            hit = 0.0
            for d in dirs:
                w = q @ d
                _, _, _, dist = tree.ray_cast(v.co + n * 0.012, w, reach)
                if dist is not None:
                    hit += 1 - dist / reach * 0.6
                elif ground and w.z < -0.05:
                    g = -(v.co.z + 0.01) / w.z
                    if 0 <= g < reach:
                        hit += 0.8 * (1 - g / reach)
            ao = 1 - shade * min(1, hit / rays * 1.25)
            c = v[self.col] * ao
            # Shadows lean warm, so nothing looks sooty.
            c = Vector((c.x + 0.012 * (1 - ao), c.y, c.z))
            paint[v.index] = c * (0.96 + 0.08 * rng.random())
        mesh = bpy.data.meshes.new(self.name)
        bm.verts.index_update()
        bm.to_mesh(mesh)
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for i in range(len(mesh.vertices)):
            c = paint[i]
            layer.data[i].color = (c.x, c.y, c.z, 1)
        mesh.color_attributes.active_color = layer
        mesh.color_attributes.render_color_index = 0
        if "paint" in mesh.attributes:
            mesh.attributes.remove(mesh.attributes["paint"])
        ob = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(ob)
        mesh.materials.append(MAT)
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
        ob.select_set(False)
        print("SAVED", self.name, len(mesh.vertices), "verts", len(mesh.polygons), "faces")


LEAFY = {"tuft", "reeds", "curl", "trumpet"}


def speck(base, other, scale, lo=0.05, hi=0.25):
    """Blotches of another colour."""

    def paint(v):
        n = noise.noise(v * scale)
        t = max(0, min(1, (n - lo) / (hi - lo)))
        return base.lerp(other, t)

    return paint


def arc(p0, p1, p2, steps):
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    return [p0.lerp(p1, i / steps).lerp(p1.lerp(p2, i / steps), i / steps) for i in range(steps + 1)]


def bonnet(name, seed, caps, height, hue, hue_dark):
    """A tree with leathery caps instead of leaves, gilled underneath."""
    random.seed(seed)
    p = Prop(name)
    trunk = arc((0, 0, -0.2), (0.35, 0.1, height * 0.55), (-0.1, 0, height), 10)
    radii = [0.34 * (1 - 0.72 * (i / 10)) + 0.2 * max(0, 1 - i / 2) for i in range(11)]
    bark = lambda v: BARK.lerp(BARK_LIGHT, 0.5 + 0.5 * math.sin(v.z * 9 + 3 * noise.noise(v * 2)))
    p.tube(trunk, radii, bark, seg=10)
    for i in range(5):
        a = TAU * i / 5 + random.random()
        p.tube(arc((0, 0, 0.35), (0.3 * math.cos(a), 0.3 * math.sin(a), 0.12), (0.75 * math.cos(a), 0.75 * math.sin(a), -0.08), 4),
               [0.16, 0.13, 0.1, 0.06, 0.02], bark, seg=6)
    for i in range(caps):
        t = 0.55 + 0.45 * i / max(1, caps - 1)
        a = i * 2.4 + seed
        root = trunk[min(10, int(t * 10))]
        r = (1.25 - 0.55 * abs(t - 0.75) * 2) * (0.85 + 0.3 * random.random())
        out = 0 if i == caps - 1 else 0.75
        at = root + Vector((out * math.cos(a), out * math.sin(a), 0.15 + (0.35 if out else 0.1)))
        if out:
            p.tube(arc(root, root.lerp(at, 0.6) - Vector((0, 0, 0.2)), at, 4), [0.12, 0.1, 0.09, 0.08, 0.07], bark, seg=6)
        tilt = Matrix.Rotation(0.22 * math.cos(a), 3, "Y") @ Matrix.Rotation(-0.22 * math.sin(a), 3, "X")

        def paint(v, at=at, r=r):
            d = (v - at).length / r
            under = v.z < at.z + 0.02 and d < 0.93
            if under:
                g = 0.5 + 0.5 * math.sin(math.atan2(v.y - at.y, v.x - at.x) * 18)
                return CREAM.lerp(hue_dark, 0.25 + 0.35 * g)
            spot = noise.noise(v * 2.6 + at) > 0.28
            return CREAM.lerp(hue, 0.25) if spot else hue.lerp(hue_dark, max(0, d - 0.55) * 0.9)

        prof = [(0.02, 0.02), (r * 0.5, -0.02), (r * 0.9, -0.06), (r, -0.02), (r * 0.98, 0.08), (r * 0.86, r * 0.26),
                (r * 0.62, r * 0.42), (r * 0.32, r * 0.51), (0.01, r * 0.54)]
        p.lathe(prof, paint, seg=22, at=at, wobble=0.07, tilt=tilt, freq=1.4)
    p.finish(reach=1.6)


def trumpet():
    random.seed(5)
    p = Prop("trumpet")
    for s, (dx, dy, h) in enumerate([(0, 0, 1.9), (0.35, 0.2, 1.35), (-0.3, 0.12, 1.05)]):
        lean = Vector((0.45 if s != 2 else -0.4, -0.12, 0))
        stem = arc((dx, dy, -0.05), (dx, dy, h * 0.75), Vector((dx, dy, h)) + lean, 8)
        p.tube(stem, [0.05 - 0.02 * i / 8 for i in range(9)], lambda v: LEAF_DARK.lerp(LEAF, min(1, v.z / 1.6)), seg=6)
        end, along = stem[-1], (stem[-1] - stem[-2]).normalized()
        rot = along.to_track_quat("Z", "Y").to_matrix()
        size = 0.34 - 0.07 * s
        prof = [(0.03, 0), (0.05, 0.12), (0.08, 0.26), (0.16, 0.4), (0.3, 0.5), (0.4, 0.5), (0.41, 0.47), (0.28, 0.44), (0.13, 0.33), (0.05, 0.15)]
        prof = [(r * size / 0.36, z * size / 0.36) for r, z in prof]
        p.lathe(prof, lambda v, e=end, z=size: PLUM.lerp(OCHRE, min(1, (v - e).length / (z * 1.6))), seg=16, at=end, tilt=rot, wobble=0.05)
        for k in range(3):
            a = k * 2.1 + s
            p.blade((dx, dy, 0.02), (dx + 0.4 * math.cos(a), dy + 0.4 * math.sin(a), 0.3 + 0.12 * k),
                    (0.18 * math.cos(a), 0.18 * math.sin(a), -0.12), 0.08, LEAF_DARK, LEAF, 4)
    p.finish()


def curl():
    random.seed(8)
    p = Prop("curl")
    for s in range(5):
        a = s * 1.9
        h, r0 = 0.5 + 0.13 * ((s * 3) % 5), 0.19 - 0.015 * s
        base = Vector((0.13 * math.cos(a), 0.13 * math.sin(a), -0.03))
        out = Vector((math.cos(a), math.sin(a), 0))
        pts = [base, base + Vector((0, 0, h * 0.5)) + out * 0.02, base + Vector((0, 0, h)) + out * 0.1]
        c = pts[-1] + out * r0
        for i in range(1, 19):
            t = math.pi - i * 0.52
            r = r0 * (1 - i / 20)
            pts.append(c + out * (r * math.cos(t)) + Vector((0, 0, r * math.sin(t))))
        n = len(pts)
        p.tube(pts, [0.05 * (1 - 0.75 * i / n) + 0.008 for i in range(n)],
               lambda v, h=h: LEAF_DARK.lerp(MOSS, max(0, min(1, v.z / h))), seg=7)
    p.finish()


def reeds():
    random.seed(11)
    p = Prop("reeds")
    for i in range(15):
        a, d = random.random() * TAU, 0.34 * math.sqrt(random.random())
        x, y, h = d * math.cos(a), d * math.sin(a), 0.9 + 0.75 * random.random()
        p.blade((x, y, -0.3), (x * 1.5, y * 1.5, h), (0.35 * math.cos(a), 0.35 * math.sin(a), -0.1), 0.035, LEAF_DARK, rgb(0xB7BF6A), 5)
    for i in range(4):
        a = i * 1.7 + 0.4
        x, y, h = 0.2 * math.cos(a), 0.2 * math.sin(a), 1.35 + 0.16 * i
        stem = arc((x, y, -0.3), (x, y, h * 0.6), (x * 1.6, y * 1.6, h), 5)
        p.tube(stem, 0.014, LEAF, seg=5)
        top = stem[-1]
        p.tube([top + Vector((0, 0, z)) for z in (-0.02, 0.03, 0.2, 0.25, 0.3)], [0.012, 0.045, 0.045, 0.02, 0.006], BARK, seg=8)
    p.finish()


def tuft():
    random.seed(2)
    p = Prop("tuft")
    for i in range(11):
        a, d = i * 2.4, 0.11 * math.sqrt(i / 11)
        h = 0.2 + 0.2 * random.random()
        out = Vector((math.cos(a), math.sin(a), 0))
        p.blade(out * d + Vector((0, 0, -0.03)), out * (d + 0.06) + Vector((0, 0, h)), out * 0.13 - Vector((0, 0, 0.04)), 0.022, LEAF, rgb(0xC3CB72), 3)
    p.finish(rays=10)


def puffs():
    random.seed(4)
    p = Prop("puffs")
    for x, y, r in [(0, 0, 0.26), (0.34, 0.1, 0.18), (-0.24, 0.2, 0.15), (0.12, -0.27, 0.12), (0.44, -0.14, 0.08)]:
        c = Vector((x, y, r * 1.05))
        p.lathe([(r * 0.42, -0.03), (r * 0.36, r * 0.4), (r * 0.5, r * 0.7)], CREAM, seg=10, at=(x, y, 0))
        p.ball(c, (r, r, r * 0.82), lambda v, c=c, r=r: OCHRE.lerp(CREAM, 0.75) if noise.noise(v * (3.2 / r)) > 0.22 else OCHRE.lerp(CORAL_DARK, max(0, min(1, (c.z - v.z) / r))), wobble=0.08)
    p.finish()


def rock(name, seed, size, squash):
    random.seed(seed)
    p = Prop(name)
    t = bmesh.new()
    bmesh.ops.create_icosphere(t, subdivisions=4, radius=1)
    planes = [(Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-0.3, 1))).normalized(), random.uniform(0.62, 0.9)) for _ in range(13)]
    verts = []
    off = Vector((seed * 3.1, seed * 1.7, 0))
    for v in t.verts:
        q = v.co.copy()
        for n, d in planes:
            over = q.dot(n) - d
            if over > 0:
                q -= n * over * 0.92
        q *= 1 + 0.05 * noise.noise(v.co * 3 + off)
        verts.append(Vector((q.x * size, q.y * size * 0.85, q.z * size * squash + size * squash * 0.35)))
    t.verts.index_update()
    faces = [[v.index for v in f.verts] for f in t.faces]
    t.free()

    def paint(v):
        band = 0.5 + 0.5 * math.sin(v.z / size * 9 + 2 * noise.noise(v * 1.3 / size + off))
        c = STONE.lerp(STONE_LIGHT, band * 0.7)
        if v.z > size * squash * 0.85 and noise.noise(v * 2.4 / size + off) > -0.05:
            c = c.lerp(MOSS, 0.75)
        if noise.noise(v * 5 / size - off) > 0.42:
            c = c.lerp(OCHRE, 0.5)
        return c

    p.add(verts, faces, paint)
    p.finish(smooth=32)


def log():
    """A fallen log across the path: radius 1, 7.4 long, scaled to each height."""
    p = Prop("log")
    seg, rows, half = 40, 26, 3.7
    verts, faces = [], []
    for i in range(rows + 1):
        y = -half + 2 * half * i / rows
        for k in range(seg):
            a = TAU * k / seg
            r = 1 + 0.05 * math.sin(a * 11 + 0.9 * math.sin(y * 1.7)) + 0.05 * noise.noise(Vector((math.cos(a) * 1.4, y * 0.9, math.sin(a) * 1.4)))
            if i in (0, rows):
                r *= 0.95
            verts.append(Vector((r * math.cos(a), y, r * math.sin(a))))
    for i in range(rows):
        for k in range(seg):
            j = (k + 1) % seg
            faces.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))

    def bark(v):
        a = math.atan2(v.z, v.x)
        c = BARK.lerp(BARK_LIGHT, 0.5 + 0.5 * math.sin(a * 11 + 0.9 * math.sin(v.y * 1.7)))
        green = v.z * 0.9 + 0.8 * noise.noise(v * 1.1)
        return c.lerp(MOSS, max(0, min(0.85, (green - 0.72) * 3.2)))

    p.add(verts, faces, bark)
    for end in (-half, half):
        rings, f = [], []
        for ri in range(8):
            r = 0.95 * ri / 7
            for k in range(seg):
                a = TAU * k / seg
                rings.append(Vector((r * math.cos(a), end + (0.03 if end > 0 else -0.03) * (1 - ri / 7), r * math.sin(a))))
        for ri in range(7):
            for k in range(seg):
                j = (k + 1) % seg
                f.append((ri * seg + k, ri * seg + j, (ri + 1) * seg + j, (ri + 1) * seg + k))
        p.add(rings, f, lambda v: WOOD.lerp(BARK_LIGHT, 0.5 + 0.5 * math.sin(math.hypot(v.x, v.z) * 34)))
    # Stubs of old branches.
    for y, a in ((-2.9, 1.1), (3.1, 2.2)):
        d = Vector((math.cos(a), 0.2, math.sin(a)))
        p.tube([d * 0.8 + Vector((0, y, 0)), d * 1.25 + Vector((0, y, 0)), d * 1.6 + Vector((0, y + 0.05, 0.05))], [0.24, 0.18, 0.15], BARK_LIGHT, seg=8)
    p.finish(ground=False, reach=0.8)


def nest():
    random.seed(6)
    p = Prop("nest")
    for i in range(120):
        a = random.random() * TAU
        span = 0.5 + 0.7 * random.random()
        lay = random.random()
        r = 0.72 + 0.24 * random.random() + 0.1 * lay
        z = 0.03 + 0.34 * lay
        pts = []
        for k in range(6):
            b = a + span * k / 5
            wob = 0.06 * math.sin(k * 2 + i)
            pts.append((math.cos(b) * (r + wob), math.sin(b) * (r + wob), z + 0.07 * math.sin(k * 1.4 + i)))
        c = STRAW.lerp(STRAW_DARK, random.random())
        if i % 9 == 0:
            c = LEAF.lerp(MOSS, 0.5)
        p.tube(pts, [0.012, 0.026, 0.028, 0.026, 0.022, 0.01], c, seg=5)
    p.lathe([(0.02, 0.05), (0.4, 0.06), (0.66, 0.14), (0.82, 0.3), (0.9, 0.2), (0.98, 0.0)], lambda v: STRAW_DARK.lerp(CREAM, max(0, 1 - math.hypot(v.x, v.y) * 1.25)), seg=24, wobble=0.12, freq=4)
    for i in range(16):
        a, d = random.random() * TAU, 0.5 * random.random()
        x, y = d * math.cos(a), d * math.sin(a)
        p.blade((x, y, 0.07), (x + 0.12, y + 0.05, 0.15), (0.05, 0.02, -0.03), 0.045, CREAM, CREAM, 3)
    p.finish(rays=16, reach=0.5)


def egg():
    p = Prop("egg")
    prof = []
    for i in range(17):
        a = math.pi * i / 16
        z = -math.cos(a)
        prof.append((max(0.001, 0.2 * math.sin(a) * (1 - 0.16 * z)), 0.26 * (z + 1)))
    p.lathe(prof, lambda v: Vector((0.36, 0.3, 0.3)) if noise.noise(v * 17) > 0.3 else Vector((0.95, 0.93, 0.9)), seg=20)
    p.finish(shade=0.3, ground=False)


def shard():
    """One bit of eggshell, for hatching."""
    p = Prop("shard")
    verts, faces = [], []
    for i in range(4):
        for k in range(4):
            a, b = (k - 1.5) * 0.28 * (1 - 0.2 * i), (i - 1.5) * 0.26
            for r in (0.2, 0.185):
                verts.append(Vector((r * math.sin(a) * math.cos(b), r * math.sin(b), r * math.cos(a) * math.cos(b) - 0.18)))
    at = lambda i, k, s: (i * 4 + k) * 2 + s
    for i in range(3):
        for k in range(3):
            faces.append((at(i, k, 0), at(i, k + 1, 0), at(i + 1, k + 1, 0), at(i + 1, k, 0)))
            faces.append((at(i, k, 1), at(i + 1, k, 1), at(i + 1, k + 1, 1), at(i, k + 1, 1)))
    p.add(verts, faces, Vector((0.95, 0.93, 0.9)))
    p.finish(shade=0.2, ground=False)


def finish_arch():
    random.seed(9)
    p = Prop("arch")
    drift = lambda v: rgb(0xB9A48C).lerp(rgb(0x7F6A58), 0.5 + 0.5 * noise.noise(Vector((v.x * 7, v.y * 7, v.z * 1.5))))
    for s in (-1, 1):
        p.tube(arc((0, s * 3.45, -0.3), (0.25, s * 3.8, 1.7), (-0.05, s * 3.2, 3.3), 10), [0.19 - 0.008 * i for i in range(11)], drift, seg=9)
        p.tube(arc((0.05, s * 3.6, 2.2), (0.3, s * 4.1, 2.7), (0.2, s * 4.4, 3.2), 4), [0.09, 0.08, 0.06, 0.05, 0.03], drift, seg=7)
        for k in range(5):
            a = k * 1.3
            p.ball((0.4 * math.cos(a), s * 3.45 + 0.35 * math.sin(a), 0.03), 0.13 + 0.05 * (k % 3), STONE.lerp(STONE_LIGHT, k / 5), wobble=0.2, level=2)
    beam = arc((0, -3.4, 3.1), (0.1, 0, 3.75), (0, 3.4, 3.1), 16)
    p.tube(beam, [0.12 + 0.025 * math.sin(i * 1.3) for i in range(17)], drift, seg=9)
    rope = arc((0.1, -3.1, 3.05), (0.12, 0, 2.55), (0.1, 3.1, 3.05), 20)
    p.tube(rope, 0.025, ROPE, seg=6)
    hues = [CORAL, OCHRE, TEAL, CREAM, PLUM]
    for i in range(1, 20):
        c, q = hues[i % 5], rope[i]
        p.blade(q, q - Vector((0, 0, 0.5)), Vector((0.06, 0, 0)), 0.11, c, c, 3)
    p.finish()


def root_beam():
    """One rib of a low roof. Its underside is at height 1; the game stretches it."""
    random.seed(12)
    p = Prop("root")
    paint = lambda v: BARK.lerp(BARK_LIGHT, 0.5 + 0.5 * noise.noise(v * 2.5)).lerp(MOSS, max(0, min(0.8, (v.z - 1.13) * 6)))
    for k, (dx, r) in enumerate([(0, 0.11), (0.1, 0.075), (-0.09, 0.07)]):
        pts = []
        for i in range(23):
            t = i / 22
            y = -3.75 + 7.5 * t
            edge = min(t, 1 - t) * 22
            z = 1.0 + r + 0.05 * k if edge >= 3 else -0.15 + (1.15 + r) * math.sin(edge / 3 * math.pi / 2)
            y += (0.0 if edge >= 3 else (1 if t > 0.5 else -1) * 0.35 * (1 - edge / 3))
            pts.append((dx * math.cos(t * 9 + k) * 1.6, y, z + 0.03 * math.sin(t * 17 + k)))
        p.tube(pts, [r * (1.5 if min(i, 22 - i) < 2 else 1) for i in range(23)], paint, seg=8)
    for i in range(16):
        y = -3.1 + 6.2 * i / 15 + 0.1 * random.random()
        up = 0.16 + 0.22 * random.random()
        a = random.random() * TAU
        p.blade((0, y, 1.14), (0.12 * math.cos(a), y + 0.1 * math.sin(a), 1.14 + up), (0.12 * math.cos(a), 0.12 * math.sin(a), -0.03), 0.05, LEAF, MOSS, 3)
    p.finish()


def wheel():
    random.seed(13)
    p = Prop("wheel")
    p.lathe([(0.62, -0.05), (0.56, 0.12), (0.52, 0.3), (0.55, 0.36), (0.01, 0.37)], lambda v: WOOD.lerp(BARK, 0.5 + 0.5 * math.sin(math.hypot(v.x, v.y) * 40)) if v.z > 0.355 else BARK.lerp(BARK_LIGHT, 0.5 + 0.5 * math.sin(math.atan2(v.y, v.x) * 13)), seg=28, wobble=0.06)
    p.lathe([(0.02, 0.38), (0.98, 0.38), (1.02, 0.41), (1.0, 0.46), (0.9, 0.475), (0.02, 0.475)], lambda v: CLAY.lerp(CREAM, 0.25 + 0.15 * math.sin(math.hypot(v.x, v.y) * 26)), seg=36)
    for x, y, r in [(1.28, 0.3, 0.2), (1.45, -0.05, 0.15), (1.2, -0.12, 0.13)]:
        p.ball((x, y, r * 0.7), (r, r * 0.95, r * 0.8), speck(CLAY, CLAY_DARK, 6), wobble=0.22)
    p.lathe([(0.01, 0.02), (0.16, 0.03), (0.22, 0.16), (0.24, 0.17), (0.18, 0.0)], TEAL, seg=18, at=(-1.2, -0.35, 0))
    p.lathe([(0.01, 0.125), (0.2, 0.125)], rgb(0x9CC7BE), seg=18, at=(-1.2, -0.35, 0))
    p.finish()


def gate():
    p = Prop("gate")
    drift = lambda v: rgb(0xB9A48C).lerp(rgb(0x7F6A58), 0.5 + 0.5 * noise.noise(Vector((v.x * 6, v.y * 6, v.z * 1.8))))
    for s in (-1, 1):
        p.tube(arc((s * 1.0, 0, -0.2), (s * 1.12, 0, 0.8), (s * 0.95, 0, 1.55), 6), [0.12, 0.11, 0.1, 0.09, 0.09, 0.08, 0.07], drift, seg=8)
        p.tube(arc((s * 1.0, 0, 0.75), (s * 1.6, 0.05, 0.8), (s * 2.3, 0.1, 0.55), 5), 0.05, drift, seg=7)
        p.tube(arc((s * 1.0, 0, 0.4), (s * 1.6, 0.05, 0.42), (s * 2.3, 0.1, 0.3), 5), 0.045, drift, seg=7)
        p.tube([(s * 2.3, 0.1, -0.2), (s * 2.32, 0.1, 0.75)], [0.08, 0.06], drift, seg=7)
    p.tube(arc((-1.0, 0, 1.5), (0, 0, 1.95), (1.0, 0, 1.5), 10), 0.07, drift, seg=8)
    for i in range(9):
        a = i / 8
        q = Vector((-0.9 + 1.8 * a, -0.05, 1.56 + 0.18 * math.sin(math.pi * a)))
        p.ball(q, 0.11, [MOSS, CREAM, CORAL, LEAF][i % 4], wobble=0.3, level=2)
    p.finish()


def boat():
    p = Prop("boat")
    hull = [(0.02, 0.0), (0.5, 0.02), (0.85, 0.2), (1.0, 0.5), (1.04, 0.52), (1.0, 0.54), (0.92, 0.45), (0.76, 0.22), (0.4, 0.1), (0.02, 0.09)]
    p.lathe(hull, lambda v: ROPE.lerp(BARK, 0.5 + 0.5 * math.sin(math.atan2(v.y, v.x) * 20) * (1 if v.z < 0.5 else 0)), seg=30)
    p.tube([(0.1, 0, 0.05), (0.12, 0, 1.2), (0.06, 0, 2.3)], [0.05, 0.045, 0.03], BARK_LIGHT, seg=8)
    verts, faces = [], []
    for i in range(9):
        for k in range(7):
            t, s = i / 8, k / 6 - 0.5
            w = 0.85 * math.sin(math.pi * (0.12 + 0.8 * t)) ** 0.8
            verts.append(Vector((0.14 + 0.42 * math.sin(math.pi * t) * (1 - 2 * s * s), s * 2 * w, 0.55 + 1.75 * t)))
    for i in range(8):
        for k in range(6):
            a = i * 7 + k
            faces.append((a, a + 1, a + 8, a + 7))
    n = len(verts)
    back = [v + Vector((-0.02, 0, 0)) for v in verts]
    p.add(verts + back, faces + [tuple(j + n for j in reversed(f)) for f in faces], lambda v: CREAM.lerp(CORAL, 0.8) if math.sin(v.z * 7 + abs(v.y) * 3) > 0.35 else CREAM)
    p.finish()


def small_things():
    p = Prop("post")
    drift = lambda v: rgb(0xB9A48C).lerp(rgb(0x7F6A58), 0.5 + 0.5 * noise.noise(Vector((v.x * 7, v.y * 7, v.z * 1.5))))
    p.tube(arc((0, 0, -0.2), (0.07, 0.03, 1.1), (0, 0, 2.3), 7), [0.09, 0.085, 0.075, 0.07, 0.065, 0.06, 0.055, 0.05], drift, seg=8)
    p.ball((0, 0, 2.34), 0.1, OCHRE, level=2)
    p.finish()

    p = Prop("shells")
    random.seed(3)
    for i in range(24):
        y = -3.2 + 6.4 * i / 23
        r = 0.08 + 0.04 * random.random()
        c = [CREAM, CORAL.lerp(CREAM, 0.5), STONE_LIGHT, OCHRE.lerp(CREAM, 0.4)][i % 4]
        p.ball((0.08 * math.sin(i * 2.7), y, r * 0.25), (r, r * 1.1, r * 0.5), c, wobble=0.12, level=2)
    p.finish(rays=8)

    p = Prop("lantern")
    p.lathe([(0.03, 0.0), (0.12, 0.03), (0.19, 0.16), (0.2, 0.26), (0.13, 0.4), (0.05, 0.44)], lambda v: OCHRE.lerp(CREAM, 0.6) if math.sin(math.atan2(v.y, v.x) * 8) > -0.75 else BARK, seg=24)
    p.tube(arc((-0.06, 0, 0.43), (0, 0, 0.62), (0.06, 0, 0.43), 6), 0.014, BARK, seg=5)
    p.finish(shade=0.25, ground=False)

    p = Prop("bush")
    random.seed(21)
    for i in range(7):
        a = i * 2.4
        d = 0.0 if i == 0 else 0.42
        r = 0.42 if i == 0 else 0.27 + 0.08 * random.random()
        p.ball((d * math.cos(a), d * math.sin(a), r * 0.75), r, speck(LEAF_DARK, LEAF, 5, -0.2, 0.3), wobble=0.35, freq=4, level=3)
    for i in range(12):
        a = i * 2.1
        p.ball((0.5 * math.cos(a) * (0.6 + 0.5 * random.random()), 0.5 * math.sin(a), 0.42 + 0.25 * random.random()), 0.045, CORAL, level=1)
    p.finish()


bpy.ops.wm.read_factory_settings(use_empty=True)
MAT = bpy.data.materials.new("prop")
MAT.use_nodes = True
nodes = MAT.node_tree
attr = nodes.nodes.new("ShaderNodeVertexColor")
attr.layer_name = "Color"
nodes.links.new(attr.outputs["Color"], nodes.nodes["Principled BSDF"].inputs["Base Color"])

bonnet("bonnet", 1, 4, 3.0, CORAL, CORAL_DARK)
bonnet("bonnet2", 3, 3, 2.1, TEAL, rgb(0x1F5459))
bonnet("bonnet3", 7, 5, 4.0, OCHRE, rgb(0xA9602B))
trumpet()
curl()
reeds()
tuft()
puffs()
rock("rock", 2, 0.8, 0.75)
rock("rock2", 5, 0.55, 0.6)
rock("rock3", 9, 1.3, 1.25)
log()
nest()
egg()
shard()
finish_arch()
root_beam()
wheel()
gate()
boat()
small_things()

OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT / "props.glb"),
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_texcoords=False,
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
    export_active_vertex_color_when_no_material=True,
)
print("SAVED props.glb", (OUT / "props.glb").stat().st_size)

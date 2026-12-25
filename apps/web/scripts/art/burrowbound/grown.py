"""Stone, bone, crystal, root and leaf: shapes the ground's own textures are laid on.

  blender -b --factory-startup -P grown.py -- <raw folder> [draft|full|look]

These carry no sheet of their own. Each corner is painted with its shade (red),
the kind of ground whose texture it wears (green, in 32nds) and how much it
glows (blue).
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: F403
from mathutils import noise as mn

args = sys.argv[sys.argv.index("--") + 1 :]
OUT, MODE = args[0], (args[1] if len(args) > 1 else "full")
fresh()
KIND = dict(loam=0, sandstone=1, sand=2, ice=3, slate=4, crystal=5, iron=6, basalt=7, rubble=8, cast=9, brick=10, bone=11, turf=12, snow=13, plate=14, lava=15, bark=16, planks=17)
LOOK = dict(sandstone=(0.4, 0.25, 0.13), ice=(0.5, 0.7, 0.8), slate=(0.1, 0.11, 0.12), crystal=(0.75, 0.72, 0.65), rubble=(0.25, 0.2, 0.15), brick=(0.3, 0.25, 0.18),
            bone=(0.6, 0.52, 0.4), turf=(0.1, 0.17, 0.04), snow=(0.8, 0.85, 0.9), bark=(0.14, 0.1, 0.07), planks=(0.15, 0.1, 0.06), basalt=(0.06, 0.06, 0.06), cast=(0.45, 0.6, 0.35), lava=(1, 0.5, 0.2))


def mat(kind, glow=0.0):
    n = f"{kind}:{glow}"
    m = bpy.data.materials.get(n)
    if not m:
        m = bpy.data.materials.new(n)
        m.use_nodes = True
        p = m.node_tree.nodes["Principled BSDF"]
        p.inputs["Base Color"].default_value = (*LOOK.get(kind, (0.3, 0.3, 0.3)), 1)
        p.inputs["Roughness"].default_value = 0.75 if kind not in ("ice", "crystal") else 0.25
        if glow:
            p.inputs["Emission Color"].default_value = (*LOOK[kind], 1)
            p.inputs["Emission Strength"].default_value = glow * 2
    return m


BRICK, SLATE, BONE, PLANK, BARK, TURF, SNOW, SAND = (mat(k) for k in ("brick", "slate", "bone", "planks", "bark", "turf", "snow", "sandstone"))
CRYSTAL, ICE, RUBBLE, BASALT = (mat(k) for k in ("crystal", "ice", "rubble", "basalt"))
WINDOW = mat("lava", 0.8)
CAP = mat("cast", 0.9)
things = {}


def done(name, parts):
    things[name] = join(parts, name)


def worn(o, amount=0.05, scale=1.2, seed=0, cuts=2):
    """Old masonry: divided up and knocked about."""
    if cuts:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.7], cuts=cuts, use_grid_fill=True)
        bm.to_mesh(o.data)
        bm.free()
    for v in o.data.vertices:
        c = v.co * scale + V((seed * 5.3, 0, seed * 2.1))
        v.co += V((mn.noise(c), mn.noise(c + V((9, 0, 0))), mn.noise(c + V((0, 9, 0))) * 0.6)) * amount
    return o


def arch_cut(w, h, y, d, m, z0=0.0, frame_=0.18):
    """A round-headed doorway: jambs and a ring of stones, standing proud of a wall at y."""
    q = [box((-w / 2 - frame_ / 2, y, z0 + h / 2), (frame_, d, h), m, 0.03, 1), box((w / 2 + frame_ / 2, y, z0 + h / 2), (frame_, d, h), m, 0.03, 1)]
    n = 7
    for i in range(n):
        a = math.pi * (i + 0.5) / n
        r = w / 2 + frame_ / 2
        q.append(box((math.cos(a) * r, y, z0 + h + math.sin(a) * r), (frame_, d, math.pi * r / n * 0.94), m, 0.025, 1, Matrix.Rotation(math.pi / 2 - a + math.pi / 2, 3, "Y")))
    return q


def window(x, y, z, w, h, turn=0.0, lit=True):
    q = [box((0, 0, 0), (w, 0.06, h), WINDOW if lit else mat("basalt"), 0)]
    q += [box((-w / 2 - 0.06, -0.0, 0), (0.12, 0.2, h + 0.24), BRICK, 0.02, 1), box((w / 2 + 0.06, 0, 0), (0.12, 0.2, h + 0.24), BRICK, 0.02, 1)]
    q += [box((0, 0, h / 2 + 0.08), (w + 0.4, 0.26, 0.16), SAND, 0.02, 1), box((0, 0.03, -h / 2 - 0.08), (w + 0.4, 0.32, 0.14), SAND, 0.02, 1)]
    q += [box((0, 0.05, 0), (0.05, 0.05, h), PLANK, 0), box((0, 0.05, 0.05), (w, 0.05, 0.05), PLANK, 0)]
    return [move(o, (x, y, z), Matrix.Rotation(turn, 3, "Z")) for o in q]


def gable(w, d, z, h, over=0.3, sag=0.12, seed=0):
    """A slate roof with a sagging ridge, laid in courses."""
    q = []
    n = 6
    slope = math.atan2(h, w / 2)
    run = math.hypot(h, w / 2) + over
    for s in (-1, 1):
        for i in range(n):
            t = (i + 0.5) / n
            x = s * (w / 2 + over * math.cos(slope)) * (1 - t)
            zz = z - over * math.sin(slope) + (h + over * math.sin(slope)) * t
            o = box((0, 0, 0), (run / n * 1.25, d + over * 2, 0.1), SLATE, 0.02, 1)
            o = worn(o, 0.05, 2.0, seed + i + (9 if s > 0 else 0), 3)
            for v in o.data.vertices:
                v.co.z -= sag * t * math.cos(v.co.y / (d + over * 2) * math.pi)
            q.append(move(o, (x, 0, zz + 0.04), Matrix.Rotation(s * (slope - 0.05), 3, "Y")))
    q.append(worn(rod((0, -d / 2 - over, z + h - 0.02), (0, d / 2 + over, z + h - 0.02), 0.13, SAND, 8), 0.04, 2, seed, 3))
    # Filled gable ends.
    for s in (-1, 1):
        bm = bmesh.new()
        for y in (s * (d / 2 - 0.02), s * (d / 2 - 0.22)):
            [bm.verts.new((x, y, zz)) for x, zz in ((-w / 2, z - 0.05), (w / 2, z - 0.05), (0, z + h - 0.05))]
        bm.verts.ensure_lookup_table()
        a = bm.verts
        for f in ((0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)):
            bm.faces.new([a[i] for i in f])
        q.append(from_bm(bm, "gable", BRICK, 20))
    return q


# --- The sleeping city. Fronts face ahead (y) ---------------------------------
def house(w, d, wall, roof, seed, storeys):
    q = [worn(box((0, 0, wall / 2 - 0.1), (w, d, wall + 0.2), BRICK, 0.08, 1), 0.07, 0.9, seed, 3)]
    for x in (-1, 1):
        for y in (-1, 1):
            for i in range(int(wall / 0.55)):
                q.append(box((x * (w / 2 - 0.1), y * (d / 2 - 0.1), 0.27 + i * 0.55), (0.5 if i % 2 else 0.36, 0.36 if i % 2 else 0.5, 0.48), SAND, 0.03, 1))
    for i in range(1, storeys):
        q.append(box((0, 0, wall * i / storeys), (w + 0.16, d + 0.16, 0.16), SAND, 0.03, 1))
    q += gable(w, d, wall, roof, seed=seed)
    q += arch_cut(1.0, 1.35, d / 2 + 0.03, 0.22, SAND)
    q.append(box((0, d / 2 + 0.0, 0.95), (1.0, 0.1, 1.9), PLANK, 0.02, 1))
    q.append(box((0, d / 2 + 0.3, 0.08), (1.6, 0.6, 0.18), SAND, 0.03, 1))
    rnd = random.Random(seed)
    for i in range(storeys):
        z = wall * (i + 0.55) / storeys
        for x in (-w * 0.29, w * 0.29):
            q += window(x, d / 2 + 0.02, z, 0.62, 0.85, 0, rnd.random() < 0.55)
            if i:
                q += window(x, -d / 2 - 0.02, z, 0.62, 0.85, math.pi, rnd.random() < 0.3)
        for s in (-1, 1):
            if rnd.random() < 0.7:
                q += window(s * (w / 2 + 0.02), rnd.uniform(-0.3, 0.3), z, 0.6, 0.8, -s * math.pi / 2, rnd.random() < 0.4)
    q.append(worn(box((w * 0.3, -d * 0.2, wall + roof * 0.75), (0.5, 0.5, 1.5), BRICK, 0.04, 1), 0.05, 2, seed, 1))
    q.append(box((w * 0.3, -d * 0.2, wall + roof * 0.75 + 0.78), (0.64, 0.64, 0.12), SAND, 0.03, 1))
    return q


done("house_a", house(4.7, 4.3, 3.9, 2.1, 1, 2))
q = house(4.5, 4.2, 6.2, 2.3, 2, 3)
q += [box((0, 2.55, 4.15), (2.2, 0.9, 0.14), PLANK, 0.02, 1), box((-1.05, 2.95, 4.6), (0.09, 0.09, 0.9), PLANK, 0), box((1.05, 2.95, 4.6), (0.09, 0.09, 0.9), PLANK, 0), box((0, 2.95, 5.03), (2.2, 0.1, 0.1), PLANK, 0)]
q += [box((x, 2.95, 4.6), (0.05, 0.05, 0.85), PLANK, 0) for x in np.linspace(-0.85, 0.85, 7)]
done("house_b", q)
q = house(4.8, 4.4, 2.9, 1.8, 3, 1)
q += [worn(box((0, 2.75, 2.45), (4.4, 1.4, 0.09), SLATE, 0.02, 1, Matrix.Rotation(-0.3, 3, "X")), 0.05, 2, 4, 2)]
q += [rod((s * 2.0, 3.3, 0), (s * 2.0, 3.3, 2.25), 0.08, PLANK, 8) for s in (-1, 1)]
done("house_c", q)

# The bell tower, 17 m.
q = [worn(box((0, 0, 5.4), (4.9, 4.9, 11.0), BRICK, 0.1, 1, None, "t", (0.9, 0.9)), 0.08, 0.7, 7, 5)]
for i in range(18):
    k = 1 - 0.1 * i / 18
    for x in (-1, 1):
        for y in (-1, 1):
            q.append(box((x * 2.38 * k, y * 2.38 * k, 0.3 + i * 0.6), (0.62 if i % 2 else 0.42, 0.42 if i % 2 else 0.62, 0.54), SAND, 0.03, 1))
for z, s in ((3.7, 4.95), (7.3, 4.75), (10.95, 4.9)):
    q.append(worn(box((0, 0, z), (s, s, 0.3), SAND, 0.06, 1), 0.03, 1.5, 3, 2))
for a in range(4):
    t = Matrix.Rotation(a * math.pi / 2, 3, "Z")
    for z in (5.4, 9.1):
        q += [move(o, (0, 0, 0), t) for o in window(0, 2.32 if z < 6 else 2.22, z, 0.7, 1.4, 0, a != 1)]
    q += [move(o, (0, 0, 0), t) for o in arch_cut(1.9, 1.75, 1.95, 0.5, SAND, 11.2, 0.42)]
    q.append(move(box((1.72, 1.72, 12.6), (0.8, 0.8, 3.1), BRICK, 0.05, 1), (0, 0, 0), t))
q += arch_cut(1.5, 2.0, 2.5, 0.35, SAND, 0, 0.3)
q.append(box((0, 2.42, 1.35), (1.5, 0.14, 2.7), PLANK, 0.02, 1))
q.append(box((0, 0, 14.25), (4.6, 4.6, 0.4), SAND, 0.08, 2))
for a in range(4):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in ((-2.35, -2.35, 14.4), (2.35, -2.35, 14.4), (0.12, -0.12, 17.3), (-0.12, -0.12, 17.3))]
    bm.faces.new(vs)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=4, use_grid_fill=True)
    o = from_bm(bm, "spire", SLATE, 30)
    q.append(move(worn(o, 0.06, 1.6, a, 0), (0, 0, 0), Matrix.Rotation(a * math.pi / 2, 3, "Z")))
q.append(lathe([(0.05, 1.5), (0.3, 1.45), (0.45, 1.1), (0.55, 0.45), (0.8, 0.05), (0.74, 0.0), (0.4, 0.5), (0, 0.9)], mat("iron"), 24, ((0, 0, 11.6), (0, 0, 12.6))))
q.append(rod((-1.7, 0, 13.35), (1.7, 0, 13.35), 0.13, PLANK, 8))
done("tower", q)

# An arch over the street: 6.4 m clear, spanning x.
q = []
for s in (-1, 1):
    for i in range(6):
        q.append(worn(box((s * 3.75, 0, 0.42 + i * 0.82), (1.15 + 0.12 * (i % 2), 1.35 + 0.1 * (i % 2), 0.8), SAND, 0.06, 1), 0.04, 1.3, i + s * 9, 1))
    q.append(box((s * 3.75, 0, 5.05), (1.6, 1.7, 0.26), SAND, 0.05, 1))
for i in range(13):
    a = math.pi * (i + 0.5) / 13
    q.append(worn(box((math.cos(a) * 3.75, 0, 5.2 + math.sin(a) * 3.3), (1.05, 1.35 + (0.15 if i == 6 else 0), 0.86), SAND, 0.05, 1, Matrix.Rotation(math.pi - a + math.pi / 2 - math.pi / 2, 3, "Y")), 0.03, 1.2, i, 1))
done("arch", q)

# Column of the hall: fluted drum on drum, 15.5 m, r 1.25.
q = [worn(box((0, 0, 0.3), (3.3, 3.3, 0.7), SAND, 0.1, 1), 0.05, 1, 1, 2), worn(box((0, 0, 14.95), (3.3, 3.3, 0.9), SAND, 0.1, 1), 0.05, 1, 2, 2)]
for i in range(7):
    z = 0.75 + i * 1.94
    q.append(worn(lathe([(0, 0), (1.15, 0), (1.22, 0.05), (1.22, 1.87), (1.15, 1.92), (0, 1.92)], SAND, 40, ((0, 0, z), (0, 0, z + 1)), bumps=lambda a, h: -0.045 * abs(math.sin(a * 10))), 0.05, 0.8, i, 1))
q.append(lathe([(1.2, 13.9), (1.5, 14.1), (1.62, 14.4), (1.6, 14.55), (0, 14.55)], SAND, 32))
q.append(lathe([(1.6, 0.6), (1.62, 0.75), (1.45, 0.95), (1.2, 1.0)], SAND, 32))
done("column", q)


# --- Bones of something enormous ------------------------------------------------
def bone(points, radii, seed, sides=12, flat=1.0, steps=5):
    o = pipe(points, 1, BONE, sides, radii=radii, steps=steps)
    for v in o.data.vertices:
        c = v.co
        v.co += v.normal * (mn.noise(c * 0.8 + V((seed, 0, 0))) * 0.13 + mn.noise(c * 3 + V((seed, 0, 0))) * 0.035)
    return o


q = []
for s in (-1, 1):
    q.append(bone([(s * 9.3, 0.3, -0.8), (s * 9.6, 0.15, 3), (s * 9.35, 0, 8), (s * 8.3, -0.3, 12.2), (s * 5.4, -0.6, 15.6), (s * 1.6, -0.5, 16.9)], [0.35, 0.62, 0.7, 0.72, 0.8, 0.95], s * 3, 12))
done("rib_pair", q)
q = []
for i in range(19):
    y = -20 + i * 2.2
    q.append(rough_up(lathe([(0, -0.85), (0.95, -0.85), (1.1, -0.7), (0.82, -0.2), (0.82, 0.2), (1.1, 0.7), (0.95, 0.85), (0, 0.85)], BONE, 14, ((0, y, 0), (0, y + 1, 0))), 0.12, 1.1, i))
    q.append(bone([(0, y, 0.7), (0, y - 0.4, 1.9), (0, y - 1.0, 3.1)], [0.5, 0.3, 0.12], i, 8, steps=2))
    for s in (-1, 1):
        q.append(bone([(s * 0.7, y, 0.2), (s * 1.7, y - 0.2, 0.55), (s * 2.5, y - 0.35, 0.35)], [0.42, 0.28, 0.2], i + 20 * s, 8, steps=2))
done("spine", q)

# The skull: sculpted from lumps, hollows cut out of it. Floor at 0, snout ahead.
# Its mouth is a way in, 6.6 m across, middle at 4.4 m up.
bm_parts = []
for c, r in (((0, -1.0, 9.6), (8.0, 8.6, 6.6)), ((0, 5.2, 8.6), (5.6, 7.2, 4.0)), ((0, 9.6, 8.0), (4.3, 4.6, 3.0)), ((-6.3, 1.0, 6.8), (2.6, 5.2, 2.2)), ((6.3, 1.0, 6.8), (2.6, 5.2, 2.2)), ((0, -3, 14.6), (1.8, 6.5, 2.4))):
    bm_parts.append(ball(c, 1, BONE, 32, 20, r))
for s in (-1, 1):
    bm_parts.append(bone([(s * 7.8, -3.5, 7.4), (s * 7.6, 0.5, 3.4), (s * 6.2, 5.0, 1.4), (s * 4.7, 10.0, 0.7), (s * 1.6, 12.6, 0.9)], [1.5, 1.5, 1.3, 1.15, 0.95], s, 14))
bm_parts.append(ball((0, 12.4, 0.9), 1, BONE, 16, 10, (2.6, 1.1, 0.95)))
sk = join(bm_parts, "skull")


def carve(o, c, r):
    cutter = ball(c, 1, BONE, 28, 18, r)
    m = o.modifiers.new("b", "BOOLEAN")
    m.operation, m.object, m.solver = "DIFFERENCE", cutter, "EXACT"
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="b")
    bpy.data.objects.remove(cutter)


def remesh(o, size):
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size = "VOXEL", size
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="r")


remesh(sk, 0.22)
for s in (-1, 1):
    carve(sk, (s * 5.0, 6.0, 9.8), (2.7, 3.0, 2.35))  # eyes
    carve(sk, (s * 1.35, 13.4, 9.0), (0.95, 2.0, 1.25))  # nose
    carve(sk, (s * 7.6, -1.2, 10.6), (2.0, 3.6, 2.6))  # temples
carve(sk, (0, 4, 4.3), (4.3, 13.5, 3.75))  # the way in
carve(sk, (0, -4.5, 5.2), (5.9, 7.2, 5.0))  # the hollow inside
remesh(sk, 0.2)
m = sk.modifiers.new("s", "SMOOTH")
m.factor, m.iterations = 0.5, 5
bpy.ops.object.modifier_apply(modifier="s")
for v in sk.data.vertices:
    c = v.co
    v.co = c + v.normal * (mn.noise(c * 0.5) * 0.35 + mn.noise(c * 1.6) * 0.12 - 0.09 * max(0, 1 - abs(mn.noise(c * 0.7 + V((3, 0, 0)))) * 14))
m = sk.modifiers.new("d", "DECIMATE")
m.ratio = 9000 / max(1, sum(len(p.vertices) - 2 for p in sk.data.polygons))
bpy.ops.object.modifier_apply(modifier="d")
sk.data.set_sharp_from_angle(angle=math.radians(60))
for p in sk.data.polygons:
    p.use_smooth = True
q = [sk]
for i in range(8):
    for s in (-1, 1):
        t = i / 7
        x = s * (1.1 + 3.4 * math.sin(t * 1.35))
        y = 12.9 - 7.5 * t ** 1.2
        l = (2.5 if i == 2 else 1.55) * (1 - 0.35 * t)
        q.append(rod((x, y, 6.5), (x * 0.96, y + 0.15, 6.5 - l), 0.42 * (1 - 0.3 * t), BONE, 9, r2=0.05, bevel=0.03))
done("skull", q)
# Teeth shut across the mouth, 7 m wide: only the blast opens them.
q = []
for i in range(7):
    x = (i - 3) * 1.02
    h = 3.9 - 0.12 * abs(i - 3) ** 1.6
    q.append(bone([(x, 0, 7.3), (x, 0.12, 5.2), (x * 0.98, 0.2, 7.3 - h - 0.5)], [0.62, 0.55, 0.07], i, 10, steps=3))
    if i < 6:
        x += 0.51
        q.append(bone([(x, 0.1, 0.2), (x, 0.22, 2.0), (x * 0.98, 0.3, 4.3 - 0.1 * abs(i - 2.5))], [0.6, 0.5, 0.07], i + 30, 10, steps=3))
done("jaw", q)


# --- Crystal, ice, stone ----------------------------------------------------------
def prism(c, d, r, l, m, sides=6, seed=0, point=0.2):
    rnd = random.Random(seed)
    d = V(d).normalized()
    s = d.orthogonal().normalized()
    u = d.cross(s)
    bm = bmesh.new()
    w = [r * rnd.uniform(0.78, 1.15) for _ in range(sides)]
    rows = []
    for t, k in ((0, 0.9), (0.45, 1.0), (1 - point, 0.95)):
        rows.append([bm.verts.new(V(c) + d * (l * t + (rnd.uniform(-0.05, 0.05) * l if t > 0.7 else 0)) + (s * math.cos(TAU * i / sides) + u * math.sin(TAU * i / sides)) * w[i] * k) for i in range(sides)])
    tip = bm.verts.new(V(c) + d * l + s * rnd.uniform(-0.25, 0.25) * r)
    for a, b in zip(rows, rows[1:]):
        for i in range(sides):
            bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
    for i in range(sides):
        bm.faces.new((rows[-1][i], rows[-1][(i + 1) % sides], tip))
    return from_bm(bm, "prism", m, 8)


GLOWCRYSTAL = mat("crystal", 0.12)
q = [prism((0, 0, -1), (0.02, 0, 1), 1.35, 13.5, GLOWCRYSTAL, seed=1)]
for i in range(6):
    a = i * 1.13
    q.append(prism((math.cos(a) * 1.1, math.sin(a) * 1.1, -1), (math.cos(a) * 0.55, math.sin(a) * 0.55, 1), 0.55 + 0.12 * (i % 3), 4.2 + (i % 3) * 1.4, GLOWCRYSTAL, seed=i + 5))
done("crystal_giant", q)
q = [prism((math.cos(i * 1.7) * 0.1, math.sin(i * 1.7) * 0.1, -0.15), (math.cos(i * 1.7) * (0.15 + 0.1 * i), math.sin(i * 1.7) * (0.15 + 0.1 * i), 1), 0.13 + 0.03 * (i % 3), 1.25 - 0.14 * i, GLOWCRYSTAL, 6, i) for i in range(6)]
done("s_crystal", q)


def rock(seed, r, n, m, flat=0.75):
    o = ball((0, 0, 0), r, m, 16, 10)
    rnd = random.Random(seed)
    cuts = [(V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized(), r * rnd.uniform(0.6, 0.85)) for _ in range(n)]
    for v in o.data.vertices:
        for d, k in cuts:
            e = v.co.dot(d) - k
            if e > 0:
                v.co -= d * e
        v.co += v.co.normalized() * mn.noise(v.co * 2 / r + V((seed, 0, 0))) * 0.09 * r
        v.co.z *= flat
    o.data.set_sharp_from_angle(angle=math.radians(32))
    return o


done("boulder", [rock(3, 1.0, 12, RUBBLE, 0.95)])
done("s_pebble", [move(rock(5, 0.24, 8, RUBBLE), (0, 0, 0.05)), move(rock(6, 0.14, 7, RUBBLE), (0.3, 0.12, 0.02)), move(rock(8, 0.1, 6, RUBBLE), (-0.2, 0.25, 0.02))])


def drip(seed, r, l, m, bend=0.0):
    rnd = random.Random(seed)
    k = [1.0, 0.72, 0.5, 0.4, 0.27, 0.16, 0.03]
    o = lathe([(0, 0.25)] + [(r * k[i] * rnd.uniform(0.9, 1.1), -l * i / 6) for i in range(7)] + [(0, -l * 1.02)], m, 9)
    for v in o.data.vertices:
        t = max(0, -v.co.z / l)
        v.co.x += bend * t * t
        v.co += V((mn.noise(v.co * 2.5), mn.noise(v.co * 2.5 + V((5, 0, 0))), 0)) * r * 0.22
    return o


done("s_stalactite", [drip(1, 0.42, 2.3, SAND, 0.1), move(drip(2, 0.26, 1.2, SAND), (0.55, 0.2, 0)), move(drip(3, 0.18, 0.8, SAND), (-0.4, 0.35, 0))])
done("s_icicle", [drip(4, 0.24, 2.2, ICE), move(drip(5, 0.17, 1.5, ICE), (0.36, 0.1, 0)), move(drip(6, 0.14, 1.1, ICE), (-0.28, 0.2, 0)), move(drip(7, 0.1, 0.7, ICE), (0.1, -0.3, 0))])


# --- Roots, mushrooms, grass, trees ------------------------------------------------
def root(points, r, seed):
    o = pipe(points, r, BARK, 9, radii=[r * 1.5, r * 1.1, r * 0.8, r * 0.5, r * 0.2], steps=5)
    return rough_up(o, r * 0.5, 1.5 / max(r, 0.2), seed)


for name, k, n in (("root_big", 1.0, 6), ("root", 0.55, 4)):
    q = []
    rnd = random.Random(n)
    for i in range(n):
        a = TAU * i / n + rnd.uniform(-0.3, 0.3)
        p = [V((math.cos(a) * 0.5 * k, math.sin(a) * 0.5 * k, 1.5))]
        for j in range(1, 6):
            out = (0.6 + j * 0.55 + rnd.uniform(-0.3, 0.4)) * k
            p.append(V((math.cos(a + rnd.uniform(-0.35, 0.35)) * out, math.sin(a + rnd.uniform(-0.35, 0.35)) * out, 1.5 - j * (1.5 + rnd.uniform(0, 0.5)) * k)))
        q.append(root(p, 0.34 * k * rnd.uniform(0.7, 1.2), i))
        e = p[3]
        q.append(root([e, e + V((rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6), -0.9)) * k, e + V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), -2.2)) * k], 0.12 * k, i + 40))
    done(name, q)
q = []
for i, (x, y, h, r) in enumerate(((0, 0, 0.75, 0.42), (0.42, 0.18, 0.45, 0.25), (-0.3, 0.32, 0.34, 0.2), (0.1, -0.38, 0.26, 0.15))):
    q.append(pipe([(x, y, -0.1), (x + 0.03, y, h * 0.5), (x, y + 0.02, h)], 0.05, BONE, 7, radii=[r * 0.22, r * 0.14, r * 0.16], steps=3))
    q.append(lathe([(0, h + r * 0.62), (r * 0.45, h + r * 0.5), (r * 0.85, h + r * 0.2), (r, h - r * 0.08), (r * 0.9, h - r * 0.1), (r * 0.2, h + r * 0.1)], CAP, 14, ((x, y, 0), (x, y, 1))))
done("s_mushroom", q)


def blades(n, spread, high, m, seed, wide=0.035):
    rnd = random.Random(seed)
    bm = bmesh.new()
    for _ in range(n):
        a, d = rnd.uniform(0, TAU), spread * math.sqrt(rnd.random())
        b = V((math.cos(a) * d, math.sin(a) * d, -0.05))
        t = rnd.uniform(0, TAU)
        s = V((math.cos(t), math.sin(t), 0)) * wide
        lean = V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)) * 0.35 * high
        h = high * rnd.uniform(0.55, 1.1)
        v = [bm.verts.new(b - s), bm.verts.new(b + s), bm.verts.new(b + lean * 0.35 + V((0, 0, h * 0.6)) + s * 0.7), bm.verts.new(b + lean * 0.35 + V((0, 0, h * 0.6)) - s * 0.7), bm.verts.new(b + lean + V((0, 0, h)))]
        bm.faces.new(v[:4])
        bm.faces.new((v[3], v[2], v[4]))
    return from_bm(bm, "blades", m, None)


done("s_grass", [blades(16, 0.75, 0.62, TURF, 3)])
q = [blades(8, 0.4, 0.45, TURF, 5)]
rnd = random.Random(9)
for i in range(5):
    x, y, h = rnd.uniform(-0.4, 0.4), rnd.uniform(-0.4, 0.4), rnd.uniform(0.4, 0.65)
    q.append(pipe([(x, y, 0), (x + 0.03, y, h * 0.5), (x + 0.05, y + 0.02, h)], 0.012, TURF, 4, steps=2))
    q.append(lathe([(0, 0.0), (0.05, 0.02), (0.12, 0.08), (0.1, 0.085), (0.03, 0.05), (0, 0.06)], SNOW if i % 2 else mat("lava", 0.15), 7, ((x + 0.05, y + 0.02, h - 0.02), (x + 0.1, y + 0.05, h + 0.2))))
done("s_flower", q)


def tree(name, seed, high, leaf, snow=False):
    rnd = random.Random(seed)
    q = [root([(0.0, 0, -0.6), (0.05, 0.05, high * 0.25), (-0.1, 0.1, high * 0.5), (0.05, 0, high * 0.8), (0, 0, high)][::1], 0.2 if snow else 0.27, seed)]
    bm = bmesh.new()

    def leafy(c, d, size):
        d = d.normalized()
        s = d.cross(V((0, 0, 1)))
        s = (s if s.length > 0.1 else V((1, 0, 0))).normalized() * size * 0.36
        up = s.cross(d).normalized() * size * rnd.uniform(-0.12, 0.12)
        v = [bm.verts.new(c), bm.verts.new(c + d * size * 0.45 + s + up), bm.verts.new(c + d * size), bm.verts.new(c + d * size * 0.45 - s + up)]
        bm.faces.new(v)

    if snow:
        tiers = 9
        for i in range(tiers):
            z = high * (0.2 + 0.8 * i / tiers)
            R = (1 - i / tiers) * high * 0.27 + 0.25
            n = 13 - i
            for j in range(n):
                a = TAU * j / n + i * 0.7
                d = V((math.cos(a), math.sin(a), -0.32))
                for k in range(5):
                    leafy(V((0, 0, z)) + d * R * (0.12 + k * 0.2), d + V((rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), rnd.uniform(-0.15, 0.1))), R * 0.42 + 0.15)
    else:
        for i in range(8):
            a = i * 2.4
            z = high * (0.42 + 0.07 * i)
            R = high * 0.33 * (1 - 0.05 * i)
            tip = V((math.cos(a) * R, math.sin(a) * R, z + high * 0.2))
            q.append(root([(0, 0, z * 0.82), (tip.x * 0.45, tip.y * 0.45, z), tuple(tip)], 0.085, i + 60))
            for j in range(84):
                p = V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 0.75)))
                p = p.normalized() * (0.35 + 0.65 * rnd.random() ** 0.4) * high * 0.165
                leafy(tip + p, p + V((0, 0, 0.12 * high)), high * 0.088)
    q.append(from_bm(bm, "leaves", leaf, None))
    done(name, q)


tree("tree", 3, 8.0, TURF)
tree("tree_b", 8, 6.2, TURF)
tree("pine", 5, 9.0, mat("snow"), True)

objs = list(things.values())
if MODE not in ("draft", "bake"):
    for name in [o.name for o in objs]:
        for o in objs:
            o.hide_render = o.name != name
        studio([things[name]], os.path.join(OUT, f"g_{name}.png"), views=((32, 12),), size=(560, 560), spp=12)
    for o in objs:
        o.hide_render = False
if MODE != "look":
    sc = bpy.context.scene
    sc.cycles.samples = 16
    w = bpy.data.worlds.new("ao")
    sc.world = w
    w.light_settings.distance = 1.2
    for i, o in enumerate(objs):
        o.location = (i * 60, 0, 0)
        kinds = [s.material.name.split(":") for s in o.material_slots]
        for c in list(o.data.color_attributes):
            o.data.color_attributes.remove(c)
        o.data.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
        o.data["kinds"] = ",".join(k[0] for k in kinds)
    for x in bpy.context.selected_objects:
        x.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    print("BAKED shade", flush=True)
    for o in objs:
        me = o.data
        kinds = [s.material.name.split(":") for s in o.material_slots]
        ca = me.color_attributes["Color"]
        n = len(me.loops)
        a = np.empty(n * 4, np.float32)
        ca.data.foreach_get("color", a)
        a = a.reshape(-1, 4)
        for p in me.polygons:
            k = kinds[p.material_index]
            s = slice(p.loop_start, p.loop_start + p.loop_total)
            a[s, 0] = 0.15 + 0.85 * a[s, 0]
            a[s, 1] = (KIND[k[0]] + 0.5) / 32
            a[s, 2] = float(k[1])
        if o.name in ("tree", "tree_b", "pine"):
            # Leaves let light through: they never shade each other as much as a bake thinks.
            a[:, 0] = np.maximum(a[:, 0], 0.62)
        a[:, 3] = 1
        ca.data.foreach_set("color", a.reshape(-1))
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = 0
        o.location = (0, 0, 0)
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
    write(objs, os.path.join(OUT, "grown.glb"), "grown")

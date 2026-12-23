"""Model everything that lives and grows in Echolight's caves, as one glTF file.

Usage: blender -b --factory-startup -P apps/web/scripts/art/echolight-models.py -- out.glb

All shapes are made here, nothing is imported. The game (cave-view.ts) finds
them by object name. Colour comes from the game: the only thing baked here is
soft shading in the hollows, in the vertex colours. Blender is Z-up; creatures
face +X. One unit is one unit of the game's caves, which are 2 units a tile.
"""

import math
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

OUT = sys.argv[sys.argv.index("--") + 1]
TAU = math.tau

bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(8)
MAT = bpy.data.materials.new("echo")


def link(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    mesh.materials.append(MAT)
    return ob


def apply(ob, kind, **settings):
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    m = ob.modifiers.new(kind, kind)
    for k, v in settings.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)
    ob.select_set(False)


def finish(ob, faces=None, angle=50, hollow=1.0):
    """Thin it out, smooth it, and bake dark hollows into the vertex colours."""
    ob.data.calc_loop_triangles()
    n = len(ob.data.loop_triangles)
    if faces and n > faces:
        apply(ob, "DECIMATE", ratio=faces / n)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    ob.select_set(False)
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    shade = []
    for v in bm.verts:
        c = 0.0
        for e in v.link_edges:
            d = (e.other_vert(v).co - v.co).normalized()
            c += d.dot(v.normal)
        shade.append(c / max(1, len(v.link_edges)))
    for _ in range(2):
        shade = [
            (shade[v.index] + sum(shade[e.other_vert(v).index] for e in v.link_edges))
            / (1 + len(v.link_edges))
            for v in bm.verts
        ]
    bm.free()
    layer = me.color_attributes.new("Color", "BYTE_COLOR", "POINT")
    for i, s in enumerate(shade):
        a = max(0.15, min(1.0, 0.82 - s * 2.4 * hollow))
        layer.data[i].color_srgb = (a, a, a, 1)
    me.color_attributes.active_color = layer
    return ob


def ball(bm, at, size, seg=16):
    got = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 2, radius=1)
    s = size if isinstance(size, (tuple, list)) else (size,) * 3
    bmesh.ops.transform(
        bm, matrix=Matrix.Translation(at) @ Matrix.Diagonal((*s, 1)), verts=got["verts"]
    )
    return got["verts"]


def tube(bm, points, radii, seg=8, flat=1.0, close=True):
    pts = [Vector(p) for p in points]
    rings = []
    side = None
    for i, p in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if side is None:
            side = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0)))
        side = (side - along * side.dot(along)).normalized()
        up = side.cross(along)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append(
            [
                bm.verts.new(p + r * (math.cos(TAU * k / seg) * side + flat * math.sin(TAU * k / seg) * up))
                for k in range(seg)
            ]
        )
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    if close:
        bm.faces.new(reversed(rings[0]))
        bm.faces.new(rings[-1])


def fuse(name, bm, voxel, smooth=6):
    """Melt overlapping shapes into one skin."""
    ob = link(name, bm)
    apply(ob, "REMESH", mode="VOXEL", voxel_size=voxel)
    apply(ob, "SMOOTH", factor=0.5, iterations=smooth)
    return ob


def ruffle(ob, amount, scale, ridged=False, seed=0.0, along=None):
    """Push the surface in and out with noise."""
    me = ob.data
    normals = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, normals):
        p = v.co * scale + Vector((seed, seed * 1.7, seed * 0.3))
        if along:
            p = Vector((p.x * along[0], p.y * along[1], p.z * along[2]))
        f = noise.fractal(p, 0.9, 2.1, 4)
        if ridged:
            f = 0.5 - abs(f) * 1.6
        v.co += n * f * amount
    me.update()


def join(name, *obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    bpy.ops.object.select_all(action="DESELECT")
    obs[0].name = name
    obs[0].data.name = name
    return obs[0]


# --- The bat -----------------------------------------------------------------


def ear(bm, side, base, size=1.0, lean=0.0):
    """A big cupped ear, open to the front."""
    rows = 7
    cols = 7
    grid = []
    for i in range(rows):
        t = i / (rows - 1)
        w = 0.155 * size * math.sin(math.pi * (0.2 + 0.8 * t) ** 0.8) ** 0.75 if t < 1 else 0.0
        line = []
        for j in range(cols):
            u = j / (cols - 1) * 2 - 1
            x = -0.06 * size * (1 - u * u) - 0.13 * size * t * t + lean * t
            y = u * w + side * 0.13 * size * t
            z = 0.42 * size * t - 0.03 * size * u * u
            line.append(Vector(base) + Vector((x, y, z)))
        grid.append(line)
    back = [[p + Vector((-0.028 * size, 0, 0.0)) for p in line] for line in grid]
    fv = [[bm.verts.new(p) for p in line] for line in grid]
    bv = [[bm.verts.new(p) for p in line] for line in back]
    for i in range(rows - 1):
        for j in range(cols - 1):
            bm.faces.new((fv[i][j], fv[i][j + 1], fv[i + 1][j + 1], fv[i + 1][j]))
            bm.faces.new((bv[i][j + 1], bv[i][j], bv[i + 1][j], bv[i + 1][j + 1]))
    for i in range(rows - 1):
        bm.faces.new((fv[i][0], fv[i + 1][0], bv[i + 1][0], bv[i][0]))
        bm.faces.new((fv[i + 1][-1], fv[i][-1], bv[i][-1], bv[i + 1][-1]))
    for j in range(cols - 1):
        bm.faces.new((fv[-1][j], fv[-1][j + 1], bv[-1][j + 1], bv[-1][j]))


def bat_body(name="bat_body", baby=False):
    bm = bmesh.new()
    k = 1.22 if baby else 1.0
    ball(bm, (0, 0, 0), (0.34, 0.24, 0.24))
    ball(bm, (-0.24, 0, -0.03), (0.22, 0.17, 0.17))
    ball(bm, (0.16, 0, 0.05), (0.24, 0.25, 0.25))
    ball(bm, (0.42, 0, 0.13), (0.2 * k, 0.19 * k, 0.185 * k))
    ball(bm, (0.57 * (1.03 if baby else 1), 0, 0.08), (0.12, 0.095, 0.08))
    ball(bm, (0.5, 0, 0.0), (0.1, 0.08, 0.05))
    for s in (-1, 1):
        ball(bm, (0.1, s * 0.2, 0.08), (0.14, 0.1, 0.11))
    ob = fuse(name, bm, 0.028, 5)
    # Fur: fine ridges combed backwards.
    ruffle(ob, 0.028, 9, ridged=True, along=(0.45, 1.3, 1.3))
    finish(ob, 1500, hollow=1.6)

    bm = bmesh.new()
    for s in (-1, 1):
        ear(bm, s, (0.4, s * 0.11 * k, 0.24 * k), 1.0 * k)
        # Nostrils, and the leaf of skin some bats call through.
        ball(bm, (0.68, s * 0.035, 0.11), (0.022, 0.018, 0.02), 6)
        for toe in range(3):
            tube(
                bm,
                [(-0.4, s * (0.07 + toe * 0.03), -0.08), (-0.5, s * (0.075 + toe * 0.035), -0.12), (-0.53, s * (0.075 + toe * 0.035), -0.19)],
                [0.016, 0.012, 0.004],
                5,
            )
    tube(bm, [(0.65, 0, 0.12), (0.66, 0, 0.19), (0.62, 0, 0.27)], [0.03, 0.042, 0.004], 6, 0.35)
    tube(bm, [(-0.42, 0, -0.04), (-0.62, 0, -0.07), (-0.8, 0, -0.05)], [0.03, 0.02, 0.006], 6)
    extra = finish(link("tmp", bm), angle=60)
    return join(name, ob, extra)


def sheet(bm, edge_a, edge_b, rows, belly, thick=0.008):
    """Stretched skin between two lines of points, sagging in the middle."""
    n = len(edge_a)
    top, low = [], []
    for i in range(n):
        a, b = Vector(edge_a[i]), Vector(edge_b[i])
        lt, ll = [], []
        for j in range(rows + 1):
            t = j / rows
            p = a.lerp(b, t)
            p.z += belly * math.sin(math.pi * t) * math.sin(math.pi * (0.15 + 0.7 * i / (n - 1)))
            lt.append(bm.verts.new(p + Vector((0, 0, thick))))
            ll.append(bm.verts.new(p - Vector((0, 0, thick))))
        top.append(lt)
        low.append(ll)
    for i in range(n - 1):
        for j in range(rows):
            bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]))
            bm.faces.new((low[i][j + 1], low[i + 1][j + 1], low[i + 1][j], low[i][j]))


def wings():
    """Left and right wings, each in two parts that hinge at the wrist."""
    wrist = Vector((0.2, 0.62, 0.05))
    f5 = Vector((-0.42, 0.66, 0.0))  # The finger the wing folds along.
    for side, tag in ((1, "l"), (-1, "r")):
        bm = bmesh.new()
        elbow = Vector((0.02, 0.3, 0.0))
        front = [Vector((0.06, 0.0, 0.0)), Vector((0.1, 0.16, 0.0)), Vector((0.12, 0.33, 0.01)), Vector((0.17, 0.48, 0.03)), wrist]
        # A scalloped trailing edge.
        back = [Vector((-0.44, 0.04, -0.03)), Vector((-0.36, 0.2, 0.0)), Vector((-0.31, 0.36, 0.01)), Vector((-0.34, 0.52, 0.0)), f5]
        sheet(bm, front, back, 5, 0.05)
        tube(bm, [(0.05, 0, 0), elbow, wrist], [0.045, 0.03, 0.022], 6)
        tube(bm, [wrist, wrist.lerp(f5, 0.5) + Vector((0, 0.03, 0.03)), f5], [0.02, 0.014, 0.005], 5)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((1, side, 1, 1)), verts=bm.verts)
        finish(link(f"wing_{tag}", bm), angle=60)

        bm = bmesh.new()
        tips = [f5 - wrist, Vector((-0.5, 0.42, -0.02)), Vector((-0.24, 0.8, 0.0)), Vector((0.02, 0.86, 0.0))]
        for a, b in zip(tips, tips[1:]):
            mid = a.lerp(b, 0.5) * 0.83
            ea = [Vector((0, 0, 0))] * 5
            quad = [a, a.lerp(mid, 0.55) * 1.0, mid, b.lerp(mid, 0.55), b]
            ea = [Vector((0.0, 0.001 * i, 0)) for i in range(5)]
            sheet(bm, ea, quad, 5, 0.045)
        for i, t in enumerate(tips[1:]):
            bend = t * 0.5 + Vector((0.05, 0.02, 0.035))
            tube(bm, [(0, 0, 0), bend, t], [0.02, 0.014, 0.004], 5)
        # The thumb, a little hook.
        tube(bm, [(0, 0, 0.01), (0.09, 0.03, 0.05), (0.13, 0.03, 0.0)], [0.02, 0.014, 0.003], 5)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((1, side, 1, 1)), verts=bm.verts)
        ob = finish(link(f"hand_{tag}", bm), angle=60)
        ob.location = (wrist.x, wrist.y * side, wrist.z)


def pup():
    """Asleep under the roof, wrapped in its own wings. Origin at the feet."""
    bm = bmesh.new()
    ball(bm, (0, 0, -0.34), (0.17, 0.19, 0.27))
    ball(bm, (0.03, 0, -0.62), (0.155, 0.16, 0.145))
    ball(bm, (0.15, 0, -0.65), (0.07, 0.065, 0.055))
    tube(bm, [(0, 0.05, 0.0), (0, 0.07, -0.16)], [0.03, 0.05], 8)
    tube(bm, [(0, -0.05, 0.0), (0, -0.07, -0.16)], [0.03, 0.05], 8)
    ob = fuse("pup", bm, 0.024, 5)
    ruffle(ob, 0.018, 10, ridged=True, along=(1.2, 1.2, 0.4))
    finish(ob, 800, hollow=1.6)
    bm = bmesh.new()
    for s in (-1, 1):
        # Folded wings, crossed over the chest.
        a = [Vector((0.02 + 0.16 * math.sin(t * 2.6), s * (0.21 - 0.2 * t * t), -0.1 - 0.02 * t)) for t in (0, 0.25, 0.5, 0.75, 1)]
        b = [Vector((0.04 + 0.19 * math.sin(t * 2.6), s * (0.2 - 0.22 * t * t), -0.6 + 0.1 * t)) for t in (0, 0.25, 0.5, 0.75, 1)]
        sheet(bm, a, b, 5, 0.0, 0.012)
        tube(bm, [a[0], a[2] + Vector((0.02, 0, 0)), b[2] + Vector((0.03, 0, 0.02))], [0.028, 0.024, 0.008], 5)
        got = bmesh.new()
        ear(got, s, (0, 0, 0), 0.78)
        bmesh.ops.transform(
            got,
            matrix=Matrix.Translation((0.02, s * 0.1, -0.7)) @ Matrix.Rotation(math.pi, 4, "X") @ Matrix.Diagonal((1, -1, 1, 1)),
            verts=got.verts,
        )
        m = bpy.data.meshes.new("t")
        got.to_mesh(m)
        got.free()
        bm.from_mesh(m)
    join("pup", ob, finish(link("tmp", bm), angle=60))


def moth():
    bm = bmesh.new()
    ball(bm, (0.04, 0, 0), (0.1, 0.055, 0.06), 10)
    ball(bm, (-0.1, 0, -0.01), (0.13, 0.045, 0.05), 10)
    ball(bm, (0.15, 0, 0.01), (0.045, 0.045, 0.045), 8)
    for s in (-1, 1):
        tube(bm, [(0.17, s * 0.02, 0.03), (0.25, s * 0.07, 0.09), (0.3, s * 0.14, 0.1)], [0.01, 0.014, 0.003], 4, 0.4)
    finish(link("moth_body", bm), 380, angle=70)
    for s, tag in ((1, "l"), (-1, "r")):
        bm = bmesh.new()
        a = [Vector((0.08, 0, 0)), Vector((0.05, 0, 0)), Vector((0.0, 0, 0)), Vector((-0.05, 0, 0)), Vector((-0.09, 0, 0))]
        b = [Vector((0.2, 0.36, 0.01)), Vector((0.06, 0.4, 0)), Vector((-0.06, 0.3, 0)), Vector((-0.2, 0.3, 0)), Vector((-0.24, 0.12, 0))]
        sheet(bm, a, b, 4, 0.03, 0.006)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((1, s, 1, 1)), verts=bm.verts)
        finish(link(f"moth_{tag}", bm), angle=70)


# --- What hunts --------------------------------------------------------------


def fang(bm, base, tip, r):
    a, b = Vector(base), Vector(tip)
    mid = a.lerp(b, 0.55) + (b - a).cross(Vector((0, 1, 0))) * 0.12
    tube(bm, [a, mid, b], [r, r * 0.66, r * 0.05], 6)


def snag():
    """A blind mouth that lives in a crack: a collar, a neck, and two jaws."""
    bm = bmesh.new()
    n = 22
    for i in range(n):
        a = TAU * i / n
        r = 0.46 + 0.07 * math.sin(i * 2.7)
        out = Vector((0.0, math.cos(a), math.sin(a)))
        tube(
            bm,
            [Vector((-0.35, 0, 0)) + out * (r + 0.2), Vector((-0.02, 0, 0)) + out * (r + 0.06), Vector((0.16 + 0.07 * math.sin(i * 4.1), 0, 0)) + out * (r - 0.1)],
            [0.13, 0.12, 0.035],
            7,
        )
    ob = fuse("snag_collar", bm, 0.045, 3)
    ruffle(ob, 0.05, 4, ridged=True)
    finish(ob, 1300, hollow=1.4)

    for name, sign in (("snag_upper", 1), ("snag_lower", -1)):
        bm = bmesh.new()
        long = 0.95 if sign > 0 else 0.86
        for i in range(8):
            t = i / 7
            ball(
                bm,
                (-0.05 + long * t, 0, sign * (0.13 + 0.16 * math.sin(math.pi * (0.25 + 0.6 * t)))),
                (0.17, 0.34 * (1 - 0.62 * t * t), 0.13 * (1 - 0.35 * t)),
                12,
            )
        if sign > 0:
            for i in range(5):
                ball(bm, (0.0 + 0.17 * i, 0, 0.36 - 0.035 * i), (0.1, 0.07, 0.07), 8)
        ob = fuse(name, bm, 0.035, 4)
        ruffle(ob, 0.03, 6, ridged=True, along=(0.6, 1.4, 1.4))
        finish(ob, 1000, hollow=1.5)
        bm = bmesh.new()
        for s in (-1, 1):
            for i in range(7):
                t = i / 6
                x = 0.12 + long * 0.88 * t
                y = s * 0.3 * (1 - 0.66 * t * t)
                tall = (0.2 if i % 2 else 0.29) * (0.75 + 0.5 * t)
                fang(bm, (x, y, sign * 0.13), (x - 0.04, y * 0.86, sign * (0.13 - tall)), 0.034)
        join(name, ob, finish(link("tmp", bm), angle=60))

    # One joint of a neck or a long body, strung together by the game.
    bm = bmesh.new()
    ball(bm, (0, 0, 0), (0.2, 0.3, 0.3), 14)
    ball(bm, (0.02, 0, 0.2), (0.14, 0.09, 0.17), 10)
    for s in (-1, 1):
        ball(bm, (0, s * 0.18, -0.12), (0.17, 0.13, 0.13), 10)
    ob = fuse("joint", bm, 0.04, 3)
    ruffle(ob, 0.02, 7, ridged=True)
    finish(ob, 320, hollow=1.4)


def stalker():
    """Eight long legs and a face with nothing on it but feelers."""
    bm = bmesh.new()
    ball(bm, (0, 0, 0), (0.5, 0.36, 0.3))
    ball(bm, (-0.55, 0, 0.1), (0.52, 0.42, 0.38))
    ball(bm, (-0.98, 0, 0.12), (0.3, 0.26, 0.24))
    ball(bm, (0.42, 0, -0.02), (0.3, 0.25, 0.2))
    ball(bm, (0.64, 0, -0.06), (0.16, 0.17, 0.12))
    for s in (-1, 1):
        for i in range(4):
            ball(bm, (0.3 - 0.24 * i, s * 0.3, -0.05), (0.13, 0.13, 0.13), 10)
    for i in range(6):
        ball(bm, (-0.2 - 0.16 * i, 0, 0.4 - 0.012 * i * i), (0.11, 0.1, 0.12), 8)
    ob = fuse("stalker_body", bm, 0.05, 3)
    ruffle(ob, 0.05, 3.4, ridged=True, along=(1.6, 0.8, 0.8))
    finish(ob, 1700, hollow=1.5)
    bm = bmesh.new()
    for s in (-1, 1):
        tube(bm, [(0.7, s * 0.1, -0.12), (0.92, s * 0.2, -0.24), (1.02, s * 0.06, -0.42)], [0.065, 0.05, 0.008], 7)
        tube(bm, [(0.62, s * 0.14, 0.04), (0.95, s * 0.34, 0.26), (1.5, s * 0.5, 0.2), (1.95, s * 0.56, -0.08)], [0.03, 0.022, 0.013, 0.004], 5)
    join("stalker_body", ob, finish(link("tmp", bm), angle=60))

    # A leg is two of these, one unit long each, stretched to fit.
    for name, r in (("thigh", (0.075, 0.1, 0.06, 0.07)), ("shin", (0.075, 0.05, 0.035, 0.006))):
        bm = bmesh.new()
        tube(bm, [(0, 0, 0), (0.3, 0, 0.02), (0.72, 0, 0.01), (1, 0, 0)], r, 7)
        for i in range(4):
            x = 0.25 + 0.2 * i
            tube(bm, [(x, 0, 0.03), (x + 0.07, 0, 0.14 - 0.015 * i)], [0.02, 0.002], 4)
        finish(link(name, bm), angle=50)


def eel():
    bm = bmesh.new()
    for i in range(7):
        t = i / 6
        ball(bm, (0.7 * t, 0, 0.1 * math.sin(t * 2.4)), (0.2, 0.27 * (1 - 0.5 * t), 0.2 * (1 - 0.45 * t)), 12)
    ball(bm, (0.12, 0, 0.16), (0.3, 0.12, 0.12), 10)
    ob = fuse("eel_head", bm, 0.035, 4)
    ruffle(ob, 0.02, 6, ridged=True, along=(0.5, 1.2, 1.2))
    finish(ob, 800, hollow=1.4)
    bm = bmesh.new()
    for s in (-1, 1):
        for i in range(6):
            x = 0.22 + 0.1 * i
            fang(bm, (x, s * (0.19 - 0.022 * i), 0.0), (x + 0.03, s * (0.21 - 0.024 * i), -0.17 + 0.012 * i), 0.022)
        tube(bm, [(0.5, s * 0.12, 0.0), (0.72, s * 0.32, -0.12), (0.62, s * 0.46, -0.3)], [0.025, 0.014, 0.003], 5)
    ob = join("eel_head", ob, finish(link("tmp", bm), angle=60))
    bm = bmesh.new()
    for i in range(6):
        t = i / 5
        ball(bm, (0.02 + 0.6 * t, 0, -0.07 * math.sin(t * 2.6)), (0.15, 0.19 * (1 - 0.5 * t), 0.075), 10)
    finish(fuse("eel_jaw", bm, 0.035, 4), 380, hollow=1.4)
    bm = bmesh.new()
    a = [Vector((0.5 - i * 0.25, 0, 0)) for i in range(6)]
    b = [Vector((0.42 - i * 0.26, 0, 0.3 * math.sin(math.pi * (0.2 + 0.7 * i / 5)) + 0.03 * (i % 2))) for i in range(6)]
    sheet(bm, a, b, 2, 0.0, 0.012)
    finish(link("fin", bm), angle=70)


# --- The cave ----------------------------------------------------------------


def dripstone(name, tall, wide, seed, rings=16, seg=14):
    """A stalactite hanging from z = 0. Turned over, it is a stalagmite."""
    bm = bmesh.new()
    rows = []
    for i in range(rings + 1):
        t = i / rings
        r = wide * ((1 - t) ** 1.25 * 0.86 + 0.035) + (wide * 0.7 * max(0, 0.14 - t) / 0.14) ** 1.3
        r *= 1 + 0.13 * math.sin(t * 19 + seed) * (1 - t)
        bend = Vector((noise.noise((seed, t * 1.6, 0)), noise.noise((seed + 9, t * 1.6, 0)), 0)) * wide * 0.8 * t
        row = []
        for k in range(seg):
            a = TAU * k / seg
            flute = 1 + 0.12 * math.sin(a * 5 + seed + t * 2)
            row.append(bm.verts.new(Vector((math.cos(a) * r * flute, math.sin(a) * r * flute, -tall * t)) + bend))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bm.faces.new(rows[-1])
    ob = link(name, bm)
    ruffle(ob, wide * 0.13, 2.4 / wide * 0.4, seed=seed)
    finish(ob, angle=75, hollow=1.3)


def boulder(name, size, seed, faces):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1)
    # Slice flats off it, the way broken rock comes.
    rnd = random.Random(seed)
    cuts = [
        (Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized(), rnd.uniform(0.6, 0.86))
        for _ in range(15)
    ]
    for v in bm.verts:
        for n, d in cuts:
            over = v.co.dot(n) - d
            if over > 0:
                v.co -= n * over * 0.92
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    ob = link(name, bm)
    ruffle(ob, 0.06 * min(size), 1.6 / min(size), seed=seed)
    return finish(ob, faces, angle=32, hollow=1.6)


def crystal(name, seed, count):
    """A spray of six-sided crystals growing along +Z out of a knuckle of rock."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    for i in range(count):
        lean = 0 if i == 0 else rnd.uniform(0.35, 1.0)
        turn = TAU * i / max(1, count - 1) + rnd.uniform(-0.3, 0.3)
        tall = 1.5 if i == 0 else rnd.uniform(0.6, 1.2)
        r = 0.19 if i == 0 else rnd.uniform(0.09, 0.15)
        rot = Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(lean, 4, "Y") @ Matrix.Rotation(rnd.uniform(0, 1), 4, "Z")
        at = Matrix.Translation((0.12 * math.cos(turn) * (i > 0), 0.12 * math.sin(turn) * (i > 0), -0.12))
        rows = []
        for h, rr in ((0, 0.75), (tall * 0.72, 1.08), (tall * 0.86, 0.72)):
            rows.append(
                [
                    bm.verts.new(at @ rot @ Vector((math.cos(TAU * k / 6) * r * rr * (1.14 if k % 2 else 0.9), math.sin(TAU * k / 6) * r * rr, h)))
                    for k in range(6)
                ]
            )
        tip = bm.verts.new(at @ rot @ Vector((r * 0.25, 0, tall)))
        for a, b in zip(rows, rows[1:]):
            for k in range(6):
                bm.faces.new((a[k], a[(k + 1) % 6], b[(k + 1) % 6], b[k]))
        for k in range(6):
            bm.faces.new((rows[-1][k], rows[-1][(k + 1) % 6], tip))
    finish(link(name, bm), angle=5)


def moss():
    """A cushion of moss with fronds standing out of it, growing along +Z."""
    for name, seed, count in (("moss_a", 3, 34), ("moss_b", 5, 24)):
        rnd = random.Random(seed)
        bm = bmesh.new()
        for _ in range(count):
            a, d = rnd.uniform(0, TAU), rnd.random() ** 0.6 * 0.62
            x, y = math.cos(a) * d, math.sin(a) * d
            tall = rnd.uniform(0.22, 0.5) * (1.25 - d)
            lean = Vector((x, y, 0)) * 0.7 + Vector((rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1), 0))
            tube(
                bm,
                [(x, y, -0.12), Vector((x, y, tall * 0.55)) + lean * 0.3, Vector((x, y, tall)) + lean],
                [0.035, 0.05, 0.006],
                4,
                0.5,
            )
        finish(link(name, bm), angle=80)


def perch():
    """An old root hanging from the roof, bent into a bar to hang from."""
    bm = bmesh.new()
    tube(bm, [(-0.62, 0.05, 0.75), (-0.6, 0, 0.3), (-0.42, 0, 0.03), (0, 0, -0.03), (0.42, 0, 0.04), (0.58, 0, 0.34), (0.66, 0.05, 0.75)], [0.1, 0.085, 0.08, 0.07, 0.08, 0.075, 0.09], 9)
    tube(bm, [(-0.5, 0, 0.12), (-0.72, 0.06, -0.12), (-0.7, 0.1, -0.42)], [0.045, 0.03, 0.006], 6)
    tube(bm, [(0.5, 0, 0.14), (0.66, -0.06, -0.06), (0.8, -0.05, -0.26)], [0.04, 0.025, 0.005], 6)
    tube(bm, [(0.05, 0, -0.02), (0.12, 0.05, -0.2), (0.08, 0.06, -0.38)], [0.03, 0.02, 0.004], 5)
    ob = link("perch", bm)
    apply(ob, "SUBSURF", levels=1, render_levels=1)
    ruffle(ob, 0.03, 7, ridged=True)
    finish(ob, 900, angle=70)


def bones():
    """What's left of something bigger. It tells you what the snag eats."""
    bm = bmesh.new()
    tube(bm, [(-0.9, 0, 0.06), (-0.4, 0.05, 0.12), (0.2, 0, 0.1), (0.8, -0.05, 0.04)], [0.05, 0.075, 0.07, 0.03], 7)
    for i in range(6):
        x = -0.6 + 0.24 * i
        h = 0.55 * math.sin(math.pi * (0.2 + 0.7 * i / 5))
        for s in (-1, 1):
            tube(bm, [(x, 0, 0.1), (x + 0.04, s * h * 0.7, h * 0.75), (x + 0.12, s * h * 0.75, h * 1.35), (x + 0.2, s * h * 0.25, h * 1.6)], [0.035, 0.035, 0.028, 0.008], 5)
    ball(bm, (-1.15, 0, 0.17), (0.25, 0.17, 0.17), 10)
    ball(bm, (-1.38, 0, 0.11), (0.16, 0.1, 0.09), 8)
    finish(link("bones", bm), 1100, angle=60)


def mushrooms():
    bm = bmesh.new()
    for x, y, h, r in ((0, 0, 0.55, 0.26), (0.28, 0.1, 0.34, 0.17), (-0.24, 0.06, 0.26, 0.14), (0.1, -0.16, 0.2, 0.1)):
        tube(bm, [(x, y, -0.05), (x + 0.03, y, h * 0.5), (x, y, h)], [0.045, 0.035, 0.03], 6)
        rows = []
        for t, z in ((1, 0), (0.96, 0.06), (0.7, 0.15), (0.35, 0.21), (0.02, 0.23)):
            rows.append([bm.verts.new((x + math.cos(TAU * k / 12) * r * t, y + math.sin(TAU * k / 12) * r * t, h + z * r * 3 - 0.02)) for k in range(12)])
        for a, b in zip(rows, rows[1:]):
            for k in range(12):
                bm.faces.new((a[k], a[(k + 1) % 12], b[(k + 1) % 12], b[k]))
        bm.faces.new(reversed(rows[0]))
        bm.faces.new(rows[-1])
    finish(link("mushrooms", bm), angle=50)


bat_body()
wings()
pup()
moth()
snag()
stalker()
eel()
dripstone("drip_a", 2.6, 0.42, 1.0)
dripstone("drip_b", 1.5, 0.34, 4.0)
dripstone("drip_c", 0.8, 0.2, 7.0, 9, 9)
boulder("rock_a", (1.0, 0.8, 0.7), 2, 420)
boulder("rock_b", (0.6, 0.7, 0.45), 5, 260)
boulder("stone", (0.42, 0.42, 0.62), 9, 420)
crystal("crystal_a", 3, 9)
crystal("crystal_b", 11, 7)
moss()
perch()
bones()
mushrooms()

total = 0
for o in bpy.data.objects:
    o.data.calc_loop_triangles()
    total += len(o.data.loop_triangles)
    print("MODEL", o.name, len(o.data.loop_triangles))
print("MODEL total", total)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_materials="EXPORT",
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=False,
    export_animations=False,
    export_texcoords=False,
)
print("SAVED", OUT)

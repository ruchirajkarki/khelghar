"""Model the clock tower and its caretaker for Five of Me, and save them as glTF.

Usage: blender -b --factory-startup -P apps/web/scripts/art/five-of-me-models.py [-- output folder]

Everything is modelled here, nothing is imported. One Blender unit is one tile
of the game. x is right, y is away from the player, z is up. Soft contact
shadows are baked into the vertex colours, so the game needs no textures. The
game (tower-view.ts) finds parts by object name and colours them by material
name. Each part stands in its own bay while it is baked; the game ignores where.
"""

import math
import pathlib
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = pathlib.Path(
    ARGS[0] if ARGS else pathlib.Path(__file__).resolve().parents[2] / "public/models/five-of-me"
)
TAU = math.tau
# How deep a room is: from the cut edge of the stone to the back wall.
FRONT, BACK = -0.55, 1.6


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(5)


def material(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def finish(name, bm, mat, bevel=0.0, segments=1, angle=40, at=(0, 0, 0)):
    """Turn a bmesh into an object, bevelled and smoothed."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    ob.location = at
    mesh.materials.append(material(mat))
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    if bevel:
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, segments, "ANGLE", math.radians(35)
        bpy.ops.object.modifier_apply(modifier="bevel")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    ob.select_set(False)
    return ob


def box(name, lo, hi, mat, bevel=0.02, segments=1, turn=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    lo, hi = Vector(lo), Vector(hi)
    bmesh.ops.scale(bm, vec=hi - lo, verts=bm.verts)
    if turn:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=turn, verts=bm.verts)
    bmesh.ops.translate(bm, vec=(lo + hi) / 2, verts=bm.verts)
    return finish(name, bm, mat, bevel, segments)


def lathe(name, profile, mat, seg=32, axis="Z", at=(0, 0, 0), squash=(1, 1), angle=40):
    """Spin a profile of (radius, height) about an axis through `at`."""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, h))])
        else:
            rings.append(
                [
                    bm.verts.new((squash[0] * r * math.cos(TAU * i / seg), squash[1] * r * math.sin(TAU * i / seg), h))
                    for i in range(seg)
                ]
            )
    for lo, hi in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            quad = list(dict.fromkeys([lo[i % len(lo)], lo[j % len(lo)], hi[j % len(hi)], hi[i % len(hi)]]))
            if len(quad) > 2:
                bm.faces.new(quad)
    # "Y" faces the player: heights run from back to front.
    turn = {"Y": Matrix.Rotation(math.pi / 2, 3, "X"), "X": Matrix.Rotation(math.pi / 2, 3, "Y")}.get(axis)
    if turn:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=turn, verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return finish(name, bm, mat, angle=angle)


def tube(name, points, radii, mat, seg=10, closed=False):
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    n = len(pts)
    rings = []
    for i, p in enumerate(pts):
        a = pts[(i + 1) % n] if closed else pts[min(i + 1, n - 1)]
        b = pts[(i - 1) % n] if closed else pts[max(i - 1, 0)]
        along = (a - b).normalized()
        side = along.cross(Vector((0, 1, 0) if abs(along.y) < 0.9 else (1, 0, 0))).normalized()
        up = side.cross(along)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append(
            [bm.verts.new(p + r * (math.cos(TAU * k / seg) * side + math.sin(TAU * k / seg) * up)) for k in range(seg)]
        )
    for lo, hi in zip(rings, rings[1:] + (rings[:1] if closed else [])):
        for k in range(seg):
            bm.faces.new([lo[k], lo[(k + 1) % seg], hi[(k + 1) % seg], hi[k]])
    if not closed:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    return finish(name, bm, mat, angle=60)


def plate_of(name, outline, holes, y0, y1, mat, bevel=0.012, segments=1):
    """A flat shape in the x-z plane with holes in it, given thickness from y0 to y1."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = abs(y1 - y0) / 2 - bevel
    curve.bevel_depth = bevel
    curve.bevel_resolution = segments - 1
    curve.offset = -bevel
    for ring in [outline, *holes]:
        s = curve.splines.new("POLY")
        s.points.add(len(ring) - 1)
        for p, (x, z) in zip(s.points, ring):
            p.co = (x, z, 0, 1)
        s.use_cyclic_u = True
    ob = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    ob.data.transform(Matrix.Translation((0, (y0 + y1) / 2, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    ob.data.materials.clear()
    ob.data.materials.append(material(mat))
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    ob.select_set(False)
    return ob


def circle(r, n=48, at=(0, 0), start=0.0):
    return [(at[0] + r * math.cos(start + TAU * i / n), at[1] + r * math.sin(start + TAU * i / n)) for i in range(n)]


def gear_outline(r, teeth, depth, lean=0.0, root=0.5, tip=0.3):
    """Tooth tips at radius r. `lean` rakes them over, as on an escape wheel."""
    pts = []
    for i in range(teeth):
        a = TAU * i / teeth
        w = TAU / teeth
        for f, rr in (
            (-root / 2 - 0.06, r - depth), (-root / 2 + 0.02, r - depth * 0.85),
            (-tip / 2 + lean, r - depth * 0.12), (-tip / 2 + 0.05 + lean, r),
            (tip / 2 - 0.05 + lean, r), (tip / 2 + lean, r - depth * 0.12),
            (root / 2 - 0.02, r - depth * 0.85), (root / 2 + 0.06, r - depth),
        ):  # fmt: skip
            pts.append((rr * math.cos(a + f * w), rr * math.sin(a + f * w)))
    return pts


def spokes(r0, r1, count, width):
    """Openings between the spokes of a wheel."""
    holes = []
    for i in range(count):
        a0, a1 = TAU * i / count, TAU * (i + 1) / count
        ring = []
        for k in range(9):
            pad = width / 2 / r1
            a = a0 + pad + (a1 - a0 - 2 * pad) * k / 8
            ring.append((r1 * math.cos(a), r1 * math.sin(a)))
        for k in range(8, -1, -1):
            pad = min(0.45 * (a1 - a0), width / 2 / r0)
            a = a0 + pad + (a1 - a0 - 2 * pad) * k / 8
            ring.append((r0 * math.cos(a), r0 * math.sin(a)))
        holes.append(ring)
    return holes


def join(name, parts, origin=(0, 0, 0)):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.context.scene.cursor.location = (0, 0, 0)
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.data.transform(Matrix.Translation(-Vector(origin)))
    ob.name = ob.data.name = name
    ob.select_set(False)
    return ob


def lay_out(gap=6):
    """Stand the parts well apart, so they don't shade each other."""
    for i, ob in enumerate([o for o in bpy.context.scene.objects if o.type == "MESH" and not o.get("placed")]):
        ob.location = (gap * (i % 8), 0, gap * (i // 8))


def save_bake(darkest=0.35, distance=0.8, samples=24):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.device = "CPU"
    scene.world = scene.world or bpy.data.worlds.new("w")
    scene.world.light_settings.distance = distance
    for ob in [o for o in scene.objects if o.type == "MESH"]:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        ob.data.color_attributes.active_color = ob.data.color_attributes.new("shade", "FLOAT_COLOR", "POINT")
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        for c in ob.data.color_attributes[0].data:
            v = darkest + (1 - darkest) * min(1, c.color[0]) ** 0.9
            c.color = (v, v, v, 1)


def export_file(file):
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / file),
        export_format="GLB",
        export_yup=True,
        export_texcoords=False,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True,
        export_animations=False,
    )
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes}
    print("SAVED", file, len(meshes), "parts", sum(tris.values()), "triangles", tris)


# ---------- the caretaker: a pocket watch in a tin coat ----------


def caretaker(save=True):
    reset()
    # The head is a pocket watch, seen from the front (-y).
    c = (0, 0, 0.64)
    case = lathe(
        "h",
        [(0, -0.115), (0.1, -0.112), (0.165, -0.085), (0.2, -0.03), (0.205, 0.02), (0.2, 0.06), (0.178, 0.085), (0.165, 0.09)],
        "brass", 40, "Y", c,
    )  # fmt: skip
    bezel = lathe("h", [(0.163, 0.07), (0.186, 0.078), (0.19, 0.095), (0.18, 0.108), (0.163, 0.1), (0.158, 0.075)], "trim", 40, "Y", c)
    dial = lathe("h", [(0.165, 0.074), (0.1, 0.082), (0, 0.085)], "dial", 40, "Y", c)
    marks = []
    for i in range(12):
        a = TAU * i / 12
        long = 0.034 if i % 3 == 0 else 0.018
        r = 0.148 - long / 2
        marks.append(
            box("h", (-0.007, -0.0895, r - long / 2), (0.007, -0.076, r + long / 2), "ink", 0)
        )
        marks[-1].data.transform(Matrix.Translation(c) @ Matrix.Rotation(a, 4, "Y"))
    eyes = [
        lathe("h", [(0.027, 0.08), (0.026, 0.094), (0.016, 0.1), (0, 0.102)], "ink", 20, "Y", (s * 0.056, 0, 0.655), (1, 1.5))
        for s in (-1, 1)
    ]
    glints = [
        lathe("h", [(0.009, 0.098), (0.007, 0.106), (0, 0.108)], "dial", 10, "Y", (s * 0.056 - 0.008, 0, 0.672))
        for s in (-1, 1)
    ]
    crown = lathe("h", [(0, 0), (0.03, 0), (0.034, 0.012), (0.03, 0.024), (0.022, 0.026), (0, 0.026)], "trim", 20, at=(0, 0, 0.842))
    loop = tube("h", [(0.042 * math.cos(a), 0, 0.875 + 0.026 * math.sin(a)) for a in [TAU * i / 16 for i in range(16)]], 0.009, "trim", 6, True)
    join("head", [case, bezel, dial, *marks, *eyes, *glints, crown, loop], (0, 0, 0.47)).location = (0, 0, 0.47)

    # A flared tin coat with a standing collar, a belt and two rows of studs.
    coat = lathe(
        "b",
        [(0, 0.19), (0.2, 0.17), (0.225, 0.175), (0.228, 0.195), (0.205, 0.26), (0.185, 0.33), (0.182, 0.36), (0.18, 0.41),
         (0.155, 0.455), (0.11, 0.475), (0, 0.478)],
        "coat", 32, squash=(1, 0.86),
    )  # fmt: skip
    hem = lathe("b", [(0.224, 0.172), (0.236, 0.18), (0.236, 0.2), (0.222, 0.206)], "trim", 32, squash=(1, 0.86))
    belt = lathe("b", [(0.183, 0.318), (0.196, 0.322), (0.194, 0.35), (0.181, 0.354)], "leather", 32, squash=(1, 0.86))
    collar = lathe("b", [(0.1, 0.46), (0.128, 0.47), (0.13, 0.5), (0.112, 0.505), (0.1, 0.49)], "trim", 24, squash=(1, 0.86))
    badge = lathe("b", [(0.075, 0.0), (0.075, 0.012), (0.066, 0.02), (0, 0.021)], "dial", 24, "Y", (0, -0.15, 0.405))
    rim = lathe("b", [(0.07, 0.0), (0.084, 0.004), (0.084, 0.018), (0.07, 0.024)], "trim", 24, "Y", (0, -0.15, 0.405))
    boss = lathe("b", [(0.05, 0), (0.05, 0.02), (0.03, 0.035), (0.02, 0.075), (0, 0.075)], "trim", 16, "Y")
    boss.data.transform(Matrix.Translation((0, 0.15, 0.36)) @ Matrix.Rotation(math.pi, 4, "Z"))
    join("body", [coat, hem, belt, collar, badge, rim, boss])

    # The key in its back: a butterfly, turned by the game about y.
    def wing(s):
        ring = [
            (s * (0.022 + 0.075 * (1 - math.cos(a)) * 0.98), 0.072 * math.sin(a) * (1 - 0.25 * math.cos(a)))
            for a in [TAU * i / 20 for i in range(20)]
        ]
        hole = [(s * 0.1 + 0.026 * math.cos(TAU * i / 12), 0.026 * math.sin(TAU * i / 12)) for i in range(12)]
        return plate_of("k", ring, [hole], 0.062, 0.09, "brass", 0.007)

    stem = lathe("k", [(0.018, 0), (0.018, 0.07), (0.03, 0.075), (0.03, 0.095), (0, 0.1)], "brass", 12, "Y")
    stem.data.transform(Matrix.Rotation(math.pi, 4, "Z"))
    join("key", [stem, wing(1), wing(-1)])

    # Limbs hang from their pivots.
    arm = tube("a", [(0, 0, 0.01), (0.012, 0, -0.06), (0.016, -0.004, -0.13), (0.01, -0.012, -0.185)], [0.046, 0.043, 0.04, 0.044], "coat", 12)
    cuff = lathe("a", [(0.04, -0.012), (0.052, -0.01), (0.052, 0.012), (0.04, 0.014)], "trim", 14, at=(0.01, -0.012, -0.186))
    mitt = lathe("a", [(0, -0.05), (0.032, -0.042), (0.045, -0.012), (0.04, 0.018), (0.024, 0.032), (0, 0.034)], "leather", 14, at=(0.008, -0.016, -0.225))
    thumb = lathe("a", [(0, -0.026), (0.016, -0.016), (0.018, 0.004), (0, 0.022)], "leather", 8, at=(-0.03, -0.03, -0.212))
    join("arm", [arm, cuff, mitt, thumb])
    leg = lathe("l", [(0.036, 0.03), (0.034, -0.14)], "ink", 12)
    boot = box("l", (-0.056, -0.125, -0.235), (0.056, 0.062, -0.15), "leather", 0.036, 3)
    sole = box("l", (-0.06, -0.13, -0.24), (0.06, 0.066, -0.222), "ink", 0.006)
    top = lathe("l", [(0.04, -0.17), (0.055, -0.165), (0.055, -0.125), (0.04, -0.12)], "leather", 14)
    join("leg", [leg, boot, sole, top])

    # The number on the badge.
    strokes = {
        1: [[(-0.018, 0.02), (0.004, 0.038), (0.004, -0.038)]],
        2: [[(-0.024, 0.02), (-0.014, 0.036), (0.012, 0.036), (0.024, 0.016), (0.012, -0.004), (-0.024, -0.036), (0.026, -0.036)]],
        3: [[(-0.022, 0.034), (0.02, 0.034), (0, 0.006), (0.02, -0.004), (0.022, -0.022), (0.006, -0.038), (-0.022, -0.03)]],
        4: [[(0.012, -0.038), (0.012, 0.038), (-0.026, -0.014), (0.026, -0.014)]],
        5: [[(0.02, 0.036), (-0.018, 0.036), (-0.02, 0.006), (0.008, 0.008), (0.024, -0.01), (0.012, -0.034), (-0.02, -0.034)]],
    }
    for n, lines in strokes.items():
        parts = [tube("n", [(x, -0.176, z + 0.405) for x, z in line], 0.0085, "ink", 6) for line in lines]
        join(f"n{n}", parts)

    if not save:
        return
    # The head and body shade each other; the parts that move stand aside.
    for i, name in enumerate(["key", "arm", "leg", "n1", "n2", "n3", "n4", "n5"]):
        bpy.data.objects[name].location = (2 + 2 * i, 0, 0)
    save_bake(darkest=0.42, distance=0.25, samples=32)
    export_file("me.glb")


# ---------- the tower ----------


def stone_block(name, seed):
    """One tile of cut wall: rough blocks on the face the player sees."""
    random.seed(seed)
    parts = [box("s", (0, FRONT + 0.06, 0), (1, BACK, 1), "mortar", 0)]
    rows = [(0, 0.5, [0, 1]), (0.5, 1, [0, 0.42 + 0.16 * random.random(), 1])]
    if seed % 2:
        rows = [(0, 0.5, [0, 0.45 + 0.12 * random.random(), 1]), (0.5, 1, [0, 1])]
    for z0, z1, xs in rows:
        for x0, x1 in zip(xs, xs[1:]):
            out = FRONT + random.uniform(0, 0.035)
            parts.append(box("s", (x0 + 0.012, out, z0 + 0.012), (x1 - 0.012, FRONT + 0.16, z1 - 0.012), "stone", 0.03))
    return join(name, parts)


def boards(name, mat, depth=0.13, seed=0):
    """A tile of floor. Boards run away from the player, so their cut ends show."""
    random.seed(seed)
    parts = []
    xs = [0, 0.26, 0.5, 0.77, 1]
    for x0, x1 in zip(xs, xs[1:]):
        lift = random.uniform(-0.008, 0)
        parts.append(box("f", (x0 + 0.006, FRONT - 0.03 - random.uniform(0, 0.03), -depth), (x1 - 0.006, BACK, lift), mat, 0.014))
    return join(name, parts)


def tower():
    reset()
    stone_block("stone0", 10)
    stone_block("stone1", 11)
    stone_block("stone2", 14)
    boards("floor0", "board", seed=1)
    boards("floor1", "board", seed=2)

    # A lift's deck, one tile long: boards on two brass rails.
    d = [box("d", (x0 + 0.005, -0.52, -0.09), (x1 - 0.005, 0.62, 0), "board", 0.012) for x0, x1 in ((0, 0.34), (0.34, 0.67), (0.67, 1))]
    for y in (-0.5, 0.42):
        d.append(box("d", (0, y, -0.3), (1, y + 0.16, -0.09), "brass", 0.018))
        d.append(box("d", (0, y - 0.03, -0.35), (1, y + 0.19, -0.3), "trim", 0.01))
    for x in (0.17, 0.5, 0.83):
        d.append(lathe("d", [(0.035, 0), (0.035, 0.014), (0.02, 0.026), (0, 0.028)], "trim", 10, "Y", (x, -0.5, -0.195)))
    join("deck", d)

    # A cracked slab: three pieces that no longer meet.
    random.seed(3)
    cracks = [[(0.012, 0), (0.36, 0), (0.29, -0.13), (0.37, -0.24), (0.3, -0.42), (0.012, -0.36)],
              [(0.385, 0), (0.7, 0), (0.76, -0.1), (0.66, -0.2), (0.7, -0.5), (0.5, -0.56), (0.325, -0.43), (0.395, -0.24), (0.315, -0.13)],
              [(0.725, 0), (0.988, 0), (0.988, -0.34), (0.73, -0.47), (0.69, -0.2), (0.785, -0.1)]]  # fmt: skip
    join("slab", [plate_of("c", ring, [], FRONT + 0.02 * i, BACK - 0.1, "slab", 0.018) for i, ring in enumerate(cracks)])

    # A roll-up gate: slats a quarter tile high, and the drum they roll onto.
    slat = [box("g", (0.05, -0.5, 0.01), (0.95, -0.36, 0.24), "iron", 0.03, 2), box("g", (0.02, -0.46, 0), (0.98, 0.5, 0.25), "irondark", 0.008)]
    slat += [lathe("g", [(0.03, 0), (0.03, 0.014), (0.015, 0.024), (0, 0.025)], "brass", 8, "Y", (x, -0.5, 0.125)) for x in (0.18, 0.5, 0.82)]
    join("slat", slat)
    drum = [
        lathe("g", [(0, -0.5), (0.2, -0.5), (0.22, -0.48), (0.22, 0.48), (0.2, 0.5), (0, 0.5)], "irondark", 20, "X", (0.5, -0.42, 0)),
        lathe("g", [(0, 0), (0.25, 0), (0.27, 0.02), (0.25, 0.05), (0, 0.05)], "brass", 24, "X", (0.0, -0.42, 0)),
        lathe("g", [(0, 0), (0.25, 0), (0.27, 0.02), (0.25, 0.05), (0, 0.05)], "brass", 24, "X", (0.95, -0.42, 0)),
    ]
    join("drum", drum)

    # Pressure plates, one tile and two.
    for name, w in (("plate1", 1), ("plate2", 2)):
        base = [box("p", (0.06, -0.5, 0), (w - 0.06, 0.5, 0.03), "irondark", 0.01)]
        join(f"{name}base", base)
        pad = [box("p", (0.13, -0.43, -0.02), (w - 0.13, 0.43, 0.075), "pad", 0.03, 2)]
        for k in range(w):
            pad.append(lathe("p", [(0.1, 0), (0.1, 0.01), (0.085, 0.018), (0.06, 0.012), (0, 0.012)], "trim", 20, at=(k + 0.5 + (0.12 - 0.24 * k) * (w - 1), 0, 0.073)))
        join(name, pad)

    # The rocker: a tilting board on a round bar.
    join("rockerbase", [box("p", (0.06, -0.5, 0), (0.94, 0.5, 0.03), "irondark", 0.01), lathe("p", [(0, -0.45), (0.05, -0.45), (0.05, 0.45), (0, 0.45)], "brass", 12, "Y", (0.5, 0, 0.05))])
    join("rocker", [box("p", (-0.4, -0.42, 0), (0, 0.42, 0.05), "pad", 0.018), box("p", (0, -0.42, 0), (0.4, 0.42, 0.05), "brass", 0.018)])

    # The lever: a quadrant with a spring dial, and an arm that turns about y.
    quad = [
        box("v", (-0.3, 0.12, 0), (0.3, 0.42, 0.08), "irondark", 0.02),
        plate_of("v", [(0.3 * math.cos(a), 0.12 + 0.62 * math.sin(a)) for a in [math.pi * i / 20 for i in range(21)]] + [(-0.3, 0), (0.3, 0)], [], 0.2, 0.3, "iron", 0.012),
        lathe("v", [(0.22, 0), (0.22, 0.02), (0.2, 0.03), (0, 0.03)], "dial", 32, "Y", (0, 0.2, 0.36)),
        lathe("v", [(0.215, 0), (0.24, 0.01), (0.24, 0.035), (0.215, 0.045)], "brass", 32, "Y", (0, 0.2, 0.36)),
    ]
    join("quadrant", quad)
    handle = [
        tube("v", [(0, 0, 0), (0, 0, 0.62)], [0.035, 0.026], "iron", 10),
        lathe("v", [(0, -0.075), (0.05, -0.055), (0.072, 0), (0.05, 0.055), (0, 0.075)], "red", 18, at=(0, 0, 0.66)),
        lathe("v", [(0.06, -0.05), (0.07, -0.04), (0.07, 0.04), (0.06, 0.05), (0, 0.05)], "brass", 16, "Y"),
    ]
    join("handle", handle)

    # The cog, and the place it belongs.
    def small_cog(r, hole, y0, y1, mat):
        return plate_of("c", gear_outline(r, 9, 0.07), [circle(hole, 20)], y0, y1, mat, 0.016, 2)

    join("cog", [
        small_cog(0.255, 0.05, -0.09, 0.09, "cog"),
        plate_of("c", circle(0.115, 28), [circle(0.05, 20)], -0.125, 0.125, "trim", 0.014, 2),
        *[lathe("c", [(0.02, 0), (0.02, 0.012), (0, 0.018)], "trim", 8, "Y", (0.15 * math.cos(a), -0.09, 0.15 * math.sin(a))) for a in [TAU * (i + 0.5) / 3 for i in range(3)]],
    ])  # fmt: skip
    # Same centre as the cog that will sit in it.
    join("socket", [
        plate_of("o", circle(0.44, 40), [gear_outline(0.31, 9, 0.075)], 0.12, 0.3, "iron", 0.02, 2),
        lathe("o", [(0.35, 0), (0.35, 0.01), (0, 0.01)], "hollow", 32, "Y", (0, 0.28, 0)),
        lathe("o", [(0.04, 0), (0.04, 0.34), (0.03, 0.36), (0, 0.36)], "brass", 16, "Y", (0, 0.28, 0)),
        *[lathe("o", [(0.035, 0), (0.035, 0.014), (0.018, 0.026), (0, 0.028)], "brass", 10, "Y", (0.385 * math.cos(a), 0.12, 0.385 * math.sin(a))) for a in [TAU * (i + 0.5) / 6 for i in range(6)]],
        tube("o", [(0, 0.24, -0.42), (0, 0.24, -0.5)], 0.07, "iron", 10),
    ])  # fmt: skip

    # The way out: a stone arch with a stair of light behind it, and a door.
    arch = [(-0.42, 0), (-0.42, 0.86)] + [(-0.42 * math.cos(a), 0.86 + 0.42 * math.sin(a)) for a in [math.pi * i / 16 for i in range(1, 16)]] + [(0.42, 0.86), (0.42, 0)]
    frame = [box("e", (-0.62, 0.72, 0), (-0.42, 0.98, 0.3), "stone", 0.03, 2)]
    for s in (-1, 1):
        for k in range(3):
            z = 0.3 * k
            w = 0.62 if k % 2 else 0.56
            x0, x1 = sorted((s * 0.42, s * w))
            frame.append(box("e", (x0, 0.7, z + 0.005), (x1, 0.99, z + 0.295), "stone", 0.022))
    for k in range(9):
        a0, a1 = math.pi * k / 9 + 0.012, math.pi * (k + 1) / 9 - 0.012
        ro = 0.64 if k != 4 else 0.7
        ring = [(0.42 * math.cos(a0), 0.9 + 0.42 * math.sin(a0)), (ro * math.cos(a0), 0.9 + ro * math.sin(a0)), (ro * math.cos((a0 + a1) / 2), 0.9 + ro * math.sin((a0 + a1) / 2)), (ro * math.cos(a1), 0.9 + ro * math.sin(a1)), (0.42 * math.cos(a1), 0.9 + 0.42 * math.sin(a1))]
        frame.append(plate_of("e", ring, [], 0.68, 0.99, "stone", 0.016))
    join("arch", frame)
    join("beyond", [plate_of("e", [(x, z * 1.02) for x, z in arch], [], 0.96, 1.0, "light", 0.002)])
    stair = [box("e", (-0.42 , 0.9 , 0.13 * k), (0.42, 0.99, 0.13 * k + 0.1), "board", 0.01) for k in range(3)]
    join("stair", stair)
    leaf = [plate_of("e", [(x + 0.42, z) for x, z in arch], [], 0.0, 0.07, "door", 0.012)]
    leaf += [box("e", (0.03, -0.025, z), (0.8, 0.0, z + 0.07), "iron", 0.008) for z in (0.2, 0.75)]
    leaf.append(lathe("e", [(0.03, 0), (0.03, 0.03), (0.045, 0.04), (0.045, 0.06), (0, 0.075)], "brass", 14, "Y", (0.7, 0, 0.5)))
    join("door", leaf)

    # Bars, one tile.
    rods = []
    for x in (0.14, 0.5, 0.86):
        for y in (-0.42, 0.3):
            rods.append(tube("r", [(x, y, 0), (x, y, 1)], 0.034, "iron", 8))
            rods.append(lathe("r", [(0.03, -0.05), (0.055, -0.03), (0.055, 0.03), (0.03, 0.05)], "brass", 10, at=(x, y, 0.5)))
    rods.append(box("r", (0, -0.46, 0.96), (1, 0.34, 1.0), "irondark", 0.008))
    join("bars", rods)

    # A tile of chain.
    links = []
    for k in range(5):
        z = 0.1 + 0.2 * k
        flat = k % 2 == 0
        pts = []
        for i in range(14):
            a = TAU * i / 14
            u, v = 0.045 * math.cos(a), 0.075 * math.sin(a) + (0.045 if math.sin(a) > 0 else -0.045)
            pts.append((u, 0, z + v) if flat else (0, u, z + v))
        links.append(tube("n", pts, 0.016, "iron", 5, True))
    join("chain", links)

    # ---------- what stands about in the tower ----------
    # The great dial, seen from behind, with the light coming through it.
    dial = [lathe("w", [(1.5, 0), (1.5, 0.02), (0, 0.02)], "glass", 64, "Y")]
    dial.append(plate_of("w", circle(1.68, 80), [circle(1.46, 80)], -0.12, 0.06, "iron", 0.03, 2))
    dial.append(plate_of("w", circle(1.06, 64), [circle(1.02, 64)], -0.08, 0.0, "iron", 0.008))
    for i in range(12):
        a = TAU * i / 12
        w = 0.055 if i % 3 == 0 else 0.03
        bar = box("w", (-w, -0.08, 1.06), (w, 0, 1.48), "iron", 0.008)
        bar.data.transform(Matrix.Rotation(a, 4, "Y"))
        dial.append(bar)
    dial.append(lathe("w", [(0.16, 0), (0.16, 0.06), (0.1, 0.12), (0, 0.12)], "brass", 24, "Y"))
    join("dial", dial)
    for name, long, wide in (("hourhand", 0.86, 0.09), ("minutehand", 1.34, 0.06)):
        ring = [(-wide * 0.5, -0.25), (wide * 0.5, -0.25), (wide * 0.6, 0), (wide * 1.5, long * 0.62), (0, long), (-wide * 1.5, long * 0.62), (-wide * 0.6, 0)]
        join(name, [plate_of("w", ring, [], -0.16 if long < 1 else -0.2, -0.13 if long < 1 else -0.17, "irondark", 0.006)])

    join("wheel", [plate_of("w", gear_outline(1.2, 32, 0.11), [circle(0.09, 20), *spokes(0.26, 0.9, 6, 0.12)], -0.08, 0.08, "brass", 0.016), plate_of("w", circle(0.2, 32), [circle(0.09, 20)], -0.14, 0.14, "trim", 0.016), lathe("w", [(0.09, -0.3), (0.09, 0.2), (0.07, 0.22), (0, 0.22)], "iron", 16, "Y")])
    join("pinion", [plate_of("w", gear_outline(0.52, 14, 0.11), [circle(0.07, 20), *spokes(0.14, 0.33, 4, 0.08)], -0.1, 0.1, "cog", 0.016), lathe("w", [(0.07, -0.3), (0.07, 0.18), (0.05, 0.2), (0, 0.2)], "iron", 14, "Y")])
    join("escape", [plate_of("w", gear_outline(1.1, 15, 0.26, lean=0.32, root=0.44, tip=0.13), [circle(0.09, 20), *spokes(0.22, 0.68, 5, 0.1)], -0.05, 0.05, "brass", 0.012), plate_of("w", circle(0.18, 32), [circle(0.09, 20)], -0.1, 0.1, "trim", 0.014), lathe("w", [(0.09, -0.3), (0.09, 0.16), (0.07, 0.18), (0, 0.18)], "iron", 16, "Y")])
    # Hangs from its pivot.
    join("pendulum", [
        box("w", (-0.035, -0.02, -2.5), (0.035, 0.02, 0.05), "board", 0.008),
        lathe("w", [(0, -0.09), (0.2, -0.075), (0.33, -0.03), (0.35, 0), (0.33, 0.03), (0.2, 0.075), (0, 0.09)], "brass", 40, "Y", (0, 0, -2.5)),
        lathe("w", [(0.1, 0.08), (0.1, 0.1), (0.06, 0.11), (0, 0.11)], "trim", 20, "Y", (0, 0, -2.5)),
        box("w", (-0.09, -0.06, -0.02), (0.09, 0.06, 0.1), "iron", 0.02),
    ])  # fmt: skip
    # A driving weight, hung from its top.
    join("weight", [
        lathe("w", [(0, -1), (0.2, -1), (0.24, -0.96), (0.24, -0.16), (0.2, -0.12), (0.06, -0.08), (0.05, 0), (0, 0)], "irondark", 28),
        *[lathe("w", [(0.235, z), (0.255, z + 0.01), (0.255, z + 0.05), (0.235, z + 0.06)], "brass", 28) for z in (-0.9, -0.3)],
    ])  # fmt: skip
    bell_profile = [(0, 0.98), (0.14, 0.97), (0.3, 0.92), (0.4, 0.8), (0.45, 0.6), (0.5, 0.4), (0.6, 0.2), (0.74, 0.07), (0.8, 0), (0.78, -0.03), (0.7, 0.02), (0.55, 0.2), (0.44, 0.42), (0.38, 0.75), (0, 0.85)]
    join("bell", [
        lathe("w", bell_profile, "bell", 48),
        *[lathe("w", [(r, z), (r + 0.02, z + 0.01), (r + 0.02, z + 0.03), (r - 0.004, z + 0.04)], "bell", 48) for r, z in ((0.51, 0.36), (0.655, 0.12), (0.41, 0.76))],
        tube("w", [(0.12 * math.cos(a), 0, 1.02 + 0.13 * math.sin(a)) for a in [math.pi * i / 10 for i in range(11)]], 0.045, "iron", 8),
    ])  # fmt: skip
    join("clapper", [tube("w", [(0, 0, 0), (0, 0, -0.75)], [0.03, 0.035], "iron", 8), lathe("w", [(0, -0.12), (0.09, -0.08), (0.12, 0), (0.09, 0.08), (0, 0.12)], "iron", 18, at=(0, 0, -0.8))])
    # A lantern on a bracket, hung on the wall.
    join("lantern", [
        box("w", (-0.05, -0.02, -0.1), (0.05, 0.04, 0.22), "iron", 0.012),
        tube("w", [(0, 0, 0.16), (0, -0.14, 0.2), (0, -0.26, 0.16), (0, -0.28, 0.08)], 0.018, "iron", 8),
        lathe("w", [(0.0, 0.1), (0.05, 0.09), (0.13, 0.02), (0.13, 0.0), (0.0, 0.0)], "iron", 8, at=(0, -0.28, 0), angle=20),
        lathe("w", [(0.09, 0.0), (0.1, -0.22), (0.0, -0.22)], "lamp", 8, at=(0, -0.28, 0), angle=20),
        lathe("w", [(0.12, -0.22), (0.12, -0.25), (0.04, -0.28), (0, -0.28)], "iron", 8, at=(0, -0.28, 0), angle=20),
    ])  # fmt: skip
    join("post", [box("w", (-0.13, -0.1, 0), (0.13, 0.1, 1), "beam", 0.02)])
    join("rafter", [box("w", (0, -0.14, -0.15), (1, 0.14, 0.15), "beam", 0.025)])
    join("crate", [box("w", (-0.28, -0.24, 0), (0.28, 0.24, 0.46), "beam", 0.01)] + [box("w", (-0.3, -0.27, z), (0.3, 0.27, z + 0.09), "board", 0.012) for z in (0.0, 0.185, 0.38)])
    join("sack", [lathe("w", [(0, 0), (0.2, 0.0), (0.26, 0.08), (0.25, 0.22), (0.17, 0.36), (0.07, 0.42), (0.05, 0.46), (0.1, 0.52), (0.06, 0.54), (0, 0.5)], "cloth", 18, squash=(1, 0.8))])
    join("can", [lathe("w", [(0, 0), (0.12, 0), (0.13, 0.02), (0.13, 0.16), (0.03, 0.28), (0.02, 0.3), (0, 0.3)], "red", 20), tube("w", [(0.1, 0, 0.1), (0.2, 0, 0.24), (0.27, 0, 0.4)], [0.02, 0.014, 0.008], "red", 8)])

    lay_out()
    save_bake()
    export_file("tower.glb")


if __name__ == "__main__":
    caretaker()
    tower()

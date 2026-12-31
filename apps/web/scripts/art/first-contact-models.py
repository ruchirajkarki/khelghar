"""Model everything in First Contact's docking bay and save it as glTF.

Usage: blender -b --factory-startup -P apps/web/scripts/art/first-contact-models.py [-- output folder]

All shapes are made here, nothing is imported. Soft contact shadows (ambient
occlusion) are baked into the vertex colours, so the game needs no textures.
The game (scene-3d.ts) finds parts by object name and sets colours by material
name. Blender is Z-up: x right, y away from the player, z up, counter top at 0.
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
    ARGS[0] if ARGS else pathlib.Path(__file__).resolve().parents[2] / "public/models/first-contact"
)
TAU = math.tau
# Length of each half of an arm, shoulder to elbow and elbow to wrist.
LIMB = 1.45


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(4)


def material(name):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
    return m


def finish(name, bm, mat, smooth=True, bevel=0.0, at=(0, 0, 0), angle=40, segments=2, subdivide=0):
    """Turn a bmesh into an object, with its modifiers applied."""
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
    if subdivide:
        s = ob.modifiers.new("sub", "SUBSURF")
        s.levels = s.render_levels = subdivide
        bpy.ops.object.modifier_apply(modifier="sub")
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    ob.select_set(False)
    return ob


def box(name, size, at, mat, bevel=0.03, cuts=0, origin=(0, 0, 0), turn=0.0):
    """A bevelled box. `at` is its centre; `origin` moves its pivot."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=cuts, use_grid_fill=True)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(turn, 3, "Z"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(at) - Vector(origin), verts=bm.verts)
    return finish(name, bm, mat, bevel=bevel, at=origin)


def lathe(name, profile, mat, seg=48, shape=None, at=(0, 0, 0), angle=40, axis="Z", bevel=0.0):
    """Spin a profile of (radius, height). `shape(a, h, r)` can push points about."""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        if r < 1e-5 and not shape:
            rings.append([bm.verts.new((0, 0, h))])
            continue
        ring = []
        for i in range(seg):
            a = TAU * i / seg
            p = shape(a, h, r) if shape else (r * math.cos(a), r * math.sin(a), h)
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for lo, hi in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            quad = [lo[i % len(lo)], lo[j % len(lo)], hi[j % len(hi)], hi[i % len(hi)]]
            quad = list(dict.fromkeys(quad))
            if len(quad) > 2:
                bm.faces.new(quad)
    if axis == "Y":
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "X"), verts=bm.verts)
    return finish(name, bm, mat, at=at, angle=angle, bevel=bevel)


def tube(name, points, radii, mat, seg=12, at=(0, 0, 0)):
    """A capped tube along points."""
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = along.cross(Vector((0, 0, 1) if abs(along.z) < 0.9 else (1, 0, 0))).normalized()
        up = side.cross(along)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append(
            [
                bm.verts.new(p + r * (math.cos(TAU * k / seg) * side + math.sin(TAU * k / seg) * up))
                for k in range(seg)
            ]
        )
    for lo, hi in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new([lo[k], lo[(k + 1) % seg], hi[(k + 1) % seg], hi[k]])
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return finish(name, bm, mat, at=at)


def shard(name, length, radius, mat, tilt=(0, 0), at=(0, 0, 0), sides=6, waist=0.35, along="Z"):
    """A cut crystal: two uneven points and a waist, with hard edges."""
    bm = bmesh.new()
    low = bm.verts.new((0, 0, 0))
    top = bm.verts.new((radius * random.uniform(-0.3, 0.3), radius * random.uniform(-0.3, 0.3), length))
    rings = []
    for h, k in ((waist * 0.55, 0.8), (waist, 1.0), (waist + (1 - waist) * 0.55, 0.62)):
        spin = random.uniform(0, 1)
        rings.append(
            [
                bm.verts.new(
                    (
                        radius * k * random.uniform(0.85, 1.12) * math.cos(TAU * (i + spin) / sides),
                        radius * k * random.uniform(0.85, 1.12) * math.sin(TAU * (i + spin) / sides),
                        length * h * random.uniform(0.94, 1.06),
                    )
                )
                for i in range(sides)
            ]
        )
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new([low, rings[0][j], rings[0][i]])
        bm.faces.new([rings[2][i], rings[2][j], top])
        for a, b in zip(rings, rings[1:]):
            bm.faces.new([a[i], a[j], b[j]])
            bm.faces.new([a[i], b[j], b[i]])
    if along == "Y":
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, "X"), verts=bm.verts)
    turn = Matrix.Rotation(tilt[0], 3, "Y") @ Matrix.Rotation(tilt[1], 3, "X")
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=turn, verts=bm.verts)
    return finish(name, bm, mat, smooth=False, at=at)


def join(name, parts, origin=None):
    """Make several objects one; materials are kept."""
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    if origin is not None:
        bpy.context.scene.cursor.location = origin
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    ob.select_set(False)
    return ob


def smooth_curve(points, steps):
    """Catmull-Rom through points of any size."""
    out = []
    p = [points[0], *points, points[-1]]
    for i in range(1, len(p) - 2):
        for s in range(steps):
            t = s / steps
            out.append(
                tuple(
                    0.5
                    * (
                        2 * b
                        + (c - a) * t
                        + (2 * a - 5 * b + 4 * c - d) * t * t
                        + (3 * b - a - 3 * c + d) * t**3
                    )
                    for a, b, c, d in zip(p[i - 1], p[i], p[i + 1], p[i + 2])
                )
            )
    return [*out, tuple(points[-1])]


def save_bake(scene, darkest=0.3, distance=1.2, samples=48):
    """Bake soft shadows into vertex colours. Objects marked "skip" only cast them."""
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.device = "CPU"
    scene.world = scene.world or bpy.data.worlds.new("w")
    scene.world.light_settings.distance = distance
    for ob in [o for o in scene.objects if o.type == "MESH" and not o.get("skip")]:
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
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
    print("SAVED", file, len(meshes), "parts", tris, "triangles", (OUT / file).stat().st_size // 1024, "KB")


# ---------------------------------------------------------------- things


def things():
    reset()
    # Crate: a hollow box in a metal frame. 1 wide, 0.72 tall.
    w, h, t = 1.0, 0.72, 0.06
    walls = [
        box("w", (w - 0.08, t, h - 0.06), (0, s * (w / 2 - 0.09), h / 2), "paint", 0.012, 5) for s in (-1, 1)
    ]
    walls += [
        box("w", (t, w - 0.16, h - 0.06), (s * (w / 2 - 0.09), 0, h / 2), "paint", 0.012, 5) for s in (-1, 1)
    ]
    walls.append(box("w", (w - 0.12, w - 0.12, 0.06), (0, 0, 0.05), "paint", 0.01, 4))
    # Pressed ribs either side of the mark, front and back.
    for s in (-1, 1):
        for x in (-0.31, 0.31):
            walls.append(box("w", (0.07, 0.05, h - 0.26), (x, s * (w / 2 - 0.055), h / 2), "paint", 0.018))
            walls.append(box("w", (0.05, 0.07, h - 0.26), (s * (w / 2 - 0.055), x, h / 2), "paint", 0.018))
    frame = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            frame.append(
                box("f", (0.13, 0.13, h), (sx * (w / 2 - 0.065), sy * (w / 2 - 0.065), h / 2), "trim", 0.025)
            )
            foot = (sx * (w / 2 - 0.08), sy * (w / 2 - 0.08), 0.03)
            frame.append(box("f", (0.2, 0.2, 0.07), foot, "trim", 0.02))
    for s in (-1, 1):
        for z in (0.07, h - 0.035):
            frame.append(box("f", (w - 0.2, 0.08, 0.08), (0, s * (w / 2 - 0.045), z), "trim", 0.018, 0))
            frame.append(box("f", (0.08, w - 0.2, 0.08), (s * (w / 2 - 0.045), 0, z), "trim", 0.018, 0))
    join("crate", walls + frame, (0, 0, 0))
    hinge = (0, w / 2 - 0.05, h)
    lid = [
        box("l", (w + 0.03, w + 0.03, 0.09), (0, 0, h + 0.05), "trim", 0.03, 3),
        box("l", (w - 0.22, w - 0.22, 0.05), (0, 0, h + 0.11), "paint", 0.02, 3),
        box("l", (0.26, 0.07, 0.12), (0, -w / 2 - 0.02, h - 0.0), "metal", 0.02),
        tube("l", [(-0.17, 0, h + 0.13), (-0.13, 0, h + 0.2), (0.13, 0, h + 0.2), (0.17, 0, h + 0.13)], 0.025, "metal"),
    ]
    join("crate_lid", lid, hinge)

    # Jar: thick ribbed clay with a stopper. Hollow.
    outer = [(0.0, 0.0), (0.27, 0.0), (0.33, 0.05), (0.42, 0.24), (0.44, 0.42), (0.39, 0.6), (0.28, 0.72), (0.245, 0.79)]
    curve = [(max(0, r), z) for r, z in smooth_curve(outer[1:], 7)]
    ribbed = [(r + 0.012 * math.sin(z * 62) * (0.1 < z < 0.62), z) for r, z in curve]
    lip = [(0.3, 0.8), (0.315, 0.83), (0.3, 0.865), (0.25, 0.87), (0.215, 0.85), (0.2, 0.78), (0.3, 0.62), (0.36, 0.42), (0.3, 0.1), (0, 0.07)]
    body = lathe("j", [(0, 0), *ribbed], "paint", 56)
    neck = lathe("j", [ribbed[-1], *lip], "paint", 56)
    band = lathe("j", [(0.272, 0.735), (0.292, 0.745), (0.292, 0.775), (0.262, 0.785)], "trim", 56)
    loops = []
    for s in (-1, 1):
        handle = smooth_curve([(s * 0.26, 0, 0.74), (s * 0.43, 0, 0.75), (s * 0.5, 0, 0.62), (s * 0.41, 0, 0.5)], 6)
        loops.append(tube("j", handle, 0.035, "trim", 10))
    join("jar", [body, neck, band, *loops], (0, 0, 0))
    stopper = [(0, 0.8), (0.18, 0.8), (0.2, 0.875), (0.33, 0.885), (0.34, 0.92), (0.3, 0.96), (0.12, 0.985), (0.07, 1.0), (0.06, 1.04), (0.1, 1.07), (0.11, 1.12), (0.07, 1.16), (0, 1.17)]
    join("jar_lid", [lathe("l", stopper, "trim", 40)], (0, 0.25, 0.87))

    # What makes red red and blue blue without colour: a slash or a ring, set proud of the front.
    for noun, y, z, size in (("crate", -w / 2 + 0.045, h / 2, 1.0), ("jar", -0.435, 0.36, 0.85)):
        bar = box("m", (0.1 * size, 0.05, 0.42 * size), (0, 0, 0), "mark", 0.018)
        bar.rotation_euler = (0, math.radians(42), 0)
        bpy.context.view_layer.update()
        bar.select_set(True)
        bpy.context.view_layer.objects.active = bar
        bpy.ops.object.transform_apply(rotation=True)
        bar.location = (0, y, z)
        bar.name = f"{noun}_slash"
        r = 0.15 * size
        ring = [
            (r + 0.045 * math.cos(a), 0.028 * math.sin(a)) for a in [TAU * i / 10 for i in range(11)]
        ]
        o = lathe(f"{noun}_ring", ring, "mark", 36, axis="Y")
        o.location = (0, y, z)
    # Spread them out so they don't shade each other; the game places them.
    for ob in bpy.context.scene.objects:
        if ob.name.startswith("jar"):
            ob.location.x += 6
        if ob.name.endswith("_slash"):
            ob.location.x += 20
        if ob.name.endswith("_ring"):
            ob.location.x += 30
    box("ground", (90, 8, 0.1), (10, 0, -0.06), "ground", 0, 0)
    ground = bpy.data.objects["ground"]
    ground["skip"] = True
    save_bake(bpy.context.scene)
    bpy.data.objects.remove(ground)
    export_file("things.glb")


# ---------------------------------------------------------------- the bay

WINDOW = Vector((0, 3.4, 2.05))
WINDOW_R = 2.25


def bay():
    reset()
    # Back wall with a round hole: a grid from the hole's edge out to the wall's edge.
    bm = bmesh.new()
    seg, rings = 96, 9
    grid = []
    for i in range(seg):
        a = TAU * i / seg
        d = Vector((math.cos(a), 0, math.sin(a)))
        reach = min(7.2 / max(1e-6, abs(d.x)), (3.6 if d.z > 0 else 3.9) / max(1e-6, abs(d.z)))
        grid.append([bm.verts.new(WINDOW + d * (WINDOW_R + (reach - WINDOW_R) * (k / rings) ** 1.3)) for k in range(rings + 1)])
    for i in range(seg):
        a, b = grid[i], grid[(i + 1) % seg]
        for k in range(rings):
            bm.faces.new([a[k], a[k + 1], b[k + 1], b[k]])
    parts = [finish("wall", bm, "wall", smooth=False)]
    # The window: a deep tunnel and a heavy bolted ring.
    c = tuple(WINDOW)
    parts.append(lathe("tunnel", [(WINDOW_R, -0.75), (WINDOW_R, -0.4), (WINDOW_R, 0)], "wall", 96, at=c, axis="Y"))
    ring = [(2.2, -0.05), (2.17, 0.1), (2.2, 0.22), (2.3, 0.28), (2.52, 0.28), (2.6, 0.2), (2.62, 0.0)]
    parts.append(lathe("ring", ring, "metal", 96, at=c, axis="Y"))
    parts.append(lathe("ring2", [(2.72, 0.0), (2.72, 0.1), (2.78, 0.14), (2.92, 0.14), (2.97, 0.08), (2.97, 0)], "trim", 96, at=c, axis="Y"))
    for i in range(20):
        a = TAU * (i + 0.5) / 20
        at = WINDOW + Vector((2.41 * math.cos(a), -0.28, 2.41 * math.sin(a)))
        parts.append(lathe("bolt", [(0, 0.05), (0.045, 0.045), (0.06, 0.0)], "trim", 6, at=tuple(at), axis="Y"))
    # Wall panels, mirrored loosely so it doesn't look stamped.
    for s in (-1, 1):
        x = s * 3.85
        parts.append(box("p", (1.3, 0.16, 1.5), (x, 3.32, 1.2), "panel", 0.05, 3))
        parts.append(box("p", (1.3, 0.16, 1.1), (x, 3.32, 2.75), "panel", 0.05, 3))
        parts.append(box("p", (1.0, 0.1, 0.9 if s > 0 else 0.5), (x, 3.22, 1.35), "trim", 0.03, 1))
        for k in range(4):
            parts.append(box("p", (0.8, 0.08, 0.05), (x, 3.17, 1.05 + k * (0.18 if s > 0 else 0.1) + 0.04), "metal", 0.015))
        parts.append(box("screen", (0.72, 0.06, 0.42), (x + s * 0.12, 3.21, 2.82), "lamp", 0.02))
        parts.append(box("p", (0.95, 0.1, 0.62), (x + s * 0.12, 3.25, 2.82), "metal", 0.03, 1))
        for k, r in enumerate((0.1, 0.06, 0.075)):
            px = s * (3.0 + k * 0.0) + s * (1.75 + k * 0.24)
            parts.append(tube("pipe", [(px, 3.2, z) for z in (-1.7, 0.5, 2.7, 5.4)], r, "metal" if k else "trim", 14))
        # Ribs: arches that frame the room, one near the wall and one by the counter.
        for y, thick in ((2.4, 0.34), (0.35, 0.42)):
            pts = [(s * 5.0, y, -1.8), (s * 5.0, y, 1.6), (s * 4.75, y, 3.2), (s * 3.9, y, 4.45), (s * 2.0, y, 5.0), (0, y, 5.1)]
            bm = bmesh.new()
            path = smooth_curve(pts, 7)
            loops = []
            for i, p in enumerate(path):
                q0, q1 = Vector(path[max(0, i - 1)]), Vector(path[min(len(path) - 1, i + 1)])
                out = (q1 - q0).normalized().cross(Vector((0, 1, 0))) * -s
                p = Vector(p)
                loops.append([bm.verts.new(p + out * u * 0.3 + Vector((0, v * thick, 0))) for u, v in ((-1, -0.35), (-0.5, -0.5), (1, -0.5), (1, 0.5), (-0.5, 0.5), (-1, 0.35))])
            for a, b in zip(loops, loops[1:]):
                for k in range(6):
                    bm.faces.new([a[k], a[(k + 1) % 6], b[(k + 1) % 6], b[k]])
            parts.append(finish("rib", bm, "panel", bevel=0.03))
    # Floor behind the counter, ceiling, and side walls to close the room.
    parts.append(box("floor", (14, 5, 0.2), (0, 2.6, -1.75), "wall", 0, 12))
    parts.append(box("ceiling", (14, 6.4, 0.2), (0, 0.6, 5.55), "wall", 0, 12))
    for s in (-1, 1):
        parts.append(box("side", (0.2, 7, 7.6), (s * 5.9, 0.4, 2), "wall", 0, 12))

    # The counter: a thick worn slab with a lit groove, on a panelled front.
    parts.append(box("slab", (9.6, 2.3, 0.26), (0, 0.1, -0.13), "counter", 0.07, 14))
    parts.append(box("groove", (9.2, 0.05, 0.05), (0, -1.05, -0.3), "lamp", 0.01))
    parts.append(box("front", (9.2, 1.9, 1.6), (0, 0.1, -1.1), "panel", 0.05, 8))
    for k in range(7):
        parts.append(box("p", (1.14, 0.1, 0.95), (-3.9 + k * 1.3, -0.88, -0.98), "wall", 0.03, 2))
    # A shallow tray for each thing.
    for x in (-2.4, -0.8, 0.8, 2.4):
        tray = [(0.0, 0.012), (0.56, 0.012), (0.58, 0.035), (0.62, 0.045), (0.67, 0.035), (0.69, 0.0)]
        parts.append(lathe("tray", tray, "metal", 48, at=(x, 0, 0)))
    # The rail the arm runs along.
    parts.append(box("rail", (9.6, 0.16, 0.32), (0, 0, 4.5), "metal", 0.03, 0))
    for z in (4.36, 4.64):
        parts.append(box("rail", (9.6, 0.42, 0.07), (0, 0, z), "trim", 0.02, 0))
    for x in (-3.2, 0, 3.2):
        parts.append(box("hang", (0.3, 0.3, 0.9), (x, 0, 5.05), "panel", 0.04))
    # Two hanging lamps.
    for s in (-1, 1):
        at = (s * 1.9, 1.7, 4.2)
        parts.append(lathe("shade", [(0.05, 0.42), (0.09, 0.3), (0.32, 0.12), (0.42, 0), (0.39, 0), (0.29, 0.1), (0.0, 0.2)], "trim", 40, at=at))
        parts.append(lathe("bulb", [(0, -0.02), (0.14, 0.0), (0.2, 0.06), (0.2, 0.1), (0, 0.12)], "lamp", 24, at=at))
        parts.append(tube("cord", [(s * 1.9, 1.7, 4.6), (s * 1.9, 1.7, 5.5)], 0.025, "trim", 8))
    join("bay", parts, (0, 0, 0))
    save_bake(bpy.context.scene, darkest=0.18, distance=2.2)
    export_file("bay.glb")


# ---------------------------------------------------------------- the station arm


def arm():
    reset()
    trolley = [
        box("t", (0.7, 0.56, 0.24), (0, 0, 0.0), "warning", 0.05, 1),
        box("t", (0.5, 0.42, 0.18), (0, 0, -0.2), "metal", 0.04, 1),
        lathe("t", [(0.15, -0.42), (0.17, -0.4), (0.17, -0.28), (0, -0.28)], "trim", 32),
    ]
    for x in (-0.24, 0.24):
        for s in (-1, 1):
            wheel = lathe("t", [(0, -0.03), (0.08, -0.03), (0.095, 0), (0.08, 0.03), (0, 0.03)], "trim", 24, axis="Y")
            wheel.location = (x, s * 0.26, 0.16)
            trolley.append(wheel)
    join("trolley", trolley, (0, 0, 0))
    # Three sliding tubes: each hangs from its own top.
    for i, r in enumerate((0.13, 0.1, 0.07)):
        n = f"slide{i + 1}"
        a = lathe("s", [(0, 0), (r, 0), (r, -1.12), (r + 0.018, -1.13), (r + 0.018, -1.2), (0, -1.2)], "metal" if i % 2 else "trim", 32)
        join(n, [a], (0, 0, 0)).location = (3 * (i + 1), 0, 0)
    palm = [
        lathe("p", [(0, 0.08), (0.12, 0.08), (0.2, 0.0), (0.24, -0.08), (0.22, -0.16), (0.12, -0.2), (0, -0.2)], "warning", 36),
        lathe("p", [(0.0, -0.24), (0.09, -0.235), (0.1, -0.2), (0, -0.19)], "lamp", 24),
    ]
    for i in range(3):
        a = TAU * i / 3 + math.pi / 2
        palm.append(box("p", (0.12, 0.14, 0.12), (0.21 * math.cos(a), 0.21 * math.sin(a), -0.08), "trim", 0.025, turn=a))
    join("palm", palm, (0, 0, 0)).location = (12, 0, 0)
    # One finger, pivoting at its top, reaching out along +x.
    finger = smooth_curve([(0, 0, 0), (0.26, 0, -0.12), (0.4, 0, -0.36), (0.34, 0, -0.6), (0.22, 0, -0.72)], 5)
    radii = [0.055 - 0.028 * i / (len(finger) - 1) for i in range(len(finger))]
    knuckle = lathe("k", [(0, -0.06), (0.06, -0.06), (0.07, 0), (0.06, 0.06), (0, 0.06)], "metal", 20, axis="Y")
    join("finger", [tube("f", finger, radii, "trim", 10), knuckle], (0, 0, 0)).location = (15, 0, 0)
    save_bake(bpy.context.scene, distance=0.6)
    export_file("arm.glb")


# ---------------------------------------------------------------- visitors
# Both species share part names, so one rig moves them: body, head, eye,
# upper, fore (along +y from the joint), hand (reaching along +y).


def elder():
    """Tall and folded like a paper lantern, with a lit eye deep in its hood."""
    reset()
    # The robe: pleats that deepen towards the hem.
    profile = [(1.0, -1.65), (0.98, -1.2), (0.86, -0.5), (0.7, 0.2), (0.55, 0.85), (0.47, 1.3), (0.5, 1.55), (0.42, 1.78), (0.3, 1.9)]
    fine = smooth_curve(profile, 7)

    def pleats(a, h, r):
        depth = 0.085 * max(0.12, min(1, (1.55 - h) / 2.4))
        k = r * (1 + depth * (abs(math.sin(a * 11)) * 2 - 1.2)) + 0.012 * math.sin(h * 9 + a * 3)
        return (k * math.cos(a), 0.78 * k * math.sin(a), h)

    robe = lathe("robe", fine, "cloth", 176, pleats, angle=60)
    # Lantern hoops hold the pleats out.
    hoops = []
    for z, r in ((-0.95, 0.99), (-0.15, 0.81), (0.6, 0.635)):
        ring = [(r + 0.022 * math.cos(b), z + 0.03 * math.sin(b)) for b in [TAU * i / 8 for i in range(9)]]
        hoops.append(lathe("hoop", ring, "trim", 72, lambda a, h, q: (q * math.cos(a), 0.79 * q * math.sin(a), h)))
    # A collar of overlapping leaves.
    leaves = []
    for row, (n, z, r, size) in enumerate(((13, 1.62, 0.44, 0.52), (10, 1.78, 0.34, 0.42))):
        for i in range(n):
            a = TAU * (i + 0.5 * row) / n
            bm = bmesh.new()
            cols = []
            for u in range(7):
                f = u / 6
                width = 0.17 * math.sin(math.pi * min(1, 0.22 + f * 0.78)) ** 0.8 * size / 0.5
                line = []
                for v in range(5):
                    q = (v / 4 - 0.5) * 2
                    out = r + size * 0.62 * f + 0.05 * f * f - 0.05 * q * q
                    p = Vector((out, q * width, z - size * 0.85 * f**1.5 + 0.03 * math.sin(f * 3)))
                    p.rotate(Matrix.Rotation(a, 3, "Z"))
                    line.append(bm.verts.new((p.x, p.y * 0.82, p.z)))
                cols.append(line)
            for x, y in zip(cols, cols[1:]):
                for v in range(4):
                    bm.faces.new([x[v], x[v + 1], y[v + 1], y[v]])
            leaf = finish("leaf", bm, "leaf" if row else "cloth", angle=80)
            bpy.context.view_layer.objects.active = leaf
            leaf.select_set(True)
            m = leaf.modifiers.new("thick", "SOLIDIFY")
            m.thickness = 0.022
            bpy.ops.object.modifier_apply(modifier="thick")
            leaf.select_set(False)
            leaves.append(leaf)
    join("body", [robe, *hoops, *leaves], (0, 0, 0))

    # The hood: a tall shell drawn to a point that nods forward, open at the face.
    pivot = Vector((0, 0, 1.8))
    seg, rows = 60, 40
    bm = bmesh.new()

    def hood(a, f, inset=0.0):
        """a: angle, 0 is the front (-y). f: 0 at the neck, 1 at the tip."""
        r = 0.44 * math.sin(math.pi * min(1, 0.27 + 0.73 * f)) ** 0.75 * (1 - 0.18 * f) - inset
        r = max(r, 0.0)
        z = 1.25 * f
        lean = -0.34 * f**2.6
        ridge = 1 + 0.03 * abs(math.sin(a * 5))
        return Vector((r * ridge * math.sin(a), -0.95 * r * ridge * math.cos(a) + lean, z))

    def opening(a, f):
        """Inside the tall oval of the face."""
        return (a / 0.74) ** 2 + ((f - 0.42) / 0.3) ** 2

    grid = [[bm.verts.new(hood(TAU * (i / seg) - math.pi, k / rows)) for i in range(seg)] for k in range(rows + 1)]
    for k in range(rows):
        for i in range(seg):
            a, f = TAU * ((i + 0.5) / seg) - math.pi, (k + 0.5) / rows
            if opening(a, f) > 1:
                j = (i + 1) % seg
                bm.faces.new([grid[k][i], grid[k][j], grid[k + 1][j], grid[k + 1][i]])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    # Slide the cut edge onto the true oval, so it isn't a staircase.
    for v in [v for v in bm.verts if v.is_boundary and v.co.z > 0.05 and v.co.y < 0.1]:
        a = math.atan2(v.co.x, -(v.co.y + 0.34 * (v.co.z / 1.25) ** 2.6))
        f = v.co.z / 1.25
        t = math.atan2((f - 0.42) / 0.3, a / 0.74)
        v.co = hood(0.74 * math.cos(t), 0.42 + 0.3 * math.sin(t))
    shell = finish("shell", bm, "cloth", angle=70)
    bpy.context.view_layer.objects.active = shell
    shell.select_set(True)
    m = shell.modifiers.new("thick", "SOLIDIFY")
    m.thickness, m.offset = 0.05, -1
    bpy.ops.object.modifier_apply(modifier="thick")
    shell.select_set(False)
    rim = [hood(0.74 * math.cos(t), 0.42 + 0.3 * math.sin(t)) for t in [TAU * i / 48 for i in range(49)]]
    rim = tube("rim", [p + Vector((0, -0.012, 0)) for p in rim], 0.032, "trim", 10)
    dark = lathe("dark", [(0, 0.02), (0.3, 0.1), (0.36, 0.45), (0.3, 0.8), (0.12, 1.02), (0, 1.05)], "dark", 32, lambda a, h, r: (r * math.cos(a), 0.55 * r * math.sin(a) + 0.12 - 0.3 * (h / 1.25) ** 2.6, h))
    head = join("head", [shell, rim, dark], (0, 0, 0))
    head.location = pivot
    # The eye: a tall lens of light.
    lens = lathe("eye", [(0, -0.2), (0.035, -0.17), (0.07, -0.08), (0.08, 0), (0.07, 0.08), (0.035, 0.17), (0, 0.2)], "eye", 24, lambda a, h, r: (r * math.cos(a), 0.6 * r * math.sin(a), h))
    lens.location = pivot + Vector((0, -0.2, 0.53))

    # Long thin limbs with sleeves at the shoulder.
    n = 12
    upper = tube("u", [(0, LIMB * i / n, 0) for i in range(n + 1)], [0.085 - 0.03 * (i / n) + 0.012 * math.sin(i) for i in range(n + 1)], "skin", 14)
    sleeve = lathe("u", [(0.13, -0.04), (0.17, 0.1), (0.15, 0.4), (0.2, 0.72), (0.185, 0.73), (0.13, 0.4), (0.1, 0.1)], "cloth", 40, lambda a, h, r: (r * (1 + 0.07 * math.sin(a * 9)) * math.cos(a), h, r * (1 + 0.07 * math.sin(a * 9)) * math.sin(a)))
    join("upper", [upper, sleeve], (0, 0, 0)).location = (6, 0, 0)
    fore = tube("f", [(0, LIMB * i / n, 0) for i in range(n + 1)], [0.062 + 0.012 * math.sin(i / n * math.pi) - 0.02 * (i / n) for i in range(n + 1)], "skin", 14)
    cuffs = [lathe("f", [(0.06, z), (0.085, z + 0.02), (0.085, z + 0.05), (0.055, z + 0.07)], "trim", 24, lambda a, h, r: (r * math.cos(a), h, r * math.sin(a))) for z in (LIMB - 0.3, LIMB - 0.2)]
    elbow = lathe("f", [(0, -0.075), (0.05, -0.055), (0.075, 0), (0.05, 0.055), (0, 0.075)], "skin", 16)
    join("fore", [fore, *cuffs, elbow], (0, 0, 0)).location = (8, 0, 0)
    fingers = [lathe("h", [(0, -0.07), (0.05, -0.05), (0.07, 0), (0.05, 0.05), (0, 0.07)], "skin", 16)]
    for x, bend in ((-0.6, 0.9), (-0.12, 1.0), (0.36, 0.95), (1.05, 0.6)):
        pts = smooth_curve([(0, 0, 0), (0.13 * x * 1.2, 0.16 * bend, 0.03), (0.2 * x * 1.2, 0.32 * bend, 0.0), (0.2 * x, 0.46 * bend, -0.09)], 5)
        fingers.append(tube("h", pts, [0.036 - 0.018 * i / (len(pts) - 1) for i in range(len(pts))], "skin", 8))
    join("hand", fingers, (0, 0, 0)).location = (10, 0, 0)
    save_bake(bpy.context.scene, darkest=0.28, distance=0.9)
    export_file("elder.glb")


def crystal():
    """A standing cluster of cut glass, held together by the light in its middle."""
    reset()
    spine = []
    # Long blades make the skirt and torso.
    for ring, (n, r, z, length, width, lean) in enumerate(
        ((11, 0.62, -1.5, 1.75, 0.24, 0.16), (8, 0.36, -0.55, 1.75, 0.21, 0.1), (6, 0.3, 0.75, 0.95, 0.17, -0.3))
    ):
        for i in range(n):
            a = TAU * (i + ring * 0.5) / n + random.uniform(-0.1, 0.1)
            s = shard("s", length * random.uniform(0.82, 1.15), width * random.uniform(0.8, 1.15), "glass", waist=0.45)
            # Lean each blade towards or away from the middle.
            s.rotation_euler = (0, -lean * random.uniform(0.7, 1.3), a)
            s.location = (r * math.cos(a), 0.8 * r * math.sin(a), z + random.uniform(-0.1, 0.1))
            spine.append(s)
    for s in (-1, 1):
        for k in range(3):
            b = shard("s", 0.75 - 0.14 * k, 0.12 - 0.02 * k, "glass", waist=0.4)
            b.rotation_euler = (0.1, s * (0.75 + 0.32 * k), 0)
            b.location = (s * 0.26, 0.02 * k, 1.38 - 0.1 * k)
            spine.append(b)
    body = join("body", spine)
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.transform_apply(location=True, rotation=True)
    # The heart shows between the blades.
    lathe("core", [(0, 0.55), (0.1, 0.62), (0.2, 0.85), (0.17, 1.1), (0.07, 1.4), (0, 1.5)], "eye", 6, angle=10)
    # The head: a crown of blades round one bright stone.
    crown = []
    for i in range(9):
        a = TAU * i / 9
        front = 0.5 + 0.5 * math.cos(a + math.pi / 2)  # 1 at the front
        b = shard("c", 0.95 - 0.45 * front + random.uniform(-0.06, 0.06), 0.12, "glass", waist=0.4)
        b.rotation_euler = (0, 0.3, a)
        b.location = (0.23 * math.cos(a), 0.23 * math.sin(a), 0.1 + 0.0 * front)
        crown.append(b)
    for i in range(5):
        a = math.pi + math.pi * (i + 0.5) / 5
        b = shard("c", 0.36, 0.09, "glass", waist=0.5)
        b.rotation_euler = (0, 2.6, a)
        b.location = (0.25 * math.cos(a), 0.25 * math.sin(a), 0.22)
        crown.append(b)
    head = join("head", crown)
    bpy.ops.object.select_all(action="DESELECT")
    head.select_set(True)
    bpy.context.view_layer.objects.active = head
    bpy.ops.object.transform_apply(location=True, rotation=True)
    head.location = (0, 0, 1.72)
    lathe("eye", [(0, -0.21), (0.09, -0.06), (0.115, 0.03), (0.07, 0.15), (0, 0.23)], "eye", 6, at=(0, -0.12, 2.2), angle=5)
    # Arms are strings of floating splinters.
    for name, x, sizes in (("upper", 6, (0.125, 0.11, 0.1)), ("fore", 8, (0.1, 0.09, 0.075, 0.065))):
        step = LIMB / len(sizes)
        join(name, [shard("a", step * 0.96, r, "glass", at=(0, step * i + 0.01, 0), sides=5, waist=0.45, along="Y") for i, r in enumerate(sizes)], (0, 0, 0)).location = (x, 0, 0)
    fingers = []
    for i, x in enumerate((-0.5, 0.0, 0.5)):
        f = shard("h", 0.46 - 0.07 * abs(i - 1), 0.05, "glass", at=(x * 0.12, 0.03, 0), sides=5, waist=0.35, along="Y")
        f.rotation_euler = (-0.12, 0, -x * 0.75)
        fingers.append(f)
    thumb = shard("h", 0.32, 0.045, "glass", at=(0.05, 0.02, -0.04), sides=5, waist=0.35, along="Y")
    thumb.rotation_euler = (-0.7, 0, -0.5)
    hand = join("hand", [*fingers, thumb])
    bpy.ops.object.select_all(action="DESELECT")
    hand.select_set(True)
    bpy.context.view_layer.objects.active = hand
    bpy.ops.object.transform_apply(location=True, rotation=True)
    hand.location = (10, 0, 0)
    save_bake(bpy.context.scene, darkest=0.45, distance=0.6)
    export_file("crystal.glb")


things()
bay()
arm()
elder()
crystal()

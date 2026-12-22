"""Model Party Line's switchboard, exchange room and town, and save them as glTF.

Usage: blender -b --factory-startup -P party-line-models.py -- <output folder>

All shapes are made here, nothing is imported. Soft contact shadows (ambient
occlusion) are baked into the vertex colours, so the game needs no textures.
board-view.ts finds parts by object name and paints them by material name.

Sizes are the game's: one column of jacks is COL wide. Blender is Z-up, so
the board's face is y = 0, looking towards -y, and heights are z.
Keep COL, ROW, TOP, SHELF and the shelf's slope the same as in board-view.ts.
"""

import math
import pathlib
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = pathlib.Path(sys.argv[sys.argv.index("--") + 1])
TAU = math.tau

COL, ROW, TOP = 1.06, 0.88, 3.42  # jack columns, rows, and the height of the top row
SHELF = Vector((0, -0.14, 0.06))  # back edge of the sloping shelf
SLOPE = math.radians(42)
DOWN = Vector((0, -math.cos(SLOPE), -math.sin(SLOPE)))  # along the shelf, towards the player
UP = Vector((0, -math.sin(SLOPE), math.cos(SLOPE)))  # out of the shelf
PLUG_AT, LAMP_AT, KEY_AT, DEPTH = 0.42, 0.92, 1.38, 1.85
PAIR, HALF = 1.12, 0.25


def reset(seed=7):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(seed)


def material(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def finish(name, bm, mat, bevel=0.0, angle=40, segments=2, skyward=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if skyward:
        # Open ground has no inside to work it out from.
        bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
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


def box(size, at, mat, bevel=0.02, cuts=(0, 0, 0), turn=None):
    """A bevelled box. `cuts` adds loops along x, y, z, so baked shade has somewhere to go."""
    bm = bmesh.new()
    nx, ny, nz = (c + 1 for c in cuts)
    grid = {}
    for i in range(nx + 1):
        for j in range(ny + 1):
            for k in range(nz + 1):
                if i in (0, nx) or j in (0, ny) or k in (0, nz):
                    grid[i, j, k] = bm.verts.new(((i / nx - 0.5) * size[0], (j / ny - 0.5) * size[1], (k / nz - 0.5) * size[2]))
    for i in range(nx):
        for j in range(ny):
            for k in (0, nz):
                bm.faces.new([grid[i, j, k], grid[i + 1, j, k], grid[i + 1, j + 1, k], grid[i, j + 1, k]])
    for i in range(nx):
        for k in range(nz):
            for j in (0, ny):
                bm.faces.new([grid[i, j, k], grid[i + 1, j, k], grid[i + 1, j, k + 1], grid[i, j, k + 1]])
    for j in range(ny):
        for k in range(nz):
            for i in (0, nx):
                bm.faces.new([grid[i, j, k], grid[i, j + 1, k], grid[i, j + 1, k + 1], grid[i, j, k + 1]])
    if turn:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=turn, verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return finish("box", bm, mat, bevel=bevel)


def lathe(profile, mat, seg=32, at=(0, 0, 0), axis=None, angle=40, shape=None):
    """Spin a profile of (radius, height). `axis` is where its top points."""
    bm = bmesh.new()
    rings = []
    for r, h in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, h))])
        else:
            rings.append([bm.verts.new(shape(TAU * i / seg, h, r) if shape else (r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), h)) for i in range(seg)])
    for lo, hi in zip(rings, rings[1:]):
        for i in range(seg):
            quad = [lo[i % len(lo)], lo[(i + 1) % seg % len(lo)], hi[(i + 1) % seg % len(hi)], hi[i % len(hi)]]
            quad = list(dict.fromkeys(quad))
            if len(quad) > 2:
                bm.faces.new(quad)
    if axis:
        turn = Vector((0, 0, 1)).rotation_difference(Vector(axis)).to_matrix()
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=turn, verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return finish("lathe", bm, mat, angle=angle)


def tube(points, radius, mat, seg=10):
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    rings = []
    side = None
    for i, p in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if side is None:
            side = along.cross(Vector((0, 0, 1) if abs(along.z) < 0.9 else (1, 0, 0))).normalized()
        side = (side - along * side.dot(along)).normalized()
        up = side.cross(along)
        r = radius(i / (len(pts) - 1)) if callable(radius) else radius
        rings.append([bm.verts.new(p + r * (math.cos(TAU * k / seg) * side + math.sin(TAU * k / seg) * up)) for k in range(seg)])
    for lo, hi in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new([lo[k], lo[(k + 1) % seg], hi[(k + 1) % seg], hi[k]])
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return finish("tube", bm, mat)


def moulding(profile, x0, x1, mat, cuts=12):
    """Run a (y, z) outline along x."""
    bm = bmesh.new()
    rings = [[bm.verts.new((x0 + (x1 - x0) * i / cuts, y, z)) for y, z in profile] for i in range(cuts + 1)]
    n = len(profile)
    for lo, hi in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new([lo[k], lo[(k + 1) % n], hi[(k + 1) % n], hi[k]])
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return finish("moulding", bm, mat, angle=30)


def join(name, parts, origin=(0, 0, 0)):
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    bpy.context.scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    ob.select_set(False)
    return ob


def bake(darkest=0.3, distance=1.2, samples=40):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.device = "CPU"
    scene.world = bpy.data.worlds.new("w")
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


def export(file):
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / file), export_format="GLB", export_yup=True, export_texcoords=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=True, export_animations=False,
    )  # fmt: skip
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
    print("SAVED", file, len(meshes), "parts", tris, "triangles", (OUT / file).stat().st_size // 1024, "KB")


FRONT = (0, -1, 0)


def jacks():
    for r in range(4):
        for c in range(4):
            yield (c - 1.5) * COL, TOP - r * ROW


def shelf_at(x, s, out=0.0):
    return SHELF + Vector((x, 0, 0)) + DOWN * s + UP * out


def board():
    reset()
    tilt = Matrix.Rotation(-(math.pi / 2 - SLOPE) + math.pi / 2, 3, "X")
    parts = []
    half = 2 * COL + 0.2
    # The dark panel, in four strips with a brass rail between, like the real thing.
    for r in range(4):
        z = TOP - r * ROW
        parts.append(box((half * 2, 0.12, ROW - 0.03), (0, 0.06, z + 0.03), "panel", 0.012, (16, 0, 4)))
    # Ferrules, lamp seats and label frames.
    for x, z in jacks():
        jx, lx, dz = x + 0.17, x - 0.27, z - 0.14
        parts.append(lathe([(0.0, -0.09), (0.062, -0.09), (0.062, 0.03), (0.075, 0.045), (0.12, 0.045), (0.135, 0.03), (0.135, 0.0)], "brass", 24, (jx, 0, dz), FRONT))
        parts.append(lathe([(0, 0.0), (0.055, 0.0)], "dark", 12, (jx, 0.085, dz), FRONT))
        parts.append(lathe([(0.1, 0.0), (0.1, 0.03), (0.115, 0.04), (0.15, 0.04), (0.16, 0.025), (0.16, 0)], "brass", 24, (lx, 0, dz), FRONT))
        w, h = 0.98, 0.27
        for s in (-1, 1):
            parts.append(box((w + 0.05, 0.035, 0.025), (x, -0.012, z + 0.2 + s * h / 2), "brass", 0.008, (4, 0, 0)))
            parts.append(box((0.025, 0.035, h + 0.05), (x + s * w / 2, -0.012, z + 0.2), "brass", 0.008))
    # Walnut round it: posts with a fluted face, a rail, a crown.
    low, high = TOP - 3 * ROW - 0.5, TOP + 0.5
    for s in (-1, 1):
        x = s * (half + 0.2)
        parts.append(box((0.4, 0.7, high - low + 0.9), (x, 0.14, (high + low) / 2 + 0.1), "wood", 0.03, (2, 3, 24)))
        for k in (-1, 0, 1):
            parts.append(box((0.045, 0.05, high - low - 0.35), (x + k * 0.1, -0.215, (high + low) / 2), "wood", 0.02, (0, 0, 14)))
        parts.append(lathe([(0, 0.0), (0.13, 0.0), (0.14, 0.03), (0.1, 0.05), (0.05, 0.09), (0, 0.1)], "brass", 24, (x, -0.21, high + 0.12), FRONT))
    crown = [(0.5, 0), (-0.26, 0), (-0.26, 0.08), (-0.31, 0.11), (-0.31, 0.16), (-0.36, 0.24), (-0.45, 0.31), (-0.47, 0.31), (-0.47, 0.4), (0.5, 0.4)]
    parts.append(moulding([(y, z + high + 0.22) for y, z in crown], -half - 0.52, half + 0.52, "wood", 24))
    parts.append(box((half * 2, 0.1, 0.22), (0, 0.0, high + 0.1), "wood", 0.02, (16, 0, 1)))
    parts.append(box((half * 2 + 0.8, 0.5, high - low + 0.4), (0, 0.42, (high + low) / 2), "wood", 0.02))
    parts.append(box((half * 2, 0.09, 0.1), (0, -0.03, low + 0.07), "wood", 0.02, (16, 0, 0)))
    # The sloping shelf, with leather where the plugs stand.
    width = half * 2 + 0.8
    turn = Matrix((( 1, 0, 0), (0, -DOWN.y, UP.y), (0, -DOWN.z, UP.z)))
    parts.append(box((width, DEPTH + 0.12, 0.14), shelf_at(0, DEPTH / 2, -0.07), "wood", 0.03, (20, 8, 0), turn))
    parts.append(box((half * 2 + 0.1, 0.95, 0.02), shelf_at(0, 0.5, 0.005), "leather", 0.008, (28, 8, 0), turn))
    parts.append(box((width + 0.12, 0.14, 0.24), shelf_at(0, DEPTH + 0.08, -0.05), "wood", 0.05, (20, 0, 0), turn))
    for p in range(4):
        x = (p - 1.5) * PAIR
        for e in (-HALF, HALF):
            parts.append(lathe([(0.075, 0.0), (0.075, 0.03), (0.1, 0.045), (0.135, 0.03), (0.14, 0.0)], "brass", 24, shelf_at(x + e, PLUG_AT, 0.01), UP))
            parts.append(lathe([(0, 0), (0.08, 0)], "dark", 12, shelf_at(x + e, PLUG_AT, 0.02), UP))
        parts.append(lathe([(0.07, 0), (0.07, 0.02), (0.085, 0.035), (0.11, 0.02), (0.115, 0)], "brass", 20, shelf_at(x, LAMP_AT - 0.06, 0.01), UP))
        parts.append(box((0.5, 0.56, 0.03), shelf_at(x, KEY_AT, 0.01), "brass", 0.02, (2, 3, 0), turn))
        parts.append(box((0.13, 0.36, 0.012), shelf_at(x, KEY_AT, 0.026), "dark", 0.004, (0, 0, 0), turn))
        for sx in (-1, 1):
            for sy in (-1, 1):
                parts.append(lathe([(0, 0.03), (0.02, 0.026), (0.03, 0)], "brass", 10, shelf_at(x + sx * 0.19, KEY_AT + sy * 0.22, 0.02), UP))
    # Below the shelf: the front of the desk.
    parts.append(box((width, 0.2, 5), (0, shelf_at(0, DEPTH).y + 0.25, shelf_at(0, DEPTH).z - 2.7), "wood", 0.02, (12, 0, 12)))
    join("cabinet", parts)
    bake(0.22, 0.8)

    # Loose parts, each about its own origin and out of each other's shade.
    made = []
    # Plug: the cord comes out at the origin, the tip points up (+z).
    plug = [
        lathe([(0, 0.0), (0.045, 0.0), (0.055, 0.02), (0.055, 0.07), (0.085, 0.1), (0.092, 0.16), (0.092, 0.4), (0.082, 0.45), (0, 0.45)], "handle", 24),
        lathe([(0.0925, 0.2), (0.1, 0.21), (0.1, 0.24), (0.0925, 0.25)], "band", 24),
        lathe([(0.0925, 0.29), (0.1, 0.3), (0.1, 0.33), (0.0925, 0.34)], "band", 24),
        lathe([(0, 0.45), (0.055, 0.45), (0.055, 0.6), (0.048, 0.605), (0.048, 0.62), (0.055, 0.625), (0.055, 0.7), (0.035, 0.715), (0.035, 0.73), (0.052, 0.755), (0.05, 0.785), (0.02, 0.83), (0, 0.835)], "brass", 20),
    ]
    made.append(join("plug", plug))
    # Key: an ivory lever on a brass stalk; it rocks about the origin.
    key = [
        lathe([(0.03, -0.02), (0.026, 0.14), (0.03, 0.16), (0, 0.16)], "brass", 14),
        lathe([(0, 0.13), (0.05, 0.14), (0.062, 0.18), (0.075, 0.3), (0.07, 0.37), (0.045, 0.41), (0, 0.42)], "ivory", 22, shape=lambda a, h, r: (r * math.cos(a) * 1.25, r * math.sin(a) * 0.72, h)),
        box((0.1, 0.09, 0.05), (0, 0, 0.02), "brass", 0.02),
    ]
    made.append(join("key", key))
    # Lamp: a ribbed glass button. Lid: the brass shutter over it, hinged along its top edge.
    made.append(join("bulb", [lathe([(0.1, 0.0), (0.1, 0.03), (0.092, 0.055), (0.07, 0.075), (0.035, 0.088), (0, 0.092)], "glass", 24, axis=FRONT, angle=70)]))
    lid = [
        lathe([(0, 0.012), (0.13, 0.012), (0.14, 0.004), (0.14, -0.006), (0, -0.006)], "brass", 24, (0, 0, -0.15), FRONT),
        lathe([(0, 0.02), (0.02, 0.018), (0.025, 0.01)], "brass", 10, (0, 0, -0.24), FRONT),
        tube([(-0.09, 0, 0), (0.09, 0, 0)], 0.017, "brass", 8),
        box((0.09, 0.012, 0.05), (0, -0.003, -0.02), "brass", 0.004),
    ]
    made.append(join("lid", lid))
    made.append(join("dot", [lathe([(0.07, 0.0), (0.07, 0.02), (0.055, 0.045), (0.03, 0.056), (0, 0.06)], "glass", 18, angle=70)]))
    export("board.glb")


def room():
    """What stands round the board: a window on the left, a stove and a lamp on the right."""
    reset()
    wall_y = 1.25
    parts = []
    # Window opening: x -7.2..-3.55, z 0.5..4.6. The wall is built round it.
    wx0, wx1, wz0, wz1 = -7.3, -3.65, 0.55, 4.7
    y = wall_y + 0.1
    parts += [
        box((4.2, 0.2, 14), (wx0 - 2.1, y, 1), "wall", 0, (6, 0, 14)),
        box((13.6, 0.2, 14), (wx1 + 6.8, y, 1), "wall", 0, (16, 0, 14)),
        box((wx1 - wx0, 0.2, 14 - 0), (( wx0 + wx1) / 2, y, wz1 + 7), "wall", 0, (4, 0, 14)),
        box((wx1 - wx0, 0.2, 8), ((wx0 + wx1) / 2, y, wz0 - 4), "wall", 0, (4, 0, 8)),
    ]
    # Boards to dado height.
    x = -9.4
    while x < 10:
        parts.append(box((0.5, 0.06, 6.4), (x, wall_y - 0.02, -3.4), "dado", 0.02, (0, 0, 8)))
        x += 0.52
    parts.append(moulding([(wall_y, -0.2), (wall_y - 0.1, -0.2), (wall_y - 0.14, -0.12), (wall_y - 0.14, -0.04), (wall_y, 0)], -9.7, 10.2, "dado", 20))
    # Frame, glazing bars, and a deep sill with snow on the far side.
    cx, cz, w, h = (wx0 + wx1) / 2, (wz0 + wz1) / 2, wx1 - wx0, wz1 - wz0
    for s in (-1, 1):
        parts.append(box((0.24, 0.3, h + 0.4), (cx + s * (w / 2 + 0.02), wall_y - 0.02, cz), "frame", 0.03, (0, 0, 8)))
        parts.append(box((w + 0.4, 0.3, 0.24), (cx, wall_y - 0.02, cz + s * (h / 2 + 0.02)), "frame", 0.03, (8, 0, 0)))
    for k in (1, 2):
        parts.append(box((0.075, 0.09, h), (wx0 + w * k / 3, wall_y + 0.08, cz), "frame", 0.02, (0, 0, 8)))
    for k in (1, 2):
        parts.append(box((w, 0.09, 0.075), (cx, wall_y + 0.08, wz0 + h * k / 3), "frame", 0.02, (8, 0, 0)))
    parts.append(box((w + 0.7, 0.62, 0.1), (cx, wall_y - 0.3, wz0 - 0.1), "frame", 0.03, (8, 2, 0)))
    def heap(a, h_, r):
        return (r * math.cos(a), r * math.sin(a) * 0.35, h_)
    for k in range(3):
        px = wx0 + w * (k + 0.5) / 3
        parts.append(lathe([(0.58, 0), (0.54, 0.05 + 0.02 * k), (0.36, 0.12 + 0.03 * ((k * 2) % 3)), (0, 0.16 + 0.03 * ((k * 2) % 3))], "snow", 18, (px, wall_y + 0.12, wz0 + 0.02), shape=heap))
    # On the sill: a mug of tea, and a geranium that has had enough.
    mx, my, mz = -4.35, wall_y - 0.34, wz0 - 0.05
    parts.append(lathe([(0, 0.02), (0.15, 0.0), (0.17, 0.03), (0.18, 0.36), (0.165, 0.38), (0.15, 0.36), (0.145, 0.3), (0, 0.3)], "enamel", 24, (mx, my, mz)))
    parts.append(tube([(mx + 0.17, my, mz + 0.3), (mx + 0.29, my, mz + 0.29), (mx + 0.31, my, mz + 0.17), (mx + 0.17, my, mz + 0.08)], 0.024, "enamel", 8))
    gx = -6.55
    parts.append(lathe([(0, 0), (0.17, 0), (0.23, 0.3), (0.26, 0.3), (0.26, 0.38), (0.21, 0.38), (0.2, 0.32), (0, 0.32)], "clay", 20, (gx, my, mz)))
    for k in range(11):
        a, up = TAU * k * 0.38, 0.35 + 0.05 * (k % 7)
        top = Vector((gx + 0.26 * math.cos(a) * (0.5 + 0.08 * (k % 6)), my + 0.17 * math.sin(a), mz + 0.34 + up))
        parts.append(tube([(gx, my, mz + 0.3), (gx + 0.06 * math.cos(a), my, mz + 0.35 + up * 0.5), top], 0.014, "leaf", 5))
        parts.append(lathe([(0, 0), (0.09, 0.02), (0.13, 0.055), (0.06, 0.035), (0, 0.025)], "leaf" if k % 5 else "petal", 9, top, (math.cos(a) * 0.5, math.sin(a) * 0.5 - 0.4, 1)))
    # A brass lamp leaning over the crown of the board.
    lamp_top = Vector((1.35, -1.55, 5.05))
    arm = [(1.35, 0.1, 4.5), (1.35, 0.0, 5.05), (1.35, -0.45, 5.5), (1.35, -1.05, 5.55), (1.35, -1.45, 5.3)]
    parts.append(tube(arm, 0.04, "brass", 10))
    parts.append(lathe([(0, 0), (0.24, 0), (0.24, 0.05), (0.08, 0.1), (0, 0.1)], "brass", 24, (1.35, 0.1, 4.52)))
    shade = (0, -0.35, 1)
    parts.append(lathe([(0.5, -0.32), (0.49, -0.3), (0.42, -0.1), (0.2, 0.12), (0.08, 0.2), (0.07, 0.32), (0, 0.33)], "shade", 32, lamp_top, shade))
    parts.append(lathe([(0.48, -0.31), (0.4, -0.1), (0.19, 0.1), (0, 0.12)], "shadein", 32, lamp_top, shade))
    # Pot-bellied stove with its pipe.
    sx, sy, sz = 5.35, 0.1, -3.4
    belly = [(0, 0), (0.62, 0), (0.66, 0.08), (0.5, 0.16), (0.46, 0.4), (0.6, 0.7), (0.78, 1.2), (0.83, 1.7), (0.76, 2.2), (0.56, 2.6), (0.52, 2.75), (0.74, 2.8), (0.76, 2.9), (0.2, 2.98), (0, 2.98)]
    parts.append(lathe([(r, z_ + 0.35) for r, z_ in belly], "iron", 36, (sx, sy, sz)))
    for z_ in (0.98, 1.98):
        parts.append(lathe([(0.7, 0), (0.86, 0.03), (0.86, 0.09), (0.7, 0.12)], "iron", 36, (sx, sy, sz + z_ + 0.1)))
    for k in range(4):
        a = TAU * (k + 0.5) / 4
        parts.append(tube([(sx + 0.42 * math.cos(a), sy + 0.42 * math.sin(a), sz + 0.4), (sx + 0.62 * math.cos(a), sy + 0.62 * math.sin(a), sz + 0.2), (sx + 0.7 * math.cos(a), sy + 0.7 * math.sin(a), sz)], 0.07, "iron", 8))
    pipe = [(sx, sy + 0.1, sz + 3.2), (sx, sy + 0.1, 3.4), (sx, sy + 0.18, 3.85), (sx, sy + 0.5, 4.1), (sx, 1.5, 4.15)]
    parts.append(tube(pipe, 0.2, "iron", 18))
    for z_ in (1.0, 3.0):
        parts.append(lathe([(0.2, -0.04), (0.235, -0.03), (0.235, 0.03), (0.2, 0.04)], "iron", 20, (sx, sy + 0.1, z_)))
    door = Vector((sx - 0.1, sy - 0.84, sz + 1.95))
    parts.append(box((0.62, 0.1, 0.56), door, "iron", 0.05, (2, 0, 2)))
    for k in (-1, 0, 1):
        parts.append(box((0.42, 0.04, 0.075), door + Vector((0, -0.06, k * 0.14)), "ember", 0.01))
    parts.append(lathe([(0, 0), (0.05, 0.02), (0.05, 0.06), (0, 0.09)], "brass", 12, door + Vector((0.24, -0.05, 0.02)), FRONT))
    # Kettle, on the stove since October.
    kx, kz = sx - 0.06, sz + 3.35
    parts.append(lathe([(0, 0), (0.4, 0), (0.44, 0.06), (0.4, 0.3), (0.24, 0.46), (0.2, 0.48), (0.19, 0.53), (0.04, 0.57), (0.05, 0.62), (0, 0.64)], "enamel", 28, (kx, sy - 0.2, kz)))
    parts.append(tube([(kx - 0.36, sy - 0.2, kz + 0.16), (kx - 0.52, sy - 0.2, kz + 0.24), (kx - 0.62, sy - 0.2, kz + 0.43)], lambda t: 0.075 - 0.035 * t, "enamel", 10))
    parts.append(tube([(kx + 0.3 * math.cos(a), sy - 0.2, kz + 0.42 + 0.34 * math.sin(a)) for a in [math.pi * i / 10 for i in range(11)]], 0.026, "wood", 8))
    # Corkboard over the stove, for the hand-drawn map.
    bx, bz = 5.35, 2.35 
    parts.append(box((0.08, 0.1, 1.9), (3.72, wall_y - 0.06, bz), "wood", 0.02))
    parts.append(box((0.08, 0.1, 1.9), (4.98, wall_y - 0.06, bz), "wood", 0.02))
    for s in (-1, 1):
        parts.append(box((1.34, 0.1, 0.08), (4.35, wall_y - 0.06, bz + s * 0.95), "wood", 0.02))
    parts.append(box((1.24, 0.04, 1.86), (4.35, wall_y - 0.03, bz), "cork", 0.0, (4, 0, 6)))
    # Coat and scarf on a peg.
    parts.append(box((1.5, 0.06, 0.18), (7.2, wall_y - 0.05, 3.5), "wood", 0.03))
    for k in (-1, 1):
        parts.append(tube([(7.2 + k * 0.45, wall_y - 0.08, 3.5), (7.2 + k * 0.45, wall_y - 0.26, 3.48), (7.2 + k * 0.45, wall_y - 0.3, 3.6)], 0.03, "brass", 8))
    def coat(a, h_, r):
        fold = 1 + 0.09 * math.sin(a * 7 + h_) * (1 - h_ / 3.2)
        return (r * fold * math.cos(a), r * fold * math.sin(a) * 0.42, h_)
    parts.append(lathe([(0.78, 0), (0.72, 0.6), (0.6, 1.4), (0.56, 2.1), (0.5, 2.5), (0.22, 2.82), (0.12, 2.9), (0, 2.92)], "coat", 40, (6.75, wall_y - 0.42, 0.62), shape=coat))
    join("room", parts)
    bake(0.25, 1.6)
    export("room.glb")


HOMES = {
    # line: (x, y up the hill, size, kind)
    "hut": (4.6, 9.4, 0.62, "hut"),
    "office": (-3.1, 7.4, 0.95, "long"),
    "pithead": (-1.1, 8.0, 1.0, "mine"),
    "bunk": (-4.9, 6.3, 1.0, "long"),
    "farm": (3.9, 5.7, 1.0, "barn"),
    "crane": (-2.5, 5.2, 1.05, "tall"),
    "reed": (0.9, 5.3, 0.8, "home"),
    "school": (2.3, 3.7, 1.0, "long"),
    "surgery": (-0.7, 3.8, 0.9, "home"),
    "church": (0.9, 2.7, 1.1, "church"),
    "constable": (-3.0, 3.1, 0.82, "home"),
    "store": (-1.6, 1.9, 0.95, "shop"),
    "bakery": (-0.1, 1.2, 0.9, "shop"),
    "hotel": (-3.9, 1.0, 1.15, "tall"),
    "depot": (2.7, 1.3, 1.0, "barn"),
}


def ground(x, y):
    """Height of the hill: a gentle slope up to the mine, in folds."""
    slope = 0.13 * y + 0.011 * y * y
    folds = 0.3 * math.sin(x * 0.55 + 1.2 + y * 0.2) * math.cos(y * 0.42) + 0.12 * math.sin(x * 1.5 + y * 0.7)
    return slope + folds


def peak(x, y):
    """The mountains behind, with a notch where the pass goes through."""
    back = min(1, max(0, (y - 13.5) / 3.5))
    notch = 1 - 0.72 * math.exp(-(((x - 5.4) / 1.5) ** 2))
    tall = 3.6 + 1.5 * math.sin(x * 0.42 + 2.1) + 0.9 * math.sin(x * 0.97 + 0.4) + 0.55 * math.sin(x * 2.1)
    rough = 0.45 * math.sin(x * 3.3 + y * 1.9) * math.sin(y * 2.7 - x)
    return ground(x, y) + 0.62 * back**1.3 * notch * (tall + rough)


def house(name, x, y, size, kind):
    """One building under snow. Its windows are a separate object, so they can light up."""
    w, d, h, roof = {
        "home": (0.8, 0.7, 0.5, 0.42), "shop": (0.9, 0.7, 0.62, 0.4), "tall": (0.95, 0.75, 0.9, 0.5),
        "long": (1.5, 0.65, 0.48, 0.36), "barn": (1.15, 0.85, 0.6, 0.5), "church": (0.7, 1.1, 0.7, 0.6),
        "hut": (0.6, 0.5, 0.36, 0.34), "mine": (0.8, 0.6, 0.5, 0.36),
    }[kind]  # fmt: skip
    w, d, h, roof = (v * size for v in (w, d, h, roof))
    base = Vector((x, y, ground(x, y) - 0.12))
    turn = Matrix.Rotation(random.uniform(-0.22, 0.22), 4, "Z")
    parts, panes = [], []
    parts.append(box((w, d, h + 0.12), (0, 0, (h + 0.12) / 2), random.choice(["plank", "stone", "plaster"]) if kind not in ("barn", "mine", "hut") else "plank", 0.01, (3, 2, 2)))
    top = h + 0.12
    # Gable and a thick quilt of snow.
    bm = bmesh.new()
    for t, over, mat_h in ((0, 0.0, 0),):
        a = [bm.verts.new((sx * w / 2, sy * d / 2, top)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        r = [bm.verts.new((sx * w / 2, 0, top + roof)) for sx in (-1, 1)]
        for f in ([a[0], a[1], r[1], r[0]], [a[2], a[3], r[0], r[1]], [a[1], a[2], r[1]], [a[3], a[0], r[0]]):
            bm.faces.new(f)
    parts.append(finish("gable", bm, "plank"))
    n = 7
    bm = bmesh.new()
    rows = []
    o = 0.1 * size
    for i in range(n + 1):
        px = -w / 2 - o + (w + 2 * o) * i / n
        sag = 0.025 * math.sin(i * 1.7 + x)
        line = [(-d / 2 - o, top - 0.1 + sag), (-d / 2 - o - 0.02, top + 0.02 + sag), (-d / 4, top + roof / 2 + 0.12), (0, top + roof + 0.12 + sag), (d / 4, top + roof / 2 + 0.12), (d / 2 + o + 0.02, top + 0.02), (d / 2 + o, top - 0.1), (0, top + roof - 0.02)]
        rows.append([bm.verts.new((px, yy, zz)) for yy, zz in line])
    k = len(rows[0])
    for lo, hi in zip(rows, rows[1:]):
        for j in range(k):
            bm.faces.new([lo[j], lo[(j + 1) % k], hi[(j + 1) % k], hi[j]])
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    parts.append(finish("roof", bm, "snow", angle=50))
    if kind != "barn" and kind != "church":
        parts.append(box((0.13, 0.13, 0.42), (w * 0.28, d * 0.12, top + roof + 0.05), "stone", 0.01))
        parts.append(box((0.17, 0.17, 0.06), (w * 0.28, d * 0.12, top + roof + 0.28), "snow", 0.02))
    if kind == "church":
        parts.append(box((0.36, 0.36, 1.5), (0, -d / 2 - 0.1, 0.75), "stone", 0.01, (1, 1, 5)))
        parts.append(lathe([(0.3, 0), (0.27, 0.05), (0.03, 0.85), (0, 0.9)], "snow", 4, (0, -d / 2 - 0.1, 1.5), angle=20))
    if kind == "mine":
        # Headframe over the shaft.
        for s in (-1, 1):
            parts.append(tube([(w / 2 + 0.75 + s * 0.35, 0, 0), (w / 2 + 0.75 + s * 0.07, 0, 1.75)], 0.045, "iron", 6))
            parts.append(tube([(w / 2 + 0.75 + s * 0.3, -0.4, 0), (w / 2 + 0.75, 0, 1.7)], 0.04, "iron", 6))
        for z_ in (0.55, 1.05):
            parts.append(tube([(w / 2 + 0.48 + z_ * 0.1, 0, z_), (w / 2 + 1.02 - z_ * 0.1, 0, z_)], 0.03, "iron", 6))
        parts.append(lathe([(0.24, -0.03), (0.27, 0), (0.24, 0.03), (0.2, 0), (0.24, -0.03)], "iron", 18, (w / 2 + 0.75, 0, 1.78), FRONT))
    cols = {"long": 5, "tall": 3, "shop": 2, "home": 2, "barn": 1, "church": 1, "hut": 1, "mine": 2}[kind]
    levels = 2 if kind == "tall" else 1
    for lv in range(levels):
        for c in range(cols):
            px = 0 if cols == 1 else -w / 2 + w * (c + 0.6) / (cols + 0.2)
            pz = 0.12 + h * ((lv + 0.52) / levels)
            size_ = (0.26, 0.02, 0.24) if kind == "shop" else (0.15 * size, 0.02, 0.2 * size)
            py = -d / 2 - 0.012 if kind != "church" else -d / 2 - 0.29
            panes.append(box(size_, (px, py, pz), "pane", 0))
    made = []
    for nm, group in ((f"house_{name}", parts), (f"win_{name}", panes)):
        ob = join(nm, group)
        ob.matrix_world = Matrix.Translation(base) @ turn
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.transform_apply(location=True, rotation=True)
        made.append(ob)
    return made


def town():
    """Kettle Gap, as it looks from the exchange window."""
    reset(11)
    bm = bmesh.new()
    nx, ny = 56, 44
    rows = []
    for j in range(ny + 1):
        y = -2 + 17 * (j / ny) ** 1.15
        rows.append([bm.verts.new((-18 + 36 * i / nx, y, ground(-18 + 36 * i / nx, y))) for i in range(nx + 1)])
    for lo, hi in zip(rows, rows[1:]):
        for i in range(nx):
            bm.faces.new([lo[i], lo[i + 1], hi[i + 1], hi[i]])
    solid = [finish("hill", bm, "snow", angle=60, skyward=True)]
    # Peaks: hard facets, so the moon picks them out.
    bm = bmesh.new()
    nx, ny = 60, 12
    rows = []
    for j in range(ny + 1):
        y = 13.2 + 7 * j / ny
        rows.append([bm.verts.new((x, y, peak(x, y) - 0.05)) for x in (-24 + 48 * (i + random.uniform(-0.3, 0.3)) / nx for i in range(nx + 1))])
    for lo, hi in zip(rows, rows[1:]):
        for i in range(nx):
            bm.faces.new([lo[i], lo[i + 1], hi[i + 1]])
            bm.faces.new([lo[i], hi[i + 1], hi[i]])
    solid.append(finish("peaks", bm, "peak", angle=8, skyward=True))
    for name, spec in HOMES.items():
        body, _ = house(name, *spec)
        solid.append(body)
    # The road, winding up from the hotel to the pass.
    road = [(-5.4, -0.6), (-2.2, 0.2), (1.2, 0.35), (2.0, 1.9), (0.2, 2.1), (-1.9, 3.0), (-1.6, 4.5), (1.7, 4.6), (3.0, 5.6), (3.2, 7.4), (4.5, 8.6), (5.2, 10.5), (5.4, 12.5), (5.4, 14.0)]
    pts = []
    for i in range(1, len(road) - 2):
        for s in range(9):
            t = s / 9
            a, b, c, d = road[i - 1 : i + 3]
            pts.append(tuple(0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t**3) for k in (0, 1)))
    bm = bmesh.new()
    prev = None
    for i, (x, y) in enumerate(pts):
        nxt = pts[min(i + 1, len(pts) - 1)]
        back = pts[max(i - 1, 0)]
        side = Vector((-(nxt[1] - back[1]), nxt[0] - back[0], 0)).normalized() * 0.13
        pair = [bm.verts.new((x + s * side.x, y + s * side.y, ground(x + s * side.x, y + s * side.y) + 0.035)) for s in (-1, 1)]
        if prev:
            bm.faces.new([prev[0], prev[1], pair[1], pair[0]])
        prev = pair
    solid.append(finish("road", bm, "track", skyward=True))
    # Poles and wire: every house hangs off the exchange by one of these.
    # Pines, thicker up the hill and away from the houses.
    trees = 0
    while trees < 120:
        x, y = random.uniform(-15, 13), random.uniform(-1.2, 14)
        clear = min((Vector((x, y)) - Vector((hx, hy))).length for hx, hy, _, _ in HOMES.values())
        near_road = min(math.hypot(x - px, y - py) for px, py in pts)
        if clear < 1.05 or near_road < 0.4 or (abs(x) < 4 and y < 6 and random.random() < 0.8) or (x > 3.6 and y > 9.6 and x < 7.2) or (abs(x) < 5 and y > 6 and random.random() < 0.5):
            continue
        trees += 1
        s = random.uniform(0.6, 1.25)
        z = ground(x, y) - 0.05
        for k in range(3):
            r, zz = (0.3 - 0.075 * k) * s, (0.12 + 0.3 * k) * s
            spin = random.uniform(0, 1)
            def ragged(a, h_, r_, spin=spin):
                return (r_ * (1 + 0.12 * math.sin(3 * a + spin * 9)) * math.cos(a + spin), r_ * (1 + 0.12 * math.sin(3 * a + spin * 9)) * math.sin(a + spin), h_)
            solid.append(lathe([(r, 0), (r * 0.55, 0.22 * s)], "pine", 7, (x, y, z + zz), angle=20, shape=ragged))
            solid.append(lathe([(r * 0.62, 0.17 * s), (0, 0.46 * s)], "snow", 7, (x, y, z + zz), angle=20, shape=ragged))
    join("town", solid)
    bake(0.35, 1.4, 32)
    export("town.glb")


board()
room()
town()

"""Render Party Line's thumbnail: the switchboard with two calls up.

Usage: blender -b --factory-startup -P party-line-thumb.py -- <uncompressed models folder> <out.webp>
It writes 320 x 240 with a clear background (public/art/party-line/thumb.webp).
"""

import math
import sys

import bpy
from mathutils import Vector

models, out = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f"{models}/board.glb")
LOOK = {
    "wood": ((0.2, 0.065, 0.024), 0.5, 0), "panel": ((0.02, 0.032, 0.027), 0.5, 0), "brass": ((0.75, 0.42, 0.13), 0.28, 0.9),
    "leather": ((0.08, 0.025, 0.012), 0.8, 0), "dark": ((0.004, 0.003, 0.002), 1, 0), "ivory": ((0.8, 0.7, 0.52), 0.35, 0),
    "paper": ((0.82, 0.7, 0.48), 0.9, 0), "red": ((0.5, 0.03, 0.012), 0.5, 0), "yellow": ((0.72, 0.32, 0.02), 0.5, 0),
}  # fmt: skip
COL, ROW, TOP = 1.06, 0.88, 3.42


def paint(name, glow=0.0):
    rgb, rough, metal = LOOK.get(name, ((1, 0.62, 0.22), 0.5, 0))
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
    return m


PAINT = {k: paint(k) for k in LOOK}
parts = {o.name: o for o in bpy.data.objects}
for o in parts.values():
    for slot in o.material_slots if o.type == "MESH" else []:
        slot.material = PAINT.get(slot.material.name.split(".")[0], PAINT["brass"])
for n in ("bulb", "lid", "dot", "key"):
    parts[n].hide_render = True


def cell(i):
    return Vector(((i % 4 - 1.5) * COL, 0, TOP - (i // 4) * ROW))


lit, off = paint("lamp", 5), PAINT["wood"]
for i in range(16):
    bpy.ops.mesh.primitive_plane_add(size=1, location=cell(i) + Vector((0, -0.01, 0.2)), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.scale = (0.96, 0.26, 1)
    bpy.context.object.data.materials.append(PAINT["paper"])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.115, location=cell(i) + Vector((-0.27, -0.03, -0.14)))
    bpy.context.object.data.materials.append(lit if i in (2, 7, 13) else off)


def cord(i, home, colour):
    jack = cell(i) + Vector((0.17, -0.5, -0.14))
    plug = parts["plug"].copy()
    plug.data = plug.data.copy()
    bpy.context.collection.objects.link(plug)
    plug.location, plug.rotation_mode, plug.rotation_euler = jack, "XYZ", (-math.pi / 2, 0, 0)
    # The first of its materials is the handle's; the rest are bands and brass.
    plug.data.materials[0] = PAINT[colour]
    curve = bpy.data.curves.new("cord", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", 0.07, 5
    line = curve.splines.new("BEZIER")
    line.bezier_points.add(1)
    a, b = line.bezier_points
    a.co, a.handle_left, a.handle_right = jack, jack + Vector((0, 0.4, 0)), jack + Vector((0, -0.55, -0.5))
    end = Vector((home, -0.45, -0.2))
    b.co, b.handle_left, b.handle_right = end, end + Vector((0, -0.75, 0.75)), end
    ob = bpy.data.objects.new("cord", curve)
    curve.materials.append(PAINT[colour])
    bpy.context.collection.objects.link(ob)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.1, depth=0.42, location=jack + Vector((0, 0.24, 0)), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.data.materials.append(PAINT[colour])


cord(4, -1.9, "red")
cord(10, -1.4, "red")
cord(1, 0.3, "yellow")
cord(15, 0.8, "yellow")
parts["plug"].hide_render = True

scene = bpy.context.scene
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.location, cam.rotation_euler, cam.data.lens = (0, -16, 5.4), (math.radians(76.6), 0, 0), 68
scene.collection.objects.link(cam)
scene.camera = cam
for at, power, rgb, size in (((-3, -6, 8), 820, (1, 0.78, 0.52), 2.5), ((5, -7, 3), 140, (0.7, 0.82, 1), 4), ((0, -9, 1), 60, (1, 0.8, 0.6), 5)):
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "AREA"))
    lamp.data.energy, lamp.data.color, lamp.data.size = power, rgb, size
    lamp.location = at
    lamp.rotation_euler = (Vector((0, 0, 1.5)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lamp)
scene.view_settings.view_transform = "Standard"
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 128
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 320, 240
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 88
scene.render.filepath = out
bpy.ops.render.render(write_still=True)

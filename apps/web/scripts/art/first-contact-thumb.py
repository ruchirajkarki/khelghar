"""Render First Contact's thumbnail: a visitor with a jar and a crate.

Usage: blender -b --factory-startup -P first-contact-thumb.py -- <uncompressed models folder> <out.png>
Then resize it to 320 x 240 webp (public/art/first-contact/thumb.webp).
"""

import math
import sys

import bpy

models, out = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
LOOK = {
    "cloth": ((0.68, 0.55, 0.36), 0.85, 0), "leaf": ((0.19, 0.04, 0.02), 0.8, 0), "trim": ((0.07, 0.05, 0.04), 0.5, 0.4),
    "skin": ((0.3, 0.14, 0.08), 0.6, 0), "dark": ((0.004, 0.003, 0.002), 1, 0), "eye": ((1, 0.55, 0.15), 0.5, 0),
    "metal": ((0.4, 0.33, 0.22), 0.35, 0.8), "mark": ((0.86, 0.72, 0.58), 0.6, 0),
    "red": ((0.42, 0.045, 0.02), 0.45, 0), "blue": ((0.03, 0.14, 0.26), 0.45, 0),
}  # fmt: skip


def paint(ob, colour=None):
    for slot in ob.material_slots:
        name = slot.material.name.split(".")[0]
        rgb, rough, metal = LOOK[colour if name == "paint" else name]
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*rgb, 1)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        if name == "eye":
            b.inputs["Emission Color"].default_value = (*rgb, 1)
            b.inputs["Emission Strength"].default_value = 6
        slot.material = m


def load(file):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{models}/{file}.glb")
    return {o.name: o for o in set(bpy.data.objects) - before}


for name, ob in load("elder").items():
    if name in ("upper", "fore", "hand"):
        bpy.data.objects.remove(ob)
        continue
    paint(ob)
    ob.location.y += 1.5
for name, ob in load("things").items():
    noun, colour, x = ("jar", "red", 0.95) if name.startswith("jar") else ("crate", "blue", -0.95)
    if name.endswith("_slash" if noun == "crate" else "_ring"):
        bpy.data.objects.remove(ob)
        continue
    paint(ob, colour)
    ob.location.x = x
scene = bpy.context.scene
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.location, cam.rotation_euler, cam.data.lens = (0, -9.5, 2.35), (math.radians(85.5), 0, 0), 78
scene.collection.objects.link(cam)
scene.camera = cam
for at, power, rgb, size in (((-4, -5, 6), 900, (1, 0.85, 0.65), 2.5), ((4, 5, 4), 700, (0.65, 0.82, 1), 2), ((4, -5, 2), 160, (1, 0.8, 0.6), 4)):
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "AREA"))
    lamp.data.energy, lamp.data.color, lamp.data.size = power, rgb, size
    lamp.location = at
    target = bpy.data.objects.new("t", None)
    target.location = (0, 0.5, 1.2)
    scene.collection.objects.link(target)
    scene.collection.objects.link(lamp)
    c = lamp.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = target, "TRACK_NEGATIVE_Z", "UP_Y"
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 96
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 640, 480
scene.render.filepath = out
bpy.ops.render.render(write_still=True)

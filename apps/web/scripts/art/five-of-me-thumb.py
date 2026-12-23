"""Render the home page thumbnail of Five of Me from the game's own models.

  blender -b --factory-startup -P apps/web/scripts/art/five-of-me-thumb.py -- thumb.png
  uv run --with pillow python -c "from PIL import Image; Image.open('thumb.png').save('apps/web/public/art/five-of-me/thumb.webp', quality=88)"
"""

import importlib.util
import math
import pathlib
import sys

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("models", HERE / "five-of-me-models.py")
out = sys.argv[sys.argv.index("--") + 1]
sys.argv = sys.argv[: sys.argv.index("--")]
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)

models.caretaker(save=False)
PARTS = {n: bpy.data.objects[n] for n in ["body", "head", "key", "arm", "leg", "n1", "n2", "n3", "n4", "n5"]}
COATS = [(0.67, 0.054, 0.023), (0.86, 0.42, 0.028), (0.028, 0.337, 0.181), (0.069, 0.291, 0.644), (0.8, 0.74, 0.62)]
METAL = {"brass": (0.58, 0.31, 0.05), "trim": (0.8, 0.55, 0.17)}
PLAIN = {"dial": (0.92, 0.84, 0.64), "ink": (0.011, 0.01, 0.012), "leather": (0.102, 0.035, 0.018), "coat": (1, 1, 1)}


def paint(m, color, metal, rough):
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough


for n, c in METAL.items():
    paint(models.material(n), c, 0.9, 0.3)
for n, c in PLAIN.items():
    paint(models.material(n), c, 0, 0.5)


def person(slot, x, z, yaw, arms, y=0.0):
    coat = bpy.data.materials.new(f"coat{slot}")
    paint(coat, COATS[slot], 0, 0.42)
    root = Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, "Z")

    def add(name, at=(0, 0, 0), turn=(0, 0, 0)):
        ob = PARTS[name].copy()
        ob.data = PARTS[name].data.copy()
        for i, m in enumerate(ob.data.materials):
            if m.name == "coat":
                ob.data.materials[i] = coat
        bpy.context.collection.objects.link(ob)
        ob.matrix_world = (
            root @ Matrix.Translation(at) @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
        )

    add("body")
    add(f"n{slot + 1}")
    add("head", (0, 0, 0.47))
    add("key", (0, 0.14, 0.36), (0, 0.5 + slot, 0))
    for s, (up, wide) in zip((-1, 1), arms):
        add("arm", (s * 0.185, 0, 0.43), (up, -s * wide, 0))
        add("leg", (s * 0.085, 0, 0.24))


down = (0.1, 0.16)
up = (-0.25, 2.45)
person(3, -0.78, 0, 0.3, (down, (-0.5, 0.3)))
person(0, 0.0, 0, 0.08, (down, down))
person(4, 0.78, 0, -0.3, ((-0.5, 0.3), down))
person(1, -0.4, 0.9, 0.25, (down, up), 0.02)
person(2, 0.4, 0.9, -0.25, (up, down), -0.02)
for ob in PARTS.values():
    ob.hide_render = True

cog = models.plate_of("cog", models.gear_outline(0.3, 9, 0.08), [models.circle(0.06, 20)], -0.1, 0.1, "cog", 0.018, 2)
paint(models.material("cog"), (0.75, 0.21, 0.04), 0.85, 0.36)
cog.location = (0.0, -0.12, 1.98)
cog.rotation_euler = (0, 0.2, 0.2)

scene = bpy.context.scene
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = 3.12
cam.location = (0, -10, 2.0)
cam.rotation_euler = (Vector((0, 0, 1.09)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam
for at, power, size, color in (((-4, -6, 7), 900, 3, (1, 0.88, 0.7)), ((5, -5, 3), 260, 4, (0.7, 0.85, 1)), ((2, 5, 6), 500, 3, (1, 0.9, 0.8))):
    light = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
    light.data.energy, light.data.size, light.data.color = power, size, color
    light.location = at
    light.rotation_euler = (Vector((0, 0, 1.4)) - light.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(light)
scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.6, 0.65, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
scene.render.engine = "CYCLES"
scene.cycles.samples = 48
scene.cycles.device = "CPU"
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = 320, 240
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = str(pathlib.Path(out).resolve())
bpy.ops.render.render(write_still=True)
print("SAVED", out, math.floor(len(scene.objects)))

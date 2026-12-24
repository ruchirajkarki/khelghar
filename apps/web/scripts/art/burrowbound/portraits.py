"""Small pictures made from the finished, baked models: the crew's faces and the game's thumbnail.

  blender -b --factory-startup -P portraits.py -- <raw folder>
then: uv run --with pillow portraits.py --join <raw folder> <public folder>
"""

import os
import sys

if "--join" in sys.argv:
    from PIL import Image

    raw, pub = sys.argv[-2:]
    os.makedirs(f"{pub}/art/burrowbound", exist_ok=True)
    row = Image.new("RGB", (7 * 144, 144))
    for i, n in enumerate(("odo", "bryn", "sela", "iven", "tamsin", "maro", "ship")):
        row.paste(Image.open(f"{raw}/face_{n}.png").convert("RGB").resize((144, 144), Image.LANCZOS), (i * 144, 0))
    row.save(f"{pub}/art/burrowbound/faces.webp", quality=82)
    t = Image.open(f"{raw}/thumb.png").convert("RGBA").resize((320, 240), Image.LANCZOS)
    t.save(f"{pub}/art/burrowbound/thumb.webp", quality=88)
    sys.exit()

import math

import bpy
from mathutils import Matrix, Vector

RAW = sys.argv[sys.argv.index("--") + 1]
V = Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Punchy"
GLOW = dict(lamp=((1, 0.82, 0.55), 6), tail=((1, 0.12, 0.03), 4), visor=((1, 0.6, 0.27), 1.1), warm=((1, 0.6, 0.27), 2.5), glass=((0.6, 0.7, 0.7), 0), hot=((1, 0.3, 0.06), 4))


def load(name, sheet):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{RAW}/{name}.glb")
    new = [o for o in bpy.data.objects if o not in before]
    m = bpy.data.materials.new(sheet)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]

    def tex(tag, color):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(f"{RAW}/{sheet}_{tag}.png")
        n.image.colorspace_settings.name = "sRGB" if color else "Non-Color"
        return n.outputs[0]

    c, o, n = tex("colour", True), tex("orm", False), tex("normal", False)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(o, sep.inputs[0])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(n, nm.inputs["Color"])
    nt.links.new(c, p.inputs["Base Color"])
    nt.links.new(sep.outputs[1], p.inputs["Roughness"])
    nt.links.new(sep.outputs[2], p.inputs["Metallic"])
    nt.links.new(nm.outputs[0], p.inputs["Normal"])
    for ob in new:
        for s in getattr(ob, "material_slots", []):
            k = s.material.name.split(".")[0].removeprefix("glow_")
            if k in GLOW and s.material.name.startswith("glow_"):
                g = bpy.data.materials.new(k)
                g.use_nodes = True
                q = g.node_tree.nodes["Principled BSDF"]
                q.inputs["Base Color"].default_value = (0.05, 0.03, 0.02, 1)
                q.inputs["Emission Color"].default_value = (*GLOW[k][0], 1)
                q.inputs["Emission Strength"].default_value = GLOW[k][1]
                q.inputs["Roughness"].default_value = 0.15
                if k == "glass":
                    q.inputs["Alpha"].default_value = 0.12
                s.material = g
            else:
                s.material = m
    return {o.name.split(".")[0]: o for o in new}


cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
bg = w.node_tree.nodes["Background"]
lights = {}
for n, col in (("key", (1, 0.86, 0.66)), ("rim", (0.6, 0.8, 1)), ("fill", (1, 0.7, 0.45))):
    l = bpy.data.objects.new(n, bpy.data.lights.new(n, "AREA"))
    l.data.color = col
    sc.collection.objects.link(l)
    lights[n] = l


def aim(o, frm, at):
    o.location = frm
    o.rotation_euler = (V(at) - V(frm)).to_track_quat("-Z", "Y").to_euler()


def light(at, r, key, rim, fill):
    for n, d, e in (("key", (-0.9, 1.2, 1.3), key), ("rim", (1.1, -0.9, 0.9), rim), ("fill", (1.2, 1.0, -0.2), fill)):
        aim(lights[n], V(at) + V(d) * r * 2, at)
        lights[n].data.energy = e * r * r
        lights[n].data.size = r


crew = load("crew", "crew")
people = {n: crew[n] for n in ("odo", "bryn", "sela", "iven", "tamsin", "maro")}
sc.render.resolution_x = sc.render.resolution_y = 288
bg.inputs[0].default_value = (0.03, 0.02, 0.013, 1)
cam.data.lens = 85
at = (0, 0.02, 1.62)
light(at, 0.4, 130, 150, 22)
for n, o in people.items():
    for k, p in people.items():
        p.hide_render = k != n
    aim(cam, V(at) + V((-0.55, 1.35, 0.12)), at)
    sc.render.filepath = f"{RAW}/face_{n}.png"
    bpy.ops.render.render(write_still=True)
for p in people.values():
    p.hide_render = True
works = load("works", "works")
for n, o in works.items():
    o.hide_render = n != "ship"
at = (0, 0, 7.5)
light(at, 8, 50, 50, 8)
aim(cam, V(at) + V((-14, 30, 3)), at)
cam.data.lens = 62
sc.render.filepath = f"{RAW}/face_ship.png"
bpy.ops.render.render(write_still=True)

# --- Thumbnail: the machine coming out of the dark, drill first --------------------
for o in works.values():
    o.hide_render = True
mach = load("machine", "machine")
hide = {"hook", "thigh", "shin", "sonar", "ice", "pump"}
for n, o in mach.items():
    o.hide_render = n in hide
link = mach["link"]
for side in (1, -1):
    c, turn = V((side * 0.93, -0.35, -0.72)), Matrix.Rotation(-side * 0.72, 4, "Y")
    L, R, N = 1.28, 0.34, 34
    per = 4 * L + math.tau * R
    for i in range(N):
        s = per * i / N
        if s < 2 * L:
            p, a = V((0, -L + s, -R)), math.pi
        elif s < 2 * L + math.pi * R:
            b = (s - 2 * L) / R
            p, a = V((0, L + math.sin(b) * R, -math.cos(b) * R)), math.pi + b
        elif s < 4 * L + math.pi * R:
            p, a = V((0, L - (s - 2 * L - math.pi * R), R)), 0
        else:
            b = (s - 4 * L - math.pi * R) / R
            p, a = V((0, -L - math.sin(b) * R, math.cos(b) * R)), b
        k = link.copy()
        sc.collection.objects.link(k)
        k.matrix_world = Matrix.Translation(c) @ turn @ Matrix.Translation(p) @ Matrix.Rotation(a, 4, "X")
link.hide_render = True
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y = 960, 720
at = (0, 0.55, 0.05)
light(at, 3, 330, 330, 90)
cam.data.lens = 58
aim(cam, V(at) + V((-5.6, 8.0, 2.3)), at)
sc.render.filepath = f"{RAW}/thumb.png"
bpy.ops.render.render(write_still=True)
print("Saved portraits")

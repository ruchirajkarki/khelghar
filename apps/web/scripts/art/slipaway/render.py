"""Render an asset large, from several sides, to judge it.

  blender -b --factory-startup -P render.py -- <raw folder> <glb> <out.png> <maps name> [views] [mesh,mesh] [pose]

views: "turn,lift,zoom[,x,y,z]" joined by ";". maps "surfaces" paints made things with the
building's materials. pose: "curl" bends an octopus's arms into something alive.
"thumb" at the end: 640 x 480 with nothing behind it, for the home page.
"""

import math
import random
import sys

import bpy
from mathutils import Quaternion, Vector

args = sys.argv[sys.argv.index("--") + 1 :]
RAW, src, out, maps = args[:4]
views = args[4].split(";") if len(args) > 4 and args[4] else ["-35,18,1", "25,8,1", "150,30,1", "60,-20,1"]
only = args[5].split(",") if len(args) > 5 and args[5] else None
pose = args[6] if len(args) > 6 else ""
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=f"{RAW}/{src}")
meshes = [o for o in sc.objects if o.type == "MESH"]
for o in list(meshes):
    if o.name.startswith("Icosphere") or (only and o.name.split(".")[0] not in only):
        meshes.remove(o)
        bpy.data.objects.remove(o)


def image(path, color):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = "sRGB" if color else "Non-Color"
    im.alpha_mode = "CHANNEL_PACKED"
    return im


LAYER = 0
for m in bpy.data.materials:
    name = m.name.split(".")[0]
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    o, p = N("ShaderNodeOutputMaterial"), N("ShaderNodeBsdfPrincipled")
    L(p.outputs[0], o.inputs[0])
    if name in ("glow", "eye", "glass") or maps == "surfaces":
        v = N("ShaderNodeVertexColor")
        L(v.outputs[0], p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = 0.08 if name == "eye" else 0.45
        if name == "glow":
            L(v.outputs[0], p.inputs["Emission Color"])
            p.inputs["Emission Strength"].default_value = 3
        if name == "eye":
            p.inputs["Base Color"].default_value = (0.45, 0.25, 0.04, 1)
            nt.links.remove(p.inputs["Base Color"].links[0])
        continue
    a, b = N("ShaderNodeTexImage"), N("ShaderNodeTexImage")
    a.image, b.image = image(f"{RAW}/{maps}_a.png", True), image(f"{RAW}/{maps}_b.png", False)
    L(a.outputs[0], p.inputs["Base Color"])
    L(a.outputs[1], p.inputs["Roughness"])
    s, c, n = N("ShaderNodeSeparateColor"), N("ShaderNodeCombineColor"), N("ShaderNodeNormalMap")
    L(b.outputs[0], s.inputs[0])
    L(s.outputs[0], c.inputs[0])
    L(s.outputs[1], c.inputs[1])
    c.inputs[2].default_value = 1
    L(c.outputs[0], n.inputs["Color"])
    L(n.outputs[0], p.inputs["Normal"])
    p.inputs["Subsurface Weight"].default_value = 0.08
    p.inputs["Subsurface Radius"].default_value = (0.02, 0.008, 0.005)
if pose == "curl":
    random.seed(4)
    arm = next(o for o in sc.objects if o.type == "ARMATURE")
    for i in range(8):
        k = random.choice((-1, 1))
        for j in range(14):
            b = arm.pose.bones.get(f"arm{i}.{j}")
            a = (i + 0.5) / 8 * 2 * math.pi
            out_ = Vector((math.cos(a), -math.sin(a), 0))
            side = out_.cross(Vector((0, 0, 1)))
            lift = 0.32 if j == 1 else -0.2 if j in (3, 4) else 0.04
            q = Quaternion(Vector((0, 0, 1)), k * (0.05 + 0.035 * j)) @ Quaternion(side, lift)
            rest = b.bone.matrix_local.to_3x3()
            b.rotation_mode = "QUATERNION"
            b.rotation_quaternion = (rest.inverted() @ q.to_matrix() @ rest).to_quaternion()
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in meshes:
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    pts += [o.matrix_world @ v.co for v in me.vertices][:: max(1, len(me.vertices) // 3000)]
    e.to_mesh_clear()
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
mid, size = (lo + hi) / 2, (hi - lo).length
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.1, 0.13, 0.16, 1)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens = 70
lights = []
for power, colour in ((24, (1, 0.93, 0.84)), (30, (0.7, 0.88, 1)), (5, (1, 1, 1))):
    d = bpy.data.lights.new("l", "AREA")
    d.energy, d.color, d.size = power * size**2, colour, size * 0.6
    l = bpy.data.objects.new("l", d)
    sc.collection.objects.link(l)
    lights.append(l)
sc.render.engine = "CYCLES"
sc.cycles.samples = 24
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 3
sc.render.resolution_x, sc.render.resolution_y = 800, 640
sc.view_settings.view_transform = "AgX"
if "thumb" in args:
    # For the home page: nothing behind it.
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = 640, 480


def aim(o, at, frm):
    o.location = frm
    o.rotation_euler = (at - frm).to_track_quat("-Z", "Y").to_euler()


for i, view in enumerate(views):
    p = [float(x) for x in view.split(",")]
    az, el = math.radians(p[0]), math.radians(p[1])
    at = Vector((p[3], -p[5], p[4])) if len(p) > 5 else mid.copy()
    d = Vector((math.cos(az) * math.cos(el), -math.sin(az) * math.cos(el), math.sin(el)))
    aim(cam, at, at + d * size * 2.0 / p[2])
    side = d.cross(Vector((0, 0, 1))).normalized()
    up = Vector((0, 0, 1))
    aim(lights[0], at, at + (d * 0.9 - side * 0.7 + up * 0.9) * size)
    aim(lights[1], at, at + (-d * 0.8 + side * 0.6 + up * 0.7) * size)
    aim(lights[2], at, at + (d + side) * size)
    sc.render.filepath = out.replace(".png", f"-{i}.png")
    bpy.ops.render.render(write_still=True)

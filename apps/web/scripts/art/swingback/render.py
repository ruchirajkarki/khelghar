"""Render an asset large, from several sides, to judge it.

  blender -b --factory-startup -P render.py -- in.glb maps_folder out.png [mesh name] [views] [pose]

TINT=r,g,b in the environment colours a gibbon's coat.
"""

import math
import os
import sys

import bpy
from mathutils import Euler, Vector

args = sys.argv[sys.argv.index("--") + 1 :]
src, maps, out = args[:3]
only = args[3] if len(args) > 3 else ""
views = args[4].split(";") if len(args) > 4 and args[4] else ["35,15", "90,5", "0,0", "200,30"]
pose = args[5] if len(args) > 5 else ""
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in sc.objects if o.type == "MESH"]
for o in list(meshes):
    if o.name.startswith("Icosphere") or (only and o.name.split(".")[0] not in only.split(",")):
        meshes.remove(o)
        bpy.data.objects.remove(o)


def image(path, color):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = "sRGB" if color else "Non-Color"
    im.alpha_mode = "CHANNEL_PACKED"
    return im


TILED = {"bark": 0.4, "moss": 0.5, "bone": 0.35, "hide": 0.3, "vine": 0.6}
for m in bpy.data.materials:
    name = m.name.split(".")[0]
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    o = N("ShaderNodeOutputMaterial")
    p = N("ShaderNodeBsdfPrincipled")
    L(p.outputs[0], o.inputs[0])
    tiled = name in TILED
    file = {"gibbon-fur": "gibbon"}.get(name, name)
    try:
        a, b = N("ShaderNodeTexImage"), N("ShaderNodeTexImage")
        a.image, b.image = image(f"{maps}/{file}_a.png", True), image(f"{maps}/{file}_b.png", False)
    except Exception as e:
        print("no maps for", name, e)
        continue
    if tiled:
        tc = N("ShaderNodeTexCoord"); mp = N("ShaderNodeMapping"); mp.inputs[3].default_value = (TILED[name],) * 3
        L(tc.outputs[3], mp.inputs[0])
        for q in (a, b):
            q.projection = "BOX"; q.projection_blend = 0.3; L(mp.outputs[0], q.inputs[0])
    sep = N("ShaderNodeSeparateColor")
    L(b.outputs[0], sep.inputs[0])
    shade = N("ShaderNodeVertexColor")
    mul = N("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs[0].default_value = 1
    L(a.outputs[0], mul.inputs[6]); L(shade.outputs[0], mul.inputs[7])
    ao = N("ShaderNodeMix"); ao.data_type = "RGBA"; ao.blend_type = "MULTIPLY"; ao.inputs[0].default_value = 1
    L(mul.outputs[2], ao.inputs[6]); L(b.outputs[1], ao.inputs[7])
    base = ao.outputs[2]
    if file == "gibbon":
        tint = [float(x) for x in os.environ.get("TINT", "0.72,0.5,0.28").split(",")]
        t = N("ShaderNodeMix"); t.data_type = "RGBA"; t.blend_type = "MULTIPLY"
        L(a.outputs[1], t.inputs[0]); L(base, t.inputs[6]); t.inputs[7].default_value = (*tint, 1); base = t.outputs[2]
    L(base, p.inputs["Base Color"])
    L(sep.outputs[2], p.inputs["Roughness"])
    # Rebuild z from the two stored channels.
    com = N("ShaderNodeCombineColor")
    L(sep.outputs[0], com.inputs[0]); L(sep.outputs[1], com.inputs[1]); com.inputs[2].default_value = 1
    nm = N("ShaderNodeNormalMap")
    L(com.outputs[0], nm.inputs["Color"]); L(nm.outputs[0], p.inputs["Normal"])
    tr = N("ShaderNodeBsdfTranslucent"); warm = N("ShaderNodeMix"); warm.data_type = "RGBA"; warm.blend_type = "MULTIPLY"; warm.inputs[0].default_value = 1
    L(a.outputs[0], warm.inputs[6]); warm.inputs[7].default_value = (3.2, 1.7, 1.2, 1); L(warm.outputs[2], tr.inputs[0])
    mx = N("ShaderNodeMixShader"); half = N("ShaderNodeMath"); half.operation = "MULTIPLY"; half.inputs[1].default_value = 0.0 if file in ("gibbon", "giant", "head") else 0.45
    L(a.outputs[1], half.inputs[0]) if not tiled else setattr(half.inputs[0], "default_value", 0); L(half.outputs[0], mx.inputs[0]); L(p.outputs[0], mx.inputs[1]); L(tr.outputs[0], mx.inputs[2])
    L(mx.outputs[0], o.inputs[0])

if pose:
    arm = next(o for o in sc.objects if o.type == "ARMATURE" and any(only.split(",")[0] in b.name for b in o.data.bones))
    for item in pose.split(";"):
        bone, r = item.split("=")
        for b in arm.pose.bones:
            if b.name.split(":")[-1] == bone:
                b.rotation_mode = "XYZ"
                b.rotation_euler = Euler([math.radians(float(x)) for x in r.split(",")])
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in meshes:
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    pts += [o.matrix_world @ v.co for v in me.vertices][:: max(1, len(me.vertices) // 4000)]
    e.to_mesh_clear()
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
mid, size = (lo + hi) / 2, (hi - lo).length

w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.055, 0.065, 1)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens = 70
key, rim, fill = [bpy.data.objects.new(n, bpy.data.lights.new(n, "AREA")) for n in ("key", "rim", "fill")]
for l in (key, rim, fill):
    sc.collection.objects.link(l)
key.data.energy, rim.data.energy, fill.data.energy = 26 * size**2, 34 * size**2, 5 * size**2
key.data.color, rim.data.color = (1, 0.93, 0.82), (0.8, 0.9, 1)
for l in (key, rim, fill):
    l.data.size = size * 0.7
sc.render.engine = "CYCLES"
sc.cycles.samples = 40
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.render.resolution_x, sc.render.resolution_y = 900, 700
sc.view_settings.view_transform = "AgX"


def aim(o, at, frm):
    o.location = frm
    o.rotation_euler = (at - frm).to_track_quat("-Z", "Y").to_euler()


for i, view in enumerate(views):
    p = [float(x) for x in view.split(",")]
    az, el, zoom = math.radians(p[0]), math.radians(p[1]), p[2] if len(p) > 2 else 1
    at = mid.copy()
    if len(p) > 5:
        # A spot to look at, in the game's axes.
        at = Vector((p[3], -p[5], p[4]))
    # Game z is Blender -y.
    d = Vector((math.cos(az) * math.cos(el), -math.sin(az) * math.cos(el), math.sin(el)))
    aim(cam, at, at + d * size * 2.05 / zoom)
    side = d.cross(Vector((0, 0, 1))).normalized()
    aim(key, at, at + (d * 0.9 - side * 0.7 + Vector((0, 0, 0.9))) * size)
    aim(rim, at, at + (-d * 0.9 + side * 0.5 + Vector((0, 0, 0.7))) * size)
    aim(fill, at, at + (d + side) * size)
    sc.render.filepath = out.replace(".png", f"-{i}.png")
    bpy.ops.render.render(write_still=True)

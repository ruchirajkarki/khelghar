"""Render packed or raw toys large, from several sides, to judge them.

  blender -b -P look.py -- <raw folder> <out.png> <name> [az,el,zoom;...] [w h]
"""

import math
import sys

import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1 :]
raw, out, name = a[:3]
views = [tuple(float(x) for x in v.split(",")) for v in (a[3] if len(a) > 3 else "35,18;150,30").split(";")]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=f"{raw}/{name}.glb")
objs = [o for o in sc.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
for m in bpy.data.materials:
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    o = t.nodes.new("ShaderNodeOutputMaterial")
    p = t.nodes.new("ShaderNodeBsdfPrincipled")
    t.links.new(p.outputs[0], o.inputs[0])
    try:
        im = {}
        for k in ("color", "orm", "normal"):
            im[k] = t.nodes.new("ShaderNodeTexImage")
            im[k].image = bpy.data.images.load(f"{raw}/{m.name.split('.')[0]}_{k}.png")
            im[k].image.colorspace_settings.name = "sRGB" if k == "color" else "Non-Color"
    except Exception as e:
        print("no maps", m.name, e)
        continue
    t.links.new(im["color"].outputs[0], p.inputs["Base Color"])
    s = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(im["orm"].outputs[0], s.inputs[0])
    t.links.new(s.outputs[1], p.inputs["Roughness"])
    t.links.new(s.outputs[2], p.inputs["Metallic"])
    n = t.nodes.new("ShaderNodeNormalMap")
    t.links.new(im["normal"].outputs[0], n.inputs["Color"])
    t.links.new(n.outputs[0], p.inputs["Normal"])
pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
mid, size = (lo + hi) / 2, (hi - lo).length
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.36, 0.4, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.5
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens = 70


def aim(o, at, frm):
    o.location = frm
    o.rotation_euler = (at - frm).to_track_quat("-Z", "Y").to_euler()


for loc, e, s, c in (((-0.8, -0.8, 1.2), 30, 0.7, (1, 0.94, 0.85)), ((1, 0.8, 0.8), 18, 1, (0.8, 0.9, 1)), ((0.2, -1, 0.2), 5, 1, (1, 1, 1))):
    l = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
    sc.collection.objects.link(l)
    l.data.energy = e * size**2
    l.data.size = s * size
    l.data.color = c
    aim(l, mid, mid + Vector(loc) * size)
sc.render.engine = "CYCLES"
sc.cycles.samples = 24
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.render.resolution_x, sc.render.resolution_y = (int(a[4]), int(a[5])) if len(a) > 5 else (800, 600)
sc.view_settings.view_transform = "AgX"
for i, v in enumerate(views):
    az, el, zoom = math.radians(v[0]), math.radians(v[1]), v[2] if len(v) > 2 else 1
    # 0 looks at the bow, 90 at the port side.
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    aim(cam, mid, mid + d * size * 1.45 / zoom)
    sc.render.filepath = out.replace(".png", f"-{i}.png")
    bpy.ops.render.render(write_still=True)

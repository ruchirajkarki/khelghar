"""Bakes a room's light in Blender: bounce light and soft shadow, into a light
map for walls and big furniture and into the corners of the small things.

  blender -b --factory-startup -P bake.py -- <raw folder> <area> [samples] [map size]
"""

import json
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
RAW, AREA = args[:2]
SAMPLES = int(args[2]) if len(args) > 2 else 96
SIZE = int(args[3]) if len(args) > 3 else 1024
RANGE = 4.0

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
data = np.load(f"{RAW}/area_{AREA}.npz")
plan = json.load(open(f"{RAW}/plan.json"))
means = np.array(json.load(open(f"{RAW}/means.json")))
turn = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def build(name, v, n, t, c, uv=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(turn(v).tolist(), [], t.tolist())
    me.normals_split_custom_set_from_vertices(turn(n).tolist())
    tint = np.where(c[:, :3] <= 0.04045, c[:, :3] / 12.92, ((c[:, :3] + 0.055) / 1.055) ** 2.4)
    layer = np.clip((c[:, 3] * 255 / 8).astype(int), 0, 15)
    a = me.attributes.new("albedo", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.concatenate([np.clip(tint * means[layer], 0, 0.85), np.ones((len(v), 1))], 1).astype(np.float32).ravel())
    if uv is not None:
        l = me.uv_layers.new(name="map")
        l.data.foreach_set("uv", uv[t.ravel()].astype(np.float32).ravel())
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, bsdf, col = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeBsdfDiffuse"), nt.nodes.new("ShaderNodeAttribute")
    col.attribute_name = "albedo"
    nt.links.new(col.outputs["Color"], bsdf.inputs["Color"])
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    me.materials.append(m)
    return o, m


walls, wm = build("walls", data["wv"], data["wn"], data["wt"], data["wc"], data["wuv"])
detail, dm = build("detail", data["dv"], data["dn"], data["dt"], data["dc"])
hexed = lambda h: [((((h >> s) & 255) / 255 + 0.055) / 1.055) ** 2.4 for s in (16, 8, 0)]
for i, l in enumerate(plan["lamps"]):
    if l["area"] != AREA:
        continue
    d = bpy.data.lights.new(f"l{i}", "AREA")
    d.shape, d.size, d.size_y = "RECTANGLE", l["size"][0], l["size"][1]
    d.energy, d.color = l["power"], hexed(l["color"])
    o = bpy.data.objects.new(f"l{i}", d)
    aim = Vector((l["aim"][0], -l["aim"][2], l["aim"][1])).normalized()
    x, y, z = l["at"]
    o.location = Vector((x, -z, y)) + aim * 0.06
    o.rotation_euler = aim.to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)
# A little of everywhere: moonlit cloud outside, light leaking under doors inside.
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.075, 0.14, 1) if AREA == "roof" else (0.012, 0.018, 0.026, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
sc.render.engine = "CYCLES"
sc.cycles.samples = SAMPLES
sc.cycles.max_bounces = 5
sc.cycles.diffuse_bounces = 4
sc.cycles.sample_clamp_indirect = 4
sc.render.bake.use_pass_color = False
sc.render.bake.margin = 6


def bake(o, target):
    for q in sc.objects:
        q.select_set(q == o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target=target, margin=6)


im = bpy.data.images.new("light", SIZE, SIZE, float_buffer=True, alpha=True)
n = wm.node_tree.nodes.new("ShaderNodeTexImage")
n.image = im
wm.node_tree.nodes.active = n
bake(walls, "IMAGE_TEXTURES")
px = np.empty(SIZE * SIZE * 4, np.float32)
im.pixels.foreach_get(px)
light = px.reshape(SIZE, SIZE, 4)[::-1, :, :3]
me = detail.data
a = me.color_attributes.new("light", "FLOAT_COLOR", "POINT")
me.color_attributes.active_color = a
bake(detail, "VERTEX_COLORS")
col = np.empty(len(me.vertices) * 4, np.float32)
me.color_attributes["light"].data.foreach_get("color", col)
np.savez_compressed(f"{RAW}/light_{AREA}.npz", map=light.astype(np.float16), detail=col.reshape(-1, 4)[:, :3].astype(np.float16))
print("BAKED", AREA, "mean", float(light[light.sum(-1) > 0].mean()), "p99", float(np.percentile(light, 99)), "detail", float(col.mean()), math.pi and "")

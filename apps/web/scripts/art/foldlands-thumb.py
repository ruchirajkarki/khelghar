"""Render Foldlands' thumbnail: a corner of the map being folded over, with its pop-ups.

Usage: blender -b --factory-startup -P foldlands-thumb.py -- <day.png> <night.png> [out.webp]
The two pictures are the printed sides of the first map (a 4 by 3 sheet), saved
from the canvases the game draws them on.
"""

import json
import math
import pathlib
import struct
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
PUBLIC = pathlib.Path(__file__).resolve().parents[2] / "public"
OUT = args[2] if len(args) > 2 else str(PUBLIC / "art/foldlands/thumb.webp")
W, H, FINE = 4, 3, 16
LIFT, RADIUS = 2.75, 0.3

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
data = (PUBLIC / "models/foldlands.bin").read_bytes()
size = struct.unpack_from("<I", data)[0]
head = json.loads(data[4 : 4 + size])


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Specular IOR Level"].default_value = 0.1
    return m, m.node_tree, b


card, tree, shader = material("card")
paint = tree.nodes.new("ShaderNodeVertexColor")
paint.layer_name = "col"
tree.links.new(paint.outputs[0], shader.inputs["Base Color"])


def model(name, x, y, scale, spin=0.0):
    """x to the right and y down the map, in cells."""
    h = head[name]
    at = 4 + size + h["at"]
    n = h["verts"]
    raw = struct.unpack_from(f"<{n * 3}h", data, at)
    at += math.ceil(n * 6 / 4) * 4
    cols = struct.unpack_from(f"<{n * 4}B", data, at)
    tris = struct.unpack_from(f"<{h['tris'] * 3}H", data, at + n * 4)
    k = h["size"] / 32767
    me = bpy.data.meshes.new(name)
    me.from_pydata(
        [(raw[i * 3] * k, -raw[i * 3 + 2] * k, raw[i * 3 + 1] * k) for i in range(n)], [],
        [tris[i : i + 3] for i in range(0, len(tris), 3)],
    )  # fmt: skip
    layer = me.color_attributes.new("col", "BYTE_COLOR", "POINT")
    for i in range(n):
        layer.data[i].color_srgb = (*(c / 255 for c in cols[i * 4 : i * 4 + 3]), 1)
    me.materials.append(card)
    ob = bpy.data.objects.new(name, me)
    ob.location, ob.scale, ob.rotation_euler = (x, -y, 0.02), (scale,) * 3, (0, 0, spin)
    scene.collection.objects.link(ob)


def bent(x, y):
    """The same roll as sheet.ts: the right edge comes up and over to the left."""
    lift = LIFT - 0.16 * (y - 1.5)
    s = lift - x
    if s >= 0:
        return Vector((x, -y, 0))
    a = min(-s / RADIUS, math.pi)
    along = RADIUS * math.sin(a) if a < math.pi else s + math.pi * RADIUS
    return Vector((lift + along, -y, RADIUS * (1 - math.cos(a))))


verts, faces, uvs = [], [], []
nx, ny = W * FINE, H * FINE
for j in range(ny + 1):
    for i in range(nx + 1):
        verts.append(bent(i / FINE, j / FINE))
        uvs.append((i / nx, 1 - j / ny))
for j in range(ny):
    for i in range(nx):
        a = j * (nx + 1) + i
        faces.append((a, a + nx + 1, a + nx + 2, a + 1))
me = bpy.data.meshes.new("sheet")
me.from_pydata(verts, [], faces)
uv = me.uv_layers.new(name="uv")
for loop in me.loops:
    uv.data[loop.index].uv = uvs[loop.vertex_index]
for p in me.polygons:
    p.use_smooth = True
m, t, b = material("sheet")
geo, mix = t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeMix")
mix.data_type = "RGBA"
pictures = []
for path in args[:2]:
    n = t.nodes.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(str(pathlib.Path(path).resolve()))
    pictures.append(n)
# The back is printed as you see it once turned over, so it runs the other way.
flip = t.nodes.new("ShaderNodeMapping")
flip.inputs["Scale"].default_value = (-1, 1, 1)
flip.inputs["Location"].default_value = (1, 0, 0)
where = t.nodes.new("ShaderNodeUVMap")
t.links.new(where.outputs[0], pictures[0].inputs[0])
t.links.new(where.outputs[0], flip.inputs[0])
t.links.new(flip.outputs[0], pictures[1].inputs[0])
t.links.new(geo.outputs["Backfacing"], mix.inputs[0])
t.links.new(pictures[0].outputs[0], mix.inputs[6])
t.links.new(pictures[1].outputs[0], mix.inputs[7])
t.links.new(mix.outputs[2], b.inputs["Base Color"])
me.materials.append(m)
scene.collection.objects.link(bpy.data.objects.new("sheet", me))

model("cottage", 0.55, 0.55, 1.35)
model("courier", 1.35, 1.6, 2.1, 0.7)
model("mountain", 1.75, 0.5, 1.15)
model("tree", 0.4, 2.35, 1.3)
model("pine", 0.95, 2.6, 1.2)
model("tree", 1.6, 2.5, 1.15)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 60
tilt = math.radians(50)
cam.rotation_euler = (tilt, 0, 0)
far = 7.6
mid = Vector((1.6, -1.42, 0.25))
cam.location = mid + Vector((0, -math.sin(tilt) * far, math.cos(tilt) * far))
scene.collection.objects.link(cam)
scene.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.angle, sun.rotation_euler = 3.4, 0.12, (0.62, -0.5, 0)
scene.collection.objects.link(sun)
scene.world = bpy.data.worlds.new("w")
scene.world.color = (0.62, 0.6, 0.56)
scene.render.engine = "CYCLES"
scene.cycles.samples = 64
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = 320, 240
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 88
scene.render.filepath = OUT
pathlib.Path(OUT).parent.mkdir(parents=True, exist_ok=True)
bpy.ops.render.render(write_still=True)

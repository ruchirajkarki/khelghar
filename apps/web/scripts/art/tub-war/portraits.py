"""Portraits of our toys, and the game's thumbnail: a tug on a wave.

  blender -b -P portraits.py -- <raw folder> <out folder>

Writes transparent PNGs, twice the size they're shown at.
"""

import math
import sys

import bpy
from mathutils import Vector
from mathutils import noise as mn

raw, out = sys.argv[sys.argv.index("--") + 1 :][:2]


def fresh(w, h):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Punchy"
    wd = bpy.data.worlds.new("w")
    sc.world = wd
    wd.use_nodes = True
    wd.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.85, 0.95, 1)
    wd.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    return sc


def toy(name):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=f"{raw}/{name}.glb")
    objs = [o for o in bpy.context.scene.objects if o not in before]
    for o in list(objs):
        if o.name.startswith("Icosphere"):
            objs.remove(o)
            bpy.data.objects.remove(o)
    for m in {s.material for o in objs if o.type == "MESH" for s in o.material_slots}:
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        N, L = t.nodes.new, t.links.new
        o, p = N("ShaderNodeOutputMaterial"), N("ShaderNodeBsdfPrincipled")
        L(p.outputs[0], o.inputs[0])
        im = {}
        for k in ("color", "orm", "normal"):
            im[k] = N("ShaderNodeTexImage")
            im[k].image = bpy.data.images.load(f"{raw}/{name}_{k}.png")
            im[k].image.colorspace_settings.name = "sRGB" if k == "color" else "Non-Color"
        s, n = N("ShaderNodeSeparateColor"), N("ShaderNodeNormalMap")
        L(im["color"].outputs[0], p.inputs["Base Color"])
        L(im["orm"].outputs[0], s.inputs[0])
        L(s.outputs[1], p.inputs["Roughness"])
        L(s.outputs[2], p.inputs["Metallic"])
        L(im["normal"].outputs[0], n.inputs["Color"])
        L(n.outputs[0], p.inputs["Normal"])
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    for o in objs:
        if o.parent is None:
            o.parent = root
    return root, objs


def aim(o, at, frm):
    o.location = frm
    o.rotation_euler = (Vector(at) - Vector(frm)).to_track_quat("-Z", "Y").to_euler()


def lights(at, size):
    for loc, e, s, c in (((-0.9, -0.8, 1.3), 42, 0.6, (1, 0.93, 0.82)), ((1.1, 0.8, 0.9), 30, 0.9, (0.78, 0.9, 1)), ((0.5, -1.2, 0.3), 9, 1, (1, 1, 1))):
        l = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
        bpy.context.scene.collection.objects.link(l)
        l.data.energy, l.data.size, l.data.color = e * size**2, s * size, c
        aim(l, at, Vector(at) + Vector(loc) * size)


def shoot(sc, path, at, d, lens, dist):
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = lens
    aim(cam, at, Vector(at) + Vector(d).normalized() * dist)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


for name in ("tug", "destroyer", "popper", "fireboat", "sub"):
    sc = fresh(320, 240)
    _, objs = toy(name)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in objs if o.type == "MESH" for v in o.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    mid, size = (lo + hi) / 2, (hi - lo).length
    lights(mid, size)
    shoot(sc, f"{out}/{name}.png", mid, (0.85, -1, 0.42), 70, size * 1.78)

# The thumbnail: the tug coming over a wave, a raft going under it.
sc = fresh(640, 480)


def sea(x, y):
    r = math.hypot(x, y)
    crest = 1.05 * math.exp(-(((y - 0.25 + 0.1 * x * x * 0.2) / 0.95) ** 2))
    z = crest * math.exp(-((x / 3.2) ** 4)) - 0.1 * math.sin(x * 1.7 + y) + 0.05 * max(0, 1 - r / 2.4) * mn.noise(Vector((x * 2.2, y * 2.2, 0)))
    return z - 0.3 * max(0, r - 1.7) ** 2


N, R = 150, 2.5
verts, faces, foam = [], [], []
for j in range(N + 1):
    for i in range(N + 1):
        # A round pool, on an even grid.
        u, v = 2 * i / N - 1, 2 * j / N - 1
        x, y = u * math.sqrt(1 - v * v / 2) * R, v * math.sqrt(1 - u * u / 2) * R
        verts.append((x, y, sea(x, y)))
for j in range(N):
    for i in range(N):
        a = j * (N + 1) + i
        faces.append((a, a + 1, a + N + 2, a + N + 1))
edge = [i for i in range(N + 1)] + [j * (N + 1) + N for j in range(1, N + 1)] + [N * (N + 1) + i for i in range(N - 1, -1, -1)] + [j * (N + 1) for j in range(N - 1, 0, -1)]
base = len(verts)
for k in edge:
    x, y, z = verts[k]
    verts.append((x * 0.86, y * 0.86, z * 0.35 - 0.95))
for k in range(len(edge)):
    b = (k + 1) % len(edge)
    faces.append((edge[k], base + k, base + b, edge[b]))
faces.append([base + k for k in range(len(edge) - 1, -1, -1)])
me = bpy.data.meshes.new("sea")
me.from_pydata(verts, [], faces)
o = bpy.data.objects.new("sea", me)
sc.collection.objects.link(o)
for p in me.polygons:
    p.use_smooth = True
m = bpy.data.materials.new("water")
m.use_nodes = True
t = m.node_tree
p = t.nodes["Principled BSDF"]
n, tc, geo = t.nodes.new("ShaderNodeTexNoise"), t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeSeparateXYZ")
t.links.new(tc.outputs["Object"], n.inputs["Vector"])
t.links.new(tc.outputs["Object"], geo.inputs[0])
n.inputs["Scale"].default_value = 5
n.inputs["Detail"].default_value = 9
n.inputs["Roughness"].default_value = 0.68
add = t.nodes.new("ShaderNodeMath")
add.operation = "MULTIPLY_ADD"
t.links.new(geo.outputs[2], add.inputs[0])
add.inputs[1].default_value = 0.42
t.links.new(n.outputs[0], add.inputs[2])
r = t.nodes.new("ShaderNodeMapRange")
r.inputs[1].default_value, r.inputs[2].default_value = 0.82, 0.93
t.links.new(add.outputs[0], r.inputs[0])
mix = t.nodes.new("ShaderNodeMix")
mix.data_type = "RGBA"
mix.inputs[6].default_value = (0.02, 0.24, 0.3, 1)
mix.inputs[7].default_value = (0.9, 0.96, 0.97, 1)
t.links.new(r.outputs[0], mix.inputs[0])
t.links.new(mix.outputs[2], p.inputs["Base Color"])
rr = t.nodes.new("ShaderNodeMapRange")
rr.inputs[3].default_value, rr.inputs[4].default_value = 0.06, 0.7
t.links.new(r.outputs[0], rr.inputs[0])
t.links.new(rr.outputs[0], p.inputs["Roughness"])
p.inputs["Subsurface Weight"].default_value = 0.35
p.inputs["Subsurface Radius"].default_value = (0.1, 0.5, 0.6)
b = t.nodes.new("ShaderNodeBump")
b.inputs["Strength"].default_value = 0.25
b.inputs["Distance"].default_value = 0.08
t.links.new(n.outputs[0], b.inputs["Height"])
t.links.new(b.outputs[0], p.inputs["Normal"])
me.materials.append(m)
tug, _ = toy("tug")
tug.scale = (1.12,) * 3
tug.location = (0.1, 0.05, 1.12)
tug.rotation_euler = (math.radians(13), math.radians(-6), math.radians(8))
lights((0, 0, 0.8), 5)
shoot(sc, f"{out}/thumb.png", (0, 0, 1.12), (0.85, -1, 0.42), 60, 11.6)

"""Build, look at and bake Scrapheart's junk.
    blender -b -P build.py -- look <out folder> [names]      pictures of the models, no baking
    blender -b -P build.py -- bake <out folder> 1024 a0      a quarter of an atlas (a junk, b special, c scenery; 0 to 3)
    blender -b -P build.py -- join <out folder> a0 a1 a2 a3  the quarters' models in one file
    blender -b -P build.py -- heaps <out folder>             the two heaps
    blender -b -P build.py -- sheet <out folder> a [names]   pictures of the finished models
Needs SCRAP_TEX (a folder of Poly Haven scans: <name>_c.jpg colour, _a.jpg AO/rough/metal) and
SCRAP_SIZES (sizes.json, written from packages/scrapheart/src/pieces.ts)."""
import json
import math
import os
import sys
import time

import bpy
import mathutils.noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import junk
import kit
import scenery

START = time.time()
args = sys.argv[sys.argv.index("--") + 1:]
mode, out = args[0], args[1]
os.makedirs(out, exist_ok=True)
SIZES = json.load(open(os.environ["SCRAP_SIZES"]))
bpy.ops.wm.read_factory_settings(use_empty=True)
# Blender's noise starts from the clock. Every run has to dent things the same way, or a picture
# baked in one run won't fit the model saved by the next.
mathutils.noise.seed_set(7)
sc = bpy.context.scene
bpy.context.preferences.edit.use_global_undo = False
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.render.threads_mode = "FIXED"
sc.render.threads = int(os.environ.get("THREADS", "5"))
sc.view_settings.view_transform = "AgX"

DENT = {"iron": 0.002, "sheet": 0.012, "hollow": 0.006, "spring": 0.004, "wood": 0.004}


def make(names):
    obs = {}
    for i, n in enumerate(names):
        b = kit.Build(n)
        if n in scenery.ALL:
            scenery.ALL[n](b)
            obs[n] = b.finish(None, seed=i, centre=False)
            SIZES[n] = [obs[n].dimensions[k] for k in (0, 2, 1)]
            continue
        if n in junk.LOOSE_BITS:
            junk.ALL[n](b, 0, 0, 0)
            obs[n] = b.finish(None, seed=i)
            SIZES[n] = [obs[n].dimensions[k] for k in (0, 2, 1)]
            continue
        size = SIZES[n]
        junk.ALL[n](b, *size)
        big = max(size)
        obs[n] = b.finish(None if n in ("sinew", "joint", "heart") else size, dent=0 if big > 2.4 else 0.005 * min(1.5, big), seed=i)
    return obs


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def light(hdr, strength=1.0, sun=3.0, rot=(48, 12, 35)):
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    t = w.node_tree
    e = t.nodes.new("ShaderNodeTexEnvironment")
    e.image = bpy.data.images.load(hdr)
    bg = t.nodes["Background"] if "Background" in t.nodes else t.nodes.new("ShaderNodeBackground")
    t.links.new(e.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = strength
    if not bg.outputs[0].links:
        o = t.nodes.new("ShaderNodeOutputWorld")
        t.links.new(bg.outputs[0], o.inputs[0])
    s = bpy.data.lights.new("sun", "SUN")
    s.energy = sun
    s.angle = 0.05
    so = bpy.data.objects.new("sun", s)
    so.rotation_euler = [math.radians(a) for a in rot]
    sc.collection.objects.link(so)


def floor(z, size=200):
    me = bpy.data.meshes.new("floor")
    me.from_pydata([(-size, -size, z), (size, -size, z), (size, size, z), (-size, size, z)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new("floor", me)
    m = bpy.data.materials.new("floor")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.19, 0.18, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    me.materials.append(m)
    sc.collection.objects.link(ob)


def shot(path, eye, at, res, lens=60, samples=28, ortho=None):
    from mathutils import Vector
    c = bpy.data.cameras.new("c")
    o = bpy.data.objects.new("c", c)
    sc.collection.objects.link(o)
    o.location = eye
    o.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        c.type = "ORTHO"
        c.ortho_scale = ortho
    c.lens = lens
    c.clip_end = 500
    sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.filepath = path
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 90
    bpy.ops.render.render(write_still=True)


def sheet(obs, name, cols=8, turn=28, samples=20):
    """Everything on one page, each thing the same height, three-quarter view."""
    names = list(obs)
    rows = math.ceil(len(names) / cols)
    parents = []
    for i, n in enumerate(names):
        ob = obs[n]
        k = 1.0 / max(SIZES[n][1], SIZES[n][0] * 0.95, SIZES[n][2] * 0.95)
        ob.scale = (k, k, k)
        ob.rotation_euler = (math.radians(14), 0, math.radians(turn))
        ob.location = ((i % cols) * 1.25, 0, -(i // cols) * 1.25)
    w, h = cols * 1.25, rows * 1.25
    shot(os.path.join(out, name), ((cols - 1) * 0.625, -30, -(rows - 1) * 0.625), ((cols - 1) * 0.625, 0, -(rows - 1) * 0.625),
         (cols * 230, rows * 230), samples=samples, ortho=max(w, h))
    for n in names:
        obs[n].scale = (1, 1, 1)
        obs[n].rotation_euler = (0, 0, 0)
        obs[n].location = (0, 0, 0)


if mode == "look":
    names = args[2].split(",") if len(args) > 2 and args[2] != "all" else list(scenery.ALL if "scenery" in args else junk.ALL)
    obs = make(names)
    kit.use("look")
    total = 0
    for n, ob in obs.items():
        total += tris(ob)
        print("TRIS", n, tris(ob))
    print("TRIS total", total)
    # Shapes for the little software renderer.
    dump = {}
    for n, ob in obs.items():
        me = ob.data
        me.calc_loop_triangles()
        dump[n] = {"v": [round(c, 4) for v in me.vertices for c in (v.co.x, v.co.z, -v.co.y)],
                   "i": [i for t in me.loop_triangles for i in t.vertices],
                   "c": [round(255 * min(1, x) ** 0.45) for t in me.loop_triangles for x in me.materials[t.material_index].get("col", (0.3, 0.3, 0.3))]}
    json.dump(dump, open(os.path.join(out, "mesh.json"), "w"))
    light(os.path.join(os.environ["SCRAP_TEX"], "../hdr/kloofendal_48d_partly_cloudy_puresky.hdr"), 0.9, 2.2)
    per = 32
    for k in range(0, len(names), per):
        part = {n: obs[n] for n in names[k:k + per]}
        for n, ob in obs.items():
            ob.hide_render = n not in part
        sheet(part, f"sheet{k // per}.jpg", cols=min(8, len(part)))


def unwrap(ob, density):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    # Same texels a metre everywhere, times this piece's share.
    me = ob.data
    uv = me.uv_layers.active.data
    area = sum(p.area for p in me.polygons)
    flat = 0.0
    for p in me.polygons:
        q = [uv[i].uv for i in p.loop_indices]
        flat += abs(sum(q[i][0] * q[(i + 1) % len(q)][1] - q[(i + 1) % len(q)][0] * q[i][1] for i in range(len(q)))) / 2
    k = math.sqrt(area / max(flat, 1e-9)) * density * 0.02
    for u in uv:
        u.uv = u.uv * k


def pack(obs, margin):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=margin, shape_method="CONCAVE" if len(obs) < 30 else "CONVEX")
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(obs, name, size):
    """Four pictures: colour, normal, shade/rough/metal, and tint-or-light."""
    # One joined copy bakes far quicker than many objects, each of which would go over the whole picture.
    copies = []
    x = 0
    for ob in obs:
        c = ob.copy()
        c.data = ob.data.copy()
        d = max(ob.dimensions) + 3
        c.location = (x + d / 2, 0, 0)
        x += d
        sc.collection.objects.link(c)
        copies.append(c)
    bpy.ops.object.select_all(action="DESELECT")
    for c in copies:
        c.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True)
    for ob in obs:
        ob.hide_render = True
    sc.render.bake.margin = 5
    sc.render.bake.use_clear = True
    for kind, how, n in (("colour", "EMIT", 2), ("orm", "EMIT", 3), ("tint", "EMIT", 1), ("normal", "NORMAL", 3)):
        file = os.path.join(out, f"{name}-{kind}.png")
        if os.path.exists(file):
            # Baked by an earlier run: long jobs are done a few pictures at a time.
            im = bpy.data.images.load(file)
            im.name = f"{name}-{kind}"
            im.colorspace_settings.name = "sRGB" if kind == "colour" else "Non-Color"
            continue
        if time.time() - START > float(os.environ.get("BUDGET", "480")):
            print("MORE TO DO", flush=True)
            sys.exit(3)
        im = bpy.data.images.new(f"{name}-{kind}", size, size)
        im.colorspace_settings.name = "sRGB" if kind == "colour" else "Non-Color"
        kit.use(kind if how == "EMIT" else "look", im)
        sc.cycles.samples = n
        bpy.ops.object.bake(type=how)
        im.filepath_raw = os.path.join(out, f"{name}-{kind}.png")
        im.file_format = "PNG"
        im.save()
        print("BAKED", name, kind, flush=True)
    bpy.data.objects.remove(whole)
    for ob in obs:
        ob.hide_render = False


def dressed(name):
    """A plain material that reads the baked pictures, to check them."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    p = t.nodes["Principled BSDF"]

    def im(kind, data=True):
        n = t.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images[f"{name}-{kind}"]
        return n

    c, o, n = im("colour"), im("orm"), im("normal")
    s = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(o.outputs[0], s.inputs[0])
    t.links.new(s.outputs[1], p.inputs["Roughness"])
    t.links.new(s.outputs[2], p.inputs["Metallic"])
    mul = t.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs[0].default_value = 0.7
    t.links.new(c.outputs[0], mul.inputs[6])
    t.links.new(s.outputs[0], mul.inputs[7])
    t.links.new(mul.outputs[2], p.inputs["Base Color"])
    b = t.nodes.new("ShaderNodeNormalMap")
    t.links.new(n.outputs[0], b.inputs[1])
    t.links.new(b.outputs[0], p.inputs["Normal"])
    return m


def export(obs, path):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
        m = bpy.data.materials.get("plain") or bpy.data.materials.new("plain")
        ob.data.materials.clear()
        ob.data.materials.append(m)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_materials="NONE", export_yup=True, export_apply=True)


def names_in(atlas):
    """The names in one atlas, and the quarter of its picture each goes in: like sizes together, evenly shared."""
    special = set(json.load(open(os.environ["SCRAP_SIZES"].replace("sizes", "special")))) | {"car", "bus"}
    names = {"a": [n for n in junk.ALL if n not in special], "b": [n for n in junk.ALL if n in special], "c": list(scenery.ALL)}[atlas]
    return [names[k::4] for k in range(4)]


if mode == "bake":
    # One quarter of one atlas: bake.py ... bake <out> 1024 a0. Small enough to run beside other things.
    size, part = int(args[2]), args[3]
    atlas, k = part[0], int(part[1])
    obs = make(names_in(atlas)[k])
    for n, ob in obs.items():
        dens = (2.0 / max(SIZES[n])) ** 0.45 if n in scenery.ALL else {"heart": 2.6, "sinew": 0.35, "joint": 0.5}.get(n, (1.1 / max(SIZES[n])) ** 0.5)
        unwrap(ob, dens)
    pack(list(obs.values()), 0.0032)
    print("PACKED", part, flush=True)
    bake(list(obs.values()), part, size)
    # Into its quarter of the whole picture.
    for ob in obs.values():
        for u in ob.data.uv_layers.active.data:
            u.uv = (u.uv[0] / 2 + (k % 2) / 2, u.uv[1] / 2 + (k // 2) / 2)
    export(list(obs.values()), os.path.join(out, f"{part}.glb"))


if mode == "join":
    # The four quarters' models in one file.
    for part in args[2:]:
        bpy.ops.import_scene.gltf(filepath=os.path.join(out, f"{part}.glb"))
    export([o for o in sc.objects if o.type == "MESH"], os.path.join(out, f"{args[2][0]}.glb"))


if mode == "sheet":
    # Every piece of an atlas, dressed in its baked pictures, front and back.
    atlas = args[2]
    for kind in ("colour", "orm", "normal"):
        im = bpy.data.images.load(os.path.join(out, f"{atlas}-{kind}.png"))
        im.name = f"{atlas}-{kind}"
        im.colorspace_settings.name = "sRGB" if kind == "colour" else "Non-Color"
    bpy.ops.import_scene.gltf(filepath=os.path.join(out, f"{atlas}.glb"))
    light(os.path.join(os.environ["SCRAP_TEX"], "../hdr/kloofendal_48d_partly_cloudy_puresky.hdr"), 0.9, 2.2)
    m = dressed(atlas)
    obs = {o.name: o for o in sc.objects if o.type == "MESH"}
    for n, ob in obs.items():
        ob.parent = None
        ob.data.materials.clear()
        ob.data.materials.append(m)
        ob.rotation_mode = "XYZ"
        SIZES[n] = [ob.dimensions[k] for k in (0, 2, 1)]
    want = args[3].split(",") if len(args) > 3 else list(obs)
    for t in (28, -150):
        for k in range(0, len(want), 32):
            for n in obs:
                obs[n].hide_render = n not in want[k:k + 32]
            sheet({n: obs[n] for n in want[k:k + 32]}, f"{atlas}-{'front' if t > 0 else 'back'}{k // 32}.jpg", cols=min(8, len(want)), turn=t, samples=12)


def heap(name, long, deep, tall, count, seed):
    """Real junk thrown on a mound, then baked onto one light skin."""
    import random

    import bmesh
    from mathutils import Euler, Vector, noise
    r = random.Random(seed)
    paints = [junk.P(*c, w) for c in ((0.42, 0.07, 0.05), (0.08, 0.2, 0.36), (0.5, 0.45, 0.33), (0.1, 0.24, 0.17), (0.5, 0.26, 0.05), (0.3, 0.32, 0.34), (0.55, 0.53, 0.48)) for w in (0.55, 0.75)]
    hi = lambda x, z: max(0.0, 1 - (abs(x) / long) ** 2.4 - (abs(z) / deep) ** 2) ** 0.8 * tall
    names = [n for n in junk.ALL if n in SIZES and max(SIZES[n]) < 2 and n not in ("sinew", "joint", "heart", "ladder", "stool") and n not in SPECIAL] + ["car", "tyre", "tyre", "door", "bonnet", "washer", "drum", "fridge", "oven", "tin"]
    high = []
    for i in range(count):
        n = r.choice(names)
        if n == "car" and i > count * 0.05:
            n = "drum"
        junk.TINT = r.choice(paints)
        ob = make([n])[n]
        while True:
            x, z = (r.random() * 2 - 1) * long, (r.random() * 2 - 1) * deep
            if hi(x, z) > 0.05:
                break
        ob.location = (x, -z, hi(x, z) - 0.16 - 0.12 * r.random() - (0.4 if n == "car" else 0))
        ob.rotation_euler = Euler((r.random() * 6.3, r.random() * 6.3, r.random() * 6.3))
        high.append(ob)
    # What's between the pieces: dirt, rust flakes, small stuff.
    nu, nv = 44, 20
    def skin(k, lumps):
        me = bpy.data.meshes.new("skin")
        vs, fs, uv = [], [], []
        for i in range(nu + 1):
            for j in range(nv + 1):
                u, v = i / nu * 2 - 1, j / nv * 2 - 1
                # Square to rounded footprint.
                x = u * math.sqrt(1 - 0.38 * v * v) * long
                z = v * math.sqrt(1 - 0.38 * u * u) * deep
                y = hi(x, z) * k
                if lumps:
                    y += noise.noise(Vector((x, z, seed)) * 1.7) * 0.12
                vs.append((x, -z, y - (0.25 if y <= 0.02 else 0)))
                uv.append((i / nu, j / nv))
        for i in range(nu):
            for j in range(nv):
                a = i * (nv + 1) + j
                fs.append((a, a + nv + 1, a + nv + 2, a + 1)[::-1])
        me.from_pydata(vs, [], fs)
        lay = me.uv_layers.new(name="uv")
        for p in me.polygons:
            p.use_smooth = True
            for li in p.loop_indices:
                lay.data[li].uv = uv[me.loops[li].vertex_index]
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        return ob
    dirt = skin(0.86, True)
    dirt.name = f"{name}-dirt"  # The skin itself has to be called just "mound" or "ridge".
    dirt.data.materials.append(kit.material(kit.M("scan", (0.7, 0.6, 0.52), scan="brown_mud_rocks_01", size=1.3)))
    high.append(dirt)
    low = skin(1.0, False)
    # Let the skin sink onto the pile so its outline is lumpy too.
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    low.hide_set(True)
    low.hide_viewport = True
    dg.update()
    for v in low.data.vertices:
        hit, loc, *_ = sc.ray_cast(dg, Vector((v.co.x, v.co.y, 9)), Vector((0, 0, -1)))
        if hit and v.co.z > 0.3:
            v.co.z = v.co.z * 0.35 + loc.z * 0.65
        elif v.co.z <= 0.3:
            v.co.z = min(v.co.z, 0.0) - 0.25
    low.hide_viewport = False
    low.hide_set(False)
    # One mesh bakes far quicker than a hundred and fifty.
    bpy.ops.object.select_all(action="DESELECT")
    for ob in high:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = high[0]
    bpy.ops.object.join()
    high = [bpy.context.view_layer.objects.active]
    m = kit.material(kit.M("plastic", (0.5, 0.5, 0.5)))
    lm = m.copy()
    low.data.materials.append(lm)
    img = [n for n in lm.node_tree.nodes if n.type == "TEX_IMAGE"][-1]
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.cage_extrusion = 0.75
    bk.max_ray_distance = 2.2
    bk.margin = 4
    bpy.ops.object.select_all(action="DESELECT")
    for ob in high:
        ob.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    for kind, how, n in (("colour", "EMIT", 8), ("orm", "EMIT", 8), ("tint", "EMIT", 1), ("normal", "NORMAL", 8)):
        file = os.path.join(out, f"{name}-{kind}.png")
        if os.path.exists(file):
            im = bpy.data.images.load(file)
            im.name = f"{name}-{kind}"
            im.colorspace_settings.name = "sRGB" if kind == "colour" else "Non-Color"
            continue
        if time.time() - START > float(os.environ.get("BUDGET", "480")):
            print("MORE TO DO", flush=True)
            sys.exit(3)
        im = bpy.data.images.new(f"{name}-{kind}", 1024, 512)
        im.colorspace_settings.name = "sRGB" if kind == "colour" else "Non-Color"
        kit.use(kind if how == "EMIT" else "look")
        img.image = im
        lm.node_tree.nodes.active = img
        sc.cycles.samples = n
        bpy.ops.object.bake(type=how)
        im.filepath_raw = os.path.join(out, f"{name}-{kind}.png")
        im.file_format = "PNG"
        im.save()
        print("BAKED", name, kind, flush=True)
    bk.use_selected_to_active = False
    for ob in high:
        bpy.data.objects.remove(ob)
    dm = dressed(name)
    low.data.materials.clear()
    low.data.materials.append(dm)
    return low


if mode == "heaps":
    SPECIAL = set(json.load(open(os.environ["SCRAP_SIZES"].replace("sizes", "special"))))
    light(os.path.join(os.environ["SCRAP_TEX"], "../hdr/kloofendal_48d_partly_cloudy_puresky.hdr"), 0.9, 2.2)
    a = heap("mound", 3.4, 3.4, 2.5, 230, 4)
    a.hide_render = True
    c = heap("ridge", 6.5, 3.0, 3.1, 430, 11)
    c.hide_render = False
    a.hide_render = False
    a.location = (-10, 0, 0)
    floor(-0.02)
    shot(os.path.join(out, "heaps.jpg"), (-3, -17, 6), (-2.5, 0, 1), (1500, 700), 42)
    # Both share one square picture: the mound in the top half, the ridge in the bottom.
    a.location = (0, 0, 0)
    for ob, up in ((a, 0.5), (c, 0.0)):
        for u in ob.data.uv_layers.active.data:
            u.uv[1] = up + u.uv[1] / 2
    export([a, c], os.path.join(out, "heaps.glb"))

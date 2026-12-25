"""Blender helpers for Knockdeep's models: build parts, paint them with worn
materials, unwrap them onto one sheet, bake that sheet, and write a .glb.

Blender axes here: x right, y ahead, z up. The game sees x right, y up, -z ahead.
"""

import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

V = Vector
TAU = math.tau


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 5


# --- Worn materials -----------------------------------------------------------


def paint(name, color, rough=0.5, metal=0.0, wear=0.0, under=(0.32, 0.3, 0.28), under_metal=1.0, dirt=0.5,
          dirt_color=(0.05, 0.035, 0.022), bump=0.15, grain=60.0, streak=0.0, vary=0.12, glow=None, dents=0.0, kind=None, mud=0.0):
    """color shows on top; wear lets `under` through on edges and in scratches; dirt gathers in corners."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new

    def math_(op, a, b=None, c=None):
        n = N("ShaderNodeMath")
        n.operation = op
        for i, x in enumerate((a, b, c)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                L(x, n.inputs[i])
        return n.outputs[0]

    def ramp(x, a, b):
        n = N("ShaderNodeMapRange")
        n.interpolation_type = "SMOOTHSTEP"
        L(x, n.inputs[0])
        n.inputs[1].default_value, n.inputs[2].default_value = a, b
        return n.outputs[0]

    def mix(f, a, b):
        n = N("ShaderNodeMix")
        n.data_type = "RGBA"
        L(f, n.inputs[0]) if not isinstance(f, (int, float)) else setattr(n.inputs[0], "default_value", f)
        for i, x in ((6, a), (7, b)):
            if isinstance(x, tuple):
                n.inputs[i].default_value = (*x[:3], 1)
            else:
                L(x, n.inputs[i])
        return n.outputs[2]

    co = N("ShaderNodeTexCoord").outputs["Object"]
    geo = N("ShaderNodeNewGeometry")

    def noise(scale, detail=4.0, rough_=0.6, stretch=None):
        n = N("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough_
        if stretch:
            mp = N("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = stretch
            L(co, mp.inputs[0])
            L(mp.outputs[0], n.inputs["Vector"])
        else:
            L(co, n.inputs["Vector"])
        return n.outputs["Factor"] if "Factor" in n.outputs else n.outputs[0]

    big, mid, fine = noise(1.7, 3), noise(7.0, 5), noise(grain, 3)
    bevel = N("ShaderNodeBevel")
    bevel.samples = 4
    bevel.inputs["Radius"].default_value = 0.035
    d = N("ShaderNodeVectorMath")
    d.operation = "DOT_PRODUCT"
    L(bevel.outputs[0], d.inputs[0])
    L(geo.outputs["Normal"], d.inputs[1])
    edge = ramp(math_("SUBTRACT", 1.0, d.outputs["Value"]), 0.004, 0.07)
    ao = N("ShaderNodeAmbientOcclusion")
    ao.samples = 6
    ao.inputs["Distance"].default_value = 0.5
    shade = ao.outputs["AO"]

    base = mix(ramp(big, 0.3, 0.7), tuple(c * (1 - vary) for c in color), tuple(min(1, c * (1 + vary)) for c in color))
    rgh = math_("ADD", rough - 0.1, math_("MULTIPLY", mid, 0.2))
    met = metal
    if wear > 0:
        chips = ramp(math_("ADD", math_("MULTIPLY", edge, 0.9), math_("MULTIPLY", mid, 0.75)), 1.12 - wear * 0.75, 1.24 - wear * 0.75)
        # Knocks out in the open too, not just on the corners.
        spots = ramp(math_("ADD", noise(5.5, 9, 0.72), math_("MULTIPLY", mid, 0.18)), 0.86 - wear * 0.2, 0.9 - wear * 0.2)
        rim = ramp(math_("ADD", noise(5.5, 9, 0.72), math_("MULTIPLY", mid, 0.18)), 0.82 - wear * 0.2, 0.86 - wear * 0.2)
        base = mix(math_("MULTIPLY", rim, 0.65), base, (0.16, 0.06, 0.025))
        chips = math_("MAXIMUM", chips, spots)
        base = mix(chips, base, under)
        rgh = math_("ADD", math_("MULTIPLY", rgh, math_("SUBTRACT", 1.0, chips)), math_("MULTIPLY", chips, 0.42))
        met = math_("ADD", math_("MULTIPLY", metal, math_("SUBTRACT", 1.0, chips)), math_("MULTIPLY", chips, under_metal))
    if streak > 0:
        run = noise(9.0, 4, 0.6, (1, 1, 0.12))
        s = math_("MULTIPLY", ramp(run, 0.56, 0.75), streak)
        base = mix(s, base, (0.19, 0.075, 0.025))
        rgh = math_("ADD", rgh, math_("MULTIPLY", s, 0.25))
        met = math_("MULTIPLY", met, math_("SUBTRACT", 1.0, s))
    if dirt > 0:
        g = math_("MULTIPLY", ramp(math_("ADD", math_("SUBTRACT", 1.0, shade), math_("MULTIPLY", mid, 0.4)), 0.3, 0.9), dirt)
        base = mix(g, base, dirt_color)
        rgh = math_("ADD", rgh, math_("MULTIPLY", g, 0.35))
        met = math_("MULTIPLY", met, math_("SUBTRACT", 1.0, g))
    if mud > 0:
        sep = N("ShaderNodeSeparateXYZ")
        L(co, sep.inputs[0])
        low = math_("MULTIPLY_ADD", sep.outputs[2], -0.42, 0.28)
        g = math_("MULTIPLY", ramp(math_("ADD", low, math_("ADD", math_("MULTIPLY", noise(3.2, 6, 0.65), 0.75), math_("MULTIPLY", fine, 0.12))), 0.62, 0.8), mud)
        base = mix(g, base, (0.095, 0.052, 0.026))
        rgh = math_("ADD", math_("MULTIPLY", rgh, math_("SUBTRACT", 1.0, g)), math_("MULTIPLY", g, 0.93))
        met = math_("MULTIPLY", met, math_("SUBTRACT", 1.0, g))
    bmp = N("ShaderNodeBump")
    bmp.inputs["Strength"].default_value = 1.0
    bmp.inputs["Distance"].default_value = 0.012 * bump
    h = math_("ADD", math_("MULTIPLY", fine, 0.5), mid)
    if dents:
        h = math_("ADD", h, math_("MULTIPLY", big, dents * 6))
    if kind == "cloth":
        w = N("ShaderNodeTexWave")
        w.inputs["Scale"].default_value = 58
        w.inputs["Distortion"].default_value = 1.5
        L(co, w.inputs["Vector"])
        h = math_("ADD", h, math_("MULTIPLY", w.outputs[1], 0.22))
        h = math_("ADD", h, math_("MULTIPLY", noise(4.2, 2, 0.4), 6.0))
    if kind == "wood":
        gr = noise(16.0, 6, 0.6, (1, 0.08, 1))
        base = mix(ramp(gr, 0.35, 0.65), base, tuple(c * 0.55 for c in color))
        h = math_("ADD", h, math_("MULTIPLY", gr, 3.0))
    L(h, bmp.inputs["Height"])
    L(bevel.outputs[0], bmp.inputs["Normal"])

    p = N("ShaderNodeBsdfPrincipled")
    L(base, p.inputs["Base Color"])
    L(rgh, p.inputs["Roughness"])
    L(met, p.inputs["Metallic"]) if not isinstance(met, (int, float)) else setattr(p.inputs["Metallic"], "default_value", met)
    L(bmp.outputs[0], p.inputs["Normal"])
    if glow:
        p.inputs["Emission Color"].default_value = (*glow[:3], 1)
        p.inputs["Emission Strength"].default_value = glow[3] if len(glow) > 3 else 1
    out = N("ShaderNodeOutputMaterial")
    L(p.outputs[0], out.inputs[0])
    # What the bakes read: colour straight, and shade, roughness and metal side by side.
    e1, e2 = N("ShaderNodeEmission"), N("ShaderNodeEmission")
    L(base, e1.inputs[0])
    c = N("ShaderNodeCombineColor")
    L(math_("ADD", 0.12, math_("MULTIPLY", shade, 0.88)), c.inputs[0])
    L(rgh, c.inputs[1])
    L(met, c.inputs[2]) if not isinstance(met, (int, float)) else setattr(c.inputs[2], "default_value", met)
    L(c.outputs[0], e2.inputs[0])
    m["nodes"] = [p.name, e1.name, e2.name, out.name]
    m.diffuse_color = (*color, 1)
    return m


# --- Parts --------------------------------------------------------------------

_made = []


def link(me, name, mat, smooth=40):
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    if smooth is not None:
        me.set_sharp_from_angle(angle=math.radians(smooth))
    return o


def from_bm(bm, name, mat, smooth=40):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(me, name, mat, smooth)


def frame(a, b):
    """A turn that takes z to the line a-b."""
    d = V(b) - V(a)
    return d.to_track_quat("Z", "Y").to_matrix().to_4x4(), d.length


def lathe(profile, mat, segs=32, axis=((0, 0, 0), (0, 0, 1)), name="lathe", smooth=35, arc=TAU, start=0.0, bumps=None):
    """profile: (radius, distance along the axis). Closed at ends when the radius is 0."""
    m, _ = frame(*axis)
    m = Matrix.Translation(axis[0]) @ m
    bm = bmesh.new()
    rings = []
    full = abs(arc - TAU) < 1e-6
    n = segs if full else segs + 1
    for r, h in profile:
        if r < 1e-5:
            rings.append([bm.verts.new(m @ V((0, 0, h)))])
            continue
        ring = []
        for i in range(n):
            a = start + arc * i / segs
            q = r * (1 + (bumps(a, h) if bumps else 0))
            ring.append(bm.verts.new(m @ V((math.cos(a) * q, math.sin(a) * q, h))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        k = max(len(a), len(b))
        for i in range(segs if k > 1 else 0):
            j = (i + 1) % n if full else i + 1
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    return from_bm(bm, name, mat, smooth)


def rod(a, b, r, mat, segs=12, r2=None, bevel=0.0, name="rod"):
    _, l = frame(a, b)
    r2 = r if r2 is None else r2
    e = bevel or min(r, l) * 0.12
    return lathe([(0, 0), (r - e, 0), (r, e), (r2, l - e), (r2 - e, l), (0, l)], mat, segs, (a, b), name)


def box(c, size, mat, bevel=0.03, segs=2, turn=None, name="box", taper=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = V((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if taper and v.co.z > 0:
            v.co.x *= taper[0]
            v.co.y *= taper[1]
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * 0.45), segments=segs, profile=0.6, affect="EDGES")
    m = Matrix.Translation(c)
    if turn is not None:
        m = m @ turn.to_4x4()
    bm.transform(m)
    return from_bm(bm, name, mat)


def pipe(points, r, mat, segs=10, name="pipe", closed=False, radii=None, steps=6):
    """A bent tube through points (smooth)."""
    P = [V(p) for p in points]
    out = []
    n = len(P)
    for i in range(n - 1 if not closed else n):
        p0, p1, p2, p3 = P[(i - 1) % n if closed else max(i - 1, 0)], P[i], P[(i + 1) % n], P[(i + 2) % n if closed else min(i + 2, n - 1)]
        for s in range(steps):
            t = s / steps
            out.append((0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3), (i + t) / (n - (0 if closed else 1))))
    if not closed:
        out.append((P[-1], 1.0))
    bm = bmesh.new()
    rings = []
    side = None
    m = len(out)
    for i, (p, t) in enumerate(out):
        a = out[(i - 1) % m if closed else max(i - 1, 0)][0]
        b = out[(i + 1) % m if closed else min(i + 1, m - 1)][0]
        d = (b - a).normalized()
        side = d.orthogonal().normalized() if side is None else (side - d * side.dot(d)).normalized()
        up = d.cross(side)
        rr = r if radii is None else float(np.interp(t, np.linspace(0, 1, len(radii)), radii))
        rings.append([bm.verts.new(p + (side * math.cos(TAU * k / segs) + up * math.sin(TAU * k / segs)) * rr) for k in range(segs)])
    for i in range(m if closed else m - 1):
        a, b = rings[i], rings[(i + 1) % m]
        for k in range(segs):
            bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    return from_bm(bm, name, mat, 50)


def ring(c, axis, R, r, mat, segs=32, sides=10, name="ring"):
    c, axis = V(c), V(axis).normalized()
    s = axis.orthogonal().normalized()
    u = axis.cross(s)
    return pipe([c + (s * math.cos(TAU * i / 12) + u * math.sin(TAU * i / 12)) * R for i in range(12)], r, mat, sides, name, True, steps=max(1, segs // 12))


def ball(c, r, mat, segs=24, rings=14, scale=(1, 1, 1), name="ball", cut=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    if cut is not None:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut * r], context="VERTS")
    for v in bm.verts:
        v.co = V((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + V(c)
    return from_bm(bm, name, mat, 60)


def rivets(points, normals, r, mat):
    bm = bmesh.new()
    for p, n in zip(points, normals):
        q = V(n).to_track_quat("Z", "Y").to_matrix().to_4x4()
        t = bmesh.new()
        bmesh.ops.create_uvsphere(t, u_segments=6, v_segments=4, radius=r)
        bmesh.ops.delete(t, geom=[v for v in t.verts if v.co.z < -0.01 * r], context="VERTS")
        t.transform(Matrix.Translation(p) @ q @ Matrix.Diagonal((1, 1, 0.65, 1)))
        me = bpy.data.meshes.new("t")
        t.to_mesh(me)
        t.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    return from_bm(bm, "rivets", mat, 60)


def ring_rivets(y, R, count, r, mat, axis="y", start=0.0, arc=TAU):
    P, Q = [], []
    for i in range(count):
        a = start + arc * i / count
        d = V((math.cos(a), 0, math.sin(a))) if axis == "y" else V((math.cos(a), math.sin(a), 0))
        P.append(d * R + (V((0, y, 0)) if axis == "y" else V((0, 0, y))))
        Q.append(d)
    return rivets(P, Q, r, mat)


def move(o, by=(0, 0, 0), turn=None, scale=None, about=(0, 0, 0)):
    m = Matrix.Translation(V(by) + V(about))
    if turn is not None:
        m = m @ turn.to_4x4()
    if scale is not None:
        s = (scale,) * 3 if isinstance(scale, (int, float)) else scale
        m = m @ Matrix.Diagonal((*s, 1))
        if s[0] * s[1] * s[2] < 0:
            o.data.transform(m @ Matrix.Translation(-V(about)))
            o.data.flip_normals()
            return o
    o.data.transform(m @ Matrix.Translation(-V(about)))
    return o


def dup(o, **k):
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    return move(c, **k) if k else c


def join(parts, name, origin=(0, 0, 0)):
    parts = [p for p in parts if p]
    for x in bpy.context.selected_objects:
        x.select_set(False)
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    o.data.transform(Matrix.Translation(-V(origin)))
    o.location = origin
    return o


def rough_up(o, amount, scale, seed=0, along=None):
    """Push vertices about so nothing is quite true."""
    from mathutils import noise as mn

    for v in o.data.vertices:
        n = v.normal
        k = mn.noise(v.co * scale + V((seed * 7.1, seed * 3.3, 0)))
        v.co += (V(along) if along else n) * k * amount
    return o


# --- Unwrap, bake, write ------------------------------------------------------


def tick(what, t=[None]):
    import time

    n = time.time()
    print(f"STUDIO {what} {0 if t[0] is None else n - t[0]:.0f}s", flush=True)
    t[0] = n


def unwrap(objs, margin=0.003, angle=60, weights=None):
    """Everything on one sheet. weights: name -> how much more sheet a part gets."""
    for x in bpy.context.selected_objects:
        x.select_set(False)
    for o in objs:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name="UVMap")
        o.select_set(True)
    tick("built")
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    if weights:
        for o in objs:
            w = weights.get(o.name, 1)
            if w != 1:
                uv = o.data.uv_layers[0].data
                a = np.empty(len(uv) * 2, np.float32)
                uv.foreach_get("uv", a)
                uv.foreach_set("uv", a * w)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, shape_method="AABB", rotate_method="AXIS_ALIGNED")
    bpy.ops.object.mode_set(mode="OBJECT")
    tick("unwrapped")


def bake(objs, out, name, size, spp=12, spread=None):
    """out/<name>_colour.png, _normal.png, _orm.png (shade, roughness, metal)."""
    sc = bpy.context.scene
    sc.cycles.samples = spp
    mats = {s.material for o in objs for s in o.material_slots if s.material}
    # Parts that move must not shade each other where they happen to sit.
    home = {o: o.location.copy() for o in objs}
    if spread:
        for i, o in enumerate(objs):
            if o.name in spread:
                o.location = home[o] + V((40 + 12 * i, 0, 0))
    for x in bpy.context.selected_objects:
        x.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for tag, kind, idx in (("colour", "EMIT", 1), ("orm", "EMIT", 2), ("normal", "NORMAL", 0)):
        im = bpy.data.images.new(f"{name}_{tag}", size, size, alpha=False)
        im.colorspace_settings.name = "sRGB" if tag == "colour" else "Non-Color"
        for m in mats:
            nt = m.node_tree
            n = nt.nodes.new("ShaderNodeTexImage")
            n.image = im
            nt.nodes.active = n
            names = m["nodes"]
            nt.links.new(nt.nodes[names[idx]].outputs[0], nt.nodes[names[3]].inputs[0])
        bpy.ops.object.bake(type=kind, margin=6, margin_type="EXTEND", use_clear=True)
        im.filepath_raw = os.path.join(out, f"{name}_{tag}.png")
        im.file_format = "PNG"
        im.save()
        tick(f"baked {name} {tag}")
    for m in mats:
        names = m["nodes"]
        m.node_tree.links.new(m.node_tree.nodes[names[0]].outputs[0], m.node_tree.nodes[names[3]].inputs[0])
    for o in objs:
        o.location = home[o]


def write(objs, path, sheet, keep_glow=(), extra=()):
    """One plain material per sheet; the game puts the textures on."""
    m = bpy.data.materials.new(sheet)
    glow = {}
    for o in objs:
        names = [s.material.name if s.material else "" for s in o.material_slots]
        idx = [i for i, n in enumerate(names) if n in keep_glow]
        old = [names[p.material_index] for p in o.data.polygons]
        o.data.materials.clear()
        o.data.materials.append(m)
        used = sorted({n for n in old if n in keep_glow})
        for n in used:
            g = glow.get(n) or bpy.data.materials.new(f"glow_{n}")
            glow[n] = g
            o.data.materials.append(g)
        for p, n in zip(o.data.polygons, old):
            p.material_index = 1 + used.index(n) if n in used else 0
        del idx
    for x in bpy.context.selected_objects:
        x.select_set(False)
    for o in [*objs, *extra]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                              export_materials="EXPORT", export_image_format="NONE", export_tangents=False, export_animations=bool(extra),
                              export_animation_mode="ACTIONS", export_optimize_animation_size=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_force_sampling=True)
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs}
    print("WROTE", path, sum(tris.values()), tris, flush=True)


# --- Pictures to judge by -----------------------------------------------------


def studio(objs, path, views=((35, 15), (145, 20), (0, 5), (215, 35)), size=(1100, 800), spp=48, zoom=1.0, dark=False):
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    lo = V((1e9,) * 3)
    hi = V((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            p = o.matrix_world @ V(c)
            lo = V(map(min, lo, p))
            hi = V(map(max, hi, p))
    mid, r = (lo + hi) / 2, (hi - lo).length / 2
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    k = 0.03 if dark else 0.35
    w.node_tree.nodes["Background"].inputs[0].default_value = (k, k * 1.05, k * 1.15, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 60
    lights = []
    for n, e, col, s in (("key", 34, (1, 0.93, 0.83), 0.8), ("rim", 40, (0.8, 0.9, 1), 0.6), ("fill", 6, (1, 1, 1), 1.5)):
        l = bpy.data.objects.new(n, bpy.data.lights.new(n, "AREA"))
        l.data.energy = e * r * r * (0.6 if dark else 1)
        l.data.color = col
        l.data.size = s * r
        sc.collection.objects.link(l)
        lights.append(l)
    sc.cycles.samples = spp
    sc.cycles.max_bounces = 3
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = "AgX"

    def aim(o, frm):
        o.location = frm
        o.rotation_euler = (mid - frm).to_track_quat("-Z", "Y").to_euler()

    print("STUDIO", path, flush=True)
    for i, (az, el) in enumerate(views):
        a, e = math.radians(az), math.radians(el)
        d = V((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
        s = d.cross(V((0, 0, 1))).normalized()
        aim(cam, mid + d * r * 3.1 / zoom)
        aim(lights[0], mid + (d * 0.9 - s * 0.9 + V((0, 0, 1))) * r * 1.6)
        aim(lights[1], mid + (-d * 0.9 + s * 0.6 + V((0, 0, 0.9))) * r * 1.6)
        aim(lights[2], mid + (d + s) * r * 1.6)
        sc.render.filepath = path.replace(".png", f"-{i}.png")
        bpy.ops.render.render(write_still=True)
    for o in (cam, *lights):
        bpy.data.objects.remove(o)

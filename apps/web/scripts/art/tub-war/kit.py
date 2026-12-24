"""Tin Tide's modelling kit: builds toys from lofted hulls, turned parts and
bent wire, paints them with worn, layered materials, and bakes the lot down to
one set of textures per toy.

Blender's axes here: bow towards -y, port +x, up +z, waterline z = 0. The glTF
exporter turns that into the game's bow +z, up +y.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

TAU = math.tau
parts = {}  # node name -> list of objects


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts.clear()
    mats.clear()


def lin(h):
    """Hex colour to linear light."""
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


# --- Shapes ------------------------------------------------------------------


def add(node, bm, mat, smooth=True, angle=38, flip=False):
    me = bpy.data.meshes.new(node)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if flip:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(node, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    if smooth and angle:
        me.set_sharp_from_angle(angle=math.radians(angle))
    parts.setdefault(node, []).append(o)
    return o


def loft(node, mat, rings, cap=(True, True), closed=True, **k):
    """Skin over rings of points (all the same count)."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            try:
                bm.faces.new((a[i], a[j], b[j], b[i]))
            except ValueError:
                pass
    if cap[0]:
        bm.faces.new(vs[0])
    if cap[1]:
        bm.faces.new(vs[-1])
    return add(node, bm, mat, **k)


def lathe(node, mat, prof, seg=20, at=(0, 0, 0), axis="z", tilt=None, squash=(1, 1), **k):
    """Turn a profile of (radius, height)."""
    rings = []
    m = {"z": Matrix(), "y": Matrix.Rotation(math.pi / 2, 4, "X"), "x": Matrix.Rotation(math.pi / 2, 4, "Y")}[axis]
    if tilt:
        m = Matrix.Rotation(math.radians(tilt[0]), 4, "X") @ Matrix.Rotation(math.radians(tilt[1]), 4, "Y") @ m
    m = Matrix.Translation(at) @ m
    for r, h in prof:
        rings.append([m @ Vector((max(r, 1e-4) * squash[0] * math.cos(TAU * i / seg), max(r, 1e-4) * squash[1] * math.sin(TAU * i / seg), h)) for i in range(seg)])
    return loft(node, mat, rings, **k)


def bend(pts, rs, k):
    """A smooth curve through a few points, with the thickness carried along."""
    out, r2 = [], []
    n = len(pts)
    for i in range(n - 1):
        a, b, c, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n - 1)]
        for j in range(k):
            t = j / k
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
            r2.append(rs[i] + (rs[i + 1] - rs[i]) * t)
    return [*out, pts[-1]], [*r2, rs[-1]]


def tube(node, mat, pts, r, seg=8, closed=False, soft=0, **k):
    """A bent wire. r may be a list. soft: how many steps to curve each stretch with."""
    pts = [Vector(p) for p in pts]
    if soft:
        pts, r = bend(pts, r if isinstance(r, (list, tuple)) else [r] * len(pts), soft)
    n = len(pts)
    rs = r if isinstance(r, (list, tuple)) else [r] * n
    rings = []
    up = None
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n] if closed or i else pts[0]
        b = pts[(i + 1) % n] if closed or i < n - 1 else pts[-1]
        d = (b - a).normalized()
        if up is None:
            up = d.orthogonal().normalized()
        up = (up - d * up.dot(d)).normalized()
        s = d.cross(up)
        rings.append([p + (up * math.cos(TAU * j / seg) + s * math.sin(TAU * j / seg)) * rs[i] for j in range(seg)])
    if closed:
        rings.append(rings[0])
    k.setdefault("cap", (not closed, not closed))
    return loft(node, mat, rings, **k)


def box(node, mat, at, size, bevel=0.03, seg=2, turn=(0, 0, 0), taper=1.0, **k):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        t = taper if v.co.z > 0 else 1
        v.co = Vector((v.co.x * size[0] * t, v.co.y * size[1] * t, v.co.z * size[2]))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.45), segments=seg, profile=0.5, affect="EDGES")
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn[2]), 4, "Z") @ Matrix.Rotation(math.radians(turn[1]), 4, "Y") @ Matrix.Rotation(math.radians(turn[0]), 4, "X")
    bm.transform(m)
    return add(node, bm, mat, **k)


def rivets(node, mat, pts, r=0.022, normals=None):
    """Small domes: a cone of five sides each, rounded by its shading."""
    bm = bmesh.new()
    for i, p in enumerate(pts):
        n = Vector(normals[i]) if normals else Vector((0, 0, 1))
        q = n.to_track_quat("Z", "Y").to_matrix().to_4x4()
        rows = []
        for rr, h in ((1, -0.2), (0.72, 0.5)):
            rows.append([bm.verts.new(Matrix.Translation(p) @ q @ Vector((rr * r * math.cos(TAU * j / 6), rr * r * math.sin(TAU * j / 6), h * r))) for j in range(6)])
        for j in range(6):
            bm.faces.new((rows[0][j], rows[0][(j + 1) % 6], rows[1][(j + 1) % 6], rows[1][j]))
        bm.faces.new(rows[1])
    return add(node, bm, mat, angle=0)


def ball(node, mat, at, r, seg=16, squash=(1, 1, 1), **k):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2 + 1), radius=r)
    for v in bm.verts:
        v.co = Vector((v.co.x * squash[0], v.co.y * squash[1], v.co.z * squash[2])) + Vector(at)
    return add(node, bm, mat, **k)


def curve(*pts, n=24):
    """A smooth function through (t, value) points."""
    xs, ys = zip(*pts)
    xs, ys = np.array(xs, float), np.array(ys, float)
    d = np.gradient(ys, xs) if len(xs) > 2 else np.full(len(xs), (ys[-1] - ys[0]) / (xs[-1] - xs[0]))

    def f(t):
        t = min(max(t, xs[0]), xs[-1])
        i = min(int(np.searchsorted(xs, t, "right")) - 1, len(xs) - 2)
        h = xs[i + 1] - xs[i]
        u = (t - xs[i]) / h
        return float((2 * u**3 - 3 * u**2 + 1) * ys[i] + (u**3 - 2 * u**2 + u) * h * d[i] + (-2 * u**3 + 3 * u**2) * ys[i + 1] + (u**3 - u**2) * h * d[i + 1])

    return f


def hull(node, side, deck, long, half, keel, sheer, full=2.4, rim=0.05, rail=0.12, n=22, m=9, inside=None, rake=0.0):
    """A ship's hull. half, keel and sheer are functions of t: 0 stern, 1 bow."""
    rings = []
    inner = []
    floor_ = []
    for i in range(n + 1):
        t = i / n
        t = t + 0.06 * math.sin(TAU * t) * -1 * 0.5
        y = long / 2 - t * long
        b, k, s = max(half(t), 0.012), keel(t), sheer(t)
        ring = []
        for j in range(-m, m + 1):
            a = j / m
            # A superellipse from gunwale to keel.
            ang = abs(a) * math.pi / 2
            x = math.sin(ang) ** (2 / full) * b
            z = -(math.cos(ang) ** (2 / full)) * (s - k) + s
            # The stem leans forward above the water.
            lean = rake * max(0, t - 0.72) / 0.28 * (z - k) / (s - k)
            ring.append(Vector((math.copysign(x, a) if j else 0, y - lean, z)))
        rings.append(ring)
        w = max(b - rim, 0.004)
        top = [ring[0], ring[-1]]
        ins = [Vector((-w, top[0].y + (0.03 if t > 0.95 else 0), s)), Vector((w, top[0].y + (0.03 if t > 0.95 else 0), s))]
        inner.append((top[0], ins[0], ins[1], top[1]))
        floor_.append([Vector((-w, ins[0].y, s - rail)), Vector((-w * 0.4, ins[0].y, s - rail + 0.012)), Vector((w * 0.4, ins[0].y, s - rail + 0.012)), Vector((w, ins[0].y, s - rail))])
    loft(node, side, rings, cap=(True, True), closed=False, angle=50)
    # The rim and the inside of the bulwark.
    for a, b_ in ((0, 1), (3, 2)):
        loft(node, inside or side, [[q[a], q[b_], f[0 if a == 0 else 3]] for q, f in zip(inner, floor_)], cap=(False, False), closed=False, angle=30)
    loft(node, deck, floor_, cap=(False, False), closed=False)
    # Close the stern.
    q, f = inner[0], floor_[0]
    loft(node, inside or side, [[q[0], q[3]], [q[1], q[2]], [f[0], f[3]]], cap=(False, False), closed=False, smooth=False, flip=True)
    return rings


def key(node, mat, at, size=0.3, axis="z", turn=0):
    """A wind-up key: shank and a two-loop bow. Its node turns about its own axis."""
    s = size
    e = node
    m = Matrix.Translation(at)
    if axis == "y":
        m = m @ Matrix.Rotation(-math.pi / 2, 4, "X")
    if axis == "x":
        m = m @ Matrix.Rotation(math.pi / 2, 4, "Y")
    m = m @ Matrix.Rotation(turn, 4, "Z")
    before = len(parts.get(e, []))
    lathe(e, mat, [(0.085 * s, -0.1 * s), (0.085 * s, 0.7 * s), (0.15 * s, 0.72 * s), (0.15 * s, 0.86 * s), (0.09 * s, 0.9 * s)], 10)
    for sx in (-1, 1):
        loop = [(sx * (0.44 + 0.4 * math.cos(a)) * s, 0, (1.2 + 0.36 * math.sin(a)) * s) for a in np.linspace(0, TAU, 17)[:-1]]
        tube(e, mat, loop, 0.1 * s, 6, closed=True)
    box(e, mat, (0, 0, 1.12 * s), (0.3 * s, 0.17 * s, 0.6 * s), 0.05 * s)
    for o in parts[e][before:]:
        o.data.transform(Matrix.Rotation(turn, 4, "Z"))
    origins[e] = m


origins = {}


# --- Materials ----------------------------------------------------------------

mats = {}


class Nodes:
    """Short words for building a material."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        c = self.t.nodes.new("ShaderNodeTexCoord")
        self.pos = c.outputs["Object"]

    def n(self, kind, **k):
        x = self.t.nodes.new("ShaderNode" + kind)
        for a, b in k.items():
            setattr(x, a, b)
        return x

    def put(self, sock, v):
        if hasattr(v, "is_linked"):
            self.t.links.new(v, sock)
        else:
            sock.default_value = v

    def f(self, op, a, b=0.0, c=0.0):
        x = self.n("Math", operation=op)
        self.put(x.inputs[0], a)
        self.put(x.inputs[1], b)
        self.put(x.inputs[2], c)
        return x.outputs[0]

    def mix(self, fac, a, b, mode="MIX"):
        x = self.n("Mix", data_type="RGBA", blend_type=mode)
        self.put(x.inputs[0], fac)
        self.put(x.inputs[6], a)
        self.put(x.inputs[7], b)
        return x.outputs[2]

    def noise(self, scale, detail=4, rough=0.55, stretch=None, dist=0.0):
        x = self.n("TexNoise")
        p = self.pos
        if stretch:
            m = self.n("Mapping")
            m.inputs["Scale"].default_value = stretch
            m.inputs["Rotation"].default_value = (0.4, 0.3, 0.7)
            self.put(m.inputs[0], p)
            p = m.outputs[0]
        self.put(x.inputs["Vector"], p)
        x.inputs["Scale"].default_value = scale
        x.inputs["Detail"].default_value = detail
        x.inputs["Roughness"].default_value = rough
        x.inputs["Distortion"].default_value = dist
        return x.outputs[0]

    def cells(self, scale, feature="F1", out=0, stretch=None):
        x = self.n("TexVoronoi", feature=feature)
        p = self.pos
        if stretch:
            m = self.n("Mapping")
            m.inputs["Scale"].default_value = stretch
            self.put(m.inputs[0], p)
            p = m.outputs[0]
        self.put(x.inputs["Vector"], p)
        x.inputs["Scale"].default_value = scale
        return x.outputs[out]

    def ramp(self, v, lo, hi):
        x = self.n("MapRange", clamp=True)
        self.put(x.inputs[0], v)
        x.inputs[1].default_value = lo
        x.inputs[2].default_value = hi
        return x.outputs[0]

    def axis(self, i):
        x = self.n("SeparateXYZ")
        self.put(x.inputs[0], self.pos)
        return x.outputs[i]

    def edge(self, r=0.035):
        """Worn where two faces meet."""
        b = self.n("Bevel", samples=6)
        b.inputs[0].default_value = r
        g = self.n("NewGeometry")
        d = self.n("VectorMath", operation="DOT_PRODUCT")
        self.put(d.inputs[0], b.outputs[0])
        self.put(d.inputs[1], g.outputs["Normal"])
        return self.f("SUBTRACT", 1.0, d.outputs["Value"])

    def hollow(self, r=0.25):
        a = self.n("AmbientOcclusion", samples=8)
        a.inputs["Distance"].default_value = r
        return self.f("SUBTRACT", 1.0, a.outputs["AO"])

    def bump(self, height, strength=0.3, dist=0.02, bevel=0.018):
        x = self.n("Bump")
        x.inputs["Strength"].default_value = strength
        x.inputs["Distance"].default_value = dist
        self.put(x.inputs["Height"], height)
        if bevel:
            b = self.n("Bevel", samples=6)
            b.inputs[0].default_value = bevel
            self.put(x.inputs["Normal"], b.outputs[0])
        return x.outputs[0]

    def done(self, color, rough, metal=0.0, normal=None):
        out = self.n("OutputMaterial")
        bsdf = self.n("BsdfPrincipled")
        self.put(bsdf.inputs["Base Color"], color)
        self.put(bsdf.inputs["Roughness"], rough)
        self.put(bsdf.inputs["Metallic"], metal)
        if normal is not None:
            self.put(bsdf.inputs["Normal"], normal)
        self.t.links.new(bsdf.outputs[0], out.inputs[0])
        self.m["ready"] = True
        self.sock = dict(color=color, rough=rough, metal=metal)
        mats[self.m.name] = self
        return self.m


def tin(name, color, bands=(), wear=1.0, lines=None, dents=0.5, gloss=0.3):
    """Lithographed tin: glossy printed paint, chipped to bare metal on the edges,
    scratched, a little rust where it has sat in water.
    bands: (axis, from, to, colour). lines: (axis, every, depth, colour) seams or planks."""
    s = Nodes(name)
    c = lin(color)
    for ax, lo, hi, col in bands:
        v = s.axis(ax)
        inside = s.f("MULTIPLY", s.ramp(v, lo - 0.004, lo + 0.004), s.f("SUBTRACT", 1.0, s.ramp(v, hi - 0.004, hi + 0.004)))
        c = s.mix(inside, c, lin(col))
    height = s.f("MULTIPLY", s.noise(3.2, 2), 0.7 * dents)
    if lines:
        ax, every, depth, col = lines
        v = s.f("ABSOLUTE", s.f("SUBTRACT", s.f("FRACT", s.f("DIVIDE", s.axis(ax), every)), 0.5))
        gap = s.f("SUBTRACT", 1.0, s.ramp(v, 0.0, 0.07))
        c = s.mix(s.f("MULTIPLY", gap, 0.8), c, lin(col))
        height = s.f("SUBTRACT", height, s.f("MULTIPLY", gap, depth))
    # Print fades and yellows unevenly.
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(1.7, 5), 0.42, 0.75), 0.22), c, lin("#d8c9a0"), "MULTIPLY")
    grime = s.f("MULTIPLY", s.ramp(s.hollow(0.16), 0.25, 0.85), s.ramp(s.noise(7, 5), 0.25, 0.7))
    c = s.mix(s.f("MULTIPLY", grime, 0.62), c, lin("#33271b"))
    edge = s.ramp(s.f("ADD", s.f("MULTIPLY", s.edge(), 2.6), s.f("MULTIPLY", s.noise(11, 6, 0.65), 0.55)), 0.62 - 0.12 * wear, 0.7 - 0.1 * wear)
    scratch = s.f("MULTIPLY", s.ramp(s.noise(5, 3, 0.6, stretch=(26, 1.2, 2.0)), 0.7 - 0.03 * wear, 0.725 - 0.03 * wear), s.ramp(s.noise(2.1, 2), 0.45, 0.6))
    chip = s.ramp(s.noise(9, 7, 0.7), 0.71 - 0.025 * wear, 0.725 - 0.025 * wear)
    bare = s.f("MINIMUM", 1.0, s.f("ADD", edge, s.f("ADD", s.f("MULTIPLY", scratch, 0.8), chip)))
    metal_c = s.mix(s.ramp(s.noise(14, 5), 0.45, 0.62), lin("#b7b2a6"), lin("#7d6a55"))
    rust = s.f("MULTIPLY", s.ramp(s.noise(8, 6, 0.7), 0.5, 0.62), s.f("SUBTRACT", 1.0, s.ramp(s.axis(2), -0.1, 0.25)))
    metal_c = s.mix(rust, metal_c, lin("#6e3a1c"))
    c = s.mix(bare, c, metal_c)
    rough = s.f("ADD", s.f("ADD", gloss, s.f("MULTIPLY", s.noise(6, 5), 0.16)), s.f("ADD", s.f("MULTIPLY", bare, 0.16), s.f("MULTIPLY", grime, 0.3)))
    metal = s.f("MULTIPLY", bare, s.f("SUBTRACT", 0.95, s.f("MULTIPLY", rust, 0.8)))
    height = s.f("SUBTRACT", height, s.f("MULTIPLY", bare, 0.09))
    return s.done(c, rough, metal, s.bump(height, 0.55, 0.035))


def metal(name, color, rough=0.28, tarnish="#4a3a22", amount=0.6, scale=1.0):
    s = Nodes(name)
    dirt = s.f("MULTIPLY", s.ramp(s.f("ADD", s.hollow(0.12), s.f("MULTIPLY", s.noise(7 * scale, 6), 0.6)), 0.4, 1.0), amount)
    c = s.mix(dirt, lin(color), lin(tarnish))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(3 * scale, 4), 0.4, 0.7), 0.3), c, lin(tarnish), "OVERLAY")
    r = s.f("ADD", rough, s.f("ADD", s.f("MULTIPLY", dirt, 0.35), s.f("MULTIPLY", s.noise(9 * scale, 5), 0.15)))
    return s.done(c, r, s.f("SUBTRACT", 1.0, s.f("MULTIPLY", dirt, 0.5)), s.bump(s.noise(12 * scale, 5), 0.16, 0.02))


def plain(name, color, rough=0.5, bump=0.1, scale=12, vary=0.25, dark="#241c14", grime=0.5, metalness=0.0, detail=5):
    """Rubber, cloth, plastic, wax: one colour, uneven, dirty in the corners."""
    s = Nodes(name)
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(scale * 0.25, detail), 0.35, 0.7), vary), lin(color), lin(dark))
    g = s.f("MULTIPLY", s.ramp(s.hollow(0.18), 0.2, 0.9), grime)
    c = s.mix(g, c, lin(dark))
    r = s.f("ADD", rough - 0.06, s.f("MULTIPLY", s.noise(scale, detail), 0.16))
    return s.done(c, r, metalness, s.bump(s.noise(scale, detail, 0.65), bump * 2.2, 0.03))


def wood(name, color, dark, scale=1.0, along=1, rough=0.55, wear=0.4):
    """Grain runs along an axis."""
    s = Nodes(name)
    st = [22 * scale] * 3
    st[along] = 1.6 * scale
    grain = s.noise(1.0, 6, 0.6, dist=0.6)
    m = s.t.nodes.new("ShaderNodeMapping")
    m.inputs["Scale"].default_value = st
    s.put(m.inputs[0], s.pos)
    for x in s.t.nodes:
        if x.bl_idname == "ShaderNodeTexNoise":
            s.t.links.new(m.outputs[0], x.inputs["Vector"])
    fine = s.noise(30 * scale, 3)
    c = s.mix(s.ramp(grain, 0.35, 0.68), lin(color), lin(dark))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.hollow(0.15), 0.2, 0.8), 0.7), c, lin("#1d130b"))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.edge(0.04), 0.05, 0.3), wear), c, lin("#d9b98a"))
    h = s.f("ADD", s.f("MULTIPLY", grain, 0.7), s.f("MULTIPLY", fine, 0.3))
    return s.done(c, s.f("ADD", rough, s.f("MULTIPLY", grain, 0.15)), 0.0, s.bump(h, 0.4, 0.02))


def glass(name="glass"):
    s = Nodes(name)
    c = s.mix(s.ramp(s.noise(3, 3), 0.3, 0.7), lin("#16222a"), lin("#33464e"))
    return s.done(c, 0.08, 0.0, s.bump(s.noise(4, 2), 0.05, 0.02))


# --- Baking -------------------------------------------------------------------


def gather():
    """One object per node, its origin where the node turns."""
    out = []
    for name, objs in parts.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = name
        parts[name] = [o]
        m = origins.get(name)
        if m is not None:
            if isinstance(m, Matrix):
                if o.get("placed") is None:
                    o.matrix_world = m
            else:
                o.data.transform(Matrix.Translation(-Vector(m)))
                o.location = m
        out.append(o)
    bpy.context.view_layer.update()
    return out


def unwrap(objs, angle=62, margin=0.009, tiles=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.2, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(objs, out, name, size=1024, ao=24):
    """Write <name>_color, _orm (occlusion, roughness, metal) and _normal."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.render.bake.margin = 8
    used = {m.name for o in objs for m in o.data.materials}
    passes = {}
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    ems = {}
    for u in used:
        s = mats[u]
        im = s.n("TexImage")
        em = s.n("Emission")
        ems[u] = (s, im, em, next(x for x in s.t.nodes if x.bl_idname == "ShaderNodeOutputMaterial"), next(x for x in s.t.nodes if x.bl_idname == "ShaderNodeBsdfPrincipled"))

    def run(tag, kind, samples, srgb=False, what=None):
        img = bpy.data.images.new(f"{name}_{tag}", size, size, alpha=False, float_buffer=kind != "color")
        img.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
        for s, im, em, o, b in ems.values():
            im.image = img
            s.t.nodes.active = im
            if what:
                v = s.sock[what]
                if hasattr(v, "is_linked"):
                    s.t.links.new(v, em.inputs[0])
                else:
                    for l in list(em.inputs[0].links):
                        s.t.links.remove(l)
                    em.inputs[0].default_value = v if isinstance(v, tuple) else (v, v, v, 1)
                s.t.links.new(em.outputs[0], o.inputs[0])
            else:
                s.t.links.new(b.outputs[0], o.inputs[0])
        sc.cycles.samples = samples
        bpy.ops.object.bake(type=kind, margin=8, use_clear=True)
        a = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(a)
        passes[tag] = a.reshape(size, size, 4)[..., :3].copy()
        bpy.data.images.remove(img)

    run("color", "EMIT", 4, what="color")
    run("rough", "EMIT", 2, what="rough")
    run("metal", "EMIT", 2, what="metal")
    run("normal", "NORMAL", 6)
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.light_settings.distance = 2.5
    run("ao", "AO", ao)
    for u in ems.values():
        u[0].t.links.new(u[4].outputs[0], u[3].inputs[0])
    c = passes["color"]
    enc = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-8) ** (1 / 2.4) - 0.055)
    # A little of the shade goes into the colour, so cheap light still reads.
    occ = passes["ao"].mean(-1, keepdims=True)
    save(f"{out}/{name}_color.png", np.clip(enc * (0.45 + 0.55 * occ), 0, 1))
    orm = np.concatenate([occ, passes["rough"][..., :1], passes["metal"][..., :1]], -1)
    save(f"{out}/{name}_orm.png", np.clip(orm, 0, 1))
    save(f"{out}/{name}_normal.png", np.clip(passes["normal"], 0, 1))


def save(path, a):
    h, w = a.shape[:2]
    img = bpy.data.images.new("out", w, h, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    b = np.ones((h, w, 4), np.float32)
    b[..., :3] = a[..., :3]
    img.pixels.foreach_set(b.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def export(groups, path):
    """Each group of parts under one plain material named after its textures: the game puts those on."""
    bpy.ops.object.select_all(action="DESELECT")
    for name, objs in groups:
        m = bpy.data.materials.new(name)
        for o in objs:
            o.data.materials.clear()
            o.data.materials.append(m)
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_apply=True, export_materials="EXPORT", export_image_format="NONE", export_skins=True, export_animations=False, export_yup=True)


# Set by the word `shape` on the command line: only the models, for textures already baked.
SHAPE = "shape" in sys.argv


def make(name, build, out, size=1024, quick=False, big=()):
    """Build one toy, bake it, write it. Parts named in `big` get a set of textures of their own."""
    reset()
    origins.clear()
    build()
    objs = gather()
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs}
    print("##", name, sum(tris.values()), tris, flush=True)
    a = [o for o in objs if o.name in big]
    b = [o for o in objs if o.name not in big]
    groups = [(n, g) for n, g in ((f"{name}shell", a), (name, b)) if g]
    for n, g in groups:
        unwrap(g)
        if SHAPE:
            continue
        bake(g, out, n, size if not quick else 512, 24 if not quick else 6)
    export(groups, f"{out}/{name}.glb")

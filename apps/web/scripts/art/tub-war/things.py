"""Everything else on the water: the Duck, bath bombs, ice, the plug, shots,
the Leviathan, the crews and the dog.

  blender -b -P things.py -- <out folder> [quick] [things|whale|crew|dog ...]
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from scenery import lump

V = Vector


def melt(node, mat, blobs, voxel=0.08, smooth=6, faces=None, **k):
    """Blobs (centre, radii[, turn]) melted into one skin."""
    bm = bmesh.new()
    for b in blobs:
        c, r = b[0], b[1]
        r = r if isinstance(r, (tuple, list)) else (r, r, r)
        t = b[2] if len(b) > 2 else (0, 0, 0)
        g = bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1)
        m = Matrix.Translation(c) @ Matrix.Rotation(math.radians(t[2]), 4, "Z") @ Matrix.Rotation(math.radians(t[1]), 4, "Y") @ Matrix.Rotation(math.radians(t[0]), 4, "X") @ Matrix.Diagonal((*r, 1))
        bmesh.ops.transform(bm, matrix=m, verts=g["verts"])
    me = bpy.data.meshes.new("melt")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("melt", me)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    r = o.modifiers.new("r", "REMESH")
    r.mode = "VOXEL"
    r.voxel_size = voxel
    s = o.modifiers.new("s", "SMOOTH")
    s.iterations = smooth
    s.factor = 0.6
    if faces:
        d = o.modifiers.new("d", "DECIMATE")
        d.ratio = 1
        dg = bpy.context.evaluated_depsgraph_get()
        n = len(o.evaluated_get(dg).data.polygons)
        d.ratio = min(1, faces / (n * 2))
        d.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    bm.from_mesh(o.evaluated_get(dg).data)
    bpy.data.objects.remove(o)
    return add(node, bm, mat, angle=0, **k)


def things():
    rubber = Nodes("duck")
    s = rubber
    c = s.mix(s.ramp(s.noise(0.6, 4), 0.35, 0.7), lin("#f2b91d"), lin("#e59a0f"))
    line = s.f("SUBTRACT", 1.0, s.ramp(s.f("ABSOLUTE", s.axis(0)), 0.0, 0.03))
    grime = s.f("MULTIPLY", s.ramp(s.hollow(0.5), 0.2, 0.85), s.ramp(s.noise(2.5, 6), 0.3, 0.7))
    c = s.mix(s.f("MULTIPLY", grime, 0.7), c, lin("#7a4a12"))
    c = s.mix(s.f("MULTIPLY", s.f("SUBTRACT", 1.0, s.ramp(s.axis(2), -0.35, 0.35)), 0.35), c, lin("#8d7a3a"))
    yellow = s.done(c, s.f("ADD", 0.3, s.f("MULTIPLY", s.noise(4, 5), 0.18)), 0.0, s.bump(s.f("ADD", s.f("MULTIPLY", line, 0.12), s.f("MULTIPLY", s.noise(2.6, 5), 0.35)), 0.3, 0.06, 0))
    orange = plain("bill", "#dd5a1c", 0.34, 0.06, 5, 0.2, "#6d2408", 0.4)
    black = plain("eye", "#0c0b0b", 0.08, 0.0)
    white = plain("white", "#f0ece2", 0.2, 0.02)
    W = -0.4
    melt(
        "duck",
        yellow,
        [
            ((0, 0.25, 0.55 + W), (2.35, 2.75, 1.5)),
            ((0, -0.9, 0.95 + W), (1.85, 1.75, 1.6)),
            ((0, 2.2, 1.25 + W), (1.25, 1.35, 0.95), (28, 0, 0)),
            ((0, 2.95, 1.85 + W), (0.62, 0.7, 0.5), (38, 0, 0)),
            ((0, -1.15, 2.3 + W), (1.25, 1.2, 1.0)),
            ((0, -1.3, 3.75 + W), (1.62, 1.68, 1.55)),
            ((0, -0.85, 4.9 + W), (0.55, 0.62, 0.42)),
            ((2.05, 0.55, 1.35 + W), (0.55, 1.75, 0.9), (10, -14, 8)),
            ((-2.05, 0.55, 1.35 + W), (0.55, 1.75, 0.9), (10, 14, -8)),
            ((2.2, 1.9, 1.75 + W), (0.4, 0.75, 0.5), (28, -10, 6)),
            ((-2.2, 1.9, 1.75 + W), (0.4, 0.75, 0.5), (28, 10, -6)),
        ],
        0.13,
        9,
        5200,
    )
    melt("duck", orange, [((0, -3.05, 3.62 + W), (0.95, 0.85, 0.3), (-8, 0, 0)), ((0, -2.95, 3.28 + W), (0.72, 0.62, 0.2), (14, 0, 0)), ((0, -2.6, 3.5 + W), (0.85, 0.5, 0.42))], 0.075, 4, 1100)
    for sx in (-1, 1):
        ball("duck", white, (sx * 0.92, -2.42, 4.22 + W), 0.4, 14, (0.6, 0.7, 1.05))
        ball("duck", black, (sx * 1.0, -2.6, 4.24 + W), 0.29, 12, (0.6, 0.6, 1.05))
        ball("duck", white, (sx * 1.06, -2.8, 4.38 + W), 0.075, 7)
    # A bath bomb, pressed in two halves, petals in it.
    fizz = Nodes("fizz")
    s = fizz
    swirl = s.ramp(s.noise(1.6, 4, dist=2.2), 0.42, 0.56)
    c = s.mix(swirl, lin("#e07a9b"), lin("#f0dfe2"))
    fleck = s.f("SUBTRACT", 1.0, s.ramp(s.cells(7), 0.07, 0.11))
    c = s.mix(fleck, c, lin("#8d2c56"))
    grain = s.noise(22, 6, 0.75)
    c = s.mix(s.f("MULTIPLY", s.ramp(grain, 0.5, 0.75), 0.4), c, lin("#ffffff"))
    bomb = s.done(c, 0.92, 0.0, s.bump(s.f("SUBTRACT", s.f("MULTIPLY", grain, 0.9), s.f("MULTIPLY", s.ramp(s.noise(5, 6, 0.7), 0.6, 0.7), 0.7)), 0.8, 0.05))
    lathe("bomb", bomb, [(0, -0.56), (0.2, -0.53), (0.4, -0.41), (0.53, -0.22), (0.575, -0.05), (0.62, -0.03), (0.62, 0.03), (0.575, 0.05), (0.53, 0.22), (0.4, 0.41), (0.2, 0.53), (0, 0.56)], 26, at=(0, 0, 0.02), angle=50)
    # Ice, rounded by melting, cracked and cloudy in the middle.
    ice = Nodes("ice")
    s = ice
    crack = s.f("SUBTRACT", 1.0, s.ramp(s.cells(1.3, "DISTANCE_TO_EDGE"), 0.0, 0.03))
    c = s.mix(s.ramp(s.noise(1.5, 6), 0.4, 0.7), lin("#a9d3e2"), lin("#e4f2f5"))
    c = s.mix(s.f("MULTIPLY", crack, 0.7), c, lin("#ffffff"))
    icem = s.done(c, s.f("ADD", 0.06, s.f("MULTIPLY", crack, 0.25)), 0.0, s.bump(s.f("SUBTRACT", s.noise(1.4, 4), s.f("MULTIPLY", crack, 0.3)), 0.35, 0.09))
    o = box("ice", icem, (0, 0, -0.6), (1.85, 1.85, 1.75), 0.32, 4)
    from mathutils import noise as mn

    for v in o.data.vertices:
        v.co += V((mn.noise(v.co * 1.7), mn.noise(v.co * 1.7 + V((9, 0, 0))), mn.noise(v.co * 1.7 + V((0, 9, 0))))) * 0.09
    # The plug: black rubber, a brass ring.
    r = plain("plugrubber", "#232120", 0.6, 0.12, 8, 0.3, "#0a0908", 0.4)
    brass = metal("brass", "#c9983f", 0.25)
    lathe("plug", r, [(0, -0.3), (0.56, -0.3), (0.62, -0.05), (0.66, 0.1), (0.85, 0.12), (0.87, 0.2), (0.82, 0.27), (0.3, 0.3), (0.26, 0.38), (0, 0.4)], 28)
    tube("plug", brass, [(0.2 * math.cos(a), 0, 0.52 + 0.2 * math.sin(a)) for a in np.linspace(0, TAU, 17)[:-1]], 0.045, 7, closed=True)
    # A message in a bottle, corked.
    glassy = plain("bottleglass", "#2f7a52", 0.06, 0.02, 3, 0.35, "#0d2a1b", 0.3)
    corkm = plain("cork", "#b5854f", 0.85, 0.5, 22, 0.6, "#5e3c1c", 0.6)
    paper = plain("paper", "#e6d8b2", 0.8, 0.15, 7, 0.35, "#a98a55", 0.4)
    lathe("bottle", glassy, [(0, 1.6), (0.4, 1.58), (0.52, 1.5), (0.54, 1.2), (0.54, -0.2), (0.45, -0.6), (0.2, -0.95), (0.17, -1.4), (0.22, -1.42), (0.22, -1.52), (0.15, -1.54)], 22, axis="y", at=(0, 0, 0), cap=(True, True))
    for o in parts["bottle"]:
        for v in o.data.vertices:
            v.co.y *= -1
            v.co.y *= -1
    lathe("bottle", paper, [(0.545, 0.95), (0.55, 0.9), (0.55, 0.1), (0.545, 0.05)], 22, axis="y", cap=(False, False))
    lathe("bottle", corkm, [(0.14, -1.45), (0.17, -1.8), (0.15, -1.84), (0, -1.84)], 12, axis="y")
    # Shots.
    lathe("cork", corkm, [(0, -0.17), (0.095, -0.17), (0.105, -0.15), (0.14, 0.13), (0.13, 0.16), (0, 0.16)], 12, axis="y")
    pea = plain("peam", "#7fa04a", 0.6, 0.35, 16, 0.4, "#40561f", 0.2)
    ball("pea", pea, (0, 0, 0), 0.1, 10, (1, 1.05, 0.96))
    ball("drop", white, (0, 0, 0), 0.07, 8)
    tin_ = tin("torp", "#b43a28", [(1, -0.62, -0.4, "#e6c25a")], 1.2)
    lathe("torpedo", tin_, [(0, -0.62), (0.08, -0.58), (0.13, -0.42), (0.14, 0.2), (0.1, 0.45), (0.04, 0.56)], 14, axis="y")
    for i in range(4):
        a = i * TAU / 4
        box("torpedo", brass, (0.13 * math.cos(a), 0.46, 0.13 * math.sin(a)), (0.14, 0.14, 0.015), 0.005, 1, turn=(0, -math.degrees(a), 0))
    tube("link", brass, [(0.055 * math.cos(a), 0.075 * math.sin(a) * 1.25, 0) for a in np.linspace(0, TAU, 13)[:-1]], 0.016, 5, closed=True)
    # Spread them out, so baking one doesn't shade another.
    for i, n in enumerate(("duck", "bomb", "ice", "plug", "bottle", "cork", "pea", "drop", "torpedo", "link")):
        for o in parts[n]:
            o.data.transform(Matrix.Translation((i * 9, 0, 0)))
        origins[n] = (i * 9, 0, 0)


def whale():
    skin = tin("whale", "#2f5a68", [(2, -3, -0.55, "#d9cfb0")], 1.35, lines=(1, 0.92, 0.35, "#132a33"), dents=1.3, gloss=0.34)
    inside = plain("mouth", "#7c2218", 0.5, 0.2, 5, 0.35, "#2a0906", 0.7)
    brass = metal("brass", "#c08f3a", 0.28, amount=0.8)
    steel = metal("steel", "#a39e92", 0.35)
    lamp = tin("eye", "#ffc94a", wear=0.1, gloss=0.12)
    dark = plain("dark", "#121110", 0.3)
    wide = curve((-4.75, 0.7), (-4.3, 1.2), (-3.2, 1.55), (-1.5, 1.68), (0.4, 1.6), (1.8, 1.15), (3.0, 0.68), (4.4, 0.4))
    top = curve((-4.75, 0.55), (-4.3, 0.95), (-3.2, 1.3), (-1.5, 1.52), (0.4, 1.42), (1.8, 1.0), (3.0, 0.62), (4.4, 0.36))
    low = curve((-4.75, -0.75), (-4.0, -1.25), (-2.5, -1.55), (-0.5, -1.55), (1.0, -1.25), (2.2, -0.75), (3.2, -0.38), (4.4, -0.16))
    mouth = curve((-4.75, -0.28), (-3, -0.3), (-0.6, -0.12), (4.4, -0.1))

    def ring(y, a0, a1, n):
        out = []
        for i in range(n):
            a = a0 + (a1 - a0) * i / (n - 1)
            c, s = math.cos(a), math.sin(a)
            x = math.copysign(abs(c) ** 0.86, c) * wide(y)
            m = mouth(y)
            z = m + math.copysign(abs(s) ** 0.9, s) * ((top(y) - m) if s > 0 else (m - low(y)))
            out.append((x, y, z))
        return out

    back = np.linspace(-0.7, 2.35, 9)
    front = np.linspace(-4.75, -0.7, 12)
    loft("body", skin, [ring(y, 0, TAU * 29 / 30, 30) for y in back], cap=(True, True), angle=50)
    loft("body", skin, [ring(y, 0, math.pi, 18) for y in front], cap=(True, False), closed=False, angle=50)
    # Palate, with baleen of old combs.
    loft("body", inside, [[(x, y, mouth(y) + 0.04 + 0.3 * (1 - (x / wide(y)) ** 2) * (1 if y > -4.6 else 0)) for x in np.linspace(-wide(y), wide(y), 9)] for y in front], cap=(False, False), closed=False)
    for s in (-1, 1):
        for i in range(13):
            y = -4.3 + i * 0.27
            box("body", steel, (s * wide(y) * 0.93, y, mouth(y) - 0.12), (0.05, 0.14, 0.34), 0.012, 1)
    # Lips riveted on, seams riveted round.
    for s in (-1, 1):
        tube("body", brass, [(s * (wide(y) + 0.01), y, mouth(y) + 0.03) for y in np.linspace(-4.72, -0.6, 18)], 0.055, 6)
    pts, ns = [], []
    for y in np.arange(-3.68, 2.3, 0.92):
        for q in ring(y + 0.09, 0.1, math.pi - 0.1, 17):
            pts.append(q)
            ns.append((q[0], 0, q[2] + 0.2))
    rivets("body", steel, pts, 0.042, ns)
    # Eyes: round lamps with brass lids.
    for s in (-1, 1):
        y = -2.7
        at = V((s * (wide(y) - 0.12), y, 0.42))
        q = V((s, -0.35, 0.18)).to_track_quat("Z", "Y").to_matrix().to_4x4()
        for m, prof in ((brass, [(0.42, -0.1), (0.44, 0.08), (0.34, 0.16), (0.3, 0.1)]), (lamp, [(0.31, 0.06), (0.24, 0.17), (0, 0.23)]), (dark, [(0.13, 0.19), (0.1, 0.235), (0, 0.25)])):
            o = lathe("body", m, prof, 20, cap=(False, True))
            o.data.transform(Matrix.Translation(at) @ q)
        o = lathe("body", skin, [(0.46, -0.02), (0.47, 0.12), (0.33, 0.24), (0.0, 0.3)], 20, cap=(False, True))
        for v in o.data.vertices:
            pass
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < 0.06], context="VERTS")
        bm.to_mesh(o.data)
        bm.free()
        o.data.transform(Matrix.Translation(at) @ q @ Matrix.Rotation(math.radians(10 * s), 4, "Z"))
    # Blowhole and the great key.
    lathe("body", brass, [(0.3, 1.36), (0.32, 1.52), (0.22, 1.56), (0.18, 1.4)], 16, at=(0, -2.5, -0.04), cap=(False, True))
    lathe("body", brass, [(0.42, 1.3), (0.44, 1.5), (0.3, 1.56)], 18, at=(0, 0.1, -0.02))
    key("key", brass, (0, 0.1, 1.45), 1.35, "z")
    # Jaw: a scoop on a hinge, with cogs for teeth.
    ys = np.linspace(-4.75, -0.75, 12)
    loft("jaw", skin, [ring(y, math.pi, TAU, 18) for y in ys], cap=(True, True), closed=False, angle=50)
    loft("jaw", inside, [[(x, y, mouth(y) - 0.02 - 0.72 * (1 - (x / wide(y)) ** 2) ** 0.7 * min(1, (y + 4.8) * 1.6)) for x in np.linspace(-wide(y), wide(y), 9)] for y in ys], cap=(False, False), closed=False)
    for s in (-1, 1):
        tube("jaw", brass, [(s * (wide(y) + 0.005), y, mouth(y) - 0.035) for y in np.linspace(-4.72, -0.8, 18)], 0.05, 6)
        for i in range(9):
            y = -4.35 + i * 0.4
            lathe("jaw", steel, [(0.1, 0), (0.09, 0.12), (0.02, 0.34), (0, 0.35)], 7, at=(s * (wide(y) - 0.14), y, mouth(y) - 0.08), cap=(False, True))
        lathe("jaw", brass, [(0.26, -0.06), (0.28, 0.06), (0.1, 0.1), (0, 0.1)], 14, at=(s * 1.62, -0.72, -0.15), axis="x")
    melt("jaw", plain("tongue", "#c0503f", 0.45, 0.15, 6, 0.25, "#5a160e", 0.4), [((0, -2.6, -0.75), (0.7, 1.4, 0.22)), ((0, -3.7, -0.62), (0.52, 0.5, 0.17))], 0.1, 5, 500)
    origins["jaw"] = (0, -0.72, -0.15)
    # Fins.
    for s, n in ((1, "finL"), (-1, "finR")):
        rows = []
        for i in range(9):
            u = i / 8
            c = 0.62 * (1 - u) ** 0.55 * (1 + 0.5 * u) + 0.03
            x, y, z = s * (1.45 + 1.7 * u), -0.9 + 1.0 * u**1.3, -0.62 - 0.35 * u
            rows.append([(x, y + c * math.cos(a), z + 0.1 * (1 - 0.7 * u) * math.sin(a)) for a in np.linspace(0, TAU, 13)[:-1]])
        loft(n, skin, rows, angle=50)
        lathe(n, brass, [(0.3, -0.05), (0.32, 0.05), (0, 0.1)], 14, at=(s * 1.5, -0.9, -0.62), axis="x")
        origins[n] = (s * 1.45, -0.9, -0.62)
    # Tail in two joints, bellows between.
    leather = plain("leather", "#5b3a24", 0.8, 0.3, 14, 0.4, "#1e110a", 0.8)
    rows = []
    for i in range(9):
        y = 2.3 + i * 0.05
        k = 0.97 + (0.07 if i % 2 else -0.04)
        rows.append([(q[0] * k, y, mouth(y) + (q[2] - mouth(y)) * k) for q in ring(y, 0, TAU * 23 / 24, 24)])
    loft("body", leather, rows, cap=(False, True), angle=20)
    loft("tail", skin, [ring(y, 0, TAU * 23 / 24, 24) for y in np.linspace(2.66, 4.3, 6)], cap=(True, True), angle=50)
    origins["tail"] = (0, 2.5, 0.1)
    for s in (-1, 1):
        rows = []
        for i in range(10):
            u = i / 9
            c = 0.62 * (1 - u) ** 0.5 * (1 + 0.35 * u) + 0.02
            rows.append([(s * (0.02 + 1.95 * u), 4.65 + 0.95 * u**1.25 + c * math.cos(a), 0.12 + 0.13 * (1 - 0.75 * u) * math.sin(a) + 0.16 * u) for a in np.linspace(0, TAU, 13)[:-1]])
        loft("fluke", skin, rows, angle=50)
    lathe("fluke", brass, [(0.38, 4.12), (0.4, 4.24), (0.3, 4.32)], 16, axis="y", at=(0, 0, 0.1))
    origins["fluke"] = (0, 4.25, 0.1)


# --- Crews ----------------------------------------------------------------------

BONES = {
    "sailor": dict(hips=((0, 0, 0.3), None), chest=((0, 0, 0.42), "hips"), head=((0, 0, 0.68), "chest"), armL=((0.15, 0, 0.62), "chest"), armR=((-0.15, 0, 0.62), "chest")),
    "mouse": dict(hips=((0, 0, 0.2), None), chest=((0, 0, 0.34), "hips"), head=((0, -0.02, 0.56), "chest"), armL=((0.15, 0, 0.5), "chest"), armR=((-0.15, 0, 0.5), "chest"), tail=((0, 0.15, 0.2), "hips")),
}


def crew():
    navy = tin("navy", "#22365c", [(2, 0.405, 0.435, "#c9983f")], 1.0, gloss=0.35)
    cream = tin("trousers", "#e8dfc6", wear=1.0, gloss=0.38)
    face = tin("face", "#e8b48c", wear=0.5, gloss=0.3)
    white = tin("cap", "#f0ebdc", [(2, 0.86, 0.885, "#22365c")], 0.7)
    dark = plain("dark", "#14110f", 0.25)
    brass = metal("brass", "#c9983f", 0.25)
    red = tin("kerchief", "#b8331f", wear=0.6)
    P = "sailor@"
    for s in (-1, 1):
        lathe(P + "hips", cream, [(0.062, 0.05), (0.066, 0.3)], 9, at=(s * 0.068, 0, 0), cap=(True, True))
        ball(P + "hips", dark, (s * 0.068, -0.03, 0.035), 0.075, 9, (0.85, 1.25, 0.55))
    lathe(P + "hips", navy, [(0.13, 0.28), (0.145, 0.31), (0.14, 0.42)], 14, squash=(1, 0.8))
    lathe(P + "chest", navy, [(0.135, 0.41), (0.15, 0.48), (0.158, 0.58), (0.13, 0.655), (0.06, 0.69)], 14, squash=(1, 0.8))
    for z in (0.48, 0.55, 0.61):
        for s in (-1, 1):
            ball(P + "chest", brass, (s * 0.045, -0.118, z), 0.014, 6)
    lathe(P + "chest", red, [(0.075, 0.645), (0.095, 0.665), (0.07, 0.695)], 12, squash=(1, 0.9))
    for s, n in ((1, "armL"), (-1, "armR")):
        tube(P + n, navy, [(s * 0.16, 0, 0.64), (s * 0.19, 0, 0.56), (s * 0.2, -0.01, 0.42)], [0.052, 0.046, 0.04], 9)
        ball(P + n, face, (s * 0.2, -0.015, 0.385), 0.046, 8)
    ball(P + "head", face, (0, 0, 0.79), 0.115, 16, (0.95, 1, 1.05))
    ball(P + "head", face, (0, -0.115, 0.775), 0.026, 7)
    for s in (-1, 1):
        ball(P + "head", dark, (s * 0.042, -0.104, 0.81), 0.016, 7, (1, 0.5, 1.3))
        ball(P + "head", tin("cheek", "#d9805e", wear=0.2), (s * 0.066, -0.088, 0.765), 0.022, 7, (1, 0.4, 0.8))
        ball(P + "head", face, (s * 0.112, 0.0, 0.79), 0.026, 7, (0.6, 1, 1.2))
    tube(P + "head", dark, [(-0.04, -0.106, 0.745), (0, -0.114, 0.735), (0.04, -0.106, 0.745)], 0.007, 4)
    lathe(P + "head", white, [(0.112, 0.85), (0.13, 0.86), (0.128, 0.905), (0.1, 0.92), (0, 0.925)], 16)
    key(P + "chest", brass, (0, 0.11, 0.55), 0.13, "y")
    # Moves the key's parts into place, since it shares the chest.
    fix_key(P + "chest")
    # The mouse: grey tin, striped jersey, spotted head cloth.
    grey = tin("mouse", "#8b8680", wear=1.1, gloss=0.36)
    pink = plain("pink", "#d99a92", 0.5, 0.05)
    jersey = tin("jersey", "#e4d9be", [(2, z, z + 0.028, "#8c2a22") for z in (0.23, 0.29, 0.35, 0.41, 0.47)], 0.9)
    P = "mouse@"
    for s in (-1, 1):
        ball(P + "hips", grey, (s * 0.085, -0.05, 0.04), 0.075, 9, (0.85, 1.5, 0.55))
        lathe(P + "hips", grey, [(0.055, 0.05), (0.075, 0.2)], 9, at=(s * 0.08, 0, 0))
    ball(P + "hips", jersey, (0, 0.01, 0.25), 0.165, 14, (1, 0.95, 0.85))
    ball(P + "chest", jersey, (0, 0, 0.41), 0.155, 14, (1, 0.88, 1.0))
    for s, n in ((1, "armL"), (-1, "armR")):
        tube(P + n, grey, [(s * 0.15, 0, 0.51), (s * 0.2, -0.02, 0.43), (s * 0.21, -0.05, 0.33)], [0.045, 0.04, 0.032], 8)
        ball(P + n, pink, (s * 0.21, -0.06, 0.3), 0.038, 8)
    # Head: pointed nose, big ears, an eye patch.
    rows = [(0.02, -0.27), (0.05, -0.24), (0.085, -0.17), (0.13, -0.08), (0.145, 0.0), (0.12, 0.08), (0.05, 0.13)]
    lathe(P + "head", grey, rows, 16, at=(0, -0.02, 0.66), axis="y", squash=(1, 0.95))
    ball(P + "head", dark, (0, -0.3, 0.66), 0.032, 8)
    for s in (-1, 1):
        lathe(P + "head", grey, [(0.03, 0.03), (0.12, 0.018), (0.125, 0), (0.11, -0.012)], 16, at=(s * 0.13, 0.02, 0.8), axis="y")
        lathe(P + "head", pink, [(0.1, -0.008), (0.06, 0.004), (0, 0.008)], 16, at=(s * 0.13, 0.02, 0.8), axis="y")
        for k in (-1, 0, 1):
            tube(P + "head", dark, [(s * 0.05, -0.24, 0.65 + 0.012 * k), (s * 0.17, -0.25, 0.655 + 0.04 * k)], 0.004, 3)
    ball(P + "head", dark, (0.075, -0.135, 0.72), 0.028, 8)
    lathe(P + "head", dark, [(0.045, 0), (0.04, 0.012), (0, 0.014)], 10, at=(-0.078, -0.135, 0.715), tilt=(62, -28))
    tube(P + "head", dark, [(0.15 * math.cos(a), -0.02 + 0.13 * math.sin(a) * 1.0, 0.715 + 0.05 * math.cos(a)) for a in np.linspace(0, TAU, 17)[:-1]], 0.008, 4, closed=True)
    cloth = tin("bandana", "#a3241c", wear=0.5, gloss=0.6)
    lathe(P + "head", cloth, [(0.148, 0.0), (0.14, 0.05), (0.09, 0.1), (0, 0.115)], 16, at=(0, 0.01, 0.69), tilt=(8, 0))
    ball(P + "head", cloth, (0.02, 0.16, 0.7), 0.04, 8)
    tube(P + "tail", pink, [(0, 0.15, 0.2), (0, 0.3, 0.14), (0.05, 0.42, 0.2), (0.1, 0.48, 0.34)], [0.028, 0.022, 0.016, 0.008], 7)
    # Stand the mouse apart while baking.
    for n in list(parts):
        if n.startswith("mouse@"):
            for o in parts[n]:
                o.data.transform(Matrix.Translation((3, 0, 0)))


def fix_key(node):
    m = origins.pop(node)
    # key() added its last four pieces about the origin.
    for o in parts[node][-4:]:
        o.data.transform(m)


def rigged(name, build, out, size, quick, who, shift=None, soft=None):
    """Like make(), but parts named figure@bone end up as one skin per figure."""
    reset()
    origins.clear()
    build()
    objs = gather()
    print("##", name, sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons), flush=True)
    unwrap(objs)
    if not SHAPE:
        bake(objs, out, name, size if not quick else 512, 24 if not quick else 6)
    m = bpy.data.materials.new(name)
    keep = []
    teams = {fig: [o for o in objs if o.name.startswith(fig + "@")] for fig in who}
    for fig, bones in who.items():
        mine = teams[fig]
        for o in mine:
            o.data.transform(o.matrix_world)
            o.matrix_world = Matrix()
            if shift and fig in shift:
                o.data.transform(Matrix.Translation(-V(shift[fig])))
            o.data.materials.clear()
            o.data.materials.append(m)
            if not soft:
                g = o.vertex_groups.new(name=f"{fig}_{o.name.split('@')[1].split('.')[0]}")
                g.add(range(len(o.data.vertices)), 1, "REPLACE")
        bpy.ops.object.select_all(action="DESELECT")
        for o in mine:
            o.select_set(True)
        bpy.context.view_layer.objects.active = mine[0]
        if len(mine) > 1:
            bpy.ops.object.join()
        body = bpy.context.view_layer.objects.active
        body.name = fig + "_skin"
        ad = bpy.data.armatures.new(fig)
        arm = bpy.data.objects.new(fig, ad)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="EDIT")
        for b, (at, parent) in bones.items():
            e = ad.edit_bones.new(f"{fig}_{b}")
            e.head = at
            e.tail = V(at) + V((0, 0, 0.1 if not soft else 1))
            e.roll = 0
            if parent:
                e.parent = ad.edit_bones[f"{fig}_{parent}"]
        bpy.ops.object.mode_set(mode="OBJECT")
        if soft:
            soft(body, fig)
        body.parent = arm
        mod = body.modifiers.new("arm", "ARMATURE")
        mod.object = arm
        keep += [arm, body]
    bpy.ops.object.select_all(action="DESELECT")
    for o in keep:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f"{out}/{name}.glb", use_selection=True, export_apply=False, export_materials="EXPORT", export_image_format="NONE", export_skins=True, export_animations=False, export_yup=True)


# --- The dog --------------------------------------------------------------------

# He looks along -y. The rim of the pool is under his chin, the water in front.
DOG = dict(
    root=((0, 6, -2), None),
    neck=((0, 3.4, 1.6), "root"),
    head=((0, 0.9, 4.0), "neck"),
    jaw=((0, 0.35, 3.3), "head"),
    tongue=((0, -1.0, 2.9), "jaw"),
    earL=((1.35, 0.9, 4.9), "head"),
    earR=((-1.35, 0.9, 4.9), "head"),
    pawL=((2.1, 3.6, 0.6), "root"),
    pawR=((-2.1, 3.6, 0.6), "root"),
)


def dog():
    s = Nodes("fur")
    # Short hair: long thin noise, combed back.
    hair = s.noise(3.2, 5, 0.7, stretch=(16, 1.7, 13))
    fine = s.noise(8.0, 3, 0.7, stretch=(13, 1.2, 11))
    tone = s.ramp(s.noise(0.35, 4), 0.35, 0.7)
    c = s.mix(tone, lin("#a5692f"), lin("#7d4820"))
    c = s.mix(s.f("MULTIPLY", s.ramp(hair, 0.35, 0.7), 0.55), c, lin("#d19a5b"))
    c = s.mix(s.f("MULTIPLY", s.ramp(fine, 0.5, 0.75), 0.4), c, lin("#4a2810"))
    # Pale muzzle and chest, dark round the eyes.
    pale = s.f("MULTIPLY", s.ramp(s.f("MULTIPLY", s.axis(1), -1.0), 0.4, 1.7), s.f("SUBTRACT", 1.0, s.ramp(s.axis(2), 3.9, 4.6)))
    c = s.mix(s.f("MULTIPLY", pale, 0.75), c, lin("#e2c7a0"))
    blaze = s.f("SUBTRACT", 1.0, s.ramp(s.f("ABSOLUTE", s.f("ADD", s.axis(0), s.f("MULTIPLY", s.noise(1.2, 3), 0.25))), 0.2, 0.42))
    c = s.mix(s.f("MULTIPLY", s.f("MULTIPLY", blaze, s.ramp(s.axis(2), 3.8, 4.4)), 0.8), c, lin("#ecdcc0"))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.hollow(0.5), 0.35, 0.95), 0.7), c, lin("#2c170a"))
    fur = s.done(c, 0.78, 0.0, s.bump(s.f("ADD", s.f("MULTIPLY", hair, 0.7), s.f("MULTIPLY", fine, 0.5)), 0.8, 0.11, 0))
    nose = plain("nose", "#1a1413", 0.28, 0.4, 6, 0.3, "#050404", 0.4)
    lip = plain("lip", "#2b1a16", 0.35, 0.2, 5)
    eye = plain("eye", "#2a1408", 0.05, 0.0, 3, 0.3)
    white = plain("white", "#efe6d6", 0.1, 0.0)
    pink = plain("tongue", "#d9736d", 0.35, 0.25, 7, 0.25, "#8a332f", 0.3)
    tooth = plain("tooth", "#eee2c4", 0.25, 0.05)
    claw = plain("claw", "#2a211a", 0.35, 0.1)
    leather = plain("leather", "#8c2a1e", 0.55, 0.2, 8, 0.3, "#2e0b07", 0.6)
    brass = metal("brass", "#c9983f", 0.25)
    # Skull, cheeks, muzzle with a stop and flews; neck and shoulders behind the rim.
    melt(
        "dog@head",
        fur,
        [
            ((0, 0.9, 4.55), (1.55, 1.7, 1.35)),
            ((0, 0.2, 4.75), (1.25, 1.1, 0.95)),
            ((0.85, 0.35, 4.0), (0.85, 1.2, 0.95)),
            ((-0.85, 0.35, 4.0), (0.85, 1.2, 0.95)),
            ((0, -1.1, 4.05), (0.82, 1.35, 0.66)),
            ((0, -1.95, 4.0), (0.76, 0.72, 0.6)),
            ((0.42, -1.6, 3.72), (0.5, 0.95, 0.52)),
            ((-0.42, -1.6, 3.72), (0.5, 0.95, 0.52)),
            ((0.62, -0.25, 5.0), (0.42, 0.42, 0.3)),
            ((-0.62, -0.25, 5.0), (0.42, 0.42, 0.3)),
        ],
        0.12,
        5,
        3400,
    )
    melt("dog@jaw", fur, [((0, -0.4, 3.25), (0.75, 1.0, 0.4)), ((0, -1.35, 3.2), (0.52, 0.85, 0.27)), ((0, -1.9, 3.24), (0.4, 0.4, 0.22))], 0.09, 4, 800)
    melt("dog@jaw", lip, [((0, -1.0, 3.36), (0.62, 1.1, 0.17)), ((0, -1.85, 3.38), (0.42, 0.42, 0.13))], 0.08, 4, 420)
    melt("dog@neck", fur, [((0, 1.8, 3.6), (1.35, 1.35, 1.35)), ((0, 3.0, 2.4), (1.6, 1.6, 1.7)), ((0, 4.6, 0.6), (2.1, 2.1, 2.4)), ((0, 6.6, -0.4), (2.4, 2.6, 2.9))], 0.17, 6, 1700)
    # Collar with a tag.
    tube("dog@neck", leather, [(1.62 * math.cos(a), 2.75 + 1.1 * math.sin(a), 2.95 + 1.2 * math.sin(a)) for a in np.linspace(0, TAU, 25)[:-1]], 0.2, 7, closed=True)
    lathe("dog@neck", brass, [(0.36, -0.03), (0.38, 0.03), (0, 0.05)], 16, at=(0, 1.42, 1.35), axis="y")
    melt("dog@head", nose, [((0, -2.58, 4.18), (0.42, 0.3, 0.3)), ((0.2, -2.6, 4.08), (0.2, 0.2, 0.17)), ((-0.2, -2.6, 4.08), (0.2, 0.2, 0.17))], 0.05, 3, 500)
    for s_ in (-1, 1):
        # Set back under the brow, brown nearly to the rims, dark lids round them.
        ball("dog@head", eye, (s_ * 0.66, -0.5, 4.68), 0.31, 16)
        ball("dog@head", white, (s_ * 0.6, -0.8, 4.8), 0.05, 6)
        for up in (1, -1):
            pts = []
            for k in range(11):
                a = math.pi * k / 10
                pts.append((s_ * (0.67 - 0.33 * math.cos(a)), -0.6 - 0.1 * math.sin(a), 4.68 - 0.02 * math.cos(a) + up * 0.27 * math.sin(a)))
            tube("dog@head", lip, pts, [0.035 + 0.025 * math.sin(math.pi * k / 10) for k in range(11)], 6)
        melt("dog@head", fur, [((s_ * 0.62, -0.3, 5.12), (0.42, 0.34, 0.15), (14, s_ * -10, 0))], 0.07, 4, 220)
        lathe("dog@head", tooth, [(0.09, 0), (0.07, -0.18), (0, -0.42)], 8, at=(s_ * 0.44, -2.05, 3.6))
        melt("dog@ear" + ("L" if s_ > 0 else "R"), fur, [((s_ * 1.5, 0.85, 4.9), (0.35, 0.7, 0.45)), ((s_ * 1.85, 0.7, 4.3), (0.24, 0.82, 0.8), (0, s_ * -12, 0)), ((s_ * 1.95, 0.5, 3.6), (0.2, 0.66, 0.7), (0, s_ * -4, 0))], 0.1, 4, 620)
        n = "dog@paw" + ("L" if s_ > 0 else "R")
        melt(n, fur, [((s_ * 2.1, 3.6, 0.4), (0.95, 1.0, 1.4)), ((s_ * 2.1, 2.3, 0.75), (0.72, 1.5, 0.72)), ((s_ * 2.1, 0.7, 1.0), (0.72, 0.95, 0.52)), ((s_ * 2.1 + 0.42, 0.0, 0.95), (0.3, 0.46, 0.36)), ((s_ * 2.1 + 0.14, -0.14, 0.98), (0.29, 0.48, 0.38)), ((s_ * 2.1 - 0.14, -0.14, 0.98), (0.29, 0.48, 0.38)), ((s_ * 2.1 - 0.42, 0.0, 0.95), (0.3, 0.46, 0.36))], 0.1, 3, 1100)
        for k in (-0.42, -0.14, 0.14, 0.42):
            lathe(n, claw, [(0.09, 0.1), (0.075, -0.05), (0.01, -0.26)], 7, at=(s_ * 2.1 + k, -0.5 + abs(k) * 0.3, 0.92), axis="y")
    melt("dog@tongue", pink, [((0, -1.1, 3.42), (0.4, 0.75, 0.1)), ((0, -1.8, 3.38), (0.4, 0.5, 0.09)), ((0, -2.2, 3.2), (0.36, 0.34, 0.09), (35, 0, 0))], 0.06, 3, 600)


def dog_weights(body, fig):
    """Each vertex leans on the part it came from, softened near the joints."""
    names = list(DOG)
    groups = {n: body.vertex_groups.new(name=f"{fig}_{n}") for n in names if f"{fig}_{n}" not in body.vertex_groups}
    for v in body.data.vertices:
        p = v.co
        part = names[int(body.data.attributes["part"].data[v.index].value)]
        w = {part: 1.0}
        if part == "neck":
            # From the shoulders (still) up to the skull (moves with the head).
            t = min(max((p.y - 1.4) / 4.6, 0), 1)
            up = max(0, 1 - t * 2.2) * 0.75
            still = max(0, t * 1.7 - 0.7)
            w = {"head": up, "root": still, "neck": max(0, 1 - up - still)}
        elif part.startswith("paw"):
            t = min(max((p.y - 2.6) / 1.4, 0), 1)
            w = {part: 1 - t, "root": t}
        for n, a in w.items():
            if a > 0.001:
                body.vertex_groups[f"{fig}_{n}"].add([v.index], a, "REPLACE")


def tag_dog():
    names = list(DOG)
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and o.name.startswith("dog@"):
            a = o.data.attributes.new("part", "INT", "POINT")
            k = names.index(o.name.split("@")[1].split(".")[0])
            a.data.foreach_set("value", [k] * len(o.data.vertices))


def dog_built():
    dog()
    tag_dog()


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    out = args[0]
    quick = "quick" in args
    want = [a for a in args[1:] if a not in ("quick", "shape")] or ["things", "whale", "crew", "dog"]
    os.makedirs(out, exist_ok=True)
    if "things" in want:
        make("things", things, out, 1024, quick)
    if "whale" in want:
        make("whale", whale, out, 1024, quick)
    if "crew" in want:
        rigged("crew", crew, out, 1024, quick, BONES, {"mouse": (3, 0, 0)})
    if "dog" in want:
        rigged("dog", dog_built, out, 1024, quick, {"dog": DOG}, soft=dog_weights)

"""The six waters and what stands round them.

  blender -b -P scenery.py -- <out folder> [quick] [name ...]

Basins follow packages/tub-war/src/places.ts exactly: what a ship bumps into
is what you see. Things that ships run aground on are modelled one unit
across, their tops at 0 and feet at -1; the game sizes them.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

V = Vector
PLACES = dict(
    bath=dict(hx=7.4, hz=16.6, deep=3.4, corner=5.6, bend=2.2),
    sink=dict(hx=8.4, hz=13, deep=3, corner=1.8, bend=1),
    pool=dict(hx=9.6, hz=13, deep=2.6, corner=9.4, bend=0.8),
    barrel=dict(hx=9, hz=9, deep=5, corner=9, bend=0.8),
    fountain=dict(hx=11.4, hz=11.4, deep=2, corner=11.4, bend=0.8, post=2.7),
)


def outline(p, d, n=96, y=0.0):
    """The rim moved in by d, as points in Blender's axes."""
    hx, hz = p["hx"], p["hz"]
    r = min(p["corner"], hx, hz)
    # The same share of points on each side and corner whatever the inset, so rings line up.
    straight, turn = [2 * (hz - r), 2 * (hx - r)], math.pi / 2 * r
    total = 2 * sum(straight) + 4 * turn
    out = []
    corners = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    r2 = max(r - d, 0.02)
    sx, sz = max(hx - d - r2, 0), max(hz - d - r2, 0)
    for q, (cx, cz) in enumerate(corners):
        # The straight run that leads into this corner, then the corner.
        run = straight[q % 2]
        m = max(1, round(n * run / total)) if run > 0.05 else 0
        a0 = q * math.pi / 2
        px, pz = corners[q - 1]
        x0, z0 = px * sx + r2 * math.cos(a0), pz * sz + r2 * math.sin(a0)
        x1, z1 = cx * sx + r2 * math.cos(a0), cz * sz + r2 * math.sin(a0)
        for i in range(m):
            t = i / m
            out.append((x0 + (x1 - x0) * t, z0 + (z1 - z0) * t))
        k = max(3, round(n * turn / total))
        for i in range(k):
            a = a0 + math.pi / 2 * i / k
            out.append((cx * sx + r2 * math.cos(a), cz * sz + r2 * math.sin(a)))
    return [V((x, -z, y)) for x, z in out]


def inner(p, wall_top, steps=9):
    """Rings from the middle of the floor up to the top of the wall: (inset, height)."""
    b, deep = p["bend"], p["deep"]
    out = [(min(p["hx"], p["hz"]) * 0.62, -deep)] if not p.get("post") else []
    for i in range(steps + 1):
        d = b * (1 - i / steps)
        t = d / b
        out.append((d, -deep + (1 - math.sqrt(max(0, 1 - (1 - t) ** 2))) * deep * 0.62))
    out += [(0, -0.2 * deep), (0, 0.0), (0, wall_top)]
    return out


def shell(node, mat, p, prof, n=96, cap=True, **k):
    return loft(node, mat, [outline(p, d, n, y) for d, y in prof], cap=(cap, False), **k)


def G(x, y, z):
    """The game's axes to Blender's."""
    return (x, -z, y)


def apart(*names):
    """Stand these well clear while baking, so nothing darkens anything else. The game puts them where they go."""
    for i, n in enumerate(names):
        at = (90 + i * 12, 0, 0)
        for o in parts[n]:
            o.data.transform(Matrix.Translation(at))
        origins[n] = at


def noise3(p, seed=0):
    from mathutils import noise as mn

    return mn.fractal(V(p) + V((seed * 7.3, seed * 3.1, seed)), 0.8, 2.1, 5)


def lump(node, mat, at, r, squash, seed, sub=4, rough=0.35, thin=1.0, **k):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    from mathutils import noise as mn

    rng = np.random.default_rng(int(seed) + 3)
    # Broken faces: flat cuts at random, then weather over them.
    cuts = [(V(rng.normal(size=3)).normalized(), rng.uniform(0.68, 0.98)) for _ in range(16)]
    for v in bm.verts:
        d = v.co.normalized()
        f = 1 + rough * 0.6 * mn.fractal(d * 1.1 + V((seed, seed * 2, 0)), 0.9, 2.0, 3)
        for n, h in cuts:
            q = d.dot(n)
            if q > 0.05:
                f = min(f, h / q)
        f *= 1 + 0.07 * mn.fractal(d * 4.5 + V((seed, 0, seed)), 0.9, 2.0, 4)
        v.co = V((d.x * squash[0], d.y * squash[1], d.z * squash[2])) * r * f + V(at)
    if thin < 1:
        bmesh.ops.triangulate(bm, faces=bm.faces)
        me = bpy.data.meshes.new("t")
        bm.to_mesh(me)
        o = bpy.data.objects.new("t", me)
        bpy.context.scene.collection.objects.link(o)
        m = o.modifiers.new("d", "DECIMATE")
        m.ratio = thin
        bm.free()
        bm = bmesh.new()
        bm.from_mesh(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
        bpy.data.objects.remove(o)
    return add(node, bm, mat, **k)


def enamel(name="enamel", color="#eef0ea", stain=0.35):
    s = Nodes(name)
    c = lin(color)
    line = s.f("SUBTRACT", 1.0, s.ramp(s.f("ABSOLUTE", s.f("SUBTRACT", s.axis(2), s.f("ADD", 0.12, s.f("MULTIPLY", s.noise(0.6, 3), 0.12)))), 0.0, 0.22))
    c = s.mix(s.f("MULTIPLY", line, stain * 0.6), c, lin("#b8b093"))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(0.5, 6), 0.45, 0.75), stain * 0.5), c, lin("#c9c3ae"))
    chip = s.f("MULTIPLY", s.ramp(s.noise(3.1, 7, 0.7), 0.76, 0.775), s.ramp(s.axis(2), 0.8, 1.2))
    c = s.mix(chip, c, lin("#2a2622"))
    return s.done(c, s.f("ADD", 0.09, s.f("ADD", s.f("MULTIPLY", s.noise(2, 5), 0.1), s.f("MULTIPLY", chip, 0.5))), 0.0, s.bump(s.f("SUBTRACT", s.f("MULTIPLY", s.noise(0.9, 3), 0.5), chip), 0.12, 0.05, 0.03))


def tiles(name, color, grout, size, axes=(0, 2), gloss=0.12):
    s = Nodes(name)
    gap = 0.0
    ids = []
    for ax in axes:
        v = s.f("DIVIDE", s.axis(ax), size)
        ids.append(s.f("FLOOR", v))
        g = s.f("ABSOLUTE", s.f("SUBTRACT", s.f("FRACT", v), 0.5))
        gap = s.f("MAXIMUM", gap, s.ramp(g, 0.465, 0.485))
    cv = s.n("CombineXYZ")
    s.put(cv.inputs[0], ids[0])
    s.put(cv.inputs[1], ids[1])
    wn = s.n("TexWhiteNoise")
    s.put(wn.inputs[0], cv.outputs[0])
    c = s.mix(s.f("MULTIPLY", wn.outputs["Value"], 0.35), lin(color), lin("#cfd6cf"), "MULTIPLY")
    c = s.mix(gap, c, lin(grout))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(0.7, 5), 0.45, 0.75), 0.25), c, lin("#a39a80"), "MULTIPLY")
    h = s.f("SUBTRACT", s.f("MULTIPLY", s.noise(0.8, 2), 0.35), gap)
    return s.done(c, s.f("ADD", gloss, s.f("MULTIPLY", gap, 0.6)), 0.0, s.bump(h, 0.5, 0.05, 0.02))


def sponge_mat(name, color, dark, scale=5.0):
    s = Nodes(name)
    a = s.ramp(s.cells(scale), 0.12, 0.36)
    b = s.ramp(s.cells(scale * 2.6), 0.1, 0.4)
    h = s.f("ADD", s.f("MULTIPLY", a, 0.7), s.f("MULTIPLY", b, 0.4))
    c = s.mix(s.f("SUBTRACT", 1.0, s.f("MULTIPLY", h, 0.95)), lin(color), lin(dark))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(0.9, 4), 0.4, 0.7), 0.3), c, lin(dark))
    return s.done(c, 0.86, 0.0, s.bump(h, 1.0, 0.12, 0))


def tap(node, m, at, turn=0, reach=1.6, high=2.2, hot=None):
    """A heavy bath tap: pillar, spout, cross head with a china button."""
    x, y, z = at
    before = len(parts.get(node, []))
    lathe(node, m, [(0.62, 0), (0.62, 0.12), (0.42, 0.2), (0.36, 0.9), (0.44, 1.0), (0.44, 1.35), (0.3, 1.5), (0.24, 1.9), (0.3, 1.95), (0.3, 2.1), (0.12, 2.16)], 20)
    tube(node, m, [(0, 0, 1.15), (0, -reach * 0.5, 1.3), (0, -reach * 0.85, 1.2), (0, -reach, 0.85), (0, -reach, 0.6)], [0.3, 0.27, 0.27, 0.27, 0.29], 14, soft=4)
    for i in range(4):
        a = i * math.pi / 2 + 0.4
        tube(node, m, [(0, 0, 2.02), (0.5 * math.cos(a), 0.5 * math.sin(a), 2.02), (0.62 * math.cos(a), 0.62 * math.sin(a), 2.02)], [0.1, 0.09, 0.13], 9)
    ball(node, hot, (0, 0, 2.17), 0.17, 12, (1, 1, 0.4))
    t = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, "Z")
    for o in parts[node][before:]:
        o.data.transform(t)


def bath():
    p = PLACES["bath"]
    e = enamel()
    chrome = metal("chrome", "#d8dad8", 0.1, "#6e6a5c", 0.35, 0.3)
    red = plain("red", "#b9402f", 0.2, 0.02)
    blue = plain("blue", "#3d6a94", 0.2, 0.02)
    dark = plain("hole", "#0b0c0c", 0.6)
    prof = inner(p, 1.0) + [(-0.05, 1.25), (-0.22, 1.5), (-0.55, 1.68), (-0.95, 1.66), (-1.25, 1.42), (-1.3, 1.1), (-1.12, 0.85), (-0.85, 0.8), (-0.75, 0.2), (-0.5, -2.5), (0.6, -5)]
    shell("shell", e, p, prof)
    # Taps at the far end, plughole, overflow.
    tap("props", chrome, G(-2.0, 1.55, -17.3), 180, 2.0, hot=red)
    tap("props", chrome, G(2.0, 1.55, -17.3), 180, 2.0, hot=blue)
    for x, z in ((0, -12.6), (0, -9)):
        pass
    lathe("props", chrome, [(0.8, 0.0), (0.78, 0.04), (0.6, 0.02), (0.58, -0.08)], 24, at=G(0, -3.38, -12.6), cap=(False, False))
    lathe("props", dark, [(0.6, 0), (0, 0)], 24, at=G(0, -3.4, -12.6), cap=(False, True))
    for i in range(3):
        a = i * math.pi / 3
        tube("props", chrome, [G(0.6 * math.cos(a), -3.37, -12.6 + 0.6 * math.sin(a)), G(-0.6 * math.cos(a), -3.37, -12.6 - 0.6 * math.sin(a))], 0.045, 5)
    # Tiled wall with a ledge at the far end, and down one side.
    t = tiles("wall", "#a9c4bb", "#e2ddcd", 2.0)
    t2 = tiles("wall_side", "#a9c4bb", "#e2ddcd", 2.0, (1, 2))
    box("wall", t, G(0, 7.6, -19.9), (44, 0.4, 13.6), 0.02, 1)
    box("wall", t2, G(-12.4, 7.6, 0), (0.4, 44, 13.6), 0.02, 1)
    ledge = tin("ledge", "#eeeadd", wear=0.2)
    box("wall", ledge, G(0, 0.95, -19.2), (44, 1.9, 0.5), 0.12)
    box("wall", ledge, G(-10.9, 0.95, 0), (3.2, 44, 0.5), 0.12)
    band = tiles("band", "#2f5d62", "#e2ddcd", 0.5, gloss=0.1)
    box("wall", band, G(0, 5.2, -19.7), (44, 0.16, 0.5), 0.04, 1)
    # The pirates' soap dish, a nail brush, bottles, a candle, a flannel over the rim.
    china = plain("china", "#e9e4d6", 0.15, 0.03, 4, 0.1, "#a99c80", 0.4)
    dish = []
    rows = [[V((r * 1.7 * math.cos(a), r * math.sin(a), h)) + V(G(-6.2, 1.2, -19.0)) for a in np.linspace(0, TAU, 25)[:-1]] for r, h in ((0.5, 0), (0.62, 0.05), (0.95, 0.4), (1.02, 0.55), (0.96, 0.56), (0.7, 0.24), (0.1, 0.2))]
    loft("props", china, rows)
    soap = plain("soap", "#c98f9c", 0.3, 0.2, 3, 0.25, "#8c5664", 0.4)
    ball("props", soap, G(-6.2, 1.62, -19.0), 1, 20, (1.2, 0.72, 0.34))
    for x, h, r, col, cap in ((5.4, 3.6, 0.95, "#3f7f6b", "#e6d8a8"), (7.9, 4.6, 0.8, "#c98d2f", "#3a2a1c"), (9.9, 3.0, 1.0, "#93405a", "#ece4d6")):
        m = plain(f"bottle{x}", col, 0.16, 0.03, 3, 0.18, "#1b1712", 0.3)
        k = plain(f"cap{x}", cap, 0.35, 0.05)
        lab = plain(f"label{x}", "#e9dfc4", 0.6, 0.08, 6, 0.25, "#a68f5c", 0.3)
        lathe("props", m, [(r * 0.9, 0), (r, 0.12), (r, h * 0.7), (r * 0.8, h * 0.82), (r * 0.35, h * 0.88), (r * 0.35, h * 0.92)], 24, at=G(x, 1.2, -19.0), squash=(1, 0.62))
        lathe("props", lab, [(r * 1.012, h * 0.18), (r * 1.012, h * 0.58)], 24, at=G(x, 1.2, -19.0), squash=(1, 0.62), cap=(False, False))
        lathe("props", k, [(r * 0.42, h * 0.9), (r * 0.42, h * 1.05), (r * 0.36, h * 1.08)], 16, at=G(x, 1.2, -19.0), squash=(1, 0.8))
    wax = plain("wax", "#efe6d0", 0.4, 0.06, 5, 0.15, "#c9b283", 0.2)
    lathe("props", wax, [(0.7, 0), (0.68, 1.5), (0.6, 1.62), (0.3, 1.5), (0, 1.48)], 20, at=G(-10.8, 1.2, -8), cap=(True, True))
    lathe("props", china, [(1.1, 0), (1.25, 0.12), (1.2, 0.2), (0.8, 0.12)], 24, at=G(-10.8, 1.2, -8))
    cloth = Nodes("flannel")
    f = cloth
    c = f.mix(f.ramp(f.f("ABSOLUTE", f.f("SUBTRACT", f.f("FRACT", f.f("DIVIDE", f.axis(1), 1.1)), 0.5)), 0.3, 0.32), lin("#d9d2c0"), lin("#4c7a86"))
    flannel = f.done(c, 0.95, 0.0, f.bump(f.noise(16, 6, 0.7), 0.7, 0.05))
    rows = []
    for i in range(22):
        z = -1 + 5.2 * i / 21
        w = 0.05 * math.sin(z * 4.1) + 0.03 * math.sin(z * 9)
        rows.append([G(7.32 - w * 2, -0.9 - 0.1 * math.sin(z * 2), z), G(7.26 - w, 0.2, z), G(7.28, 1.25, z), G(7.6, 1.76, z), G(8.1, 1.84, z), G(8.66, 1.6, z), G(8.84 + w, 0.9, z), G(8.8 + w * 2, -1.2 + 0.1 * math.sin(z * 3), z)])
    loft("props", flannel, rows, cap=(False, False), closed=False, angle=0)
    # Things ships run aground on.
    sp = sponge_mat("sponge", "#d9b04c", "#7a5420")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=9, use_grid_fill=True)
    from mathutils import noise as mn

    for v in bm.verts:
        q = v.co.copy()
        k = max(abs(q.x), abs(q.y)) ** 8
        z = (q.z - 1) / 2
        r = 1 - 0.1 * (abs(q.x) ** 6) * (abs(q.y) ** 6) * 2 - 0.05 * max(0, z + 0.12) * 8 * k
        n = mn.noise(V((q.x * 3, q.y * 3, z * 3)))
        v.co = V((q.x * r + 0.04 * n, q.y * r + 0.05 * mn.noise(V((q.y * 4, z * 4, q.x * 4))), z - 0.02 * k + 0.02 * n))
    add("sponge", bm, sp, angle=0)


def sink():
    p = PLACES["sink"]
    e = enamel("fireclay", "#f1eee4", 0.5)
    chrome = metal("chrome", "#d8dad8", 0.1, "#6e6a5c", 0.35, 0.3)
    red = plain("red", "#b9402f", 0.2, 0.02)
    steel = metal("steel", "#c9c9c4", 0.18, "#5c5a52", 0.4, 0.5)
    dark = plain("hole", "#0b0c0c", 0.6)
    prof = inner(p, 1.3) + [(-0.05, 1.5), (-0.25, 1.68), (-0.6, 1.72), (-1.1, 1.72), (-1.3, 1.6), (-1.32, 1.3), (-1.3, -6)]
    shell("shell", e, p, prof)
    worktop = wood("worktop", "#9c6a3a", "#5e3b1d", 0.25, 0, 0.4, 0.2)
    # Worktop round the sink, in four planks.
    for at, size in ((G(0, 0.98, -20.2), (44, 11.8, 0.9)), (G(-15.9, 0.98, 6), (12.4, 40.6, 0.9)), (G(15.9, 0.98, 6), (12.4, 40.6, 0.9))):
        box("wall", worktop, at, size, 0.12, 2)
    t = tiles("wall", "#d8cfae", "#efe9da", 3.4)
    box("wall", t, G(0, 9, -26.4), (56, 0.5, 16), 0.02, 1)
    # One tall swan-neck tap over the middle of the far half, a cross head each side.
    for x, hot in ((-3.1, red), (3.1, plain("blue", "#3d6a94", 0.2, 0.02))):
        lathe("props", chrome, [(0.8, 0), (0.8, 0.16), (0.5, 0.3), (0.42, 1.0), (0.3, 1.3)], 20, at=G(x, 1.4, -15.6))
        for i in range(4):
            a = i * math.pi / 2 + 0.3
            tube("props", chrome, [G(x, 2.75, -15.6), G(x + 0.75 * math.cos(a), 2.75, -15.6 + 0.75 * math.sin(a))], [0.13, 0.16], 9)
        ball("props", hot, G(x, 2.92, -15.6), 0.22, 12, (1, 1, 0.4))
    tube("props", chrome, [G(-3.1, 1.95, -15.6), G(3.1, 1.95, -15.6)], 0.3, 12)
    # Overflow and plughole.
    lathe("props", chrome, [(0.95, 0), (0.93, 0.05), (0.7, 0.02), (0.68, -0.08)], 24, at=G(0, -2.98, 4), cap=(False, False))
    lathe("props", dark, [(0.7, 0), (0, 0)], 24, at=G(0, -3.0, 4), cap=(False, True))
    for i in range(5):
        x = (i - 2) * 0.62
        o = box("props", dark, G(x, 0.55, -12.98), (0.36, 0.06, 0.6), 0.02, 1)
        o = tube("props", chrome, [G(x + 0.24 * math.cos(a), 0.55 + 0.36 * math.sin(a), -12.95) for a in np.linspace(0, TAU, 15)[:-1]], 0.05, 6, closed=True)
    # Washing up liquid, a brush in a jar, a tea towel, a rack with plates.
    m = plain("liquid", "#3f8f4e", 0.12, 0.02, 3, 0.15, "#12301a", 0.3)
    lab = plain("label", "#efe3b8", 0.6, 0.08)
    capm = plain("cap", "#c9402c", 0.35, 0.05)
    lathe("props", m, [(1.0, 0), (1.12, 0.2), (1.12, 2.3), (0.95, 3.0), (0.9, 3.4), (0.4, 3.9), (0.4, 4.1)], 24, at=G(-7.6, 1.42, -17.4), squash=(1, 0.7))
    lathe("props", lab, [(1.135, 0.5), (1.135, 1.9)], 24, at=G(-7.6, 1.42, -17.4), squash=(1, 0.7), cap=(False, False))
    lathe("props", capm, [(0.46, 4.0), (0.46, 4.4), (0.2, 4.9), (0.16, 5.2), (0, 5.22)], 16, at=G(-7.6, 1.42, -17.4))
    jar = plain("jar", "#4a6f82", 0.2, 0.04, 3, 0.2, "#1b2a33", 0.4)
    lathe("props", jar, [(1.0, 0), (1.2, 0.2), (1.25, 1.9), (1.1, 2.1), (1.2, 2.2), (1.05, 2.2), (1.0, 1.4)], 24, at=G(8.4, 1.42, -17.6), cap=(True, True))
    stick = wood("handle", "#c79a5e", "#8d6238", 0.6, 2)
    tube("props", stick, [G(8.4, 2.2, -17.6), G(8.9, 5.0, -17.9), G(9.3, 7.0, -18.1)], [0.2, 0.24, 0.17], 9, soft=4)
    br = plain("bristle", "#d9c794", 0.9, 0.6, 20, 0.5, "#6b572f", 0.8)
    ball("props", br, G(9.45, 7.6, -18.2), 0.85, 14, (1, 0.6, 0.8))
    tube("props", steel, [G(7.8, 2.2, -17.4), G(7.4, 4.6, -17.4), G(7.3, 5.4, -17.4)], [0.12, 0.13, 0.1], 7, soft=4)
    ball("props", steel, G(7.25, 6.0, -17.4), 0.7, 14, (1, 0.25, 1.3))
    # Aground: a stack of plates, bowls, a mug. Tops at 0, feet at -1.
    white = plain("plate", "#ece8dc", 0.12, 0.03, 4, 0.08, "#9c917a", 0.45)
    blue = plain("glaze", "#365f86", 0.12, 0.03, 4, 0.2, "#152838", 0.35)
    for k in range(5):
        y = -1 + k * 0.19
        r = 1 - 0.02 * k
        m1 = (white, blue, white, white, blue)[k]
        lathe("plate", m1, [(0.5 * r, y), (0.55 * r, y + 0.02), (0.72 * r, y + 0.1), (0.99 * r, y + 0.2), (1.0 * r, y + 0.225), (0.97 * r, y + 0.235), (0.72 * r, y + 0.15), (0.5 * r, y + 0.09), (0, y + 0.085)], 40, at=((0.02 * math.sin(k * 2.3)), 0.02 * math.cos(k * 1.7), 0))
    for k in range(2):
        y = -1 + k * 0.3
        lathe("bowl", (blue, white)[k], [(0.42, y), (0.45, y + 0.08), (0.75, y + 0.25), (0.94, y + 0.52), (0.98, y + 0.68), (1.0, y + 0.7), (0.95, y + 0.7), (0.86, y + 0.45), (0.5, y + 0.16), (0, y + 0.12)], 36, at=(0.02 * k, 0, 0))
    lathe("cup", white, [(0.78, -1), (0.86, -0.98), (0.88, -0.9), (0.9, -0.05), (0.92, -0.01), (0.9, 0), (0.86, -0.01), (0.82, -0.08), (0.8, -0.85), (0, -0.88)], 32)
    lathe("cup", blue, [(0.905, -0.35), (0.91, -0.3), (0.91, -0.22), (0.905, -0.18)], 32, cap=(False, False))
    tube("cup", white, [(0.86, 0, -0.2), (1.2, 0, -0.18), (1.42, 0, -0.36), (1.38, 0, -0.62), (1.1, 0, -0.76), (0.84, 0, -0.78)], [0.11, 0.1, 0.1, 0.1, 0.1, 0.11], 9, soft=4)
    apart("plate", "bowl", "cup")


def pool():
    p = PLACES["pool"]
    a = plain("vinyl_blue", "#3a8fc0", 0.22, 0.05, 2, 0.12, "#123a56", 0.1)
    b = plain("vinyl_red", "#d9483a", 0.22, 0.05, 2, 0.12, "#561611", 0.35)
    y_ = plain("vinyl_yellow", "#efc13e", 0.22, 0.05, 2, 0.12, "#6b4e10", 0.35)
    s = Nodes("floor")
    c = lin("#58b3d6")
    fish = s.ramp(s.cells(0.42), 0.13, 0.15)
    ring = s.f("MULTIPLY", s.f("SUBTRACT", 1.0, s.ramp(s.cells(0.42), 0.26, 0.275)), s.ramp(s.cells(0.42), 0.21, 0.225))
    c = s.mix(s.f("SUBTRACT", 1.0, fish), c, lin("#f3d26a"))
    c = s.mix(ring, c, lin("#f4f1e6"))
    crease = s.f("SUBTRACT", 1.0, s.ramp(s.cells(0.7, "DISTANCE_TO_EDGE"), 0.0, 0.05))
    floor_ = s.done(c, 0.3, 0.0, s.bump(s.f("ADD", s.f("MULTIPLY", crease, 0.4), s.noise(1.4, 4)), 0.4, 0.08))
    prof = inner(p, -1.2)
    shell("shell", floor_, p, prof, 88)
    for k, (h, m) in enumerate(((-1.75, a), (-0.2, y_), (1.35, b))):
        r = 0.82
        pr = [(-r + 0.12 + r * math.cos(t) * 0.98, h + r * math.sin(t)) for t in np.linspace(0, TAU, 15)]
        o = shell("rings", m, p, pr, 88, cap=False)
        # Puckers along the seams.
        from mathutils import noise as mn

        for v in o.data.vertices:
            v.co.z += 0.03 * mn.noise(V((v.co.x * 2.2, v.co.y * 2.2, h)))
    valve = plain("valve", "#ece8dc", 0.4, 0.05)
    lathe("rings", valve, [(0.32, 0), (0.34, 0.08), (0.2, 0.12), (0.18, 0.42), (0.24, 0.46), (0.22, 0.55), (0, 0.56)], 16, at=G(6.6, 2.0, 8.2), tilt=(-20, 25))
    # A watering can and a ball on the lawn, a garden hose over the edge.
    can = tin("can", "#5b8a6a", wear=1.4, dents=1.0)
    x, z = -9.5, -14.6
    lathe("props", can, [(1.9, 0), (1.95, 0.15), (1.8, 3.4), (1.85, 3.5), (1.6, 3.55), (1.5, 3.0)], 24, at=G(x, -2.6, z))
    tube("props", can, [G(x + 1.6, -1.9, z), G(x + 3.0, -0.4, z), G(x + 4.0, 1.4, z)], [0.36, 0.26, 0.2], 10, soft=4)
    lathe("props", metal("rose", "#c9983f"), [(0.24, 0), (0.7, 0.5), (0.68, 0.56), (0, 0.66)], 18, at=G(x + 4.0, 1.35, z), tilt=(0, 40))
    tube("props", can, [G(x - 1.7, -1.6, z), G(x - 2.9, -0.2, z), G(x - 2.2, 1.2, z), G(x - 0.2, 1.6, z), G(x + 1.4, 1.0, z)], 0.17, 8, soft=4)
    hose = plain("hose", "#3f7a3c", 0.45, 0.06, 6, 0.2, "#12270f", 0.4)
    pts = [G(9.5 + 1.2 * math.sin(i * 0.5), -2.4 + 0.02 * i, -14 + i * 0.5) for i in range(8)] + [G(9.2, -0.6, -9.6), G(8.6, 1.6, -9.0), G(7.6, 2.45, -8.6), G(6.6, 1.9, -8.2), G(6.2, 0.9, -8.0)]
    tube("props", hose, pts, 0.24, 9, soft=4)
    lathe("props", metal("nozzle", "#c9983f"), [(0.27, -0.2), (0.3, 0.3), (0.22, 0.8), (0.16, 1.2), (0.1, 1.2)], 14, at=G(6.2, 1.0, -8.0), tilt=(160, 14))


def barrel():
    p = PLACES["barrel"]
    s = Nodes("staves")
    at = s.n("Math", operation="ARCTAN2")
    s.put(at.inputs[0], s.axis(1))
    s.put(at.inputs[1], s.axis(0))
    ang = s.f("MULTIPLY", at.outputs[0], 34 / TAU)
    gap = s.f("SUBTRACT", 1.0, s.ramp(s.f("ABSOLUTE", s.f("SUBTRACT", s.f("FRACT", ang), 0.5)), 0.0, 0.04))
    cv = s.n("CombineXYZ")
    s.put(cv.inputs[0], s.f("MULTIPLY", ang, 3.0))
    s.put(cv.inputs[1], s.f("MULTIPLY", s.axis(2), 0.35))
    s.put(cv.inputs[2], s.f("FLOOR", ang))
    nz = s.n("TexNoise")
    s.put(nz.inputs["Vector"], cv.outputs[0])
    nz.inputs["Scale"].default_value = 2.4
    nz.inputs["Detail"].default_value = 8
    c = s.mix(s.ramp(nz.outputs[0], 0.35, 0.7), lin("#7a5a3b"), lin("#38261a"))
    slime = s.f("MULTIPLY", s.f("SUBTRACT", 1.0, s.ramp(s.axis(2), -0.4, 0.9)), s.ramp(s.noise(1.3, 6), 0.3, 0.65))
    c = s.mix(s.f("MULTIPLY", slime, 0.75), c, lin("#3c4a24"))
    c = s.mix(gap, c, lin("#120c08"))
    m = s.done(c, s.f("SUBTRACT", 0.75, s.f("MULTIPLY", slime, 0.35)), 0.0, s.bump(s.f("SUBTRACT", nz.outputs[0], gap), 0.7, 0.09))
    iron = metal("iron", "#6a5f55", 0.55, "#5e2f16", 1.0, 0.4)
    prof = inner(p, 1.2) + [(-0.05, 1.45), (-0.2, 1.55), (-0.6, 1.55), (-0.75, 1.4), (-0.78, 0.8), (-1.1, -2), (-1.3, -6)]
    shell("shell", m, p, prof, 102)
    for h in (0.45, -2.4):
        shell("hoop", iron, p, [(-0.8, h - 0.35), (-0.92, h - 0.35), (-0.92, h + 0.35), (-0.78, h + 0.35)], 72, cap=False)
    # A gutter pipe that feeds it, leaves on the rim, a tin mug on a nail.
    pipe = tin("pipe", "#7f8d84", wear=1.6, dents=1.0)
    tube("props", pipe, [G(-3.5, 14, -13.2), G(-3.5, 6.8, -13.2), G(-3.2, 5.0, -12.6), G(-2.6, 3.6, -11.0), G(-2.4, 3.0, -9.7)], [0.95, 0.95, 0.95, 0.95, 1.0], 18, soft=4, cap=(True, False))
    for y in (7.2, 10.5):
        lathe("props", iron, [(1.0, -0.2), (1.08, -0.2), (1.08, 0.2), (1.0, 0.2)], 18, at=G(-3.5, y, -13.2))
    brick = tiles("brick", "#8f4a34", "#b3a58c", 1.6, gloss=0.75)
    box("wall", brick, G(0, 5, -15.2), (50, 1.0, 24), 0.02, 1)
    leaf = [plain("leaf0", "#8a5a22", 0.6, 0.2, 6, 0.5, "#3a2008", 0.2), plain("leaf1", "#6d7a2c", 0.6, 0.2, 6, 0.4, "#2a300c", 0.2)]
    rng = np.random.default_rng(4)
    for i in range(9):
        a = rng.uniform(0, TAU)
        L = rng.uniform(0.55, 0.95)
        t = rng.uniform(0, TAU)
        base = V(G(9.45 * math.cos(a), 1.6, 9.45 * math.sin(a)))
        rows = []
        for j in range(7):
            u = j / 6
            w = 0.3 * L * math.sin(math.pi * u ** 0.8) + 0.004
            z = 0.12 * math.sin(u * 3) + 0.05
            d, n = V((math.cos(t), math.sin(t), 0)), V((-math.sin(t), math.cos(t), 0))
            rows.append([base + d * (u - 0.5) * L * 2 + n * w + V((0, 0, z + 0.08)), base + d * (u - 0.5) * L * 2 + V((0, 0, z)), base + d * (u - 0.5) * L * 2 - n * w + V((0, 0, z + 0.08))])
        loft("props", leaf[i % 2], rows, cap=(False, False), closed=False, angle=0)


def carved(name, color, dark, moss=0.5):
    s = Nodes(name)
    n1 = s.noise(1.2, 8, 0.62)
    pit = s.ramp(s.noise(5, 8, 0.7), 0.6, 0.7)
    c = s.mix(s.ramp(n1, 0.35, 0.7), lin(color), lin(dark))
    g = s.f("MULTIPLY", s.ramp(s.hollow(0.6), 0.2, 0.8), 0.8)
    c = s.mix(g, c, lin("#2b2a22"))
    wet = s.f("SUBTRACT", 1.0, s.ramp(s.axis(2), -0.3, 0.55))
    c = s.mix(s.f("MULTIPLY", s.f("MULTIPLY", wet, s.ramp(s.noise(2.2, 6), 0.35, 0.6)), moss), c, lin("#33421f"))
    return s.done(c, 0.82, 0.0, s.bump(s.f("SUBTRACT", s.f("MULTIPLY", n1, 0.6), s.f("MULTIPLY", pit, 0.5)), 0.8, 0.09, 0.05))


def fountain():
    p = PLACES["fountain"]
    m = carved("stone", "#a89c86", "#6d6352")
    s = Nodes("mosaic")
    r = s.n("VectorMath", operation="LENGTH")
    sx = s.n("CombineXYZ")
    s.put(sx.inputs[0], s.axis(0))
    s.put(sx.inputs[1], s.axis(1))
    s.put(r.inputs[0], sx.outputs[0])
    d = r.outputs["Value"]
    band = s.ramp(s.f("SINE", s.f("MULTIPLY", d, 1.9)), -0.1, 0.1)
    tess = s.f("SUBTRACT", 1.0, s.ramp(s.cells(3.2, "DISTANCE_TO_EDGE"), 0.02, 0.06))
    c = s.mix(band, lin("#2f6a78"), lin("#c9b98f"))
    c = s.mix(0.35, c, s.mix(s.cells(3.2, "F1", 1), lin("#1d3c4a"), lin("#e2d6b0")))
    c = s.mix(tess, c, lin("#4c463a"))
    mosaic = s.done(c, 0.4, 0.0, s.bump(s.f("SUBTRACT", 0.0, tess), 0.6, 0.05))
    full = inner(p, 0.6)
    floor_ = [(8.7, -2.0), (5.5, -2.0), *full[:6]]
    shell("floor", mosaic, p, [(8.72, -2.0), (6, -2.0), (3, -2.0), (0.82, -2.0)], 80, cap=False)
    shell("shell", m, p, full[:-1] + [(0, 0.62), (0.12, 0.7), (0.14, 0.9), (0.0, 1.02), (-0.3, 1.1), (-1.3, 1.1), (-1.6, 1.02), (-1.7, 0.86), (-1.6, 0.7), (-1.45, 0.62), (-1.4, -1.2), (-1.8, -1.4), (-1.9, -2.6)], 96, cap=False)
    pave = tiles("paving", "#857a66", "#4d4638", 3.0, (0, 1), 0.7)
    lathe("ground", pave, [(12.8, -2.5), (40, -2.5)], 40, cap=(False, False))
    # Pedestal, three basins, and a heron with her beak up.
    lathe("statue", m, [(2.7, -2.1), (2.7, 0.35), (2.85, 0.5), (2.85, 0.75), (2.6, 0.85), (2.3, 0.9), (1.7, 1.15), (1.2, 1.7), (1.0, 2.6), (1.05, 3.0), (1.5, 3.25), (2.3, 3.55), (2.55, 3.85), (2.5, 3.98), (2.2, 3.9), (1.2, 3.6), (0.7, 3.62), (0.62, 4.1)], 44, cap=(False, True))
    for i in range(8):
        a = TAU * i / 8 + 0.2
        lump("statue", m, (2.4 * math.cos(a), 2.4 * math.sin(a), 0.9), 0.34, (1, 1, 0.7), i, 2, 0.4)
    bronze = metal("bronze", "#6d6a48", 0.42, "#2f5a50", 0.95, 0.6)
    # Heron.
    prof = [(0.05, 0), (0.42, 0.35), (0.62, 0.9), (0.6, 1.35), (0.4, 1.75), (0.2, 2.0)]
    rings = []
    for i, (r_, h) in enumerate(prof):
        cx = -0.35 + 0.34 * h * 0.6
        rings.append([(r_ * 0.8 * math.cos(a), -(cx + r_ * 0.9 * math.sin(a)) * 1.0, 5.5 + h) for a in np.linspace(0, TAU, 17)[:-1]])
    loft("statue", bronze, rings)
    tube("statue", bronze, [(0, 0.0, 7.3), (0, -0.42, 7.9), (0, -0.3, 8.6), (0, 0.0, 9.1), (0, -0.05, 9.7), (0, -0.25, 10.05)], [0.24, 0.17, 0.14, 0.13, 0.15, 0.17], 12, soft=4)
    ball("statue", bronze, (0, -0.32, 10.12), 0.24, 14, (0.8, 1.3, 0.8))
    tube("statue", bronze, [(0, -0.5, 10.2), (0, -0.95, 10.9), (0, -1.2, 11.35)], [0.12, 0.06, 0.02], 8)
    tube("statue", bronze, [(0, 0.05, 10.2), (0, 0.4, 10.05), (0, 0.75, 9.75)], [0.05, 0.035, 0.012], 6)
    for sx_, ky in ((-0.16, 0), (0.16, 0.3)):
        tube("statue", bronze, [(sx_, 0.05, 6.0), (sx_, 0.12 + ky, 5.0), (sx_, 0.0, 4.05)], [0.13, 0.075, 0.07], 8, soft=4)
        for k in (-0.5, 0, 0.5):
            tube("statue", bronze, [(sx_, 0, 4.08), (sx_ + 0.3 * math.sin(k), -0.34 * math.cos(k), 4.04)], [0.06, 0.025], 5)
    for s_ in (-1, 1):
        rows = []
        for i in range(8):
            u = i / 7
            w = 0.5 * math.sin(math.pi * (0.15 + 0.8 * u) ** 1.1)
            rows.append([(s_ * (0.46 + 0.04), 0.25 + u * 0.95 - 0.35, 7.1 - u * 1.55 + w * 0.5), (s_ * (0.56 + 0.03 * math.sin(u * 3)), 0.25 + u * 0.95 - 0.35, 7.1 - u * 1.55), (s_ * 0.46, 0.25 + u * 0.95 - 0.35, 7.1 - u * 1.55 - w * 0.6)])
        loft("statue", bronze, rows, cap=(False, False), closed=False, angle=0)
    # Coins on the floor, somebody's wishes. A lamp on the wall.
    coin = plain("coin", "#e0a860", 0.3, 0.1, 9, 0.35, "#8a5a28", 0.1)
    rng = np.random.default_rng(9)
    for i in range(46):
        a, r_ = rng.uniform(0, TAU), rng.uniform(3.6, 10.2)
        lathe("props", coin, [(0.2, 0), (0.2, 0.035)], 9, at=(r_ * math.cos(a), r_ * math.sin(a), -1.99), tilt=(rng.uniform(-9, 9), rng.uniform(-9, 9)))
    iron = metal("iron", "#3b3d3c", 0.5, "#1c1a16", 0.8, 0.5)
    lamp = plain("lampglass", "#ffd58a", 0.2, 0.02)
    for x, z in ((-9.2, -9.2), (9.2, -9.2)):
        lathe("props", iron, [(0.7, 1.05), (0.72, 1.3), (0.34, 1.5), (0.18, 2.0), (0.16, 6.5), (0.3, 6.6), (0.3, 6.8), (0.6, 7.0)], 14, at=G(x, 0, z))
        lathe("lamps", lamp, [(0.5, 7.02), (0.72, 8.2)], 8, at=G(x, 0, z))
        lathe("props", iron, [(0.85, 8.2), (0.86, 8.28), (0.3, 8.8), (0.12, 8.9), (0.12, 9.1), (0, 9.2)], 8, at=G(x, 0, z))
        for i in range(8):
            a = TAU * i / 8
            tube("props", iron, [G(x + 0.5 * math.cos(a), 7.0, z + 0.5 * math.sin(a)), G(x + 0.72 * math.cos(a), 8.2, z + 0.72 * math.sin(a))], 0.035, 4)


def sea_floor(x, z):
    hz, deep = 19, 4.2
    t = (z + hz) / (2 * hz)
    q = min(max((t - 0.42) / 0.6, 0), 1)
    q = q * q * (3 - 2 * q)
    return -deep + 5.1 * q**1.25 + 0.12 * math.sin(x * 0.9 + z * 0.35) + 0.08 * math.sin(z * 1.4 - x * 0.3)


def sea():
    s = Nodes("sand")
    n1 = s.noise(1.1, 6)
    rip = s.f("SINE", s.f("ADD", s.f("MULTIPLY", s.axis(1), 5.2), s.f("MULTIPLY", s.noise(0.7, 3), 14)))
    c = s.mix(s.ramp(n1, 0.35, 0.7), lin("#cfae7c"), lin("#a8834f"))
    c = s.mix(s.f("MULTIPLY", s.ramp(s.noise(14, 4), 0.62, 0.7), 0.6), c, lin("#6b5638"))
    sand = s.done(c, 0.9, 0.0, s.bump(s.f("ADD", s.f("MULTIPLY", rip, 0.25), s.f("MULTIPLY", s.noise(9, 6), 0.4)), 0.7, 0.08, 0))
    bm = bmesh.new()
    xs = np.concatenate([np.linspace(-40, -14, 10)[:-1], np.linspace(-14, 14, 36), np.linspace(14, 40, 10)[1:]])
    zs = np.concatenate([np.linspace(-26, -4, 16)[:-1], np.linspace(-4, 24, 44), np.linspace(24, 46, 8)[1:]])
    grid = []
    for z in zs:
        row = []
        for x in xs:
            y = sea_floor(x, z)
            if z > 19:
                y = sea_floor(x, 19) + (z - 19) * 0.09 + 0.3 * math.sin(x * 0.3)
            y += max(0, abs(x) - 11) * 0.16 * max(0, min(1, (z + 14) / 18))
            row.append(bm.verts.new(G(x, y, z)))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for i in range(len(xs) - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    o = add("shell", bm, sand, angle=0)
    rock = carved("cliff", "#7d7468", "#403b35", 0.9)
    # A cove: rocks down both sides.
    rng = np.random.default_rng(12)
    for s_ in (-1, 1):
        for i in range(9):
            z = -17 + i * 4.1 + rng.uniform(-0.8, 0.8)
            r = rng.uniform(1.9, 3.1) * (1.25 if i < 3 else 1)
            x = s_ * (11.4 + r * 0.72 + rng.uniform(0, 0.5))
            lump("cliffs", rock, G(x, sea_floor(x, z) * 0.35 + 0.2, z), r, (0.9, 1.1, 1.0 + 0.25 * (i % 3)), i + 20 * (s_ + 2), 4, 0.42, 0.42, angle=60)
        for i in range(5):
            z = -19 + i * 8
            lump("cliffs", rock, G(s_ * (17.5 + rng.uniform(0, 2)), 0.5, z), rng.uniform(4, 5.5), (0.9, 1.2, 0.9 + 0.3 * (i % 2)), i + 70 * (s_ + 2), 4, 0.42, 0.3, angle=60)
    # Aground: one rock, one unit across, top at 0.
    lump("rock", rock, (0, 0, -0.62), 0.74, (1.2, 1.2, 0.86), 5, 4, 0.35, angle=60)
    apart("rock")
    # A bucket and spade up the beach, shells, weed.
    red = plain("bucket", "#cf4030", 0.3, 0.04, 3, 0.15, "#4c120c", 0.4)
    yel = plain("spade", "#e9b93a", 0.3, 0.04, 3, 0.15, "#5c430e", 0.4)
    bx, bz = -6.2, 14.6
    y0 = sea_floor(bx, bz)
    lathe("props", red, [(0.9, 0), (0.95, 0.1), (1.25, 2.1), (1.36, 2.15), (1.36, 2.3), (1.2, 2.3), (0.9, 0.3), (0, 0.25)], 26, at=G(bx, y0 - 0.2, bz), tilt=(8, -14))
    tube("props", yel, [G(bx + 1.8, y0 + 0.12, bz + 0.6), G(bx + 3.4, y0 + 0.3, bz + 1.2), G(bx + 4.6, y0 + 0.42, bz + 1.6)], [0.16, 0.15, 0.2], 9)
    box("props", yel, G(bx + 1.0, y0 + 0.12, bz + 0.3), (1.5, 1.0, 0.12), 0.05, 2, turn=(4, -4, -20))
    shellm = plain("shellm", "#e6cbb0", 0.4, 0.2, 9, 0.35, "#a0705a", 0.4)
    for i in range(12):
        x, z = rng.uniform(-9, 9), rng.uniform(11.5, 17)
        r = rng.uniform(0.14, 0.3)
        rows = []
        for j in range(7):
            u = j / 6
            rows.append([G(x + r * math.sin(a) * u, sea_floor(x, z) + 0.03 + r * 0.35 * math.sin(math.pi * u * 0.6) * (1 + 0.12 * math.cos(a * 14)), z + r * math.cos(a) * u) for a in np.linspace(-1.2, 1.2, 15)])
        loft("props", shellm, rows[1:], cap=(False, False), closed=False, angle=0)


ALL = dict(bath=bath, sink=sink, pool=pool, barrel=barrel, fountain=fountain, sea=sea)

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    out = args[0]
    quick = "quick" in args
    os.makedirs(out, exist_ok=True)
    for n in [a for a in args[1:] if a in ALL] or list(ALL):
        make(n, ALL[n], out, 2048, quick, ("shell", "wall", "floor", "ground", "cliffs", "rings", "hoop"))

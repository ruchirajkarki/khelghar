"""The blind digger and the lantern worm.

  blender -b --factory-startup -P beasts.py -- <raw folder> [draft|full|look]
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: F403
from mathutils import noise as mn

args = sys.argv[sys.argv.index("--") + 1 :]
OUT, MODE = args[0], (args[1] if len(args) > 1 else "full")
fresh()


def hide(name, color, deep, scale, rough, wrinkle, wet=0.0):
    """Skin: folds, pores, and colour that runs deeper in the creases."""
    m = paint(name, color, rough, dirt=0.7, dirt_color=deep, bump=1.0, vary=0.28)
    nt = m.node_tree
    N, L = nt.nodes.new, nt.links.new
    bump = next(n for n in nt.nodes if n.type == "BUMP")
    co = next(n for n in nt.nodes if n.type == "TEX_COORD").outputs["Object"]
    vo = N("ShaderNodeTexVoronoi")
    vo.feature = "DISTANCE_TO_EDGE"
    vo.inputs["Scale"].default_value = scale
    mp = N("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1, 1.9, 1)
    L(co, mp.inputs[0])
    L(mp.outputs[0], vo.inputs["Vector"])
    wv = N("ShaderNodeTexWave")
    wv.bands_direction = "Y"
    wv.inputs["Scale"].default_value = scale * 0.32
    wv.inputs["Distortion"].default_value = 5
    wv.inputs["Detail"].default_value = 3
    L(co, wv.inputs["Vector"])
    a = N("ShaderNodeMath")
    a.operation = "MULTIPLY_ADD"
    r = N("ShaderNodeMapRange")
    L(vo.outputs[0], r.inputs[0])
    r.inputs[2].default_value = 0.12
    L(r.outputs[0], a.inputs[0])
    a.inputs[1].default_value = 0.35
    L(wv.outputs[1], a.inputs[2])
    b2 = N("ShaderNodeBump")
    b2.inputs["Distance"].default_value = wrinkle
    L(a.outputs[0], b2.inputs["Height"])
    L(bump.outputs[0], b2.inputs["Normal"])
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    L(b2.outputs[0], p.inputs["Normal"])
    return m


HIDE = hide("hide", (0.17, 0.115, 0.1), (0.03, 0.015, 0.012), 7.0, 0.62, 0.035)
PINK = hide("pink", (0.52, 0.2, 0.17), (0.16, 0.035, 0.03), 12.0, 0.38, 0.018)
CLAW = paint("claw", (0.5, 0.41, 0.26), 0.36, wear=0.25, under=(0.75, 0.68, 0.5), under_metal=0, dirt=0.75, dirt_color=(0.07, 0.04, 0.02), bump=0.6, streak=0.3)
PLATE = paint("plate", (0.075, 0.06, 0.055), 0.45, wear=0.4, under=(0.25, 0.2, 0.15), under_metal=0, dirt=0.7, bump=0.9, dents=0.3)
MAW = paint("maw", (0.16, 0.02, 0.02), 0.3, dirt=0.8)
HAIR = paint("hair", (0.13, 0.09, 0.06), 0.7, dirt=0.4)

BONES = {
    "body": ((0, -0.6, 0), (0, 0.8, 0), None),
    "rump": ((0, -0.6, 0), (0, -2.3, -0.2), "body"),
    "neck": ((0, 0.8, 0), (0, 1.7, 0), "body"),
    "head": ((0, 1.7, 0), (0, 3.0, -0.1), "neck"),
    "jaw": ((0, 1.9, -0.35), (0, 2.8, -0.55), "head"),
}
for s, k in (("l", -1), ("r", 1)):
    BONES[f"arm_{s}"] = ((k * 1.05, 0.95, -0.3), (k * 1.9, 1.35, -0.75), "body")
    BONES[f"spade_{s}"] = ((k * 1.9, 1.35, -0.75), (k * 2.25, 2.7, -1.15), f"arm_{s}")
    BONES[f"leg_{s}"] = ((k * 0.95, -1.5, -0.55), (k * 1.65, -1.75, -1.5), "rump")

# Body: lumps of muscle melted into one hide.
blobs = [
    ((0, -0.4, 0.0), (1.5, 1.7, 1.35)), ((0, 0.7, 0.1), (1.45, 1.2, 1.3)), ((0, -1.6, -0.1), (1.25, 1.15, 1.15)), ((0, -2.35, -0.25), (0.7, 0.7, 0.65)),
    ((0, 1.6, 0.0), (1.0, 0.95, 0.95)), ((0, 2.3, -0.02), (0.66, 0.75, 0.6)), ((0, 2.85, -0.08), (0.42, 0.5, 0.36)),
]
for k in (-1, 1):
    blobs += [((k * 0.95, 0.85, 0.05), (0.75, 0.8, 0.8)), ((k * 1.35, 1.05, -0.4), (0.6, 0.62, 0.58)), ((k * 1.75, 1.3, -0.68), (0.5, 0.55, 0.46)),
              ((k * 2.0, 1.7, -0.88), (0.5, 0.62, 0.36)), ((k * 0.95, -1.45, -0.6), (0.6, 0.75, 0.6)), ((k * 1.35, -1.65, -1.05), (0.4, 0.5, 0.42)), ((k * 1.55, -1.6, -1.4), (0.34, 0.6, 0.2))]
P = [ball(c, 1, HIDE, 28, 18, r) for c, r in blobs]
body = join(P, "skin")
m = body.modifiers.new("r", "REMESH")
m.mode, m.voxel_size = "VOXEL", 0.055
bpy.ops.object.modifier_apply(modifier="r")
m = body.modifiers.new("s", "SMOOTH")
m.factor, m.iterations = 0.6, 14
bpy.ops.object.modifier_apply(modifier="s")
for v in body.data.vertices:
    c = v.co
    # Rolls of skin round the body, and slack folds at the shoulders.
    roll = math.sin(c.y * 7.5 + mn.noise(c * 1.1) * 2.4) * 0.035 * (1 if abs(c.x) < 1.5 else 0.4)
    v.co = c + v.normal * (roll + mn.noise(c * 1.6) * 0.09 + mn.noise(c * 4.5) * 0.028)
m = body.modifiers.new("d", "DECIMATE")
m.ratio = 7200 / max(1, sum(len(p.vertices) - 2 for p in body.data.polygons))
bpy.ops.object.modifier_apply(modifier="d")
for p in body.data.polygons:
    p.use_smooth = True
    p.material_index = 0
follow = [(body, tuple(BONES))]


def put(o, *b):
    follow.append((o, b))


# The star: fleshy feelers round a blunt nose. It has no eyes at all.
put(ball((0, 3.15, -0.08), 0.33, PINK, 18, 12, (1, 0.7, 0.9)), "head")
for ringno, (count, R, long, rr) in enumerate(((11, 0.27, 0.62, 0.085), (9, 0.15, 0.36, 0.06))):
    for i in range(count):
        a = TAU * (i + ringno * 0.5) / count
        d = V((math.cos(a), 0, math.sin(a)))
        c = V((0, 3.24 + ringno * 0.08, -0.08))
        put(pipe([c + d * R * 0.6, c + d * (R + long * 0.35) + V((0, 0.13, 0)), c + d * (R + long * 0.7) + V((0, 0.12, 0)), c + d * (R + long) + V((0, 0.24, 0.0))], rr, PINK, 8, radii=[rr * 1.1, rr, rr * 0.8, rr * 0.35], steps=3), "head")
for k in (-1, 1):
    put(ball((k * 0.1, 3.4, 0.0), 0.055, MAW, 10, 6), "head")
# Under-slung jaw with peg teeth.
put(ball((0, 2.5, -0.72), 0.55, HIDE, 18, 10, (0.85, 1.35, 0.42)), "jaw")
put(ball((0, 2.62, -0.58), 0.46, MAW, 16, 8, (0.85, 1.25, 0.32)), "jaw")
for i in range(9):
    a = math.pi * (i / 8) - math.pi / 2
    c = V((math.sin(a) * 0.4, 2.65 + math.cos(a) * 0.55, -0.62))
    put(rod(c, c + V((0, 0.03, 0.27)), 0.06, CLAW, 7, r2=0.014), "jaw")
    c = V((math.sin(a) * 0.32, 2.62 + math.cos(a) * 0.42, -0.24))
    put(rod(c, c + V((0, 0.03, -0.24)), 0.055, CLAW, 7, r2=0.012), "head")
# Spades: five great claws on each hand, two on each hind foot.
for k in (-1, 1):
    s = "l" if k < 0 else "r"
    base = V((k * 2.05, 1.95, -0.92))
    for i in range(5):
        t = i / 4 - 0.5
        a = base + V((k * t * 0.62, -abs(t) * 0.3, -0.05))
        long = 1.35 - abs(t) * 0.7
        b = a + V((k * (0.1 + t * 0.5), long * 0.6, -0.08))
        c = a + V((k * (0.12 + t * 0.55), long, -0.42))
        o = pipe([a - V((0, 0.25, 0)), a.lerp(b, 0.55) + V((0, 0, 0.05)), b, c], 0.13, CLAW, 8, radii=[0.12, 0.17, 0.13, 0.02], steps=4)
        put(o, f"spade_{s}")
    for i in range(3):
        a = V((k * (1.45 + i * 0.13), -1.3, -1.45))
        put(pipe([a, a + V((0, 0.35, 0.02)), a + V((k * 0.03, 0.62, -0.12))], 0.06, CLAW, 7, radii=[0.07, 0.06, 0.01], steps=3), f"leg_{s}")
# Horn plates down the back, bristles between.
for i in range(8):
    y = 1.35 - i * 0.5
    w = 1.12 - abs(i - 2.5) * 0.12
    hit, p, n, _ = body.ray_cast(V((0, y, 4)), V((0, 0, -1)))
    z = (p.z if hit else 1.2) + 0.1
    o = ball((0, 0, 0), 1, PLATE, 20, 9, (w, 0.44, 0.3), cut=-0.1)
    for v in o.data.vertices:
        v.co.z -= 0.34 * v.co.x ** 2
    rough_up(o, 0.05, 3.0, i)
    move(o, (0, y, z - 0.12), Matrix.Rotation(0.22 + (i - 2.5) * 0.07, 3, "X"))
    put(o, "rump" if y < -0.7 else "body" if y < 0.9 else "neck")
rnd = random.Random(5)
bm = bmesh.new()
for i in range(230):
    y = rnd.uniform(-2.4, 1.6)
    a = rnd.uniform(0.15, 1.2) * rnd.choice((-1, 1))
    hit, p, n, _ = body.ray_cast(V((0, y, 0)), V((math.sin(a), 0, math.cos(a))))
    if not hit:
        continue
    d = (n + V((rnd.uniform(-0.3, 0.3), -1.1, 0.2))).normalized()
    s = d.cross(n).normalized() * 0.012
    l = rnd.uniform(0.18, 0.42)
    q = [bm.verts.new(p - s), bm.verts.new(p + s), bm.verts.new(p + d * l - V((0, 0, 0.05)))]
    bm.faces.new(q)
hair = from_bm(bm, "hair", HAIR, None)
put(hair, "body", "rump", "neck")


def weigh(o, bones):
    n = len(o.data.vertices)
    if len(bones) == 1:
        o.vertex_groups.new(name=bones[0]).add(range(n), 1, "REPLACE")
        return
    W = np.zeros((n, len(bones)))
    for v in o.data.vertices:
        for i, b in enumerate(bones):
            h, t = V(BONES[b][0]), V(BONES[b][1])
            ab = t - h
            k = max(0, min(1, (v.co - h).dot(ab) / ab.length_squared))
            fat = {"body": 1.1, "rump": 0.9, "neck": 0.75, "head": 0.4, "jaw": 0.02}.get(b, 0.32)
            W[v.index, i] = 1 / (max(0.03, (v.co - (h + ab * k)).length - fat * 0.6)) ** 3.2
    W /= W.sum(1, keepdims=True)
    keep = np.sort(W, 1)[:, -4:-3] if len(bones) > 4 else np.zeros((n, 1))
    W[W < keep] = 0
    W /= W.sum(1, keepdims=True)
    for i, b in enumerate(bones):
        g = o.vertex_groups.new(name=b)
        for j in range(n):
            if W[j, i] > 0.02:
                g.add([j], float(W[j, i]), "REPLACE")


for o, b in follow:
    weigh(o, b)
digger = join([o for o, _ in follow], "digger")

# --- The lantern worm: 19 m of soft rings, straight along y, head at the top --
WHITE = hide("wormskin", (0.78, 0.6, 0.5), (0.42, 0.14, 0.1), 3.4, 0.24, 0.03)
LIGHT = paint("lantern", (0.75, 1.0, 0.45), 0.3, dirt=0, bump=0, glow=(0.6, 1, 0.3, 3))
LONG, N = 17 * 1.05, 17
prof = [(0, 1.1), (0.42, 1.08), (0.62, 0.96), (0.78, 0.7)]
n = 72
for i in range(n + 1):
    t = i / n
    y = 0.6 - t * (LONG + 0.6)
    fat = 1.02 if t < 0.1 else 1.12 - 0.18 * t
    fat *= min(1, (1 - t) * 6 + 0.12) ** 0.5
    prof.append((fat * (0.93 + 0.075 * abs(math.sin(math.pi * i / 2))), y))
prof.append((0, -LONG - 0.25))
W = [lathe([(r, -y) for r, y in prof], WHITE, 20, ((0, 0, 0), (0, -1, 0)), "worm", 80)]
# A round mouth full of small hooks.
W.append(ball((0, 1.06, 0), 0.44, MAW, 18, 8, (1, 0.12, 1)))
for rr, cnt, l in ((0.42, 14, 0.26), (0.28, 10, 0.18)):
    for i in range(cnt):
        a = TAU * i / cnt
        d = V((math.cos(a), 0, math.sin(a)))
        W.append(rod(d * rr + V((0, 1.05, 0)), d * (rr - 0.12) + V((0, 1.05 + l, 0)), 0.05, CLAW, 6, r2=0.008))
# Lantern organs, a pair on every other ring.
for i in range(1, 17):
    y = -i * 1.05 + 0.2
    r = float(np.interp(-y, [-p[1] for p in prof[4:-1]], [p[0] for p in prof[4:-1]]))
    for a in (0.5, math.pi - 0.5, -0.65, math.pi + 0.65):
        d = V((math.cos(a), 0, math.sin(a)))
        W.append(ball(d * (r - 0.05) + V((0, y, 0)), 0.17 if a in (0.5, math.pi - 0.5) else 0.1, LIGHT, 10, 7, (1, 1.35, 1)))
worm = join(W, "worm")

objs = [digger, worm]
if MODE != "draft":
    worm.hide_render = True
    studio([digger], os.path.join(OUT, "digger.png"), views=((25, 12), (75, 8), (0, 2), (160, 35)), spp=16)
    worm.hide_render = False
    digger.hide_render = True
    studio([worm], os.path.join(OUT, "worm.png"), views=((55, 14), (10, 5)), spp=16, zoom=1.5, dark=True)
    digger.hide_render = False
if MODE != "look":
    worm.location = (12, 0, 0)
    unwrap(objs, 0.002, weights={"worm": 0.62})
    bake(objs, OUT, "beasts", 512 if MODE == "draft" else 2048, 4 if MODE == "draft" else 12)
    worm.location = (0, 0, 0)
    ad = bpy.data.armatures.new("diggerbones")
    arm = bpy.data.objects.new("diggerbones", ad)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for nme, (h, t, p) in BONES.items():
        b = ad.edit_bones.new(nme)
        b.head, b.tail, b.roll = h, t, 0
        if p:
            b.parent = ad.edit_bones[p]
    bpy.ops.object.mode_set(mode="OBJECT")
    digger.parent = arm
    md = digger.modifiers.new("arm", "ARMATURE")
    md.object = arm
    write([digger], os.path.join(OUT, "digger.glb"), "beasts", extra=(arm,))
    write([worm], os.path.join(OUT, "worm.glb"), "beasts", keep_glow=("lantern",))

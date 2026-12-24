"""The six of the crew: heavy dig suits with brass helmets, one skeleton for all.

  blender -b --factory-startup -P crew.py -- <raw folder> [draft|full|look]

The game moves the bones itself, so there are no clips in the file.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: F403

args = sys.argv[sys.argv.index("--") + 1 :]
OUT, MODE = args[0], (args[1] if len(args) > 1 else "full")
fresh()

BONES = {  # name: (head, tail, parent)
    "hips": ((0, 0, 0.92), (0, 0, 1.06), None),
    "spine": ((0, 0, 1.06), (0, 0, 1.26), "hips"),
    "chest": ((0, 0, 1.26), (0, 0, 1.46), "spine"),
    "head": ((0, 0, 1.46), (0, 0, 1.8), "chest"),
}
for s, k in (("l", -1), ("r", 1)):
    BONES[f"arm_{s}"] = ((k * 0.2, 0, 1.4), (k * 0.36, 0, 1.14), "chest")
    BONES[f"fore_{s}"] = ((k * 0.36, 0, 1.14), (k * 0.46, 0.03, 0.88), f"arm_{s}")
    BONES[f"hand_{s}"] = ((k * 0.46, 0.03, 0.88), (k * 0.5, 0.05, 0.74), f"fore_{s}")
    BONES[f"thigh_{s}"] = ((k * 0.11, 0, 0.9), (k * 0.14, 0.02, 0.5), "hips")
    BONES[f"shin_{s}"] = ((k * 0.14, 0.02, 0.5), (k * 0.15, -0.01, 0.12), f"thigh_{s}")
    BONES[f"foot_{s}"] = ((k * 0.15, -0.01, 0.12), (k * 0.16, 0.18, 0.04), f"shin_{s}")

BRASS = paint("brass", (0.62, 0.39, 0.13), 0.3, 1.0, wear=0.25, under=(0.85, 0.62, 0.3), dirt=0.85, dirt_color=(0.05, 0.045, 0.02))
STEEL = paint("steel", (0.42, 0.4, 0.38), 0.34, 1.0, wear=0.3, under=(0.75, 0.72, 0.68), dirt=0.6)
RUBBER = paint("rubber", (0.022, 0.021, 0.02), 0.75, dirt=0.8, dirt_color=(0.12, 0.075, 0.04), bump=0.3)
LEATHER = paint("leather", (0.2, 0.075, 0.03), 0.55, wear=0.3, under=(0.35, 0.18, 0.09), under_metal=0, dirt=0.5, bump=0.5)
DARKLEATHER = paint("darkleather", (0.06, 0.035, 0.025), 0.5, wear=0.3, under=(0.2, 0.12, 0.07), under_metal=0, dirt=0.5, bump=0.5)
VISOR = paint("visor", (0.95, 0.62, 0.28), 0.12, dirt=0.15, bump=0, glow=(1, 0.6, 0.25, 1.2))
ROPE = paint("rope", (0.42, 0.32, 0.17), 0.9, dirt=0.5, bump=0.8)
COPPER = paint("copper", (0.55, 0.22, 0.1), 0.34, 1.0, wear=0.2, under=(0.8, 0.42, 0.25), dirt=0.8, dirt_color=(0.04, 0.09, 0.07))
FUR = paint("fur", (0.5, 0.42, 0.32), 0.95, dirt=0.5, bump=2.0, grain=90)

SUIT = {
    "odo": (0.5, 0.17, 0.035),  # rust orange
    "bryn": (0.055, 0.17, 0.2),  # sea green
    "sela": (0.32, 0.3, 0.25),  # undyed
    "iven": (0.13, 0.2, 0.3),  # cold blue
    "tamsin": (0.36, 0.045, 0.035),  # red
    "maro": (0.045, 0.05, 0.075),  # captain's dark
}


def build(who):
    suit = paint(f"suit_{who}", SUIT[who], 0.86, dirt=0.6, kind="cloth", bump=0.9, vary=0.2)
    wide = {"odo": 1.16, "bryn": 1.04, "maro": 1.1, "tamsin": 0.92}.get(who, 0.98)
    P = []  # (object, bones it follows)

    def put(o, *bones):
        P.append((o, bones))

    # Body: a quilted sack of a suit, belted.
    put(lathe([(0, 0.8), (0.13, 0.8), (0.2, 0.86), (0.215, 0.95), (0.2, 1.05), (0.205, 1.14), (0.23, 1.26), (0.235, 1.35), (0.2, 1.43), (0.12, 1.475), (0, 1.48)], suit, 22, name="torso"), "hips", "spine", "chest")
    for o, _ in P:
        move(o, scale=(wide, 0.78 * wide, 1))
    put(move(ring((0, 0, 0), (0, 0, 1), 0.205, 0.028, DARKLEATHER, 28, 8), (0, 0, 1.03), scale=(wide, 0.8 * wide, 1.3)), "hips")
    put(box((0, 0.165 * wide, 1.03), (0.075, 0.03, 0.07), BRASS, 0.01), "hips")
    for k in (-1, 1):
        put(box((k * 0.13 * wide, 0.14 * wide, 1.0), (0.09, 0.06, 0.1), LEATHER, 0.02), "hips")
        put(pipe([(k * 0.1, 0.17 * wide, 1.05), (k * 0.12, 0.19 * wide, 1.25), (k * 0.13, 0.1 * wide, 1.43), (k * 0.12, -0.1 * wide, 1.42), (k * 0.1, -0.17 * wide, 1.2)], 0.017, LEATHER, 6), "spine", "chest")
        s = "l" if k < 0 else "r"
        a, f, h, t, n, ft = (BONES[f"{b}_{s}"] for b in ("arm", "fore", "hand", "thigh", "shin", "foot"))
        # Sleeves and legs in one piece each, so the joints bend like cloth.
        put(pipe([a[0], V(a[0]).lerp(V(a[1]), 0.5), a[1], V(f[0]).lerp(V(f[1]), 0.55), f[1]], 0.08, suit, 12, radii=[0.095 * wide, 0.09, 0.072, 0.078, 0.062], steps=4), f"arm_{s}", f"fore_{s}")
        put(pipe([t[0], V(t[0]).lerp(V(t[1]), 0.5), t[1], V(n[0]).lerp(V(n[1]), 0.5), n[1]], 0.1, suit, 12, radii=[0.12 * wide, 0.115 * wide, 0.092, 0.1, 0.082], steps=4), f"thigh_{s}", f"shin_{s}")
        put(ball(V(a[0]) + V((k * 0.03, 0, 0.0)), 0.105, BRASS if who in ("maro", "bryn") else LEATHER, 16, 8, (1, 1, 0.8), cut=0.05), f"arm_{s}")
        put(ring(f[1], V(f[1]) - V(f[0]), 0.066, 0.02, BRASS, 18, 8), f"fore_{s}")
        # Mittens with a thumb and fingers curled.
        d = (V(h[1]) - V(h[0])).normalized()
        c = V(h[0]) + d * 0.075
        put(ball(c, 0.062, DARKLEATHER, 14, 10, (0.72, 1.0, 1.25)), f"hand_{s}")
        for i in range(3):
            q = c + V((0, -0.035 + i * 0.035, -0.05))
            put(pipe([q, q + V((-k * 0.012, 0.004, -0.045)), q + V((-k * 0.045, 0.008, -0.06))], 0.019, DARKLEATHER, 7, steps=3), f"hand_{s}")
        put(pipe([c + V((0, 0.045, 0.01)), c + V((-k * 0.02, 0.085, -0.02)), c + V((-k * 0.035, 0.09, -0.055))], 0.02, DARKLEATHER, 7, steps=3), f"hand_{s}")
        # Knee pad and weighted boot.
        put(ball(V(t[1]) + V((0, 0.075, 0.0)), 0.065, LEATHER, 12, 8, (0.95, 0.5, 1.15)), f"shin_{s}")
        put(lathe([(0.1, 0.0), (0.118, 0.03), (0.118, 0.2), (0.1, 0.225)], DARKLEATHER, 16, (V(n[1]) + V((0, 0, -0.03)), V(n[1]) + V((0, 0, 1)))), f"shin_{s}")
        put(ball(V((k * 0.155, 0.06, 0.065)), 0.09, DARKLEATHER, 16, 10, (0.88, 1.7, 0.75)), f"foot_{s}")
        put(box((k * 0.155, 0.06, 0.018), (0.17, 0.33, 0.036), STEEL, 0.015), f"foot_{s}")
    # Collar and helmet.
    put(lathe([(0.2, 1.4), (0.225, 1.41), (0.215, 1.45), (0.165, 1.475), (0.15, 1.5), (0.13, 1.5)], BRASS, 28), "chest")
    put(ring_rivets(1.425, 0.222, 10, 0.012, STEEL, "z"), "chest")
    hm = COPPER if who in ("bryn", "tamsin") else BRASS
    hc = V((0, 0.0, 1.64))
    if who == "sela":  # a tall, narrow one with no front glass grille
        put(lathe([(0.15, 1.48), (0.17, 1.52), (0.175, 1.62), (0.165, 1.74), (0.12, 1.83), (0.05, 1.87), (0, 1.875)], hm, 28), "head")
    elif who == "iven":
        put(lathe([(0.15, 1.48), (0.185, 1.51), (0.195, 1.6), (0.195, 1.7), (0.17, 1.78), (0.1, 1.82), (0, 1.83)], hm, 28), "head")
    else:
        put(ball(hc, 0.19, hm, 30, 18, (1, 1, 0.97)), "head")
    # The big round window, its rim and bolts.
    face = V((0, 0.182 if who == "iven" else 0.15, 1.645))
    r = 0.115 if who != "maro" else 0.125
    put(ball(face + V((0, 0.0, 0)), r, VISOR, 22, 12, (1, 0.42, 1)), "head")
    put(ring(face + V((0, 0.022, 0)), (0, 1, 0), r, 0.02, BRASS, 28, 8), "head")
    put(move(ring_rivets(0, r, 8, 0.012, STEEL, "y"), face + V((0, 0.04, 0))), "head")
    if who in ("odo", "tamsin", "maro"):
        put(rod(face + V((0, 0.058, -r)), face + V((0, 0.058, r)), 0.008, BRASS, 6), "head")
        put(rod(face + V((-r, 0.058, 0)), face + V((r, 0.058, 0)), 0.008, BRASS, 6), "head")
    if who != "sela":
        for k in (-1, 1):
            put(ball(hc + V((k * 0.165, 0.03, 0.0)), 0.055, VISOR, 14, 8, (0.45, 1, 1)), "head")
            put(ring(hc + V((k * 0.18, 0.03, 0)), (1, 0, 0), 0.056, 0.014, BRASS, 20, 6), "head")
    # Air pack and hose.
    put(box((0, -0.24 * wide, 1.24), (0.27, 0.12, 0.34), LEATHER, 0.04, 3), "chest")
    for k in (-1, 1):
        put(rod((k * 0.07, -0.33 * wide, 1.08), (k * 0.07, -0.33 * wide, 1.42), 0.052, STEEL if who != "bryn" else COPPER, 14, bevel=0.025), "chest")
    put(pipe([(0.07, -0.33 * wide, 1.42), (0.12, -0.32, 1.54), (0.13, -0.24, 1.6), (0.09, -0.16, 1.64)], 0.02, RUBBER, 8), "chest", "head")
    put(rod((0, -0.1, 1.8), (0, -0.14, 1.86), 0.035, STEEL, 10), "head")

    # What makes each one themself.
    if who == "odo":  # a wrench on the back, tool roll, goggles pushed up
        put(rod((-0.2, -0.4, 0.98), (0.17, -0.42, 1.48), 0.018, STEEL, 8), "chest")
        put(ring((0.19, -0.42, 1.51), (0, 1, 0), 0.05, 0.02, STEEL, 18, 8), "chest")
        put(rod((-0.17, 0.02, 0.98), (-0.27, 0.02, 0.8), 0.03, LEATHER, 10), "hips")
        put(pipe([(-0.14, 0.12, 1.79), (0, 0.17, 1.8), (0.14, 0.12, 1.79)], 0.018, LEATHER, 6), "head")
        for k in (-1, 1):
            put(rod((k * 0.055, 0.12, 1.8), (k * 0.055, 0.175, 1.815), 0.042, STEEL, 14), "head")
    if who == "bryn":  # coils of hose over the shoulder
        for i in range(3):
            put(move(ring((0, 0, 0), (0.35, 1, 0.1), 0.24, 0.022, RUBBER, 30, 8), (0.02, -0.02 - i * 0.012, 1.2 - i * 0.03), scale=(1, 0.95, 1.1)), "chest", "spine")
    if who == "sela":  # brass ear trumpets
        for k in (-1, 1):
            put(lathe([(0.02, 0), (0.026, 0.06), (0.045, 0.12), (0.09, 0.17), (0.095, 0.175), (0.04, 0.13), (0, 0.1)], BRASS, 18, ((k * 0.165, 0, 1.68), (k * 0.4, 0.02, 1.86))), "head")
        put(pipe([(-0.19, 0.12, 1.42), (0, 0.24, 1.2), (0.19, 0.12, 1.42)], 0.012, ROPE, 6), "chest")
        put(rod((0.0, 0.23, 1.2), (0.0, 0.23, 1.11), 0.022, BRASS, 10, r2=0.035), "chest")
    if who == "iven":  # fur collar and a cold flask
        put(move(ring((0, 0, 0), (0, 0, 1), 0.2, 0.06, FUR, 30, 10), (0, 0, 1.45), scale=(1, 0.95, 0.8)), "chest")
        put(rod((0.24, 0.0, 0.82), (0.24, 0.0, 1.05), 0.05, STEEL, 14, bevel=0.02), "hips")
    if who == "tamsin":  # rope coil and pitons
        for i in range(4):
            put(move(ring((0, 0, 0), (0.5, 0.25, 1), 0.23, 0.02, ROPE, 28, 6), (0.0, 0.0, 1.13 + i * 0.03), scale=(1.03, 0.86, 1)), "spine")
        for i in range(4):
            put(rod((-0.2 + 0.02 * i, 0.1 - i * 0.05, 0.98), (-0.23 + 0.02 * i, 0.1 - i * 0.05, 0.82), 0.012, STEEL, 6, r2=0.004), "hips")
    if who == "maro":  # epaulettes, a lantern, a long coat tail
        for k in (-1, 1):
            put(box((k * 0.23, 0, 1.475), (0.14, 0.13, 0.03), BRASS, 0.012), f"arm_{'l' if k < 0 else 'r'}")
        put(lathe([(0.235, 1.02), (0.25, 0.9), (0.29, 0.6), (0.3, 0.52), (0.285, 0.52), (0.24, 0.88)], suit, 22, name="coat", arc=math.pi * 1.35, start=math.pi * 0.825), "hips")
        put(ball(hc + V((0, -0.02, 0.2)), 0.05, BRASS, 12, 8, (0.4, 1.6, 1)), "head")
    return P


def weigh(o, bones, arm):
    """Follow one bone, or blend across the joints between several."""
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
            W[v.index, i] = 1 / ((v.co - (h + ab * k)).length + 0.01) ** 5
    W /= W.sum(1, keepdims=True)
    for i, b in enumerate(bones):
        g = o.vertex_groups.new(name=b)
        for j in range(n):
            if W[j, i] > 0.02:
                g.add([j], float(W[j, i]), "REPLACE")


arm_data = bpy.data.armatures.new("crew")
arm = bpy.data.objects.new("crew", arm_data)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for n, (h, t, p) in BONES.items():
    b = arm_data.edit_bones.new(n)
    b.head, b.tail = h, t
    b.roll = 0
    if p:
        b.parent = arm_data.edit_bones[p]
bpy.ops.object.mode_set(mode="OBJECT")

people = []
for who in SUIT:
    P = build(who)
    for o, bones in P:
        weigh(o, bones, arm)
    people.append(join([o for o, _ in P], who))

if MODE == "look" or MODE == "full":
    for i, o in enumerate(people):
        o.location = ((i - 2.5) * 0.95, 0, 0)
    studio(people, os.path.join(OUT, "crew.png"), views=((0, 6), (165, 12)), size=(1700, 700), spp=16, zoom=1.35)
    for o in people:
        o.location = (0, 0, 0)
if MODE != "look":
    for i, o in enumerate(people):
        o.location = (i * 3, 0, 0)
    unwrap(people, 0.002)
    bake(people, OUT, "crew", 512 if MODE == "draft" else 1024, 4 if MODE == "draft" else 12)
    for o in people:
        o.location = (0, 0, 0)
        o.parent = arm
        m = o.modifiers.new("arm", "ARMATURE")
        m.object = arm
    write(people, os.path.join(OUT, "crew.glb"), "crew", keep_glow=("visor",), extra=(arm,))

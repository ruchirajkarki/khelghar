"""Everything in Sandhook that isn't alive: iron, boards, yachts, bones, ruins, the camp.

  python props.py <raw folder> <photo folder> [gear stone camp] [--draft]

Photographs (Poly Haven, CC0) lend their grain and stains: sandstone_cracks,
rusty_metal_02, brown_planks_09, clay_plaster, rock_face_03. All shapes are ours.
Origins sit at ground level unless said otherwise.
"""

import sys

import numpy as np
from kit import *
from view import shoot

RAW, PHOTOS = sys.argv[1:3]
DRAFT = "--draft" in sys.argv
ONLY = [a for a in sys.argv[3:] if not a.startswith("--")]
pic = lambda n, m, g=0.0: Photo(f"{PHOTOS}/{n}_c.jpg", m, g)
RUST, WOOD, STONE, PLASTER, ROCK = pic("rusty_metal_02", 1.6), pic("brown_planks_09", 1.7), pic("sandstone_cracks", 3.2), pic("clay_plaster", 2.4), pic("rock_face_03", 4.0)
SAND = lin("#cf9f68")


def ring(c, r, thick, axis="z", n=20, oval=1.0):
    pts = []
    for a in np.linspace(0, 2 * np.pi, n + 1):
        u, v = r * np.cos(a), r * oval * np.sin(a)
        pts.append({"z": (c[0] + u, c[1] + v, c[2]), "y": (c[0] + u, c[1], c[2] + v), "x": (c[0], c[1] + v, c[2] + u)}[axis])
    return limb(pts, thick)


def plank(c, half, rot=None, r=0.02):
    return box(c, half, r, rot)


# What each stuff looks like: (rgb, rough) from place, way out and shade.
def look(p, n, o, k, scale, tint=None, sandy=1.0, foot=0.0):
    q = p / scale
    s = fbm(q, 1.3, 4, 51)
    out, rough = np.zeros((len(p), 3), F), np.zeros(len(p), F)
    t = tint or {}

    def lay(name, rgb, r):
        nonlocal out, rough
        if name in k:
            out = out + np.broadcast_to(rgb, (len(p), 3)) * k[name][:, None]
            rough = rough + np.broadcast_to(r, (len(p),)) * k[name]

    c = lambda name, d: lin(t.get(name, d))
    if "iron" in k:
        ph = RUST(p, n)
        worn = smooth(0.1, 0.8, s + 0.5 * (ph.mean(1) - 1))
        lay("iron", mix(c("iron", "#6d3a22") * ph, c("iron2", "#2f2a28") * (0.6 + 0.4 * ph), worn), 0.86 - 0.32 * worn)
    if "wood" in k:
        ph = WOOD(p, n)
        lay("wood", c("wood", "#8a6540") * ph * (0.92 + 0.2 * s)[:, None], 0.72)
    if "stone" in k:
        ph = STONE(p, n)
        lay("stone", mix(c("stone", "#c08d5e"), c("stone2", "#8a5a3a"), np.clip(0.4 + 0.6 * s, 0, 1)) * ph, 0.93)
    if "rock" in k:
        ph = ROCK(p, n)
        lay("rock", mix(c("rock", "#a8764f"), c("rock2", "#6d4530"), np.clip(0.4 + 0.7 * s, 0, 1)) * ph, 0.92)
    if "plaster" in k:
        ph = PLASTER(p, n)
        lay("plaster", mix(c("plaster", "#d6b48a"), c("plaster2", "#a97a52"), np.clip(0.35 + 0.8 * s, 0, 1)) * ph, 0.94)
    if "bone" in k:
        g = fbm(q, (4, 1.2, 4), 4, 57)
        lay("bone", mix(c("bone", "#ddcaa4"), c("bone2", "#a07f58"), np.clip(0.24 + 0.24 * g + 0.16 * s, 0, 1)), 0.78)
    if "cloth" in k:
        lay("cloth", c("cloth", "#b5472b") * (0.92 + 0.14 * fbm(q, 9, 3, 59))[:, None], 0.94)
    if "cloth2" in k:
        lay("cloth2", c("cloth2", "#e2cf9f") * (0.92 + 0.14 * fbm(q, 9, 3, 60))[:, None], 0.94)
    if "rope" in k:
        lay("rope", c("rope", "#b79763") * (0.85 + 0.2 * fbm(q, 14, 2, 61))[:, None], 0.95)
    if "brass" in k:
        lay("brass", mix(c("brass", "#8f6a34"), c("brass2", "#3c4438"), smooth(0.2, 0.7, s + 0.15)), 0.34 + 0.3 * smooth(0.2, 0.7, s + 0.15))
    if "glass" in k:
        lay("glass", mix(c("glass", "#16221d"), c("glass2", "#5d6b4c"), np.clip(0.3 + 0.7 * s, 0, 1)), 0.06)
    if "leaf" in k:
        lay("leaf", mix(c("leaf", "#5f7a3c"), c("leaf2", "#a29a55"), np.clip(0.35 + 0.8 * s, 0, 1)), 0.7)
    if "dark" in k:
        lay("dark", c("dark", "#241a14"), 0.9)
    if "clay" in k:
        lay("clay", c("clay", "#a4552f") * (0.9 + 0.2 * s)[:, None], 0.8)
    if "ember" in k:
        lay("ember", c("ember", "#ff7a22"), 0.9)
    if "blue" in k:
        lay("blue", mix(c("blue", "#1f6f96"), c("blue2", "#7fc3c4"), np.clip(0.4 + 0.8 * s, 0, 1)), 0.2)
    d = np.clip(smooth(0.55, 1.05, n[:, 1] + 0.3 * s) * 0.45 + (1 - smooth(0.2, 0.7, o)) * 0.4 + foot * smooth(0.9, 0.0, p[:, 1] / max(foot, 1e-3) / scale) * 0.7, 0, 0.85) * sandy
    shiny = k.get("glass", 0) + k.get("ember", 0) + k.get("blue", 0) * 0.7
    out = mix(out, SAND, d * (1 - shiny))
    return dict(rgb=np.clip(out * (0.4 + 0.6 * o)[:, None], 0, 1), rough=np.clip(rough, 0.05, 1))


class Sheet:
    """A set of models sharing one picture, packed in rows."""

    def __init__(self, name, size):
        self.name, self.size = name, size if not DRAFT else size // 2
        self.at, self.g, self.x, self.y, self.row = Atlas(self.size), Gltf(), 0.0, 0.0, 0.0
        self.all = []

    def put(self, name, body, lo, hi, step, faces, side, tint=None, sandy=1.0, foot=0.0, fine=None, views=None, whole=False, bones=None):
        if self.x + side > 1.0001:
            self.x, self.y, self.row = 0.0, self.y + self.row, 0.0
        assert self.y + side <= 1.0001, f"{self.name} is full at {name}"
        px = int(side * self.size)
        sc = body.scale / 1.6
        m = sculpt(body, lo, hi, step * (1.25 if DRAFT else 1), faces, bones and [b[0] for b in bones], px, spread=0.1 * sc, whole=whole)
        self.at.add(m, (self.x + 2 / self.size, self.y + 2 / self.size, side - 4 / self.size), field=body.field, plain=body.bulk, paint=lambda p, n, o: look(p, n, o, body.kind(p), sc, tint, sandy, foot), reach=0.9 * sc, fine=fine or 0.012 * sc)
        self.x += side
        self.row = max(self.row, side)
        self.g.mesh(name, m, self.name, bones)
        self.all.append((name, m, views))
        print(name, len(m.t), flush=True)

    def leafy(self, name, m, side, paint, bend=None):
        """A model built by hand from flat pieces, where a sculpt would need too many triangles."""
        assert self.x + side <= 1.0001 or self.y + self.row + side <= 1.0001
        if self.x + side > 1.0001:
            self.x, self.y, self.row = 0.0, self.y + self.row, 0.0
        self.at.add(m, (self.x + 2 / self.size, self.y + 2 / self.size, side - 4 / self.size), paint=paint, bend=bend, fine=0.004)
        self.x += side
        self.row = max(self.row, side)
        self.g.mesh(name, m, self.name)
        self.all.append((name, m, None))
        print(name, len(m.t), flush=True)

    def save(self):
        self.at.save(RAW, self.name)
        self.g.save(f"{RAW}/{self.name}.glb")
        for name, m, views in self.all:
            if name == "spike":
                np.savez(f"{RAW}/spike.npz", v=m.v, t=m.t, uv=m.uv, n=m.n, shade=m.shade)
            shoot(m, f"{RAW}/{self.name}_a.png", f"{RAW}/{self.name}_b.png", f"{RAW}/{self.name}-{name}.png", views or [(35, 14, 1.35), (120, 24, 1.35)], size=(560, 520))


def rough_metal(k):
    def d(p, kinds, fine):
        q = p / k
        out = kinds.get("iron", 0) * fbm(q, 3, 2, 3) * 0.012 * k
        if fine:
            out = out + kinds.get("iron", 0) * (fbm(q, 11, 4, 5) * 0.012 * k - 0.02 * k * smooth(0.5, 0.8, fbm(q, 5, 3, 6)))
            out = out + kinds.get("wood", 0) * ridged(q, (1.2, 12, 12), 3, 7) * 0.008 * k
            out = out + (kinds.get("cloth", 0) + kinds.get("cloth2", 0)) * fbm(q, 5, 3, 8) * 0.01 * k
            out = out + kinds.get("rope", 0) * 0.012 * k * np.sin((q[:, 0] + q[:, 1] + q[:, 2]) * 60)
            out = out + kinds.get("brass", 0) * fbm(q, 9, 3, 9) * 0.004 * k
            out = out + kinds.get("bone", 0) * ridged(q, (3, 1, 3), 3, 11) * 0.01 * k
        return np.asarray(out, F)

    return d


def gear():
    s = Sheet("gear", 2048)
    # The iron: a war harpoon, taller than a person, with a ring to pull.
    b = Body(0.5)
    b.add(limb([(0, -0.9, 0), (0, 1.6, 0), (0.02, 2.35, 0)], [0.05, 0.1, 0.085]), "x", 0.03, skin="iron")
    for a in range(3):
        t = a * 2.094
        c, n = np.cos(t), np.sin(t)
        b.add(limb([(0.05 * c, 0.15, 0.05 * n), (0.3 * c, 0.75, 0.3 * n), (0.42 * c, 1.15, 0.42 * n)], [0.075, 0.05, 0.012], (1, 1.6, 1)), "x", 0.05, skin="iron")
    b.add(egg((0, 1.62, 0), (0.17, 0.09, 0.17)), "x", 0.03, skin="iron")
    b.add(egg((0.0, 2.38, 0), (0.12, 0.13, 0.12)), "x", 0.03, skin="iron")
    b.add(ring((0.02, 2.68, 0), 0.25, 0.05), "x", 0.02, skin="iron")
    b.add(limb([(0.09, 1.95, 0.02), (-0.08, 2.0, 0.09), (-0.09, 2.05, -0.06), (0.08, 2.1, -0.08), (0.09, 2.14, 0.06), (-0.05, 2.2, 0.1)], 0.028), "x", 0.01, skin="rope")
    b.detail = rough_metal(0.5)
    s.put("spike", b, (-0.6, -1.0, -0.6), (0.6, 3.1, 0.6), 0.022, 1500, 0.25)
    # The great iron: twenty metres of riveted plate, driven in like a nail.
    b = Body(3.2)
    b.add(limb([(0, -3, 0), (0, 4, 0), (0, 14, 0)], [0.7, 1.25, 1.05]), "x", 0.2, skin="iron")
    for y in (1.6, 4.4, 7.4, 10.4, 13.2):
        b.add(ring((0, y, 0), 1.16 - abs(y - 5) * 0.012, 0.17, "y"), "x", 0.06, skin="iron")
        for i in range(10):
            a = i / 10 * 6.283 + y
            b.add(egg((1.32 * np.cos(a), y, 1.32 * np.sin(a)), (0.1, 0.1, 0.1)), "x", 0.02, skin="iron")
    for a in range(4):
        c, n = np.cos(a * 1.571 + 0.4), np.sin(a * 1.571 + 0.4)
        b.add(limb([(0.7 * c, 2.6, 0.7 * n), (2.3 * c, 5.0, 2.3 * n), (3.1 * c, 7.4, 3.1 * n)], [0.62, 0.42, 0.06], (1, 1.5, 1)), "x", 0.3, skin="iron")
    b.add(egg((0, 14.3, 0), (1.35, 0.75, 1.35)), "x", 0.2, skin="iron")
    b.add(ring((0, 16.3, 0), 1.75, 0.34), "x", 0.15, skin="iron")
    for i in range(7):
        a = 0.6 + i * 0.5
        b.add(ring((1.45 * np.cos(a), 12.6 - i * 0.85, 1.45 * np.sin(a)), 0.42, 0.11, "x" if i % 2 else "z", 12, 1.35), "x", 0.03, skin="iron")
    b.detail = rough_metal(2.2)
    s.put("great", b, (-3.6, -3.2, -3.6), (3.6, 18.6, 3.6), 0.11, 3600, 0.25)
    # The hook you throw.
    b = Body(0.16)
    b.add(limb([(-0.26, 0, 0), (0.1, 0, 0)], [0.022, 0.03]), "x", 0.015, skin="iron")
    b.add(ring((-0.31, 0, 0), 0.05, 0.014), "x", 0.008, skin="iron")
    for a in range(4):
        c, n = np.cos(a * 1.571 + 0.785), np.sin(a * 1.571 + 0.785)
        b.add(limb([(0.09, 0, 0), (0.19, 0.075 * c, 0.075 * n), (0.15, 0.17 * c, 0.17 * n), (0.03, 0.215 * c, 0.215 * n)], [0.026, 0.025, 0.02, 0.004]), "x", 0.012, skin="iron")
    b.add(limb([(-0.17, 0.025, 0), (-0.14, -0.02, 0.02), (-0.11, 0.0, -0.025), (-0.08, 0.026, 0)], 0.011), "x", 0.004, skin="rope")
    b.detail = rough_metal(0.14)
    s.put("hook", b, (-0.4, -0.27, -0.27), (0.26, 0.27, 0.27), 0.0085, 900, 0.125, tint=dict(iron="#4a4240", iron2="#8a8078"), sandy=0.2)

    # Boards. Nose at +x; you stand at the origin on top.
    def board(name, long, wide, tint, extra=None, side=0.25):
        b = Body(0.3)

        def deck(p):
            u = np.clip(p[:, 0] / long, -1, 1)
            half = wide * (1 - np.abs(u) ** 3.4) ** 0.5 * (1 - 0.12 * (1 - np.abs(u)) ** 2)
            lift = 0.17 * smooth(0.55, 1.05, u) + 0.09 * smooth(0.62, 1.05, -u)
            y = p[:, 1] - lift + 0.03 * (p[:, 2] / wide) ** 2
            out = np.maximum(np.abs(p[:, 2]) - half, np.abs(p[:, 0]) - long)
            q = np.stack([np.maximum(out + 0.018, 0), np.maximum(np.abs(y) - 0.006, 0)], 1)
            return ((np.linalg.norm(q, axis=1) - 0.014 + np.minimum(np.maximum(out + 0.018, np.abs(y) - 0.006), 0)) * 0.8).astype(F)

        b.add(deck, "x", 0.01, skin="wood")
        # Foot straps.
        for x, r in ((0.27, 12), (-0.3, -8)):
            b.add(limb([(x, 0.015, -wide * 0.72), (x + 0.02, 0.095, -0.05), (x + 0.02, 0.095, 0.05), (x, 0.015, wide * 0.72)], 0.012, (3.2, 1, 1)), "x", 0.006, skin="cloth")
        if extra:
            extra(b)
        b.detail = lambda p, k, fine: np.asarray(k.get("wood", 0) * (fbm(p, (2, 9, 9), 2, 3) * 0.002 + (ridged(p, (3, 40, 40), 3, 5) * 0.0011 - 0.0035 * np.exp(-(((np.abs((np.abs(p[:, 2]) % 0.088) - 0.044) - 0.044) / 0.0025) ** 2)) if fine else 0)) + k.get("iron", 0) * fbm(p, 30, 3, 7) * 0.002, F)
        s.put(name, b, (-long - 0.06, -0.17, -wide - 0.05), (long + 0.06, 0.32, wide + 0.05), 0.0125, 1100, side, tint=tint, sandy=0.35, views=[(35, 28, 1.5), (100, 55, 1.5)])

    board("plank", 0.86, 0.2, dict(wood="#96703f", cloth="#6b4326"))

    def keel(b):
        b.add(box((-0.32, -0.055, 0), (0.3, 0.05, 0.012), 0.01, (0, 0, 4)), "x", 0.01, skin="iron")
        for x in (0.62, 0.0, -0.62):
            b.add(limb([(x, 0.02, -0.17), (x, 0.028, 0), (x, 0.02, 0.17)], 0.011, (2.2, 0.8, 1)), "x", 0.004, skin="iron")

    board("keel", 0.92, 0.185, dict(wood="#5f3a24", cloth="#26656a", iron="#77706a", iron2="#b0a89c"), keel)

    def feather(b):
        for i in range(9):
            x = -0.62 + i * 0.15
            for k in (-1, 1):
                b.add(limb([(x + 0.06, 0.018, 0.012 * k), (x - 0.05, 0.022, k * (0.155 - 0.05 * abs(x)))], [0.009, 0.004], (1, 0.6, 1)), "x", 0.003, skin="bone")
        b.add(limb([(-0.8, 0.03, 0), (0.0, 0.024, 0), (0.72, 0.075, 0)], 0.01, (1, 0.7, 1)), "x", 0.004, skin="bone")

    board("feather", 0.8, 0.215, dict(wood="#c9a067", cloth="#d08a2a", bone="#efe3c4", bone2="#d9b77a"), feather)

    def runner(b):
        for z in (-1, 1):
            b.add(limb([(-0.8, 0.055, z * 0.1), (-0.5, 0.012, z * 0.186), (0.5, 0.012, z * 0.186), (0.86, 0.12, z * 0.09)], 0.013, (1, 1.2, 1)), "x", 0.004, skin="iron")
        b.add(egg((0.9, 0.15, 0), (0.075, 0.045, 0.1)), "x", 0.02, skin="iron")
        for i in range(5):
            b.add(limb([(-0.5 + i * 0.25, 0.024, -0.17), (-0.5 + i * 0.25, 0.024, 0.17)], 0.008, (2.4, 0.8, 1)), "x", 0.003, skin="iron")

    board("runner", 0.94, 0.19, dict(wood="#33302e", cloth="#8e2f1f", iron="#8a8a88", iron2="#c7c2b8"), runner)

    # A raider's sand yacht: three runners, a slatted deck, a raked mast.
    b = Body(0.9)
    b.add(limb([(-2.8, 0.62, 0), (0.2, 0.52, 0), (3.2, 0.78, 0)], [0.26, 0.4, 0.14], (1, 0.75, 1.55)), "x", 0.06, skin="wood")
    b.add(limb([(-1.0, 0.72, -2.25), (-1.0, 0.9, 0), (-1.0, 0.72, 2.25)], [0.12, 0.17, 0.12]), "x", 0.05, skin="wood")
    for x, z in ((-1.0, 2.25), (-1.0, -2.25), (2.75, 0)):
        b.add(limb([(x, 0.8, z), (x, 0.2, z)], [0.09, 0.07]), "x", 0.03, skin="iron")
        b.add(limb([(x - 0.75, 0.07, z), (x + 0.3, 0.05, z), (x + 0.72, 0.1, z), (x + 0.98, 0.34, z)], [0.05, 0.065, 0.055, 0.03], (1, 1, 1.6)), "x", 0.03, skin="iron")
    for i in range(7):
        b.add(plank((-1.95 + i * 0.27, 0.86, 0), (0.125, 0.03, 1.0 - 0.04 * abs(i - 3)), r=0.015), "x", 0.006, skin="wood")
    b.add(limb([(0.55, 0.7, 0), (0.32, 4.2, 0), (0.05, 6.5, 0)], [0.15, 0.11, 0.07]), "x", 0.03, skin="wood")
    b.add(ring((0.05, 6.65, 0), 0.24, 0.05), "x", 0.02, skin="iron")
    b.add(limb([(0.5, 1.5, 0), (-2.9, 1.85, 0)], [0.065, 0.04]), "x", 0.02, skin="wood")
    for z in (-1, 1):
        b.add(limb([(0.1, 6.2, 0), (-1.0, 0.85, z * 2.1)], 0.032), "x", 0.006, skin="rope")
        b.add(limb([(-2.2, 0.85, z * 0.72), (-2.2, 1.35, z * 0.72), (-0.6, 1.3, z * 0.72), (-0.6, 0.85, z * 0.72)], 0.032), "x", 0.01, skin="wood")
    b.add(limb([(0.1, 6.2, 0), (3.0, 0.8, 0)], 0.032), "x", 0.006, skin="rope")
    b.add(egg((-1.5, 1.05, 0.45), (0.3, 0.2, 0.22)), "x", 0.03, skin="cloth")
    b.add(box((-0.75, 1.08, -0.4), (0.24, 0.2, 0.24), 0.03), "x", 0.01, skin="wood")
    b.detail = rough_metal(0.8)
    s.put("yacht", b, (-3.2, -0.05, -2.6), (3.3, 6.9, 2.6), 0.05, 4200, 0.25, tint=dict(wood="#5b4030", cloth="#7d2420", iron="#5a3524"), sandy=0.5)
    # A flag to ride past: a leaning pole, a weight of stones, a string of bones.
    b = Body(0.45)
    b.add(limb([(0, -0.5, 0), (0.06, 1.9, 0), (0.02, 3.9, 0)], [0.055, 0.045, 0.026]), "x", 0.01, skin="wood")
    rng = np.random.default_rng(3)
    for i in range(9):
        a = i * 0.7
        b.add(egg((0.22 * np.cos(a), 0.06 + 0.13 * (i // 4), 0.22 * np.sin(a)), (0.15 + 0.05 * rng.random(), 0.1, 0.13), (0, i * 40, 8)), "x", 0.02, skin="rock")
    for y in (1.2, 2.6, 3.7):
        b.add(ring((0.04, y, 0), 0.05, 0.016, "y", 10), "x", 0.006, skin="rope")
    b.detail = rough_metal(0.4)
    s.put("pole", b, (-0.5, -0.55, -0.5), (0.5, 4.0, 0.5), 0.03, 620, 0.125, sandy=0.5)
    # Raiders' barrier: sharpened stakes lashed crosswise with a net of rope between.
    b = Body(0.8)
    b.add(limb([(0, 1.5, -3.1), (0, 1.55, 3.1)], 0.13), "x", 0.03, skin="wood")
    for i in range(7):
        z = -2.7 + i * 0.9
        k = 1 if i % 2 else -1
        b.add(limb([(k * 1.35, -0.35, z), (0, 1.5, z), (-k * 1.25, 3.2, z + 0.1)], [0.1, 0.105, 0.02]), "x", 0.03, skin="wood")
        b.add(ring((0, 1.52, z), 0.2, 0.04, "x", 10), "x", 0.015, skin="rope")
    for i in range(6):
        b.add(limb([(-0.7, 2.5, -2.9 + i * 0.95), (-0.45, 1.1, -2.45 + i * 0.95), (-0.75, 0.1, -2.9 + i * 0.95)], 0.036), "x", 0.01, skin="rope")
    for y in (0.6, 1.2, 1.9, 2.4):
        b.add(limb([(-0.62, y, -3.0), (-0.5, y - 0.12, 0), (-0.62, y, 3.0)], 0.036), "x", 0.01, skin="rope")
    b.detail = rough_metal(0.8)
    s.put("net", b, (-1.6, -0.4, -3.3), (1.6, 3.4, 3.3), 0.05, 1500, 0.125, tint=dict(wood="#5b4030"))
    # The cairn a relic waits on.
    b = Body(0.6)
    for i in range(12):
        t = i / 12
        a = i * 2.4
        r = 0.5 * (1 - t) ** 0.8
        b.add(egg((r * np.cos(a), 0.08 + t * 0.86, r * np.sin(a)), (0.32 - 0.12 * t, 0.13, 0.26 - 0.08 * t), (0, i * 50, 6)), "x", 0.03, skin="rock")
    b.add(egg((0, 0.99, 0), (0.32, 0.06, 0.29)), "x", 0.03, skin="rock")
    b.add(limb([(0.5, 0.0, 0.2), (0.45, 1.0, 0.22), (0.38, 1.75, 0.2)], [0.03, 0.026, 0.016]), "x", 0.01, skin="wood")
    b.detail = rough_metal(0.5)
    s.put("cairn", b, (-0.95, -0.12, -0.95), (0.95, 1.85, 0.95), 0.03, 1100, 0.125, foot=0.8)
    relics(s)
    s.save()


def relics(s):
    """Ten small things, each about a hand long, set down by somebody. Origin at their middle."""

    def small(name, build, tint=None, sandy=0.25, box_=0.24):
        b = Body(0.1, 0.04)
        build(b)
        b.detail = rough_metal(0.09)
        s.put(name, b, (-box_,) * 3, (box_,) * 3, 0.0058, 950, 0.125, tint=tint, sandy=sandy, views=[(35, 22, 1.3), (110, 40, 1.3)])

    def bowl(b):
        b.add(egg((0, 0, 0), (0.17, 0.125, 0.17)), "x", 0.01, skin="brass")
        b.cut(egg((0, 0.045, 0), (0.156, 0.135, 0.156)), 0.006)
        b.cut(box((0, 0.17, 0), (0.3, 0.1, 0.3), 0.005), 0.006)
        b.add(ring((0, 0.068, 0), 0.148, 0.01, "y"), "x", 0.006, skin="brass", late=True)
        b.add(limb([(-0.1, 0.1, 0.06), (0.17, 0.12, -0.08)], [0.016, 0.02]), "x", 0.004, skin="wood", late=True)

    def comb(b):
        b.add(egg((0, 0.09, 0), (0.17, 0.075, 0.022)), "x", 0.01, skin="bone")
        for i in range(11):
            x = -0.13 + i * 0.026
            b.add(limb([(x, 0.07, 0), (x * 1.03, -0.13 + 0.02 * abs(i - 5) / 5, 0)], [0.009, 0.0045]), "x", 0.004, skin="bone")
        b.cut(egg((0, 0.1, 0), (0.03, 0.03, 0.1)), 0.004)

    def lens(b):
        b.add(egg((0, 0.03, 0), (0.12, 0.12, 0.035)), "x", 0.004, skin="glass")
        b.add(ring((0, 0.03, 0), 0.125, 0.016), "x", 0.004, skin="brass")
        b.add(limb([(0, -0.1, 0), (0, -0.21, 0)], [0.018, 0.014]), "x", 0.01, skin="wood")

    def bell(b):
        b.add(limb([(0, -0.1, 0), (0, 0.02, 0), (0, 0.1, 0)], [0.125, 0.095, 0.05]), "x", 0.01, skin="brass")
        b.cut(limb([(0, -0.26, 0), (0, 0.0, 0)], [0.13, 0.075]), 0.006)
        b.add(ring((0, 0.165, 0), 0.035, 0.012), "x", 0.006, skin="brass", late=True)
        b.add(egg((0, -0.13, 0), (0.028, 0.032, 0.028)), "x", 0.004, skin="iron", late=True)
        b.add(limb([(0, 0.0, 0), (0, -0.12, 0)], 0.007), "x", 0.004, skin="iron", late=True)

    def flute(b):
        for i in range(5):
            z = -0.075 + i * 0.037
            b.add(limb([(-0.19 + 0.03 * i, 0, z), (0.17, 0, z)], 0.0195), "x", 0.003, skin="wood")
        b.add(limb([(0.06, 0.02, -0.095), (0.06, 0.024, 0.095)], 0.012, (2, 1, 1)), "x", 0.003, skin="cloth")
        for i in range(5):
            b.cut(limb([(0.12, 0, -0.075 + i * 0.037), (0.24, 0, -0.075 + i * 0.037)], 0.0125), 0.003)

    def spur(b):
        b.add(egg((0, 0, 0), (0.15, 0.05, 0.15)), "x", 0.006, skin="brass")
        b.cut(egg((0, 0.07, 0), (0.12, 0.045, 0.12)), 0.004)
        b.add(egg((0, 0.016, 0), (0.118, 0.008, 0.118)), "x", 0.002, skin="cloth2", late=True)
        b.add(limb([(-0.085, 0.034, 0.02), (0.09, 0.034, -0.02)], [0.004, 0.012], (1, 0.5, 1)), "x", 0.002, skin="iron", late=True)
        b.add(ring((-0.17, 0, 0), 0.03, 0.009, "y"), "x", 0.006, skin="brass", late=True)

    def tooth(b):
        b.add(limb([(-0.15, -0.05, 0), (-0.02, 0.055, 0), (0.1, 0.05, 0), (0.2, -0.04, 0)], [0.066, 0.06, 0.042, 0.006]), "x", 0.02, skin="bone")
        for i in range(4):
            b.cut(ring((-0.1 + i * 0.05, 0.0, 0), 0.075, 0.006, "x", 14), 0.004)
        b.add(limb([(-0.17, -0.02, 0), (-0.2, 0.05, 0.03), (-0.14, 0.12, 0.0)], 0.009), "x", 0.004, skin="rope", late=True)

    def tile(b):
        b.add(box((0, 0, 0), (0.17, 0.02, 0.13), 0.012), "x", 0.004, skin="blue")
        b.cut(box((0.2, 0.0, 0.14), (0.09, 0.1, 0.05), 0.01, (0, 32, 0)), 0.01)
        for r in (0.03, 0.065, 0.1):
            b.add(ring((-0.01, 0.018, 0), r, 0.006, "y"), "x", 0.004, skin="brass")

    def chime(b):
        b.add(limb([(-0.14, 0.17, 0), (0.14, 0.17, 0)], 0.013), "x", 0.004, skin="wood")
        for i in range(5):
            x = -0.11 + i * 0.055
            b.add(limb([(x, 0.16, 0), (x, 0.09, 0)], 0.004), "x", 0.002, skin="rope")
            b.add(limb([(x, 0.09, 0), (x, -0.06 - 0.03 * (i % 3), 0)], 0.0145), "x", 0.003, skin="glass")

    def eyelash(b):
        b.add(limb([(-0.2, -0.09, 0), (-0.06, 0.03, 0), (0.08, 0.075, 0), (0.21, 0.06, 0)], [0.03, 0.026, 0.017, 0.004]), "x", 0.006, skin="dark")
        for i in range(3):
            b.add(ring((-0.165 + i * 0.03, -0.06 + i * 0.026, 0), 0.033, 0.007, "x", 12), "x", 0.003, skin="cloth")

    small("bowl", bowl)
    small("comb", comb)
    small("lens", lens)
    small("bell", bell)
    small("flute", flute, dict(wood="#c2a05c", cloth="#8e2f1f"))
    small("spur", spur)
    small("tooth", tooth)
    small("tile", tile)
    small("chime", chime)
    small("eyelash", eyelash)


def masonry(k=1.0, course=0.42):
    """Cut stone or brick, laid in courses, worn round at the edges."""

    def d(p, kinds, fine):
        st = kinds.get("stone", 0)
        out = st * fbm(p, 0.5, 2, 3) * 0.14 * k + kinds.get("rock", 0) * fbm(p, 0.5, 3, 4) * 0.3 * k
        if fine:
            row = np.floor(p[:, 1] / course)
            fy = np.abs(p[:, 1] / course - row - 0.5) * 2
            a = np.where(np.abs(p[:, 0]) > np.abs(p[:, 2]), p[:, 2], p[:, 0]) / (course * 2.1) + 0.5 * (row % 2)
            fx = np.abs(a - np.floor(a) - 0.5) * 2
            joint = np.maximum(smooth(0.82, 0.99, fy), smooth(0.92, 1.0, fx))
            out = out + st * (-0.055 * joint + 0.03 * _cell(row, np.floor(a)) + fbm(p, 3.5, 4, 5) * 0.03) * k
            out = out + kinds.get("plaster", 0) * (fbm(p, 1.6, 4, 6) * 0.035 - 0.05 * smooth(0.86, 1, ridged(p, 0.8, 3, 7))) * k
            out = out + kinds.get("rock", 0) * (ridged(p, (0.5, 2.6, 0.5), 4, 8) * 0.07 + fbm(p, 3, 4, 9) * 0.04) * k
            out = out + kinds.get("bone", 0) * (ridged(p, (2.4, 0.5, 2.4), 4, 10) * 0.045 + fbm(p, 2, 3, 11) * 0.03 - 0.09 * smooth(0.9, 1.0, ridged(p, (0.7, 0.35, 0.7), 2, 12))) * k
            out = out + kinds.get("glass", 0) * (fbm(p, 2.2, 3, 13) * 0.03) * k
            out = out + kinds.get("wood", 0) * ridged(p, (1, 5, 5), 3, 14) * 0.02 * k
        return np.asarray(out, F)

    return d


def _cell(i, j):
    v = np.sin(i * 127.1 + j * 311.7) * 43758.5453
    return (v - np.floor(v)).astype(F)


def stone():
    s = Sheet("stone", 2048)
    # A rib, planted at the origin, arching over towards -z. Twenty six metres.
    b = Body(1.6)
    pts, rad = [], []
    for t in np.linspace(0, 1, 9):
        a = t * 1.75
        pts.append((0.6 * np.sin(t * 3), -3 + 24.5 * np.sin(a) ** 0.92 + 3 * t, -(1 - np.cos(a)) * 17.5 - 0.2))
        rad.append(np.interp(t, [0, 0.12, 0.5, 0.85, 1], [1.75, 1.6, 1.25, 0.8, 0.2]))
    b.add(limb(pts, rad, (1.25, 1, 1)), "x", 0.3, skin="bone")
    b.detail = masonry(1.4)
    s.put("rib", b, (-3, -3.6, -26), (3, 26.5, 2.4), 0.2, 680, 0.25, foot=3.0, views=[(20, 6, 1.4), (80, 12, 1.4)])
    # A skull, half buried, big as a house: whose ribs these are.
    b = Body(2.2)
    b.add(egg((0, 3.4, 0), (5.2, 4.0, 4.2)), "x", 1.0, skin="bone")
    b.add(egg((6.4, 1.6, 0), (5.0, 2.3, 2.5), (0, 0, -9)), "x", 1.6, skin="bone")
    b.add(limb([(1.0, 5.2, 2.2), (4.2, 5.0, 3.1), (7.8, 2.8, 2.2)], [0.8, 0.9, 0.5]), "x", 0.7, True, "bone")
    b.add(limb([(1.0, 1.0, 3.6), (5.0, 0.6, 3.9), (9.5, 0.2, 2.2)], [1.0, 0.7, 0.5]), "x", 0.7, True, "bone")
    b.cut(egg((3.4, 3.3, 3.5), (1.75, 1.45, 1.6)), 0.5, True)
    b.cut(egg((10.3, 2.6, 0.9), (0.9, 0.6, 0.45), (0, 10, 0)), 0.3, True)
    b.cut(egg((-1.6, 3.4, 4.2), (1.9, 1.3, 1.0)), 0.5, True)
    for i in range(8):
        x = 5.0 + i * 0.75
        b.add(limb([(x, 0.2, 2.55 - 0.14 * i), (x + 0.1, -1.3, 2.7 - 0.14 * i)], [0.36, 0.12]), "x", 0.1, True, "bone", late=True)
    b.detail = masonry(1.6)
    s.put("skull", b, (-6, -1.8, -5.6), (12.4, 8.4, 5.6), 0.2, 1900, 0.25, foot=2.6)
    # Towers of the city under the wind.
    b = Body(1.6)
    b.add(box((0, 6, 0), (3.6, 9, 3.6), 0.35, (0, 8, 0), 0.24), "x", 0.2, skin="stone")
    b.add(box((0, 14.2, 0), (3.2, 0.5, 3.2), 0.2, (0, 8, 0)), "x", 0.1, skin="stone")
    b.add(egg((0, 14.6, 0), (2.55, 2.4, 2.55)), "x", 0.2, skin="plaster")
    b.cut(box((2.0, 18.0, 2.4), (2.2, 2.0, 2.2), 0.3, (20, 30, 10)), 0.3)
    for a in range(4):
        t = a * 90 + 8
        c, n = np.cos(np.radians(t)), np.sin(np.radians(t))
        b.cut(box((3.0 * c, 11.4, 3.0 * n), (1.2, 1.25, 0.62), 0.3, (0, -t, 0)), 0.12)
        b.cut(egg((3.0 * c, 12.7, 3.0 * n), (1.2, 0.7, 0.62), (0, -t, 0)), 0.12)
        b.cut(box((3.5 * c, 5.6, 3.5 * n), (0.9, 0.8, 0.36), 0.2, (0, -t, 0)), 0.1)
    for i in range(12):
        a = i / 12 * 6.283
        b.add(limb([(2.9 * np.cos(a), 9.1, 2.9 * np.sin(a)), (4.3 * np.cos(a), 9.15, 4.3 * np.sin(a))], [0.15, 0.13]), "x", 0.05, skin="wood")
    b.detail = masonry(1.0)
    s.put("tower_a", b, (-5, -3.2, -5), (5, 17.8, 5), 0.17, 1150, 0.25, foot=3.0)
    b = Body(1.6)
    b.add(limb([(0, -3, 0), (0, 9, 0), (0, 12.6, 0)], [4.0, 3.2, 3.4]), "x", 0.2, skin="plaster")
    b.cut(limb([(0, 9.4, 0), (0, 20, 0)], [2.5, 2.7]), 0.2)
    b.cut(box((-2.4, 13.4, 1.6), (3.2, 2.4, 3.2), 0.4, (18, 20, 24)), 0.5)
    for y in (3.0, 7.2):
        b.add(ring((0, y, 0), 3.75 - y * 0.06, 0.24, "y", 26), "x", 0.1, skin="stone")
    for i in range(7):
        a = i / 7 * 6.283 + 0.3
        b.cut(box((3.3 * np.cos(a), 5.2, 3.3 * np.sin(a)), (0.9, 0.95, 0.4), 0.3, (0, -np.degrees(a), 0)), 0.1)
    b.detail = masonry(1.0)
    s.put("tower_b", b, (-4.8, -3.2, -4.8), (4.8, 13.4, 4.8), 0.16, 1000, 0.25, foot=3.0)
    # A length of wall with an arcade; and its weak place, bricked up in a hurry.
    b = Body(1.4)
    b.add(box((0, 2.6, 0), (5.8, 5.2, 1.2), 0.2, None, 0.0), "x", 0.2, skin="stone")
    for i in range(6):
        b.add(box((-4.9 + i * 1.95, 8.15, 0), (0.62, 0.72, 0.9), 0.12), "x", 0.08, skin="stone")
    for x in (-2.9, 2.9):
        b.cut(box((x, 2.0, 1.3), (1.35, 2.6, 0.6), 0.2), 0.12)
        b.cut(egg((x, 4.6, 1.3), (1.35, 1.3, 0.6)), 0.12)
    b.cut(box((5.4, 8.4, 0), (1.6, 1.5, 2), 0.3, (0, 0, 32)), 0.4)
    b.detail = masonry(1.0)
    s.put("wall", b, (-6.2, -2.8, -1.8), (6.2, 9.2, 1.8), 0.13, 850, 0.25, foot=2.4)
    b = Body(1.4)
    b.add(box((0, 2.4, 0), (5.6, 5.0, 0.9), 0.25), "x", 0.2, skin="plaster")
    rng = np.random.default_rng(5)
    for i in range(30):
        b.add(box((-4.8 + 9.6 * rng.random(), 7.2 * rng.random(), 0.75 * np.sign(rng.random() - 0.5)), (0.5, 0.22, 0.32), 0.08, (0, 0, 8 * (rng.random() - 0.5))), "x", 0.05, skin="stone")
    for x in (-3.4, 0.2, 3.5):
        b.add(limb([(x, -1, 1.25), (x + 0.2, 7.6, 1.0)], 0.2), "x", 0.05, True, "wood")
    b.add(limb([(-5.2, 2.4, 1.3), (5.2, 3.0, 1.3)], 0.17), "x", 0.05, True, "wood")
    b.add(limb([(-5.2, 5.4, 1.2), (5.2, 5.0, 1.2)], 0.17), "x", 0.05, True, "wood")
    b.detail = masonry(1.0)
    s.put("gate", b, (-6.2, -2.8, -1.9), (6.2, 8.4, 1.9), 0.13, 900, 0.25, foot=2.4, tint=dict(plaster="#e3c08d", wood="#6b4a30"))
    # Natural stone: bars of it across the soft miles, and boulders.
    for name, seed, size in (("bar", 5, (5.6, 5.2, 2.4)), ("rock_a", 6, (2.1, 1.7, 1.7)), ("rock_b", 7, (2.4, 1.0, 2.0))):
        b = Body(1.6)
        rng = np.random.default_rng(seed)
        b.add(egg((0, size[1] * 0.45, 0), (size[0] * 0.82, size[1] * 0.85, size[2] * 0.8)), "x", 0.4, skin="rock")
        for i in range(8):
            c = (rng.random(3) - 0.5) * 1.35 * np.array(size)
            c[1] = abs(c[1]) * 1.15
            b.add(box(c, np.array(size) * (0.22 + 0.22 * rng.random(3)), 0.25 * size[2] / 2, tuple(rng.random(3) * 60 - 30)), "x", 0.45 * size[2] / 2, skin="rock")
        b.detail = masonry(size[2] / 2.0)
        s.put(name, b, (-size[0] * 1.3, -size[1] * 0.4, -size[2] * 1.5), (size[0] * 1.3, size[1] * 2.0, size[2] * 1.5), size[2] * 0.055, 640 if name == "bar" else 520, 0.25 if name == "bar" else 0.125, foot=1.2)
    # Glass: shards standing where lightning went to ground, and the crusted root of one strike.
    b = Body(0.9)
    rng = np.random.default_rng(8)
    for i in range(9):
        a = rng.random() * 6.283
        h = 1.2 + 2.6 * rng.random() ** 1.6
        x, z = 0.75 * np.cos(a) * rng.random(), 0.75 * np.sin(a) * rng.random()
        b.add(box((x + 0.2 * h * np.cos(a), h * 0.42, z + 0.2 * h * np.sin(a)), (0.17 + 0.05 * h, h * 0.72, 0.13 + 0.04 * h), 0.03, (np.degrees(np.sin(a)) * 0.4, i * 41, -np.degrees(np.cos(a)) * 0.4), 0.88), "x", 0.05, skin="glass")
    b.detail = masonry(0.7)
    s.put("shard", b, (-2.2, -0.8, -2.2), (2.2, 4.6, 2.2), 0.075, 900, 0.125, sandy=0.35, foot=0.5)
    b = Body(0.6)
    rng = np.random.default_rng(11)

    def branch(at, way, r, n):
        pts, rs = [at], [r]
        for i in range(4):
            way = way + (rng.random(3) - 0.5) * 0.75
            way = way / np.linalg.norm(way)
            at = at + way * r * 3.6
            pts.append(at)
            rs.append(r * (1 - 0.17 * (i + 1)))
        b.add(limb(pts, rs), "x", 0.06, skin="glass")
        if n:
            for _ in range(2):
                branch(pts[2 + int(rng.random() * 2)], way + (rng.random(3) - 0.5) * 1.5, r * 0.62, n - 1)

    branch(A(0, -0.3, 0), A(0.1, 1, 0.05), 0.2, 2)
    b.detail = masonry(0.8)
    s.put("root", b, (-2.4, -0.7, -2.4), (2.4, 3.6, 2.4), 0.05, 1000, 0.125, sandy=0.3, tint=dict(glass="#5a5240", glass2="#cdbf94"))
    # A plate of the Sleeper's back, breaking the sand like a reef.
    b = Body(1.8)
    for i in range(5):
        x = -5 + i * 2.5
        h = [2.2, 4.2, 5.4, 4.4, 2.4][i]
        b.add(limb([(x, -2, 0), (x - 0.4, h * 0.5, 0.1), (x - 1.3, h, 0.2)], [2.0, 1.35, 0.2], (1.25, 1, 0.55)), "x", 0.8, skin="bone")
    b.detail = masonry(1.5)
    s.put("plate", b, (-8, -3.6, -2.6), (7.5, 6.4, 2.6), 0.16, 640, 0.25, foot=2.2, tint=dict(bone="#a5714c", bone2="#5e3a28"))
    s.save()


def camp():
    s = Sheet("camp", 2048)
    # The big tent: a ridge of poles and heavy striped cloth, open at the front.
    b = Body(1.0)

    def cloth(p):
        x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
        sag = 0.22 * np.sin(np.clip((x + 3) / 6, 0, 1) * np.pi * 3) ** 2
        top = 3.3 - sag * 0.5 - 0.1 * np.abs(x)
        line = top - z * 0.72 - 0.28 * np.sin(np.clip(z / 3.4, 0, 1) * np.pi) - 0.05 * np.sin(x * 5) * smooth(0.4, 3, z)
        d = np.maximum(np.abs(y - line) * 0.8 - 0.05, np.maximum(np.abs(x) - 3.1 - 0.06 * np.sin(z * 4), z - 3.6))
        back = np.maximum(np.abs(x + 2.9) - 0.05 - 0.03 * np.sin(z * 7), np.maximum(y - line, -y - 0.3))
        return (np.minimum(d, back) * 0.8).astype(F)

    b.add(cloth, "x", 0.02, skin="cloth")
    for x in (-2.8, 0, 2.8):
        b.add(limb([(x, -0.4, 0), (x, 3.5, 0)], [0.08, 0.06]), "x", 0.02, skin="wood")
    for x in (-3.0, 3.0):
        b.add(limb([(x, 0.95, 3.4), (x * 1.32, -0.1, 5.0)], 0.02), "x", 0.01, True, "rope")
        b.add(limb([(x * 1.32, 0.25, 5.0), (x * 1.32, -0.3, 5.0)], 0.05), "x", 0.01, True, "wood")
    b.detail = rough_metal(1.0)
    s.put("tent", b, (-4.3, -0.5, -5.3), (4.3, 3.8, 5.3), 0.06, 2600, 0.25, tint=dict(cloth="#a8452c"))
    b = Body(1.0)
    b.add(cloth, "x", 0.02, skin="cloth")
    b.add(limb([(2.8, -0.4, 0), (2.8, 3.5, 0)], [0.08, 0.06]), "x", 0.02, skin="wood")
    b.detail = rough_metal(1.0)
    s.put("tent_b", b, (-4.3, -0.5, -4.2), (4.3, 3.8, 4.2), 0.07, 1300, 0.25, tint=dict(cloth="#cdb07c"))
    # The well: a ring of stone, an iron frame made of Moller's spikes, a bucket.
    b = Body(0.8)
    b.add(limb([(0, -0.6, 0), (0, 0.95, 0)], [1.35, 1.2]), "x", 0.06, skin="stone")
    b.cut(limb([(0, 0.25, 0), (0, 2, 0)], 0.85), 0.05)
    b.cut(box((0, 1.75, 0), (3, 0.85, 3), 0.02), 0.05)
    for z in (-1, 1):
        b.add(limb([(0, 0.3, z * 1.05), (0, 2.6, z * 0.95)], [0.09, 0.07]), "x", 0.03, skin="iron", late=True)
    b.add(limb([(0, 2.5, -1.25), (0, 2.5, 1.25)], 0.08), "x", 0.03, skin="wood", late=True)
    b.add(limb([(0, 2.45, 0.1), (0, 1.35, 0.1)], 0.02), "x", 0.01, skin="rope", late=True)
    b.add(limb([(0, 1.0, 0.1), (0, 1.3, 0.1)], [0.17, 0.21]), "x", 0.02, skin="wood", late=True)
    b.add(ring((0, 1.42, 0.1), 0.16, 0.014), "x", 0.01, skin="iron", late=True)
    b.detail = masonry(0.7, 0.3)
    s.put("well", b, (-1.6, -0.7, -1.6), (1.6, 2.9, 1.6), 0.04, 1900, 0.25, foot=0.6)
    # The forge: a clay dome with a fire in it, an anvil, a rack of iron.
    b = Body(0.8)
    b.add(egg((0, 0.5, 0), (1.3, 1.25, 1.2)), "x", 0.1, skin="clay")
    b.add(limb([(-0.35, 1.4, 0), (-0.45, 2.7, 0)], [0.42, 0.28]), "x", 0.2, skin="clay")
    b.cut(limb([(-0.45, 2.3, 0), (-0.45, 3, 0)], 0.19), 0.05)
    b.cut(egg((1.05, 0.55, 0), (0.85, 0.5, 0.52)), 0.1)
    b.add(egg((0.6, 0.2, 0), (0.42, 0.16, 0.38)), "x", 0.04, skin="ember", late=True)
    b.add(limb([(2.1, -0.2, 0.5), (2.1, 0.5, 0.5)], [0.26, 0.2]), "x", 0.03, skin="wood", late=True)
    b.add(limb([(1.72, 0.66, 0.5), (2.35, 0.66, 0.5), (2.65, 0.7, 0.5)], [0.12, 0.13, 0.03], (1, 0.8, 0.9)), "x", 0.03, skin="iron", late=True)
    for i in range(4):
        b.add(limb([(0.4 + i * 0.22, -0.1, -1.55), (0.3 + i * 0.22, 1.9 - i * 0.16, -1.3)], [0.03, 0.05]), "x", 0.01, skin="iron", late=True)
    b.detail = masonry(0.7)
    s.put("forge", b, (-1.7, -0.4, -1.9), (2.9, 3.0, 1.6), 0.045, 2300, 0.25, foot=0.5)
    # A lantern on a crook, for the line of lights.
    b = Body(0.5)
    b.add(limb([(0, -0.5, 0), (0.05, 2.7, 0), (0.25, 3.05, 0), (0.55, 2.95, 0)], [0.055, 0.045, 0.035, 0.02]), "x", 0.01, skin="iron")
    b.add(limb([(0.55, 2.95, 0), (0.55, 2.72, 0)], 0.012), "x", 0.004, skin="iron")
    b.add(egg((0.55, 2.5, 0), (0.13, 0.17, 0.13)), "x", 0.006, skin="ember")
    for a in range(5):
        c, n = np.cos(a * 1.257), np.sin(a * 1.257)
        b.add(limb([(0.55, 2.7, 0), (0.55 + 0.15 * c, 2.52, 0.15 * n), (0.55, 2.3, 0)], 0.012), "x", 0.004, skin="iron")
    b.detail = rough_metal(0.4)
    s.put("lantern", b, (-0.2, -0.55, -0.25), (0.8, 3.15, 0.25), 0.022, 800, 0.125, sandy=0.4)
    # The wind harp: ribs of old iron strung with wire, taller than the tents.
    b = Body(1.0)
    b.add(limb([(-1.6, -0.6, 0), (-1.35, 3.2, 0), (-0.2, 5.6, 0), (1.5, 6.1, 0)], [0.2, 0.17, 0.13, 0.05]), "x", 0.05, skin="iron")
    b.add(limb([(-1.6, 0.35, 0), (1.9, 0.1, 0)], [0.17, 0.1]), "x", 0.05, skin="wood")
    for i in range(9):
        t = i / 8
        b.add(limb([(-1.25 + 2.9 * t, 0.3 - 0.2 * t, 0), (np.interp(t, [0, 0.3, 1], [-1.33, -0.9, 1.35]), np.interp(t, [0, 0.3, 1], [2.9, 4.4, 6.05]), 0)], 0.018), "x", 0.006, skin="brass")
    for x in (-1.5, 1.7):
        b.add(egg((x, 0, 0), (0.5, 0.35, 0.45)), "x", 0.05, skin="rock")
    b.detail = rough_metal(0.9)
    s.put("harp", b, (-2.3, -0.7, -0.7), (2.4, 6.5, 0.7), 0.045, 1900, 0.25, sandy=0.4)
    # A date palm: a leaning ringed trunk, and one frond to make a crown of.
    b = Body(0.9)
    b.add(limb([(0, -0.6, 0), (0.25, 2.2, 0.05), (0.75, 4.6, 0.1), (1.35, 6.6, 0.1)], [0.36, 0.25, 0.22, 0.27]), "x", 0.05, skin="wood")
    for i in range(7):
        a = i * 0.9
        b.add(egg((1.38 + 0.24 * np.cos(a), 6.35, 0.1 + 0.24 * np.sin(a)), (0.13, 0.26, 0.13)), "x", 0.03, skin="clay")
    b.detail = lambda p, k, fine: np.asarray(k.get("wood", 0) * (0.05 * np.abs(np.sin(p[:, 1] * 10 + 1.5 * np.sin(np.arctan2(p[:, 2], p[:, 0] - 0.4) * 3))) + (fbm(p, 6, 3, 5) * 0.03 if fine else 0)), F)
    s.put("palm", b, (-0.5, -0.7, -0.6), (2.0, 7.1, 0.8), 0.05, 1100, 0.125, tint=dict(wood="#8a6b4a", clay="#8a4a1e"))
    spine = np.array([(0, 0, 0), (0.9, 0.42, 0), (1.9, 0.45, 0), (2.8, 0.05, 0), (3.4, -0.7, 0)], F)
    at = lambda t: np.array([np.interp(t * 4, range(5), spine[:, k]) for k in range(3)], F)
    V, U, T = [], [], []

    def quad(a, b, c, d, u0, u1):
        """Both faces of a strip from a-b to c-d."""
        for flip in (0, 1):
            k = len(V)
            V.extend([a, b, c, d])
            U.extend([(u0, 0.03), (u1, 0.03), (u0, 0.97), (u1, 0.97)])
            T.extend([(k, k + 1, k + 3), (k, k + 3, k + 2)] if not flip else [(k, k + 3, k + 1), (k, k + 2, k + 3)])

    for i in range(6):
        a, c = at(i / 6), at((i + 1) / 6)
        w = 0.045 * (1 - i / 7)
        quad(a - A(0, 0, w), a + A(0, 0, w), c - A(0, 0, w * 0.85), c + A(0, 0, w * 0.85), 0.8, 0.97)
    for i in range(24):
        t = 0.08 + i / 24 * 0.92
        q = at(t)
        ln = 1.0 * np.sin(np.pi * (0.16 + 0.8 * t)) ** 0.7
        for side in (-1, 1):
            tip = q + A(0.62 * ln, (-0.34 + 0.12 * np.sin(i * 2.1)) * ln, side * ln)
            mid = q + A(0.32 * ln, 0.05 * ln, side * 0.52 * ln)
            wide = A(0.062, 0, -side * 0.018)
            u0 = 0.05 + 0.18 * (i % 4)
            quad(q - wide * 0.5, q + wide * 0.5, mid - wide, mid + wide, u0, u0 + 0.15)
            quad(mid - wide, mid + wide, tip - wide * 0.1, tip + wide * 0.1, u0, u0 + 0.15)
    frond = Mesh(np.array(V, F), T, np.array(U, F))
    # Light comes through a leaf, so both faces take it from above.
    frond.n = np.where(frond.n[:, 1:2] < 0, frond.n * A(1, -0.4, 1), frond.n)
    frond.n /= np.linalg.norm(frond.n, axis=1, keepdims=True)

    def leaf(p, n, o):
        k = fbm(p, (2, 2, 2), 3, 5)
        rgb = mix(lin("#58703a"), lin("#a59a57"), np.clip(0.3 + 0.7 * k + 0.35 * smooth(0.5, 1.0, np.abs(p[:, 2])), 0, 1))
        return dict(rgb=mix(rgb, lin("#8a6b4a"), (np.abs(p[:, 2]) < 0.05).astype(F)) * (0.8 + 0.2 * np.sin(p[:, 0] * 160))[:, None], rough=0.62)

    s.leafy("frond", frond, 0.125, leaf)
    # Small things that make it somebody's home.
    b = Body(0.4)
    b.add(egg((0, 0.38, 0), (0.33, 0.42, 0.33)), "x", 0.04, skin="clay")
    b.add(limb([(0, 0.7, 0), (0, 0.95, 0)], [0.13, 0.16]), "x", 0.05, skin="clay")
    b.cut(limb([(0, 0.8, 0), (0, 1.2, 0)], [0.09, 0.13]), 0.01)
    b.add(limb([(0.12, 0.88, 0), (0.33, 0.78, 0), (0.3, 0.55, 0)], 0.03), "x", 0.02, skin="clay", late=True)
    b.detail = rough_metal(0.35)
    s.put("jar", b, (-0.45, -0.1, -0.45), (0.45, 1.05, 0.45), 0.024, 500, 0.125, foot=0.4)
    b = Body(0.5)
    for i in range(6):
        a = i * 1.047
        b.add(limb([(0.75 * np.cos(a), 0.05, 0.75 * np.sin(a)), (0.0, 0.42, 0.0)], [0.075, 0.05]), "x", 0.02, skin="dark")
    for i in range(11):
        a = i / 11 * 6.283
        b.add(egg((0.98 * np.cos(a), 0.05, 0.98 * np.sin(a)), (0.2, 0.14, 0.16), (0, i * 40, 0)), "x", 0.02, skin="rock")
    b.add(egg((0, 0.05, 0), (0.5, 0.13, 0.5)), "x", 0.03, skin="ember")
    b.detail = rough_metal(0.4)
    s.put("fire", b, (-1.25, -0.15, -1.25), (1.25, 0.6, 1.25), 0.035, 900, 0.125, sandy=0.3)
    b = Body(0.6)
    b.add(limb([(-1.5, -0.3, 0), (-1.5, 1.3, 0)], 0.05), "x", 0.01, skin="wood")
    b.add(limb([(1.5, -0.3, 0), (1.5, 1.3, 0)], 0.05), "x", 0.01, skin="wood")
    for y in (0.45, 1.15):
        b.add(limb([(-1.6, y, 0), (1.6, y, 0)], 0.04), "x", 0.01, skin="wood")
    b.detail = rough_metal(0.5)
    s.put("rack", b, (-1.75, -0.35, -0.2), (1.75, 1.4, 0.2), 0.026, 400, 0.125)
    s.save()


if __name__ == "__main__":
    for n, f in dict(gear=gear, stone=stone, camp=camp).items():
        if not ONLY or n in ONLY:
            f()

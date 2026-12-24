"""The five beasts of Sandhook.

  python beasts.py <raw folder> [names...] [--draft]

Each follows the lengths, widths and heights in packages/sandhook/src/beasts.ts
(raw/shapes.json), so the back you run along is the back you see. The nose is
at 0, the tail at -length, and the spine line is y = 0.
"""

import json
import sys

import numpy as np
from kit import *
from view import shoot

RAW = sys.argv[1]
DRAFT = "--draft" in sys.argv
ONLY = [a for a in sys.argv[2:] if not a.startswith("--")]
SHAPES = json.load(open(f"{RAW}/shapes.json"))
SIZE = 768 if DRAFT else 2048


def C(**k):
    return {n: lin(v) for n, v in k.items()}


class Beast:
    def __init__(self, name, head, neck, stations, line=None):
        """head: metres of nose that move as one. neck.. the spine bones after it."""
        self.name, self.sh = name, SHAPES[name]
        self.L = self.sh["length"]
        self.xs = -np.linspace(0, self.L, len(self.sh["girth"]))
        self.head = head
        self.st = np.linspace(neck, self.L * 0.97, stations)
        # line(x): how high the middle of the body runs there, for a raised neck.
        up = line or (lambda x: 0.0)
        self.bones = [("head", None, (-head * 0.6, up(-head * 0.6), 0))] + [(f"s{i}", None, (-s, up(-s), 0)) for i, s in enumerate(self.st)]
        self.eyes, self.extra = [], []

    def g(self, s):
        return float(np.interp(s, -self.xs, self.sh["girth"]))

    def r(self, s):
        return float(np.interp(s, -self.xs, self.sh["rise"]))

    def top(self, s, a, lift=0.0):
        """The spot the rules call (s, a)."""
        th = a * 1.15
        return A(-s, np.cos(th) * (self.r(s) + lift), np.sin(th) * (self.g(s) + lift))

    def names(self):
        return [b[0] for b in self.bones]

    def bone(self, name, parent, at, both=False):
        if both:
            for t, k in ((".r", 1), (".l", -1)):
                self.bones.append((name + t, parent + t if parent and f"{parent}{t}" in self.names() else parent, (at[0], at[1], at[2] * k)))
        else:
            self.bones.append((name, parent, tuple(at)))

    def spine(self, p, names):
        """Weights that slide from the head back along the spine."""
        W = np.zeros((len(p), len(names)), F)
        s = -p[:, 0]
        at = np.concatenate([[self.head * 0.72], self.st])
        at[1] = max(at[1], at[0] + 0.1)
        i = np.clip(np.searchsorted(at, s) - 1, 0, len(at) - 2)
        t = smooth(0, 1, np.clip((s - at[i]) / (at[i + 1] - at[i]), 0, 1))
        W[np.arange(len(p)), i] = 1 - t
        W[np.arange(len(p)), i + 1] = t
        return W

    def nearest(self, x):
        return f"s{int(np.argmin(np.abs(self.st + x)))}"


def hide(p, k=1.0, seed=0, fine=True):
    """Old thick skin: folds, creases between folds, pebbles."""
    if not fine:
        return 0.03 * k * fbm(p, 2.2 / k, 2, seed + 5)
    a, b, _ = cells(p, 5.5 / k, seed)
    crack = smooth(0.0, 0.16, b - a)
    return 0.035 * k * (crack - 1) + 0.03 * k * fbm(p, 2.2 / k, 4, seed + 5) + 0.012 * k * fbm(p, 14 / k, 3, seed + 9)


def folds(p, at, wide, deep, freq, seed=0, tilt=0.0):
    """Rolls of skin round the body near x = at."""
    w = np.exp(-(((p[:, 0] - at) / wide) ** 2))
    x = p[:, 0] + tilt * p[:, 1] + 0.35 * fbm(p, 0.6, 2, seed)
    return w * deep * (np.abs(np.sin(x * freq)) ** 0.6 - 0.6)


def dusty(rgb, p, n, occ, sand, much=0.75):
    """Sand settles on what faces up and packs into creases."""
    t = smooth(0.62, 1.15, n[:, 1] + 0.42 * fbm(p, 0.7, 3, 77)) * 0.5 + (1 - smooth(0.15, 0.6, occ)) * 0.45
    return mix(rgb, sand, np.clip(t * much, 0, 0.85))


def eyeball(at, r, look, size=0.0):
    """A wet eye that looks out along `look`."""
    # Finer towards the pupil.
    rings, sides = 9, 18
    look = np.asarray(look, F) / np.linalg.norm(look)
    side = np.cross(look, [0, 1, 0])
    side /= np.linalg.norm(side)
    up = np.cross(side, look)
    V, U, T = [], [], []
    for i in range(rings + 1):
        th = (i / rings) ** 0.9 * np.pi * 0.62
        for j in range(sides + 1):
            a = j / sides * 2 * np.pi
            V.append(look * np.cos(th) + (side * np.cos(a) + up * np.sin(a)) * np.sin(th))
            U.append((0.5 + np.cos(a) * th / np.pi / 0.63 * 0.49, 0.5 + np.sin(a) * th / np.pi / 0.63 * 0.49))
    k = sides + 1
    for i in range(rings):
        for j in range(sides):
            T += [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1), (i * k + j, (i + 1) * k + j + 1, (i + 1) * k + j)]
    V = np.array(V, F)
    m = Mesh(at + V * r, T, np.array(U, F), V)
    fn = np.cross(m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]])
    if np.einsum("ij,ij->i", fn, m.n[m.t[:, 1]]).sum() < 0:
        m.t = m.t[:, ::-1]
    return m


def eye_paint(at, look, r, iris, inner, white, pupil=(0.16, 0.42), blind=False):
    """pupil: half-height and half-width of a sideways slot, as shares of the eye."""
    look = np.asarray(look, F) / np.linalg.norm(look)
    side = np.cross(look, [0, 1, 0])
    side /= np.linalg.norm(side)
    up = np.cross(side, look)

    def paint(p, n, occ):
        q = (p - at) / r
        u, v = q @ side, q @ up
        d = np.sqrt(u * u + v * v)
        a = np.arctan2(v, u)
        rays = fbm(np.stack([np.cos(a) * 9, np.sin(a) * 9, d * 2.2], 1), 1.0, 4, 3)
        c = mix(inner, iris, smooth(0.15, 0.6, d + rays * 0.09))
        c = c * (1 + 0.45 * rays[:, None]) * mix(1.15, 0.7, smooth(0.35, 0.66, d))[:, None]
        # A dark ring round the iris, then the white, veined and stained.
        c = mix(c, lin("#120b07"), smooth(0.6, 0.68, d) * (1 - smooth(0.7, 0.76, d)))
        w = mix(white, lin("#7a4a35"), np.clip(0.35 + 0.5 * ridged(q, 5, 3, 8), 0, 1) * 0.45)
        c = mix(c, w, smooth(0.7, 0.78, d))
        slot = (np.abs(u) / pupil[1]) ** 2.4 + (np.abs(v) / pupil[0]) ** 2.0
        c = mix(c, lin("#050403"), (1 - smooth(0.8, 1.05, slot)))
        if blind:
            c = mix(c, lin("#c9d2d0"), 0.72 * (1 - smooth(0.62, 0.8, d)) * (0.8 + 0.2 * rays))
        return dict(rgb=np.clip(c, 0, 1), rough=0.09, ao=1)

    return paint


def lids(body, at, r, look, skin, low=-0.5, high=0.34):
    """Eyelids for this eye: made as clean curved pieces in `finish`, not melted in."""
    body.lids = dict(at=np.asarray(at, F), r=r, look=look, skin=skin, low=low, high=high)


def lid(o, top):
    """One piece of shell over the ball, thick at its edge, running back under the brow."""
    look = np.asarray(o["look"], F) / np.linalg.norm(o["look"])
    side = np.cross(look, [0, 1, 0])
    side /= np.linalg.norm(side)
    up = np.cross(side, look)
    n, k = (30, 12) if o["r"] > 2 else (16, 8)
    V = []
    for j in range(k + 1):
        t = j / k
        for i in range(n + 1):
            u = (i / n * 2 - 1) * 1.02
            edge = (o["high"] - 0.42 * u * u) if top else (o["low"] + 0.38 * u * u)
            # From the wet edge, round its lip, and back over the ball.
            a0 = np.arcsin(np.clip(edge, -0.95, 0.95))
            back = (1.75 if top else -1.6) - a0 * 0.15
            a = a0 + (back - a0) * max(0, t - 0.12) / 0.88
            rad = o["r"] * np.interp(t, [0, 0.06, 0.14, 0.3, 1], [1.02, 1.1, 1.17, 1.2, 1.34])
            w = np.sqrt(max(0.0, 1 - min(1, u * u)))
            d = side * u + (look * np.cos(a) + up * np.sin(a)) * max(w, 0.12)
            V.append(o["at"] + d / np.linalg.norm(d) * rad)
    T = []
    for j in range(k):
        for i in range(n):
            q = j * (n + 1) + i
            T += [(q, q + 1, q + n + 2), (q, q + n + 2, q + n + 1)]
    U = [(0.02 + 0.96 * i / n, 0.02 + 0.96 * j / k) for j in range(k + 1) for i in range(n + 1)]
    m = Mesh(np.array(V, F), T, np.array(U, F))
    if np.einsum("ij,ij->i", m.n, m.v - o["at"]).sum() < 0:
        m = Mesh(m.v, m.t[:, ::-1], m.uv)
    return m


def only(body, skin, n):
    """As if every spot were this one kind of skin."""
    k = {part[4]: np.zeros(n, F) for part in body.parts}
    k[skin] = np.ones(n, F)
    return k


def finish(b, body, lo, hi, paint, faces, step, eye=None, extra=None, tex=0.8, eyes=None, views=None):
    names = b.names()
    m = sculpt(body, lo, hi, step * (1.7 if DRAFT else 1), faces, names, int(SIZE * tex), spread=0.25)
    print(b.name, len(m.t), "triangles", len(m.v), "vertices", flush=True)
    at = Atlas(SIZE)
    at.add(m, (0, 0, tex), field=body.field, plain=body.bulk, paint=lambda p, n, o: paint(p, n, o, body.kind(p)), reach=1.0, fine=0.014 if not DRAFT else 0.03)
    parts = [m]
    side = 1 - tex
    y = 0.0
    for e in eyes or []:
        ball = eyeball(e["at"], e["r"], e["look"])
        at.add(ball, (tex + 0.004, y + 0.004, side - 0.008), paint=eye_paint(e["at"], e["look"], e["r"], e["iris"], e["inner"], e["white"], e.get("pupil", (0.16, 0.42)), e.get("blind", False)))
        y += side
        ball.w = np.eye(len(names), dtype=F)[[names.index("head")]].repeat(len(ball.v), 0)
        parts.append(ball)
        if e.get("twin", True):
            # The other side uses the same picture.
            t = ball.moved(np.diag([1, 1, -1]))
            parts.append(t)
    o = body.lids
    for top in (True, False):
        m2 = lid(o, top)
        w = tex + 0.004
        creased = lambda p: 0.02 * o["r"] * (np.abs(np.sin(np.linalg.norm(p - o["at"], axis=1) / o["r"] * 60)) + 2 * fbm(p, 5 / o["r"], 3, 3))
        at.add(m2, (w, y + 0.004, side * 0.5), bend=creased, fine=0.01 * o["r"], paint=lambda p, n, k: {**paint(p, n, k * 0.92, only(body, o["skin"], len(p))), "ao": 0.9})
        y += side * 0.5
        for twin in (False, True):
            t = m2.moved(np.diag([1, 1, -1])) if twin else m2
            t.w = np.eye(len(names), dtype=F)[[names.index(("lid.l" if twin else "lid.r") if top else "head")]].repeat(len(t.v), 0)
            parts.append(t)
    whole = join(*parts)
    g = Gltf()
    g.mesh(b.name, whole, b.name, b.bones)
    at.save(RAW, b.name)
    g.save(f"{RAW}/{b.name}.glb")
    np.savez(f"{RAW}/{b.name}.npz", v=whole.v, t=whole.t, uv=whole.uv, n=whole.n, shade=whole.shade)
    L = b.L
    views = views or [(28, 12, 1.9), (60, 7, 5.2, -b.head * 0.5, 0.2, 0.6), (150, 32, 1.9), (90, 4, 2.0)]
    shoot(whole, f"{RAW}/{b.name}_a.png", f"{RAW}/{b.name}_b.png", f"{RAW}/{b.name}.png", views)
    return whole


# --- Moller, the digger ---------------------------------------------------------------


def moller():
    """After golden moles, wombats and manatees: a wedge of a head behind a pad of
    bare leather, a barrel of a body in velvet, hands like spades."""
    b = Beast("moller", 6.4, 6.6, 9)
    c = C(fur="#5d4029", dark="#33241a", belly="#97754f", pad="#8d6a5c", pink="#a5776a", claw="#d3bf9a", clawd="#5b4532", sand="#c9a06c", scar="#b98f7c")
    b.bone("jaw", "head", (-3.7, -0.9, 0))
    b.bone("lid", "head", (-3.02, 0.74, 1.46), True)
    sh = b.nearest(-8.2)
    b.bone("arm1", sh, (-8.2, -1.1, 3.1), True)
    b.bone("arm2", "arm1", (-7.6, -2.2, 5.4), True)
    b.bone("leg1", b.nearest(-19), (-18.6, -1.2, 2.3), True)
    b.bone("leg2", "leg1", (-19.6, -2.1, 4.0), True)
    rise, girth = np.array(b.sh["rise"]), np.array(b.sh["girth"])
    body = Body()
    drop = rise * np.array([0.7, 0.72, 0.75, 0.8, 0.85, 0.88, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 1])
    body.add(loft(b.xs, rise * 0.985, drop, girth * 0.985, square=2.15), b.spine, 0.3, skin="fur")
    # Brow, cheeks and the shovel of the nose.
    body.add(egg((-3.6, 0.95, 1.15), (1.5, 0.75, 0.72), (0, 18, 8)), "head", 0.7, True, "fur")
    body.add(egg((-4.4, -0.35, 1.75), (1.6, 1.05, 0.95)), "head", 0.8, True, "fur")
    body.add(egg((-0.62, -0.05, 0), (0.95, 0.62, 1.08), (0, 0, -12)), "head", 0.45, skin="pad")
    body.add(egg((-1.7, 0.62, 0), (1.35, 0.55, 0.85), (0, 0, -20)), "head", 0.6, skin="pad")
    # Lower jaw, tucked back like a mole's.
    body.add(limb([(-4.4, -1.35, 0.5), (-2.9, -1.35, 0.35), (-1.75, -1.0, 0.12)], [0.8, 0.55, 0.32], (1, 0.75, 1)), "jaw", 0.35, True, "pad")
    # Shoulders like hills.
    body.add(egg((-8.6, 0.6, 2.35), (2.7, 2.5, 1.9), (0, 0, 14)), b.spine, 1.4, True, "fur")
    body.add(egg((-18.8, 0.2, 1.7), (2.9, 2.3, 1.6), (0, 0, -10)), b.spine, 1.4, True, "fur")
    # Digging arm: thick wrist, broad palm turned out, four claws.
    body.add(limb([(-8.4, -0.7, 2.6), (-7.9, -1.7, 4.3), (-7.4, -2.3, 5.5)], [1.55, 1.2, 1.0]), "arm1", 0.8, True, "fur")
    body.add(egg((-6.7, -2.45, 6.15), (1.5, 0.62, 1.25), (0, -28, 0)), "arm2", 0.5, True, "pad")
    for i, (z, ln) in enumerate(((5.35, 1.7), (6.05, 2.35), (6.75, 2.2), (7.35, 1.5))):
        a = np.radians(-6 + i * 15)
        x0 = -5.75 - i * 0.22
        tip = (x0 + ln * np.cos(a), -2.95, z + ln * np.sin(a))
        body.add(limb([(x0 - 0.5, -2.35, z - 0.1), (x0 + ln * 0.5 * np.cos(a), -2.35, z + ln * 0.5 * np.sin(a)), tip], [0.34, 0.27, 0.05], (1, 1.15, 0.72)), "arm2", 0.1, True, "claw")
    # Hind feet, small and pushed back.
    body.add(limb([(-18.6, -1.0, 2.1), (-19.4, -1.8, 3.6)], [1.35, 0.85]), "leg1", 0.7, True, "fur")
    body.add(egg((-20.2, -2.0, 4.25), (1.5, 0.42, 0.72), (0, 30, 0)), "leg2", 0.4, True, "pad")
    for i in range(3):
        body.add(limb([(-21.1 - i * 0.12, -2.0, 4.35 + i * 0.36), (-22.0 - i * 0.1, -2.2, 4.8 + i * 0.42)], [0.16, 0.03]), "leg2", 0.06, True, "claw")
    # Eye: a heavy lid under the brow, and a small round ear lost in the fur.
    eye = A(-3.02, 0.74, 1.46)
    look = A(0.42, 0.1, 0.9)
    body.add(egg((-3.02, 0.74, 1.42), (0.95, 0.82, 0.55), (0, 24, 0)), "head", 0.3, True, "pad")
    body.cut(egg(eye + look * 0.25, (0.62, 0.47, 0.6), (0, 24, 4)), 0.16, True)
    body.add(egg((-5.3, 1.35, 1.9), (0.5, 0.62, 0.22), (20, 30, 20)), "head", 0.18, True, "pad")
    body.cut(egg((-5.12, 1.36, 2.1), (0.3, 0.42, 0.2), (20, 30, 20)), 0.1, True)
    lids(body, eye, 0.6, look, "pad")
    # Nostrils and mouth.
    body.cut(egg((-0.12, 0.12, 0.42), (0.34, 0.2, 0.17), (0, 30, 20)), 0.12, True)
    body.cut(limb([(-1.2, -0.78, 0), (-1.9, -0.86, 0.72), (-3.5, -0.92, 1.45)], [0.07, 0.07, 0.03]), 0.12, True)

    def detail(p, k, fine):
        fur, pad = k.get("fur", 0), k.get("pad", 0)
        # Velvet lies in tufts along the body. The big folds shape the mesh, the rest the picture.
        d = fur * fbm(p, (0.5, 1.7, 1.7), 2, 3) * 0.11 + pad * hide(p, 0.55, 4, fine)
        d += (fur * 0.7 + pad) * (folds(p, -6.4, 1.3, 0.3, 4.2, 2, 0.35) + folds(p, -16.2, 1.6, 0.14, 3.4, 5, -0.3))
        if fine:
            d += fur * (ridged(p, (0.9, 5.5, 5.5), 3, 21) * 0.035 + ridged(p, (2.6, 17, 17), 2, 31) * 0.012)
            d += pad * np.exp(-(((p[:, 0] + 2.1) / 0.9) ** 2)) * 0.07 * np.abs(np.sin(p[:, 0] * 9 + p[:, 1] * 2))
            d += k.get("claw", 0) * (0.02 * np.sin(p[:, 2] * 40) + 0.012 * fbm(p, (2, 14, 14), 3, 8))
            q = p[:, 0] * 0.8 + p[:, 1] * 0.7 + 0.3 * fbm(p, 0.7, 2, 41)
            for at in (-9.8, -10.5, -11.15):
                d -= fur * 0.1 * np.exp(-(((q - at) / 0.09) ** 2)) * smooth(0.2, 1.4, p[:, 1]) * (p[:, 2] > 0)
        return np.asarray(d, F)

    body.detail = detail

    def paint(p, n, o, k):
        s = fbm(p, (0.5, 1.6, 1.6), 4, 51)
        up = smooth(-2.6, 1.4, p[:, 1] + 0.7 * s)
        fur = mix(c["belly"], c["fur"], up)
        fur = mix(fur, c["dark"], smooth(-0.1, 1.1, ridged(p, (0.5, 2.6, 2.6), 2, 61) * 0.5 + s * 0.5) * 0.55)
        fur = mix(fur, c["belly"], 0.16 * smooth(0.45, 1.0, ridged(p, (2.6, 17, 17), 2, 31)))
        # Grey about the face: this one is old.
        fur = mix(fur, lin("#a39684"), 0.38 * smooth(-7, -2.5, p[:, 0]) * (0.6 + 0.4 * s))
        pad = mix(c["pad"], c["pink"], smooth(-2.2, -0.2, p[:, 0]) * 0.8)
        pad = pad * (0.82 + 0.3 * fbm(p, 6, 4, 71))[:, None]
        claw = mix(c["clawd"], c["claw"], np.clip(0.62 + 0.4 * fbm(p, (1.2, 9, 9), 3, 81), 0, 1))
        rgb = fur * k.get("fur", 0)[:, None] + pad * k.get("pad", 0)[:, None] + claw * k.get("claw", 0)[:, None]
        q = p[:, 0] * 0.8 + p[:, 1] * 0.7 + 0.3 * fbm(p, 0.7, 2, 41)
        for at in (-9.8, -10.5, -11.15):
            rgb = mix(rgb, c["scar"], 0.8 * np.exp(-(((q - at) / 0.13) ** 2)) * smooth(0.2, 1.4, p[:, 1]) * (p[:, 2] > 0))
        rgb = dusty(rgb, p, n, o, c["sand"], 0.7)
        rgb = rgb * (0.45 + 0.55 * o)[:, None]
        rough = 0.93 * k.get("fur", 0) + 0.62 * k.get("pad", 0) + 0.42 * k.get("claw", 0)
        rough = np.where(p[:, 0] > -0.7, 0.42, rough)
        return dict(rgb=np.clip(rgb, 0, 1), rough=rough)

    eyes = [dict(at=eye, r=0.6, look=look, iris=lin("#6b3d14"), inner=lin("#c98a35"), white=lin("#8a705a"))]
    return finish(b, body, (-28, -4.2, -9.2), (0.8, 5.2, 9.2), paint, 11000, 0.1, eyes=eyes)


def scales(p, size, lift, around=2.6, cy=0.0):
    """Overlapping scales, laid like tiles from nose to tail."""
    ang = np.arctan2(p[:, 2], p[:, 1] - cy) / (2 * np.pi)
    n = round(2 * np.pi * around / size)
    best = np.zeros(len(p), F)
    u = -p[:, 0] / size
    for back in (0, 1):
        row = np.floor(u) - back
        fu = u - row
        fv = (ang * n + 0.5 * (row % 2)) % 1.0 - 0.5
        # Each scale is widest in the middle and rounds off at its free end.
        inside = 1 - smooth(0.86, 1.0, fu / 1.45 + np.abs(fv) ** 2.4 * 1.9)
        best = np.maximum(best, inside * (0.35 + 0.65 * fu / 1.45) * (1 - 0.35 * np.abs(fv)))
    return (best * lift).astype(F)


# --- Kesh, the leaper ----------------------------------------------------------------


def kesh():
    """After sandfish skinks, bottlenose dolphins and swordfish: a wedge that parts the
    sand, glass-smooth scales, a flat fan of a tail to throw itself into the air."""
    b = Beast("kesh", 5.6, 5.8, 11)
    c = C(back="#3d4a45", bronze="#8a6a3c", side="#1f2522", belly="#e6d6b4", lip="#c9a98a", sand="#d9b98a", fin="#5d5236")
    b.bone("jaw", "head", (-4.0, -0.5, 0))
    b.bone("lid", "head", (-3.38, 0.5, 1.14), True)
    b.bone("arm1", b.nearest(-8.6), (-8.4, -0.9, 1.9), True)
    b.bone("arm2", "arm1", (-9.6, -1.35, 3.2), True)
    b.bone("leg1", b.nearest(-19.5), (-19.3, -0.7, 1.3), True)
    b.bone("leg2", "leg1", (-20.3, -1.0, 2.2), True)
    rise, girth = np.array(b.sh["rise"]), np.array(b.sh["girth"])
    body = Body()
    body.add(loft(b.xs, rise * 0.99, rise * 0.92, girth * 0.99, square=2.05), b.spine, 0.3, skin="scale")
    # A long flat bill with a hard edge, and cheeks behind it.
    body.add(egg((-1.75, -0.02, 0), (1.95, 0.4, 0.78), (0, 0, -4)), "head", 0.6, skin="lip")
    body.add(egg((-4.0, 0.1, 0.85), (1.9, 1.05, 0.72), (0, 6, 0)), "head", 0.7, True, "scale")
    body.add(limb([(-0.7, 0.2, 0.42), (-2.4, 0.52, 0.86), (-4.6, 0.86, 1.22)], [0.12, 0.2, 0.22]), "head", 0.35, True, "scale")
    body.add(limb([(-4.6, -0.74, 0.62), (-2.6, -0.52, 0.4), (-1.15, -0.32, 0.12)], [0.44, 0.24, 0.12], (1, 0.8, 1)), "jaw", 0.25, True, "lip")
    body.cut(limb([(-0.55, -0.26, 0), (-1.8, -0.3, 0.62), (-3.4, -0.36, 1.12), (-4.4, -0.2, 1.45)], [0.05, 0.05, 0.05, 0.03]), 0.1, True)
    # Keel along the back, rising to a low fin.
    body.add(limb([(-7, 2.0, 0), (-12, 2.5, 0), (-16.5, 2.62, 0), (-20, 1.95, 0), (-25, 1.0, 0)], [0.22, 0.3, 0.42, 0.26, 0.1], (1, 1.2, 0.55)), b.spine, 0.5, skin="scale")
    # Front paddles: long fringed toes pressed together.
    body.add(limb([(-8.1, -0.7, 1.6), (-9.4, -1.25, 3.0)], [0.86, 0.5]), "arm1", 0.6, True, "scale")
    body.add(egg((-10.9, -1.45, 3.95), (1.75, 0.2, 0.62), (0, 34, 0)), "arm2", 0.3, True, "fin")
    for i in range(4):
        a = np.radians(24 + i * 9)
        x, z = -10.6, 3.7 + i * 0.16
        body.add(limb([(x, -1.42, z), (x - 1.5 * np.cos(a), -1.5, z + 1.5 * np.sin(a)), (x - 2.55 * np.cos(a), -1.6, z + 2.45 * np.sin(a))], [0.17, 0.12, 0.03]), "arm2", 0.12, True, "fin")
    body.add(limb([(-19.1, -0.5, 1.1), (-20.2, -0.95, 2.1)], [0.6, 0.34]), "leg1", 0.5, True, "scale")
    body.add(egg((-21.4, -1.05, 2.8), (1.3, 0.14, 0.42), (0, 32, 0)), "leg2", 0.25, True, "fin")
    # The tail: a broad fan, held flat.
    last = f"s{len(b.st) - 1}"
    for i, (sp, ln) in enumerate(((0.12, 3.0), (0.42, 3.3), (0.72, 3.2), (0.98, 2.7), (1.22, 2.0))):
        tip = (-28.4 - ln * np.cos(sp), 0.05, ln * np.sin(sp) * 1.15)
        body.add(limb([(-27.9, 0, 0.15), ((-28.1 + tip[0]) / 2, 0.02, tip[2] * 0.55), tip], [0.26, 0.2, 0.05], (1, 0.62, 1.7)), last, 0.35, True, "fin")
    eye = A(-3.38, 0.5, 1.14)
    look = A(0.3, 0.22, 0.92)
    body.add(egg((-3.38, 0.5, 1.16), (0.78, 0.66, 0.4), (0, 16, 0)), "head", 0.25, True, "lip")
    body.cut(egg(eye + look * 0.24, (0.52, 0.42, 0.5), (0, 16, 0)), 0.12, True)
    lids(body, eye, 0.5, look, "lip", -0.6, 0.5)
    body.cut(egg((-1.15, 0.3, 0.3), (0.26, 0.09, 0.08), (0, 14, 12)), 0.08, True)
    body.cut(limb([(-5.5, 0.35, 1.95), (-5.75, -0.25, 2.0)], [0.12, 0.09]), 0.14, True)

    def detail(p, k, fine):
        sc, fin, lip = k.get("scale", 0), k.get("fin", 0), k.get("lip", 0)
        d = (sc + lip) * fbm(p, 0.7, 2, 3) * 0.05 + sc * folds(p, -5.9, 0.8, 0.1, 5, 2, 0.3)
        d -= fin * 0.05
        if fine:
            d += sc * np.where(p[:, 0] > -6.2, scales(p, 0.34, 0.03), scales(p, 0.62, 0.055))
            d += lip * (scales(p, 0.24, 0.016) + fbm(p, 9, 3, 6) * 0.008)
            r = np.arctan2(np.abs(p[:, 2]) - np.where(p[:, 0] < -25, 0, 2.4), np.abs(p[:, 0] + np.where(p[:, 0] < -25, 27.6, np.where(p[:, 0] < -16, 19.5, 9.2))) + 0.2)
            d += fin * 0.03 * np.abs(np.sin(r * 26 + fbm(p, 1.5, 2, 9) * 0.6))
            # Rope burns, from someone who tried before.
            q = p[:, 0] + 0.5 * p[:, 1] + 0.2 * fbm(p, 0.8, 2, 14)
            for at in (-16.4, -17.0):
                d -= sc * 0.06 * np.exp(-(((q - at) / 0.1) ** 2)) * smooth(-0.3, 1.0, p[:, 1])
        return np.asarray(d, F)

    body.detail = detail

    def paint(p, n, o, k):
        s = fbm(p, 0.55, 4, 51)
        ang = p[:, 1] / np.maximum(np.interp(p[:, 0], b.xs[::-1], rise[::-1]), 0.3)
        rgb = mix(c["bronze"], c["back"], smooth(0.35, 0.95, ang + s * 0.22))
        # A dark stripe along the side, cream below it.
        rgb = mix(rgb, c["side"], (1 - smooth(0.0, 0.24, np.abs(ang - 0.2 + s * 0.12))) * 0.9)
        rgb = mix(rgb, c["belly"], 1 - smooth(-0.3, 0.02, ang + s * 0.1))
        # Broken bars over the back.
        bar = smooth(0.35, 0.75, np.sin(p[:, 0] * 1.15 + s * 2.6)) * smooth(0.45, 0.8, ang) * smooth(-27, -20, p[:, 0])
        rgb = mix(rgb, c["bronze"] * 1.25, bar * 0.55)
        edge = scales(p, 0.62, 1.0)
        rgb = rgb * (0.72 + 0.42 * edge)[:, None]
        lip = mix(c["lip"], c["bronze"], smooth(0.1, 0.55, p[:, 1] + 0.15 * s))
        fin = mix(c["fin"], c["bronze"], np.clip(0.5 + s, 0, 1))
        rgb = rgb * k.get("scale", 0)[:, None] + lip * k.get("lip", 0)[:, None] + fin * k.get("fin", 0)[:, None]
        rgb = dusty(rgb, p, n, o, c["sand"], 0.34)
        rgb = rgb * (0.45 + 0.55 * o)[:, None]
        rough = 0.36 + 0.16 * np.clip(s, 0, 1) + 0.25 * k.get("fin", 0)
        return dict(rgb=np.clip(rgb, 0, 1), rough=rough)

    eyes = [dict(at=eye, r=0.5, look=look, iris=lin("#8a4a12"), inner=lin("#e8b84a"), white=lin("#2a2018"), pupil=(0.34, 0.2))]
    return finish(b, body, (-32.2, -3.0, -7.2), (0.6, 3.7, 7.2), paint, 10000, 0.085, eyes=eyes)


# --- Tarrow, the herd mother -----------------------------------------------------------


def tarrow():
    """After camels, saiga and elk: a long neck, a soft drooping nose, ridged horns laid
    back along it, a dip in the back you could sleep in."""
    line = lambda x: float(np.interp(x, [-20, -7, -5.4, -4.0, -2.6, -1.4, 0], [0, 0, 0.75, 2.0, 3.1, 3.55, 3.3]))
    b = Beast("tarrow", 3.0, 3.4, 9, line)
    c = C(coat="#b98a5a", saddle="#6e4124", cream="#c9b087", mane="#4a2c1b", horn="#5c4a3a", hornt="#1f1712", nose="#6b4c40", hoof="#33271f", sand="#d2b184")
    b.bone("jaw", "head", (-2.35, 2.95, 0))
    b.bone("lid", "head", (-1.96, 3.58, 0.43), True)
    b.bone("ear", "head", (-2.75, 3.95, 0.5), True)
    b.bone("arm1", b.nearest(-6.9), (-6.7, -0.9, 1.35), True)
    b.bone("arm2", "arm1", (-6.2, -2.6, 1.65), True)
    b.bone("leg1", b.nearest(-14.2), (-14.0, -0.6, 1.3), True)
    b.bone("leg2", "leg1", (-14.9, -2.3, 1.6), True)
    b.bone("tail", f"s{len(b.st) - 1}", (-18.2, 0.5, 0))
    rise, girth = np.array(b.sh["rise"]), np.array(b.sh["girth"])
    keep = b.xs < -4.9
    xs = np.concatenate([[-4.5], b.xs[keep]])
    body = Body(1.2)
    body.add(loft(xs, np.concatenate([[0.9], rise[keep] * 0.985]), np.concatenate([[1.0], rise[keep] * 0.98]), np.concatenate([[0.95], girth[keep] * 0.985]), square=2.1), b.spine, 0.3, skin="coat")
    # Neck, arched and deep.
    body.add(limb([(-7.0, 0.55, 0), (-5.5, 0.9, 0), (-4.2, 2.0, 0), (-3.1, 2.95, 0), (-2.35, 3.4, 0)], [1.5, 1.12, 0.78, 0.6, 0.52], (1, 1, 0.82)), b.spine, 0.9, skin="coat")
    # Skull, long face, that nose.
    body.add(egg((-2.15, 3.5, 0), (0.72, 0.58, 0.5), (0, 0, -8)), "head", 0.3, skin="face")
    body.add(limb([(-2.0, 3.45, 0), (-1.1, 3.25, 0), (-0.55, 3.05, 0)], [0.46, 0.4, 0.38], (1, 1, 0.82)), "head", 0.3, skin="face")
    body.add(egg((-0.42, 2.98, 0), (0.42, 0.5, 0.4), (0, 0, -24)), "head", 0.2, skin="nose")
    body.add(egg((-0.22, 2.62, 0.14), (0.26, 0.3, 0.2)), "head", 0.14, True, "nose")
    body.cut(egg((-0.08, 2.42, 0.15), (0.13, 0.17, 0.1), (0, 0, 14)), 0.08, True)
    body.add(limb([(-2.3, 2.95, 0.2), (-1.35, 2.72, 0.14), (-0.8, 2.62, 0.05)], [0.24, 0.17, 0.14]), "jaw", 0.14, True, "face")
    body.cut(limb([(-0.5, 2.66, 0), (-0.9, 2.78, 0.26), (-1.6, 2.95, 0.4)], [0.035, 0.03, 0.02]), 0.06, True)
    # Horns, ringed, swept back and out.
    body.add(limb([(-2.2, 3.95, 0.24), (-2.6, 4.5, 0.4), (-3.4, 4.95, 0.68), (-4.4, 5.05, 1.0), (-5.4, 4.85, 1.12)], [0.21, 0.19, 0.155, 0.1, 0.025]), "head", 0.08, True, "horn")
    body.add(limb([(-2.65, 3.9, 0.4), (-3.0, 4.02, 0.8), (-3.3, 3.9, 1.3)], [0.13, 0.22, 0.05], (1.1, 1.1, 0.8)), "ear", 0.08, True, "face")
    # Shoulder and haunch.
    body.add(egg((-6.9, 0.1, 1.05), (1.7, 1.9, 1.0), (0, 0, 14)), b.spine, 0.9, True, "coat")
    body.add(egg((-14.0, 0.2, 1.05), (1.9, 1.9, 1.05), (0, 0, -12)), b.spine, 0.9, True, "coat")
    for x, a1, a2, kx, fx in ((-6.7, "arm1", "arm2", -6.15, -6.5), (-14.0, "leg1", "leg2", -14.95, -14.2)):
        body.add(limb([(x, -0.7, 1.3), ((x + kx) / 2, -1.7, 1.55), (kx, -2.6, 1.65)], [0.86, 0.6, 0.4]), a1, 0.5, True, "coat")
        body.add(limb([(kx, -2.6, 1.65), ((kx + fx) / 2 - 0.1, -3.5, 1.7), (fx, -4.3, 1.72)], [0.39, 0.27, 0.27]), a2, 0.2, True, "coat")
        # A wide split foot, like a camel's, to stay on top of the sand.
        for s in (-1, 1):
            body.add(egg((fx + 0.32, -4.55, 1.72 + s * 0.26), (0.72, 0.24, 0.32), (0, -s * 12, 0)), a2, 0.1, True, "hoof")
    # Mane: heavy locks from the crown to the chest, and a beard under the throat.
    rng = np.random.default_rng(4)
    for i in range(15):
        t = i / 14
        x = -2.9 - t * 4.6
        y = line(x) + np.interp(t, [0, 0.35, 0.7, 1], [0.55, 0.66, 1.0, 1.75])
        z = (0.12 + 0.12 * (i % 2)) * (1 + t)
        w = 0.8 + 0.5 * rng.random()
        body.add(limb([(x, y, z), (x - 0.5 * w, y + 0.12, z + 0.28 * w), (x - 0.75 * w, y - 0.75 * w, z + 0.62 * w)], [0.17, 0.2, 0.03], (1, 1, 0.8)), b.spine, 0.16, True, "mane")
    for i in range(9):
        t = i / 8
        x, y = -3.3 - t * 2.9, np.interp(t, [0, 0.5, 1], [2.35, 1.1, -0.75])
        body.add(limb([(x, y, 0.15 + 0.3 * t), (x + 0.12, y - 0.55, 0.2 + 0.34 * t), (x - 0.15, y - 1.15 - 0.4 * rng.random(), 0.2 + 0.36 * t)], [0.24, 0.19, 0.03]), b.spine, 0.2, True, "mane")
    body.add(limb([(-17.6, 0.55, 0), (-18.7, 0.65, 0), (-19.7, 0.1, 0)], [0.3, 0.2, 0.17]), "tail", 0.2, skin="coat")
    body.add(limb([(-19.5, 0.2, 0), (-19.95, -0.5, 0), (-20.0, -1.4, 0)], [0.2, 0.3, 0.05]), "tail", 0.12, skin="mane")
    eye = A(-1.96, 3.58, 0.43)
    look = A(0.32, 0.1, 0.93)
    body.add(egg((-1.96, 3.58, 0.44), (0.36, 0.31, 0.2)), "head", 0.12, True, "face")
    body.cut(egg(eye + look * 0.12, (0.26, 0.21, 0.26)), 0.05, True)
    lids(body, eye, 0.26, look, "face", -0.55, 0.42)
    # Lashes, long as a hand.
    for i in range(6):
        x = -2.2 + i * 0.1
        body.add(limb([(x, 3.79 - abs(i - 2.5) * 0.025, 0.63), (x + 0.03, 3.8 - abs(i - 2.5) * 0.02, 0.86)], [0.03, 0.008]), "lid", 0.015, True, "mane")

    def detail(p, k, fine):
        coat, mane, face = k.get("coat", 0), k.get("mane", 0), k.get("face", 0) + k.get("nose", 0)
        d = coat * fbm(p, (0.6, 1.2, 1.2), 2, 3) * 0.07 + face * fbm(p, 2.4, 2, 5) * 0.02
        d += mane * ridged(p, (3.2, 1.1, 3.2), 2, 7) * 0.06
        if fine:
            d += coat * (ridged(p, (1.1, 4.5, 4.5), 3, 21) * 0.02 + ridged(p, (3, 15, 15), 2, 31) * 0.008)
            d += mane * (ridged(p, (9, 2.2, 9), 3, 23) * 0.034 + ridged(p, (26, 5, 26), 2, 24) * 0.012)
            d += k.get("nose", 0) * hide(p, 0.16, 4) + k.get("face", 0) * (fbm(p, 9, 3, 25) * 0.007)
            d += k.get("nose", 0) * 0.02 * np.abs(np.sin(p[:, 1] * 24 + p[:, 0] * 8 + 2.5 * fbm(p, 3, 2, 26)))
            along_horn = -p[:, 0] + (p[:, 1] - 3.9) * 0.9
            d += k.get("horn", 0) * 0.03 * np.abs(np.sin(along_horn * 11)) * smooth(-5.2, -3.6, p[:, 0])
        return np.asarray(d, F)

    body.detail = detail

    def paint(p, n, o, k):
        s = fbm(p, (0.7, 1.3, 1.3), 4, 51)
        coat = mix(c["cream"], c["coat"], smooth(-1.9, 0.3, p[:, 1] + s * 0.8))
        coat = mix(coat, c["saddle"], smooth(0.8, 1.9, p[:, 1] + s * 0.7) * smooth(-17.5, -13, p[:, 0]) * smooth(-5.6, -7.6, p[:, 0]) * 0.85)
        # Pale bands on the legs, a pale throat.
        coat = mix(coat, c["cream"], 0.6 * smooth(0.2, 0.7, np.sin(p[:, 1] * 3.1 + s)) * smooth(-1.6, -2.4, p[:, 1]))
        coat = coat * (0.86 + 0.16 * ridged(p, (1.1, 4.5, 4.5), 2, 21))[:, None]
        face = mix(c["coat"], c["cream"], smooth(-0.2, 0.5, fbm(p, 2.2, 3, 61) + (3.2 - p[:, 1]) * 0.7))
        face = mix(face, c["mane"], np.exp(-(((np.abs(p[:, 2]) - 0.44) / 0.09) ** 2)) * smooth(-2.0, -0.9, p[:, 0]) * 0.6)
        mane = mix(c["mane"], c["saddle"], np.clip(0.4 + 0.5 * ridged(p, (9, 2.2, 9), 2, 23), 0, 1))
        horn = mix(c["horn"], c["hornt"], smooth(-3.4, -5.2, p[:, 0]))
        horn = horn * (0.8 + 0.35 * np.abs(np.sin((-p[:, 0] + (p[:, 1] - 3.9) * 0.9) * 11)))[:, None]
        rgb = sum(q * k[n_][:, None] for n_, q in (("coat", coat), ("face", face), ("mane", mane), ("horn", horn)) if n_ in k)
        for n_, q in (("nose", c["nose"]), ("hoof", c["hoof"])):
            if n_ in k:
                rgb = rgb + q[None] * k[n_][:, None]
        rgb = dusty(rgb, p, n, o, c["sand"], 0.38)
        rgb = rgb * (0.45 + 0.55 * o)[:, None]
        rough = 0.92 - 0.42 * k.get("nose", 0) - 0.4 * k.get("horn", 0) - 0.3 * k.get("hoof", 0)
        return dict(rgb=np.clip(rgb, 0, 1), rough=rough)

    eyes = [dict(at=eye, r=0.26, look=look, iris=lin("#2c1a10"), inner=lin("#6b431f"), white=lin("#7d6552"), pupil=(0.2, 0.46))]
    views = [(28, 10, 1.7), (52, 5, 6.0, -1.8, 3.4, 0.2), (150, 26, 1.7), (90, 3, 1.75)]
    return finish(b, body, (-20.8, -5.0, -3.6), (0.5, 5.5, 3.6), paint, 10500, 0.07, eyes=eyes, views=views)


# --- Grindle, the wall-breaker -----------------------------------------------------------


def grindle():
    """After ankylosaurs, alligator snapping turtles and armadillos: a beak, a brow like a
    step, plates grown out of the hide, and a tail with a boulder of bone on it."""
    b = Beast("grindle", 6.0, 6.3, 10)
    c = C(hide="#564a3c", dark="#2c2621", belly="#85735a", bone="#c9b892", boned="#6d5a42", beak="#3d342b", rust="#8a4a26", sand="#cf9563", lichen="#8f9a6a")
    b.bone("jaw", "head", (-4.1, -0.75, 0))
    b.bone("lid", "head", (-3.2, 0.6, 1.72), True)
    b.bone("arm1", b.nearest(-9.0), (-9.0, -0.9, 2.9), True)
    b.bone("arm2", "arm1", (-8.8, -2.3, 4.1), True)
    b.bone("leg1", b.nearest(-19), (-19, -0.8, 2.3), True)
    b.bone("leg2", "leg1", (-19.6, -2.2, 3.2), True)
    rise, girth = np.array(b.sh["rise"]), np.array(b.sh["girth"])
    body = Body()
    # Slim the skin over the snout, or it would swallow the beak.
    slim = np.ones(len(rise))
    slim[:3] = 0.4, 0.55, 0.85
    rise, girth = rise * slim, girth * slim
    body.add(loft(b.xs, rise * 0.95, rise * 0.85, girth * 0.96, square=2.3), b.spine, 0.3, skin="hide")
    # Skull: a broad wedge with a hooked beak and shelves of bone over the eyes.
    body.add(egg((-3.9, 0.35, 0), (2.3, 1.25, 1.95), (0, 0, -6)), "head", 0.8, skin="hide")
    body.add(egg((-1.25, 0.05, 0), (1.35, 0.85, 1.0), (0, 0, -14)), "head", 0.5, skin="beak")
    body.add(limb([(-1.0, 0.45, 0), (-0.3, 0.1, 0), (-0.08, -0.62, 0)], [0.5, 0.36, 0.07], (1, 1, 0.8)), "head", 0.2, skin="beak")
    body.add(limb([(-4.2, -1.2, 0.75), (-2.4, -1.05, 0.55), (-0.95, -0.78, 0.12)], [0.62, 0.42, 0.24]), "jaw", 0.3, True, "beak")
    body.cut(limb([(-0.2, -0.5, 0), (-1.5, -0.52, 0.85), (-3.6, -0.62, 1.72)], [0.06, 0.07, 0.05]), 0.12, True)
    body.add(egg((-3.35, 1.32, 1.42), (1.15, 0.27, 0.72), (12, 14, -8)), "head", 0.22, True, "bone")
    body.add(limb([(-4.3, 1.25, 1.6), (-5.1, 1.75, 2.35), (-5.9, 2.1, 2.7)], [0.42, 0.28, 0.04]), "head", 0.2, True, "bone")
    body.add(limb([(-4.6, -0.1, 1.9), (-5.3, -0.1, 2.75), (-5.9, 0.0, 3.1)], [0.4, 0.24, 0.04]), "head", 0.2, True, "bone")
    body.add(egg((-1.6, 0.95, 0), (0.75, 0.34, 0.36), (0, 0, -16)), "head", 0.16, skin="bone")
    body.cut(egg((-0.55, 0.42, 0.34), (0.2, 0.15, 0.13)), 0.1, True)
    # Scutes in rows, each with a keel, smaller down the flanks.
    rng = np.random.default_rng(9)
    for row, a in enumerate((0.0, 0.42, 0.8, 1.16)):
        for i in range(15):
            s = 7.0 + i * 1.12 + (0.5 if row % 2 else 0)
            if s > 24:
                continue
            q = b.top(s, a, -0.05)
            k = (1.0 - 0.12 * row) * np.interp(s, [7, 11, 18, 24], [0.75, 1, 1, 0.6]) * (0.86 + 0.28 * rng.random())
            deg = np.degrees(a * 1.15)
            body.add(egg(q, (0.52 * k, 0.2 * k, 0.42 * k), (deg, 0, 10)), b.spine, 0.07, row > 0, "bone")
            body.add(limb([q + A(0.34 * k, 0.1 * k, 0), q + A(-0.3 * k, 0.32 * k * np.cos(deg / 57.3), 0.32 * k * np.sin(deg / 57.3))], [0.09 * k, 0.05 * k]), b.spine, 0.1, row > 0, "bone")
    # The walls you go round: tall plates in ranks.
    for w in b.sh["ridges"]:
        mid = (w["from"] + w["to"]) / 2
        n = max(3, int(round((w["to"] - w["from"] + 1) * (w["right"] - w["left"]) * 2.3)))
        for i in range(n):
            a = w["left"] + 0.1 + (w["right"] - w["left"] - 0.2) * i / (n - 1)
            q, e = b.top(mid, a, -0.2), b.top(mid + 0.45, a, 1.45 - 0.25 * abs(a) + 0.25 * rng.random())
            body.add(limb([q, (q + e) / 2, e], [0.5, 0.4, 0.05], (1.15, 1, 0.55)), b.spine, 0.1, skin="bone")
    # Spikes along the edge of the shield.
    for i in range(8):
        s = 8.0 + i * 1.95
        q = b.top(s, 1.38, 0)
        ln = np.interp(s, [8, 13, 23], [1.0, 1.5, 0.7])
        body.add(limb([q, q + A(-0.45 * ln, 0.12, ln)], [0.36, 0.03], (1, 0.7, 1)), b.spine, 0.18, True, "bone")
    for x, y, a1, a2, kx, kz, fz in ((-9.0, -0.6, "arm1", "arm2", -8.7, 4.1, 4.5), (-19.0, -0.5, "leg1", "leg2", -19.7, 3.3, 3.7)):
        body.add(limb([(x, y, 2.4), (kx, -2.2, kz)], [1.5, 0.98]), a1, 0.8, True, "hide")
        body.add(limb([(kx, -2.2, kz), (kx + 0.4, -3.2, fz)], [0.95, 0.86]), a2, 0.35, True, "hide")
        for i in range(4):
            body.add(limb([(kx + 0.7, -3.5, fz - 0.62 + i * 0.42), (kx + 1.75, -3.85, fz - 0.8 + i * 0.55)], [0.29, 0.1], (1, 0.8, 1)), a2, 0.12, True, "beak")
    # The club.
    last = f"s{len(b.st) - 1}"
    body.add(egg((-28.0, 0.1, 0.72), (1.35, 0.85, 1.0)), last, 0.35, True, "bone")
    body.add(egg((-28.9, 0.15, 0), (0.9, 0.95, 0.9)), last, 0.35, skin="bone")
    eye = A(-3.2, 0.6, 1.72)
    look = A(0.5, 0.05, 0.86)
    body.add(egg((-3.2, 0.6, 1.62), (0.86, 0.66, 0.42), (0, 28, 0)), "head", 0.2, True, "hide")
    body.cut(egg(eye + look * 0.24, (0.56, 0.45, 0.52), (0, 28, 0)), 0.1, True)

    lids(body, eye, 0.52, look, "hide", -0.42, 0.26)

    def detail(p, k, fine):
        h, bone, beak = k.get("hide", 0), k.get("bone", 0), k.get("beak", 0)
        d = h * (fbm(p, 0.9, 2, 3) * 0.08 + folds(p, -6.3, 1.1, 0.24, 4.4, 2, 0.4) + folds(p, -23.5, 2.0, 0.1, 3.6, 5))
        d += bone * fbm(p, 1.6, 2, 8) * 0.04
        if fine:
            a, e, w = cells(p, 2.3, 11)
            d += h * (smooth(0.02, 0.3, e - a) * 0.075 * (0.6 + 0.4 * w) + hide(p, 0.6, 14) * 0.8)
            # Growth rings, chips and long cracks in the bone.
            d += bone * (fbm(p, (5, 9, 5), 4, 17) * 0.022 + ridged(p, (2.4, 1.1, 2.4), 3, 19) * 0.02)
            d -= bone * 0.045 * smooth(0.86, 1.0, ridged(p, (0.9, 0.9, 2.2), 2, 27))
            d += beak * (ridged(p, (1.6, 6, 6), 3, 29) * 0.02 + fbm(p, 12, 3, 28) * 0.008)
        return np.asarray(d, F)

    body.detail = detail

    def paint(p, n, o, k):
        s = fbm(p, 0.7, 4, 51)
        a, e, w = cells(p, 2.3, 11)
        h = mix(c["belly"], c["hide"], smooth(-2.0, 0.6, p[:, 1] + s))
        h = h * (0.8 + 0.28 * w)[:, None]
        h = mix(h, c["dark"], (1 - smooth(0.02, 0.22, e - a)) * 0.6)
        bn = mix(c["bone"], c["boned"], np.clip(0.42 + 0.55 * fbm(p, (2, 4, 2), 4, 61) + 0.3 * s, 0, 1))
        bn = mix(bn, c["rust"], 0.55 * smooth(0.25, 0.8, fbm(p, (1.2, 0.5, 1.2), 3, 63) + 0.2))
        bn = mix(bn, c["lichen"], 0.5 * smooth(0.42, 0.7, fbm(p, 2.6, 4, 64)) * smooth(0.2, 0.8, n[:, 1]))
        bk = mix(c["beak"], c["boned"], np.clip(0.3 + 0.5 * ridged(p, (1.6, 6, 6), 3, 29), 0, 1) * 0.6)
        rgb = h * k.get("hide", 0)[:, None] + bn * k.get("bone", 0)[:, None] + bk * k.get("beak", 0)[:, None]
        rgb = dusty(rgb, p, n, o, c["sand"], 0.5)
        rgb = rgb * (0.42 + 0.58 * o)[:, None]
        rough = 0.82 - 0.2 * k.get("bone", 0) - 0.38 * k.get("beak", 0)
        return dict(rgb=np.clip(rgb, 0, 1), rough=rough)

    eyes = [dict(at=eye, r=0.52, look=look, iris=lin("#7a2f10"), inner=lin("#e07a24"), white=lin("#3a2a20"), pupil=(0.4, 0.15))]
    return finish(b, body, (-30.4, -4.4, -6.8), (0.6, 5.4, 6.8), paint, 13500, 0.09, eyes=eyes)


# --- Old Wen, the storm walker --------------------------------------------------------------


def wen():
    """After sail-backed synapsids, walruses and very old elephants: loose skin, a beard of
    bristles, a sail torn by a hundred years of wind, one tusk, one white eye."""
    b = Beast("wen", 6.8, 7.0, 12)
    c = C(skin="#5f534d", dark="#2f2825", pale="#8f7f70", grey="#a89c8c", sail="#8a4a34", saild="#4a2620", spine="#a08d74", tusk="#d9c7a0", tuskd="#7d6040", sand="#a98d6c", burn="#b89c8c")
    b.bone("jaw", "head", (-4.7, -0.7, 0))
    b.bone("lid", "head", (-3.78, 0.72, 1.38), True)
    b.bone("arm1", b.nearest(-10.4), (-10.4, -1.1, 2.6), True)
    b.bone("arm2", "arm1", (-10.0, -2.6, 4.1), True)
    b.bone("leg1", b.nearest(-25), (-25, -1.0, 2.2), True)
    b.bone("leg2", "leg1", (-25.9, -2.3, 3.2), True)
    rise, girth = np.array(b.sh["rise"]), np.array(b.sh["girth"])
    body = Body()
    body.add(loft(b.xs, rise * 0.985, rise * 0.95, girth * 0.985, square=2.1), b.spine, 0.3, skin="hide")
    body.add(egg((-4.6, 0.55, 0), (2.4, 1.4, 1.75), (0, 0, -6)), "head", 0.9, skin="hide")
    body.add(egg((-1.7, -0.05, 0), (1.75, 0.95, 1.3), (0, 0, -8)), "head", 0.7, skin="muzzle")
    body.add(egg((-0.95, -0.32, 0.62), (0.95, 0.72, 0.68)), "head", 0.35, True, "muzzle")
    body.add(limb([(-4.9, -1.35, 0.6), (-2.8, -1.25, 0.45), (-1.35, -1.0, 0.12)], [0.78, 0.5, 0.32]), "jaw", 0.35, True, "muzzle")
    body.cut(limb([(-0.25, -0.86, 0), (-1.5, -0.86, 0.95), (-3.8, -0.78, 1.6)], [0.05, 0.07, 0.04]), 0.12, True)
    body.cut(egg((-0.25, 0.28, 0.3), (0.2, 0.14, 0.13), (0, 20, 20)), 0.1, True)
    # Brow, cheek, loose throat.
    body.add(limb([(-2.7, 1.05, 0.85), (-3.8, 1.5, 1.35), (-5.2, 1.45, 1.5)], [0.25, 0.36, 0.25]), "head", 0.35, True, "hide")
    body.add(egg((-5.6, -1.6, 0), (2.2, 1.15, 0.9), (0, 0, -8)), b.spine, 1.0, skin="hide")
    # One tusk whole, one snapped off long ago.
    body.add(limb([(-1.75, -0.95, 0.95), (-1.35, -1.9, 1.2), (-0.45, -2.7, 1.3), (0.55, -2.95, 1.2)], [0.27, 0.25, 0.18, 0.04]), "head", 0.08, skin="tusk")
    body.add(limb([(-1.75, -0.95, -0.95), (-1.45, -1.6, -1.12)], [0.27, 0.24]), "head", 0.08, skin="tusk")
    # Beard: stiff bristles in tufts.
    rng = np.random.default_rng(12)
    for i in range(11):
        x, z = -1.2 - 2.9 * rng.random(), 0.1 + 0.55 * rng.random()
        ln = 0.9 + 0.8 * rng.random()
        body.add(limb([(x, -1.35, z), (x - 0.25, -1.4 - ln * 0.6, z + 0.12), (x - 0.7, -1.4 - ln, z + 0.2)], [0.13, 0.085, 0.02]), "jaw", 0.1, True, "beard")
    body.add(egg((-10.6, 0.1, 2.1), (2.6, 2.5, 1.6), (0, 0, 12)), b.spine, 1.3, True, "hide")
    body.add(egg((-25.0, 0.0, 1.7), (2.8, 2.2, 1.5), (0, 0, -10)), b.spine, 1.3, True, "hide")
    for x, a1, a2, kx, kz, fz in ((-10.4, "arm1", "arm2", -9.9, 4.1, 4.7), (-25.0, "leg1", "leg2", -25.9, 3.2, 3.7)):
        body.add(limb([(x, -0.8, 2.2), (kx, -2.5, kz)], [1.45, 0.92]), a1, 0.8, True, "hide")
        body.add(limb([(kx, -2.5, kz), (kx + 0.5, -3.5, fz)], [0.9, 0.72]), a2, 0.4, True, "hide")
        for i in range(5):
            t = np.radians(-28 + i * 17)
            q = A(kx + 0.7, -3.75, fz)
            body.add(limb([q, q + A(1.35 * np.cos(t), -0.12, 1.35 * np.sin(t)), q + A(2.0 * np.cos(t), -0.3, 2.0 * np.sin(t))], [0.36, 0.26, 0.07], (1, 0.7, 1)), a2, 0.2, True, "hide")
    # The sail: spines of bone with skin between them, torn along the top.
    s0, s1 = 10.4, 24.2
    n = 13
    top = lambda s: b.r(s) + 5.6 * np.sin(np.clip((s - s0 + 0.9) / (s1 - s0 + 1.8), 0, 1) * np.pi) ** 0.62
    for i in range(n):
        s = s0 + (s1 - s0) * i / (n - 1)
        h = top(s) * (1.03 + 0.05 * rng.random())
        if i in (4, 9):
            h = b.r(s) + (h - b.r(s)) * 0.6
        body.add(limb([(-s, b.r(s) - 0.7, 0), (-s - 0.28, (b.r(s) + h) / 2, 0), (-s - 0.75, h, 0)], [0.3, 0.19, 0.07]), b.spine, 0.12, skin="spine")

    def sail(p):
        s = -p[:, 0] - 0.13 * np.maximum(p[:, 1] - 3.2, 0)
        u = np.clip((s - s0) / (s1 - s0), 0, 1) * (n - 1)
        f = u - np.floor(u)
        dip = np.sin(f * np.pi) * (0.55 + 0.75 * np.abs(np.sin(np.floor(u) * 2.3 + 1)))
        t = np.interp(s, np.linspace(s0, s1, 40), [top(x) for x in np.linspace(s0, s1, 40)]) * 0.98 - dip - 0.25 * fbm(np.stack([s, s * 0, s * 0], 1), 2.3, 3, 5)
        thick = 0.085 + 0.12 * smooth(1.6, 0, p[:, 1] - 3.0)
        d = np.maximum(np.abs(p[:, 2] - 0.12 * np.sin(s * 1.4 + p[:, 1] * 0.6)) - thick, np.maximum(p[:, 1] - t, 2.0 - p[:, 1]))
        d = np.maximum(d, np.maximum(s0 - s, s - s1))
        # Holes the lightning made.
        for hs, hy, r in ((14.6, 6.6, 0.55), (19.4, 6.0, 0.75), (17.0, 7.4, 0.4), (21.6, 5.2, 0.42)):
            w = r * (1 + 0.35 * fbm(p, 2.2, 2, 13))
            d = np.maximum(d, w - np.hypot(s - hs, p[:, 1] - hy))
        return (d * 0.8).astype(F)

    sail.bound = (A(-17.6, 5.4, 0), 8.6)
    body.add(sail, b.spine, 0.1, skin="sail")
    eye = A(-3.78, 0.72, 1.38)
    look = A(0.36, 0.1, 0.92)
    body.add(egg((-3.78, 0.72, 1.32), (0.88, 0.74, 0.46), (0, 20, 0)), "head", 0.28, True, "hide")
    body.cut(egg(eye + look * 0.24, (0.55, 0.4, 0.54), (0, 20, 0)), 0.12, True)

    lids(body, eye, 0.55, look, "hide", -0.4, 0.2)

    def bolt(p):
        """Where lightning ran down the flank, years ago: a fern of scars."""
        w = np.stack([p[:, 0] + 0.5 * fbm(p, 0.9, 3, 71), p[:, 1] + 0.5 * fbm(p, 0.9, 3, 72), p[:, 2]], 1)
        v = smooth(0.8, 0.98, ridged(w, 0.55, 2, 73)) + 0.7 * smooth(0.84, 1.0, ridged(w, 1.4, 2, 74))
        return np.clip(v, 0, 1) * (p[:, 2] > 0) * smooth(-19, -15, p[:, 0]) * smooth(-7.5, -10, p[:, 0]) * smooth(3.6, 2.4, p[:, 1])

    def detail(p, k, fine):
        h, m, sl = k.get("hide", 0), k.get("muzzle", 0), k.get("sail", 0)
        d = h * (fbm(p, 0.8, 2, 3) * 0.1 + folds(p, -7.4, 1.6, 0.32, 3.6, 2, 0.4) + folds(p, -21.0, 2.4, 0.16, 2.9, 5, -0.25) + folds(p, -30, 3, 0.09, 3.2, 6))
        d += m * fbm(p, 1.4, 2, 7) * 0.06
        if fine:
            d += h * (hide(p, 0.85, 14) + ridged(p, (3.4, 1.4, 1.4), 3, 15) * 0.02)
            a, _, _ = cells(p, 7, 33)
            d += m * (hide(p, 0.4, 16) - 0.05 * (1 - smooth(0.05, 0.22, a)))
            d += sl * (ridged(p, (1.2, 2.6, 1), 4, 17) * 0.02 + fbm(p, 6, 3, 18) * 0.008)
            d += k.get("spine", 0) * fbm(p, (6, 2, 6), 3, 19) * 0.02 + k.get("tusk", 0) * ridged(p, (6, 1.5, 6), 3, 20) * 0.012
            d += h * bolt(p) * 0.035
        return np.asarray(d, F)

    body.detail = detail

    def paint(p, n, o, k):
        s = fbm(p, 0.6, 4, 51)
        h = mix(c["pale"], c["skin"], smooth(-2.4, 0.4, p[:, 1] + s))
        h = mix(h, c["dark"], smooth(0.0, 0.9, s + 0.25 * fbm(p, 2.5, 3, 53)) * 0.55)
        h = mix(h, c["grey"], 0.55 * smooth(-8, -3, p[:, 0]) * np.clip(0.6 + s, 0, 1))
        h = mix(h, c["burn"], bolt(p) * 0.75)
        m = mix(c["grey"], c["pale"], np.clip(0.5 + s, 0, 1)) * (0.85 + 0.2 * fbm(p, 5, 3, 55))[:, None]
        high = smooth(3.2, 8.6, p[:, 1])
        sl = mix(c["saild"], c["sail"], np.clip(0.25 + high * 0.8 + 0.4 * fbm(p, (0.8, 1.6, 1), 4, 57), 0, 1))
        sl = mix(sl, c["saild"] * 0.7, smooth(0.62, 0.95, ridged(p, (1.0, 2.2, 1), 4, 17)) * 0.6)
        parts = dict(hide=h, muzzle=m, sail=sl, spine=mix(c["spine"], c["dark"], np.clip(0.3 + 0.6 * fbm(p, (4, 1.5, 4), 3, 58), 0, 1) * 0.6), tusk=mix(c["tusk"], c["tuskd"], np.clip(smooth(-1.6, -0.8, p[:, 1]) + 0.35 * fbm(p, (3, 1, 3), 3, 59), 0, 1)), beard=mix(c["grey"], c["pale"], 0.4)[None].repeat(len(p), 0))
        rgb = sum(q * k[n_][:, None] for n_, q in parts.items() if n_ in k)
        rgb = dusty(rgb, p, n, o, c["sand"], 0.45 )
        rgb = rgb * (0.42 + 0.58 * o)[:, None]
        rough = 0.86 - 0.42 * k.get("tusk", 0) - 0.16 * k.get("sail", 0) - 0.15 * k.get("muzzle", 0)
        return dict(rgb=np.clip(rgb, 0, 1), rough=rough)

    both = dict(at=eye, r=0.55, look=look, iris=lin("#4b5a4a"), inner=lin("#b7a24d"), white=lin("#97836c"), pupil=(0.18, 0.44), twin=False)
    m1 = A(1, 1, -1)
    eyes = [both, dict(both, at=eye * m1, look=look * m1, blind=True)]
    return finish(b, body, (-39, -4.7, -7.6), (1.2, 10.4, 7.6), paint, 13500, 0.095, eyes=eyes)


# --- The Sleeper ----------------------------------------------------------------------------


def sleeper():
    """One side of a head as big as a hill, nose to +x, looking out along +z. After
    tortoises, hippos and weathered sandstone. The eye's middle is at (0, 9, 11.2)."""
    c = C(skin="#a8683f", pale="#d2a273", dark="#5b3220", plate="#c08a5c", sand="#d49a63")
    eye, r = A(0, 9, 11.2), 4.4
    look = A(0.08, 0.02, 1)
    b = Body(7.0)
    b.add(egg((-6, 3, 0), (24, 18, 14)), "x", 4, skin="hide")
    b.add(egg((17, 0, 0), (17, 11, 11.5), (0, 0, -8)), "x", 5, skin="hide")
    b.add(egg((30, -2, 2), (7, 7, 8)), "x", 4, skin="hide")
    # Brow like a cliff, cheek folds, the socket.
    b.add(limb([(-14, 14, 7), (-3, 17.2, 11.5), (9, 13.6, 12.6), (18, 8, 11)], [3.4, 3.6, 3.0, 2.0]), "x", 3, skin="hide")
    b.add(egg((0, 8.6, 9.0), (9.5, 8, 5)), "x", 3, skin="hide")
    b.add(limb([(-9, 3.4, 13), (1, 0.6, 14.2), (11, 3.0, 13.4)], [1.9, 2.3, 1.6]), "x", 2, skin="hide")
    b.add(limb([(-13, -1.5, 13.4), (3, -4.6, 14.4), (17, -2.4, 12.6)], [2.4, 2.8, 1.8]), "x", 2.4, skin="hide")
    b.cut(egg(eye + look * 1.2, (5.0, 4.0, 4.2)), 1.2)
    b.cut(egg((34, 2.0, 6.6), (2.0, 1.4, 2.0), (0, 30, 20)), 1.0)
    # Plates over the crown, like a reef.
    rng = np.random.default_rng(21)
    for i in range(16):
        x = -26 + i * 2.6 + rng.random()
        z = -3 + 9 * rng.random()
        y = 20.5 * np.sqrt(max(0.05, 1 - ((x + 6) / 25) ** 2)) * np.sqrt(max(0.1, 1 - (z / 15) ** 2)) - 0.6
        h = 1.6 + 1.9 * rng.random()
        b.add(limb([(x, y - 1.5, z), (x - 0.5, y + h * 0.5, z + 0.2), (x - 1.4, y + h, z + 0.3)], [1.9, 1.3, 0.2], (1.3, 1, 0.75)), "x", 1.0, skin="plate")

    def detail(p, k, fine):
        h, pl = k.get("hide", 0), k.get("plate", 0)
        ring = np.linalg.norm(p - eye, axis=1)
        crease = np.exp(-(((ring - 8.6) / 3.2) ** 2))
        d = h * fbm(p, 0.14, 2, 3) * 0.9 + h * crease * 0.75 * (np.abs(np.sin(ring * 2.3 + 1.6 * fbm(p, 0.2, 2, 5))) ** 0.6 - 0.6)
        if fine:
            a, e, w = cells(p, 0.62, 11)
            d += h * (smooth(0.02, 0.26, e - a) * 0.26 * (0.7 + 0.3 * w) + ridged(p, (0.3, 0.9, 0.5), 4, 13) * 0.12 + fbm(p, 2.6, 4, 14) * 0.07)
            d += pl * (ridged(p, (0.5, 1.6, 0.8), 4, 15) * 0.16 + fbm(p, 2.4, 4, 16) * 0.08)
            for q0 in (3.1, 5.0, 5.7):
                q = p[:, 0] * 0.35 + p[:, 1] * 0.94 + 1.2 * fbm(p, 0.12, 2, 41)
                d -= h * 0.4 * np.exp(-(((q + q0 * 1.4) / 0.22) ** 2)) * smooth(8, 14, p[:, 0])
        return np.asarray(d, F)

    b.detail = detail

    def paint(p, n, o, k):
        s = fbm(p, 0.12, 5, 51)
        a, e, w = cells(p, 0.62, 11)
        bed = 0.5 + 0.5 * np.sin(p[:, 1] * 1.5 + 3 * s)
        h = mix(c["skin"], c["pale"], np.clip(0.3 + 0.5 * s + 0.25 * bed, 0, 1)) * (0.84 + 0.22 * w)[:, None]
        h = mix(h, c["dark"], (1 - smooth(0.02, 0.2, e - a)) * 0.55)
        ring = np.linalg.norm(p - eye, axis=1)
        h = mix(h, c["dark"], 0.5 * np.exp(-(((ring - 5.4) / 1.5) ** 2)))
        pl = mix(c["plate"], c["pale"], np.clip(0.4 + 0.7 * fbm(p, (0.4, 1.4, 0.6), 4, 61), 0, 1))
        rgb = h * k.get("hide", 0)[:, None] + (pl * k["plate"][:, None] if "plate" in k else 0)
        rgb = dusty(rgb, p, n, o, c["sand"], 0.8)
        return dict(rgb=np.clip(rgb * (0.42 + 0.58 * o)[:, None], 0, 1), rough=0.9)

    tex = 0.75
    m = sculpt(b, (-34, -12, -2), (39, 26, 18), 0.62 if DRAFT else 0.48, 11000, None, int(SIZE * tex), whole=True)
    print("sleeper", len(m.t), flush=True)
    at = Atlas(SIZE)
    at.add(m, (0, 0, tex), field=b.field, plain=b.bulk, paint=lambda p, n, o: paint(p, n, o, b.kind(p)), reach=4.5, fine=0.06)
    ball = eyeball(eye, r, look)
    at.add(ball, (tex + 0.003, 0.003, 0.244), paint=eye_paint(eye, look, r, lin("#7a4a16"), lin("#f0b94e"), lin("#7d5b40"), (0.24, 0.5)))
    g = Gltf()
    whole = join(m, ball)
    g.mesh("head", whole, "sleeper")
    o = dict(at=eye, r=r, look=look, low=-0.45, high=0.3)
    all_ = [whole]
    for i, (name, top) in enumerate((("lid_top", True), ("lid_low", False))):
        piece = lid(o, top)
        creased = lambda p: 0.11 * np.abs(np.sin(np.linalg.norm(p - eye, axis=1) * 9 + 2 * fbm(p, 0.5, 2, 4))) + 0.16 * fbm(p, 1.6, 4, 3)
        at.add(piece, (tex + 0.003 + i * 0.125, 0.253, 0.12), bend=creased, fine=0.05, paint=lambda p, n, k: {**paint(p, n, k * 0.9, dict(hide=np.ones(len(p), F))), "ao": 0.9})
        g.mesh(name, piece, "sleeper")
        all_.append(piece)
    at.save(RAW, "sleeper")
    g.save(f"{RAW}/sleeper.glb")
    shoot(join(*all_), f"{RAW}/sleeper_a.png", f"{RAW}/sleeper_b.png", f"{RAW}/sleeper.png", [(80, 6, 1.7), (92, 2, 4.6, 0, 9, 12), (45, 16, 1.7), (130, 12, 1.7)])


ALL = dict(moller=moller, kesh=kesh, tarrow=tarrow, grindle=grindle, wen=wen, sleeper=sleeper)
if __name__ == "__main__":
    for n, f in ALL.items():
        if not ONLY or n in ONLY:
            f()

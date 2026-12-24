"""The train and its rails: part of wilds.py's "common" file.

The rails' own space: the top of the rails is y = 0, a car's middle is x = 0,
and it faces -z. A car is 2.9 m from hitch to hitch.
"""

from kit import *

RED, CREAM, TEAL = "#a8372c", "#efe7d6", "#24565c"


def leather(w, d, h, x, y, z, tint, puff=0.05, n=8):
    """A buttoned cushion."""

    def f(u, v):
        a = (u - 0.5) * 2
        b = (v - 0.5) * 2
        edge = (1 - np.abs(a) ** 5) * (1 - np.abs(b) ** 5)
        tuft = np.abs(np.sin(u * np.pi * 4)) ** 0.4 * np.abs(np.sin(v * np.pi * 3)) ** 0.4
        return np.stack([a * w / 2, h * np.clip(edge, 0, 1) ** 0.35 * (0.75 + 0.25 * tuft) + 0 * puff, b * d / 2], 1)

    p = sheet(f, n * 2, n + 4, "smooth_leather", tint)
    if p.n[:, 1].mean() < 0:
        p = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
    return p.at(x, y, z)


def bogie():
    out = []
    for z in (-0.85, 0.85):
        out.append(pipe([(-0.62, 0.12, z), (0.62, 0.12, z)], 0.05, "metal", 8))
        for s in (-1, 1):
            out += [
                # Running wheel, side wheel and up-stop, in a bracket.
                drum(0.15, 0.09, "metal", y=-0.045, sides=16).roll(90).at(s * 0.55, 0.15, z), drum(0.06, 0.12, "brass", y=-0.06, sides=8).roll(90).at(s * 0.55, 0.15, z),
                drum(0.09, 0.07, "metal", s * 0.73, -0.02, z, 12), drum(0.08, 0.07, "metal", y=-0.035, sides=12).roll(90).at(s * 0.55, -0.16, z),
                box(0.05, 0.42, 0.3, "iron", s * 0.66, -0.2, z, 0.01), box(0.26, 0.05, 0.3, "iron", s * 0.6, -0.26, z, 0.01), box(0.2, 0.05, 0.3, "iron", s * 0.68, 0.1, z, 0.01),
            ]
    out += [box(0.9, 0.1, 2.2, "iron", 0, 0.22, 0, 0.02), bar((0, 0.2, 1.0), (0, 0.2, 1.75), 0.09, 0.07, "metal"), ball(0.08, "brass", 0, 0.24, 1.7, 5)]
    return join(out)


def side_panel(front):
    """A swept side in the old fairground way, from the nose to the rail behind the seat."""
    n = 26

    def edge(u):
        z = -1.32 + 2.55 * u
        top = 0.62 + 0.18 * np.cos(u * np.pi * 2) + 0.34 * np.clip((u - 0.62) / 0.38, 0, 1) ** 1.5
        if front:
            top = top + 0.26 * np.exp(-(((u - 0.0) / 0.16) ** 2))
        return z, top

    def f(u, v, x=0.66):
        z, top = edge(u)
        bulge = 0.07 * np.sin(v * np.pi) + 0.02
        y = 0.24 + v * (top - 0.02)
        taper = 1 - (0.2 if front else 0.05) * np.exp(-((u / 0.22) ** 2))
        return np.stack([(x + bulge) * taper, y, z], 1)

    out = []
    p = sheet(f, n, 8, "paint", RED)
    if p.n[:, 0].mean() < 0:
        p = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)
    q = sheet(lambda u, v: f(u, v) - np.array([0.05, 0, 0]), n, 4, "wood", "#5b3a26")
    if q.n[:, 0].mean() > 0:
        q = Part(q.v, q.t[:, ::-1], -q.n, q.uv, q.col, q.mat)
    u = np.linspace(0, 1, n + 1)
    out += [p, q, pipe(f(u, np.ones_like(u)) - [0.02, 0, 0], 0.032, "brass", 7), pipe(f(u, np.full_like(u, 0.03)), 0.022, "brass", 6)]
    # Painted scroll: a cream swirl and a line.
    t = np.linspace(0, 1, 34)
    for s, (cu, cv, r, turn) in enumerate(((0.3, 0.52, 0.12, 2.2), (0.66, 0.5, 0.13, -2.2))):
        a = t * turn * np.pi * 1.4
        rr = r * (1 - t * 0.86)
        P = f(cu + rr * np.cos(a) * 0.8, cv + rr * np.sin(a) * 2.6) + [0.008, 0, 0]
        out.append(pipe(P, 0.013 * (1 - t * 0.5), "brass", 5))
    P = f(np.linspace(0.08, 0.92, 24), 0.18 + 0.05 * np.sin(np.linspace(0, 4 * np.pi, 24))) + [0.006, 0, 0]
    out.append(pipe(P, 0.012, "paint", 5, CREAM))
    return join(out)


def seat():
    out = [box(1.18, 0.3, 0.62, "wood", 0, 0.26, 0.42, 0.02, "#5b3a26"), leather(1.14, 0.62, 0.12, 0, 0.55, 0.4, "#7a2f26")]
    back = leather(1.14, 0.78, 0.13, 0, 0, 0, "#7a2f26").pitch(-90).at(0, 0, 0)
    out.append(back.pitch(-12).at(0, 0.98, 0.78))
    out.append(box(1.24, 0.84, 0.06, "wood", 0, -0.42, 0, 0.02, "#5b3a26").pitch(-12).at(0, 0.98, 0.83))
    out.append(pipe([(-0.62, 1.4, 0.9), (0, 1.47, 0.92), (0.62, 1.4, 0.9)], 0.035, "brass", 7))
    return join(out)


def car(front=False):
    s = side_panel(front)
    out = [bogie(), box(1.24, 0.08, 2.5, "wood", 0, 0.24, -0.05, 0.02, "#6d5a45"), s, s.mirror(), seat()]
    out.append(box(1.4, 0.85, 0.07, "paint", 0, 0.24, 1.2, 0.03, RED))
    if not front:
        out += [box(1.4, 0.68, 0.08, "paint", 0, 0.24, -1.3, 0.03, RED), pipe([(-0.68, 0.98, -1.28), (0.68, 0.98, -1.28)], 0.03, "brass", 7), ball(0.1, "brass", 0, 0.62, -1.34, 7)]
    return join(out)


def nose():
    """The front car's bow, with a gilded gull for a figurehead, a lamp, a bell and the steering lever's quadrant."""

    def bow(u, v):
        a = (u - 0.5) * np.pi
        x = np.sin(a) * 0.62
        z = -1.22 - 0.72 * np.cos(a) ** 0.8 * (0.55 + 0.45 * v)
        y = 0.22 + v * (0.62 + 0.26 * np.cos(a) ** 2)
        return np.stack([x, y, z], 1)

    p = sheet(bow, 22, 8, "paint", RED)
    if p.n[:, 2].mean() > 0:
        p = Part(p.v, p.t[:, ::-1], -p.n, p.uv, p.col, p.mat)

    def lid(u, v):
        b = bow(u, np.ones_like(u))
        k = v[:, None]
        c = np.stack([b[:, 0] * 0.96, 0.98 + 0 * u, np.full_like(u, -0.98)], 1)
        out = b * (1 - k) + c * k
        out[:, 1] += 0.05 * np.sin(v * np.pi)
        return out

    q = sheet(lid, 22, 5, "paint", CREAM)
    if q.n[:, 1].mean() < 0:
        q = Part(q.v, q.t[:, ::-1], -q.n, q.uv, q.col, q.mat)
    u = np.linspace(0, 1, 23)
    out = [p, q, pipe(bow(u, np.ones(23)), 0.032, "brass", 7), pipe(bow(u, np.full(23, 0.06)), 0.03, "brass", 7), pipe(bow(u, np.full(23, 0.5)), 0.016, "brass", 6)]
    # The gull: body, breast, head, wings swept back along the bow.
    g = [
        ball(0.12, "brass", n=8).scale(0.8, 0.8, 1.9).pitch(18).at(0, 0.98, -1.98),
        ball(0.075, "brass", n=7).scale(0.9, 1, 1.2).at(0, 1.13, -2.2), turned([(0.032, 0), (0.0, 0.13)], "brass", 7).pitch(-100).at(0, 1.12, -2.27),
    ]
    for s in (-1, 1):
        for k in range(6):
            L = 0.62 - 0.06 * k
            P = [(s * 0.07, 1.02 - 0.03 * k, -2.0 + 0.03 * k), (s * (0.2 + 0.03 * k), 1.07 - 0.05 * k, -1.86 + 0.02 * k), (s * (0.36 + 0.012 * k), 1.02 - 0.075 * k, -1.7 + L * 0.55), (s * 0.5, 0.9 - 0.075 * k, -1.62 + L * 0.8)]
            t = np.linspace(0, 1, 7)[:, None]
            c = [np.array(x) for x in P]
            B = (1 - t) ** 3 * c[0] + 3 * (1 - t) ** 2 * t * c[1] + 3 * (1 - t) * t**2 * c[2] + t**3 * c[3]
            g.append(pipe(B, np.array([0.03, 0.045, 0.05, 0.05, 0.045, 0.035, 0.012]), "brass", 6))
        g.append(ball(0.012, "iron", s * 0.055, 1.15, -2.24, 4))
    out += g
    # Lamp on the bow.
    out += [turned([(0.15, 0), (0.17, 0.05), (0.14, 0.2), (0.05, 0.27)], "brass", 16).pitch(-90).turn(np.diag([1, 1, -1])).at(0, 0.62, -1.98), drum(0.14, 0.03, "lamp", sides=16, glow=2).pitch(-90).at(0, 0.62, -1.99)]
    # Bell.
    out += [turned([(0.0, 0.2), (0.05, 0.19), (0.075, 0.1), (0.12, 0.0), (0.1, 0.0), (0.05, 0.12)], "brass", 14, 0.4, 1.06, -1.12), pipe([(0.28, 1.0, -1.12), (0.28, 1.3, -1.12), (0.52, 1.3, -1.12), (0.52, 1.0, -1.12)], 0.014, "brass", 6)]
    # Dash and the lever's brass quadrant.
    out += [box(1.2, 0.3, 0.05, "wood", 0, 0.72, -0.98, 0.02, "#5b3a26"), pipe([(-0.6, 1.03, -0.98), (0.6, 1.03, -0.98)], 0.026, "brass", 7), drum(0.11, 0.05, "brass", 0, 0.98, -1.1, 16), drum(0.07, 0.03, "brass", 0, 1.03, -1.1, 14)]
    for x, r in ((-0.34, 0.09), (0.0, 0.0)):
        if r:
            out += [drum(r, 0.03, "paint", sides=18, tint="#f3ead2").pitch(-90).turn(np.diag([1, 1, -1])).at(x, 0.88, -0.95), ring(r, 0.012, "brass", x, 0.88, -0.93, 18, 5)]
    return join(out)


def lever():
    """Stands on the dash; the game tips it with the thumb. Pivot at the origin."""
    return join(pipe([(0, 0, 0), (0, 0.24, 0)], [0.02, 0.014], "metal", 8), ball(0.05, "wood", 0, 0.28, 0, 8, tint="#241712"), ball(0.035, "brass", 0, 0.0, 0, 6))


def mirror():
    """The frame of the driver's mirror and the arch that carries it. Glass is 0.98 by 0.5, middle at the origin, facing back (+z)."""
    w, h = 0.49, 0.25
    a = np.linspace(0, 2 * np.pi, 44, endpoint=False)
    k = 2 / 5
    P = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** k * (w + 0.02), np.sign(np.sin(a)) * np.abs(np.sin(a)) ** k * (h + 0.02), 0 * a], 1)
    out = [pipe(P, 0.03, "brass", 8, closed=True), pipe(P * 1.05 + [0, 0, -0.03], 0.02, "brass", 6, closed=True), box(1.0, 0.52, 0.04, "wood", 0, -0.26, -0.045, 0.01, "#5b3a26")]
    # Shell crest and scrolls.
    for i in range(7):
        t = np.radians(-60 + 20 * i)
        out.append(pipe([(0, h + 0.03, 0), (np.sin(t) * 0.1, h + 0.03 + np.cos(t) * 0.1, 0.0)], [0.012, 0.02], "brass", 6))
    for s in (-1, 1):
        t = np.linspace(0, 1, 16)
        q = t * 2.6 * np.pi
        r = 0.055 * (1 - t * 0.8)
        out.append(pipe(np.stack([s * (0.2 + r * np.cos(q)), h + 0.065 + r * np.sin(q), 0 * t], 1), 0.01, "brass", 5))
        # Posts down to the car's sides.
        out.append(pipe([(s * 0.5, 0, -0.03), (s * 0.6, -0.12, -0.02), (s * 0.66, -0.5, 0.0), (s * 0.7, -1.6, 0.02), (s * 0.74, -3.4, 0.05)], [0.018, 0.02, 0.022, 0.026, 0.03], "brass", 8))
        out.append(ball(0.035, "brass", s * 0.5, 0, -0.02, 6))
    return join(out)


def bar_():
    """The lap bar; hinged at the origin, in front of the riders."""
    P = [(-0.56, 0, 0), (-0.54, 0.16, 0.24), (-0.46, 0.2, 0.36), (0.46, 0.2, 0.36), (0.54, 0.16, 0.24), (0.56, 0, 0)]
    return join(pipe(P, 0.026, "metal", 8), pipe([(-0.42, 0.2, 0.36), (0.42, 0.2, 0.36)], 0.045, "smooth_leather", 8, "#2a1c18"))


def rails():
    """One metre of track, z from 0 to -1: two running rails, spine, ties and bolts."""
    c = "#c9ccd0"
    out = [pipe([(x, -0.075, 0), (x, -0.075, -0.5), (x, -0.075, -1)], 0.075, "steel", 9, c, caps=False) for x in (-0.55, 0.55)]
    out.append(pipe([(0, -0.56, 0), (0, -0.56, -0.5), (0, -0.56, -1)], 0.17, "steel", 10, c, caps=False))
    z = -0.5
    for s in (-1, 1):
        out += [bar((s * 0.55, -0.14, z), (s * 0.08, -0.5, z), 0.12, 0.1, "steel", c), box(0.2, 0.05, 0.22, "steel", s * 0.52, -0.2, z, 0, c)]
        out += [box(0.045, 0.045, 0.045, "metal", s * 0.52 + a, -0.14, z + b, 0) for a in (-0.085, 0.085) for b in (-0.08, 0.08)]
    out += [box(1.12, 0.07, 0.13, "steel", 0, -0.24, z, 0, c), drum(0.2, 0.07, "steel", y=-0.035, sides=10, tint=c).pitch(90).at(0, -0.56, z)]
    return join(out)


def rails_far():
    """The same, light enough to draw a kilometre of."""
    c = "#c9ccd0"
    tube = lambda x, y, r: pipe([(x, y, 0), (x, y, -1)], r, "steel", 4, c, caps=False)
    return join(tube(-0.55, -0.075, 0.09), tube(0.55, -0.075, 0.09), tube(0, -0.56, 0.18), box(1.1, 0.1, 0.12, "steel", 0, -0.3, -0.5, 0, c))


def wooden():
    """The old coaster's rails: steel strap on laminated wood."""
    out = []
    for x in (-0.55, 0.55):
        out += [box(0.16, 0.05, 1, "metal", x, -0.05, -0.5, 0), box(0.24, 0.2, 1, "wood", x, -0.25, -0.5, 0, "#9a8468")]
    out += [box(2.1, 0.13, 0.2, "wood", 0, -0.38, z, 0, "#8a7358") for z in (-0.25, -0.75)]
    return join(out)


def leg():
    """A support leg one metre tall, stretched by the game; and its joint and foot."""
    return pipe([(0, 0, 0), (0, 0.5, 0), (0, 1, 0)], 0.16, "steel", 10, "#c9ccd0", caps=False)


def foot():
    return join(box(1.1, 0.5, 1.1, "concrete", 0, -0.3, 0, 0.05), drum(0.34, 0.1, "steel", 0, 0.2, 0, 12, tint="#c9ccd0"), [drum(0.045, 0.1, "metal", np.cos(a) * 0.27, 0.28, np.sin(a) * 0.27, 6) for a in np.linspace(0, 6.28, 6, endpoint=False)])


def joint():
    return join(drum(0.23, 0.09, "steel", 0, -0.09, 0, 12, tint="#c9ccd0"), drum(0.23, 0.09, "steel", 0, 0.01, 0, 12, tint="#c9ccd0"), [drum(0.03, 0.26, "metal", np.cos(a) * 0.19, -0.13, np.sin(a) * 0.19, 6) for a in np.linspace(0, 6.28, 6, endpoint=False)])


N = {"floor": False, "longest": 9}
PARTS = {
    "car": (car(), {"floor": False, "reach": 1.2, "longest": 1}), "lapbar": (bar_(), N), "rails": (rails(), {"floor": False, "reach": 0.8, "longest": 9}), "rails-far": (rails_far(), N), "rails-wood": (wooden(), N),
    "leg": (leg(), N), "foot": (foot(), N), "joint": (joint(), N),
}
# What sits right in front of your eyes, packed on its own so it can stay fine on every device.
CAB = {"car-front": (join(car(True), nose()), {"floor": False, "reach": 1.2, "longest": 1}), "lever": (lever(), N), "mirror": (mirror(), N)}

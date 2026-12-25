#!/usr/bin/env python3
"""Sculpts everyone in High Pressure: the firefighter, the townsfolk, the cats, the tortoise and the salamander.

  uv run --with numpy --with scipy --with scikit-image --with fast-simplification --with trimesh --with embreex python people.py <out.glb> [name ...]

Each body is a set of garments. A garment is a distance field: capsules, eggs
and boxes melted together, with folds and seams pressed into the field; it is
meshed fine, thinned, and keeps the field's own normals. Every shape belongs to
a bone, and the skin weights come from the same field. Metres, y up, facing +z.
"""

import sys

import fast_simplification
import numpy as np
from skimage.measure import marching_cubes

from forge import LAYERS, TILE, Mesh, fix, join, noise, rgb, shade, write

pi = np.pi
A = lambda *v: np.array(v, float)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def turn(p, c, rot):
    q = p - c
    for ax, a in rot:
        i, j = dict(x=(1, 2), y=(2, 0), z=(0, 1))[ax]
        co, si = np.cos(-a), np.sin(-a)
        qi, qj = q[:, i] * co - q[:, j] * si, q[:, i] * si + q[:, j] * co
        q = q.copy()
        q[:, i], q[:, j] = qi, qj
    return q


def egg(c, r, *rot):
    c, r = A(*c), A(*r) if np.ndim(r) else A(r, r, r)

    def f(p):
        q = turn(p, c, rot)
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return np.where(k0 < 1e-6, -r.min(), k0 * (k0 - 1) / np.maximum(k1, 1e-9))

    return f


def limb(a, b, ra, rb, flat=None):
    a, b = A(*a), A(*b)

    def f(p):
        ab = b - a
        t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
        q = p - a - t[:, None] * ab
        if flat is not None:
            q = q / A(*flat)
        return np.linalg.norm(q, axis=1) - (ra + (rb - ra) * t)

    return f


def brick(c, h, r, *rot):
    c, h = A(*c), A(*h)

    def f(p):
        q = np.abs(turn(p, c, rot)) - h + r
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r

    return f


def donut(c, R, r, *rot, squash=1.0):
    c = A(*c)

    def f(p):
        q = turn(p, c, rot)
        return np.hypot(np.hypot(q[:, 0], q[:, 2]) - R, q[:, 1] / squash) - r

    return f


class Garment:
    def __init__(self, look, faces, step, melt=0.03, press=None, tone=None):
        self.look, self.faces, self.step, self.melt, self.press, self.tone = look, faces, step, melt, press, tone
        self.parts, self.cuts = [], []

    def add(self, bone, f, k=None):
        self.parts.append((bone, f, self.melt if k is None else k))
        return self

    def both(self, bone, f, k=None):
        """f(s) for s in -1 (right hand side, .r) and 1 (left, .l)."""
        for s, n in ((-1, ".r"), (1, ".l")):
            self.add(bone + n if bone[-1] != "*" else bone[:-1], f(s), k)
        return self

    def cut(self, f, k=0.01):
        self.cuts.append((f, k))
        return self

    def field(self, p):
        d = None
        for _, f, k in self.parts:
            e = f(p)
            d = e if d is None else smin(d, e, k)
        for f, k in self.cuts:
            e = -f(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.maximum(d, e) + h * h * k * 0.25
        return d - self.press(p) if self.press else d

    def mesh(self, bones, lo, hi):
        lo, hi, s = A(*lo), A(*hi), self.step
        n = np.ceil((hi - lo) / s).astype(int) + 1
        g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * s for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
        d = np.concatenate([self.field(g[i : i + 300000]) for i in range(0, len(g), 300000)]).reshape(n)
        v, t, _, _ = marching_cubes(d, 0.0, spacing=(s,) * 3)
        v = v + lo
        if len(t) > self.faces:
            v, t = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), target_reduction=1 - self.faces / len(t), agg=3)
            v = v.astype(float)
        grad = lambda p, e=0.0016: np.stack([self.field(p + q) - self.field(p - q) for q in np.eye(3) * e], 1)
        for _ in range(2):
            q = grad(v)
            q /= np.linalg.norm(q, axis=1, keepdims=True) + 1e-9
            v = v - q * np.clip(self.field(v), -s, s)[:, None]
        nn = grad(v)
        nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
        W = np.zeros((len(v), len(bones)))
        for b, f, _ in self.parts:
            w = np.exp(-np.maximum(f(v), 0) / (self.melt * 0.55 + 0.004)) + 1e-9
            W[:, bones.index(b)] = np.maximum(W[:, bones.index(b)], w)
        # Lay the cloth on by the nearest of three directions.
        T, V, N, U, WW = [], [], [], [], []
        fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        ax = np.abs(fn).argmax(1)
        base = 0
        for a in range(3):
            f = t[ax == a]
            if not len(f):
                continue
            u, inv = np.unique(f, return_inverse=True)
            T.append(inv.reshape(-1, 3) + base)
            base += len(u)
            V.append(v[u])
            N.append(nn[u])
            U.append(v[u][:, [(2, 1), (0, 2), (0, 1)][a]])
            WW.append(W[u])
        m = Mesh(np.concatenate(V), np.concatenate(N), np.concatenate(U), np.concatenate(T), self.look)
        if self.look.startswith("plaster"):
            m.uv *= 0.03  # skin is smooth: no grain blown up on it
        if self.tone:
            m.col = m.col * self.tone(m.v)
        return fix(m), np.concatenate(WW)


def solid(m, bone, bones):
    w = np.zeros((len(m.v), len(bones)))
    w[:, bones.index(bone)] = 1
    return m, w


# --- People


def skeleton(P):
    """Joints from measurements."""
    h, hip, leg, sh, arm = P["neck"], P["hipw"], P["leg"], P["shw"], P["arm"]
    waist, chest = leg + (h - leg) * 0.3, leg + (h - leg) * 0.72
    J = [("hips", -1, (0, leg, 0)), ("spine", 0, (0, waist, 0)), ("chest", 1, (0, chest, 0)), ("neck", 2, (0, h, 0)), ("head", 3, (0, h + P["necklen"], 0.01))]
    ao = P.get("out", 0.55)
    for s, n in ((-1, ".r"), (1, ".l")):
        k = len(J)
        a = A(s * sh, h - P["drop"], 0)
        d1 = A(s * np.sin(ao), -np.cos(ao), 0.05)
        d2 = A(s * np.sin(ao * 0.75), -np.cos(ao * 0.75), 0.22)
        e = a + d1 * arm * 0.5
        w = e + d2 / np.linalg.norm(d2) * arm * 0.5
        J += [("arm" + n, 2, tuple(a)), ("fore" + n, k, tuple(e)), ("hand" + n, k + 1, tuple(w))]
    for s, n in ((-1, ".r"), (1, ".l")):
        k = len(J)
        J += [("leg" + n, 0, (s * hip, leg, 0)), ("shin" + n, k, (s * hip * 1.08, leg * 0.53, 0.012)), ("foot" + n, k + 1, (s * hip * 1.14, P["ankle"], 0))]
    return J


def at(J, name):
    return next(A(*p) for n, _, p in J if n == name)


def face(J, P, G):
    """Head, with a face that reads from across a street."""
    c = at(J, "head") + A(0, P["head"] * 0.95, P["head"] * 0.08)
    r = P["head"]
    skin = P["skin"]
    j = P.get("jaw", 1.0)
    f = Garment(skin, P.get("facef", 2600), r * 0.062, r * 0.22)
    f.add("head", egg(c, (r * 0.86, r * 1.0, r * 0.93)))
    f.add("head", egg(c + A(0, -r * 0.5, r * 0.18), (r * 0.62 * j, r * 0.52, r * 0.66)), r * 0.3)
    f.add("head", egg(c + A(0, -r * 0.88, r * 0.56), (r * 0.26 * j, r * 0.17, r * 0.2)), r * 0.2)
    f.both("head*", lambda s: egg(c + A(s * r * 0.44, -r * 0.27, r * 0.6), (r * 0.27, r * 0.24, r * 0.24)), r * 0.2)
    f.add("head", egg(c + A(0, r * 0.26, r * 0.78), (r * 0.56, r * 0.12, r * 0.16)), r * 0.16)
    n = P.get("nose", 1.0)
    f.add("head", limb(c + A(0, r * 0.14, r * 0.86), c + A(0, -r * 0.2, r * (0.98 + 0.1 * n)), r * 0.09, r * 0.135 * n), r * 0.12)
    f.both("head*", lambda s: egg(c + A(s * r * 0.12 * n, -r * 0.24, r * 0.96), r * 0.09 * n), r * 0.06)
    f.both("head*", lambda s: egg(c + A(s * r * 0.88, -r * 0.1, -r * 0.02), (r * 0.1, r * 0.25, r * 0.17), ("y", s * 0.35)), r * 0.06)
    f.add("neck", limb(at(J, "neck") - A(0, P["neckr"], 0), c - A(0, r * 0.5, r * 0.1), P["neckr"], P["neckr"] * 0.95), r * 0.2)
    f.both("head*", lambda s: egg(c + A(s * r * 0.35, r * 0.02, r * 0.93), (r * 0.22, r * 0.16, r * 0.17)), 0.001) if False else None
    # Sockets, mouth.
    f.both("head*", lambda s: egg(c + A(0, 0, 0), 0.001)) if False else None
    for s in (-1, 1):
        f.cut(egg(c + A(s * r * 0.35, r * 0.04, r * 0.98), (r * 0.215, r * 0.175, r * 0.2)), r * 0.08)
    if P.get("smile", True):
        f.cut(limb(c + A(-r * 0.2, -r * 0.5, r * 0.86), c + A(r * 0.2, -r * 0.5, r * 0.86), r * 0.035, r * 0.035), r * 0.05)
        f.add("head", egg(c + A(0, -r * 0.6, r * 0.82), (r * 0.17, r * 0.055, r * 0.07)), r * 0.06)

    def tone(p):
        q = (p - c) / r
        red = np.exp(-((np.abs(q[:, 0]) - 0.46) ** 2 + (q[:, 1] + 0.26) ** 2) / 0.05) * (q[:, 2] > 0.3) + 0.9 * np.exp(-(q[:, 0] ** 2 + (q[:, 1] + 0.2) ** 2) / 0.02) * (q[:, 2] > 0.7)
        red = red + np.exp(-((np.abs(q[:, 0]) - 0.95) ** 2) / 0.012) * (np.abs(q[:, 1] + 0.1) < 0.3)
        lip = np.exp(-((q[:, 1] + 0.59) ** 2) / 0.003) * (np.abs(q[:, 0]) < 0.24) * (q[:, 2] > 0.6)
        k = np.clip(red * 0.5 + lip * 0.8, 0, 1)[:, None]
        return 1 * (1 - k) + k * A(1.02, 0.62, 0.55)

    f.tone = tone
    G.append(f)
    # Eyes: white, iris, pupil, a lid over the top.
    e = r * P.get('eye', 0.195)
    for s in (-1, 1):
        o = c + A(s * r * 0.335, r * 0.045, r * 0.72)
        G.append(Garment("tiles #f7f3ea", 260, e * 0.16).add("head", egg(o, e)))
        look = A(-s * 0.1, -0.02, 1)
        look /= np.linalg.norm(look)
        G.append(Garment(f"tiles {P.get('iris', '#4a6b3a')}", 140, e * 0.08).add("head", egg(o + look * e * 0.62, (e * 0.68, e * 0.68, e * 0.42))))
        G.append(Garment("steel #0a0807", 90, e * 0.06).add("head", egg(o + look * e * 0.84, (e * 0.42, e * 0.42, e * 0.3))))
        lid = Garment(skin, 220, e * 0.12)
        lid.add("head", egg(o, e * 1.17)).cut(lambda p, o=o, e=e: -(p[:, 1] - o[1] - e * (0.42 - 0.12 * P.get("tired", 0) * 3)), e * 0.1)
        G.append(lid)
        b = Garment(P["hair"], 200, r * 0.03, r * 0.05)
        tilt = P.get("brow", 0.1)
        b.add("head", limb(c + A(s * r * 0.13, r * (0.36 + tilt * 0.55), r * 0.93), c + A(s * r * 0.4, r * (0.39 + tilt * 0.25), r * 0.88), r * 0.05, r * 0.06)).add("head", limb(c + A(s * r * 0.4, r * (0.39 + tilt * 0.25), r * 0.88), c + A(s * r * 0.6, r * 0.25, r * 0.74), r * 0.06, r * 0.035))
        G.append(b)
    return c, r


def hands(J, P, G, look):
    r = P["hand"]
    g = Garment(look, P.get("handf", 900), r * 0.13, r * 0.25)

    def one(s):
        n = ".r" if s < 0 else ".l"
        w = at(J, "hand" + n)
        d = w - at(J, "fore" + n)
        d /= np.linalg.norm(d)
        side = np.cross(d, A(0, 0, 1))
        side /= np.linalg.norm(side)
        fr = np.cross(side, d)
        c = w + d * r * 0.8
        g.add("hand" + n, egg(c, (r * 0.62, r * 0.85, r * 0.72)))
        g.add("hand" + n, limb(w - d * r * 0.4, w + d * r * 0.2, r * 0.5, r * 0.5))
        for i in range(4):
            q = c + d * r * 0.65 + fr * r * (0.5 - i * 0.33)
            a = q + d * r * 0.5 - side * s * r * 0.0
            b = a + d * r * 0.36 + side * -s * r * -0.18
            g.add("hand" + n, limb(q, a, r * 0.19, r * 0.18), r * 0.08)
            g.add("hand" + n, limb(a, b, r * 0.18, r * 0.15), r * 0.08)
        t = c + fr * r * 0.55 - d * r * 0.2
        g.add("hand" + n, limb(t, t + fr * r * 0.5 + d * r * 0.55, r * 0.2, r * 0.17), r * 0.12)

    one(-1)
    one(1)
    G.append(g)


def folds(amp, seed=0, sx=9, sy=22):
    """Creases, mostly round the joints."""
    return lambda p: amp * (np.abs(noise(p * A(sx, sy, sx), 1.0, seed)) * -1.4 + 0.5) + amp * 0.5 * noise(p * A(sx * 2.2, sy * 1.6, sx * 2.2), 1.0, seed + 5)


def torso(J, P, look, faces, step, coat=0.0, belly=0.0, tone=None, press=None, sleeves=True, flare=0.0):
    """A jacket or shirt, with sleeves. coat: how far below the hips it hangs."""
    b = P["bulk"]
    leg, ne = P["leg"], P["neck"]
    g = Garment(look, faces, step, 0.05 * P["k"], press or folds(0.006 * P["k"], 3), tone)
    g.add("chest", egg((0, ne - (ne - leg) * 0.26, -0.005), (P["shw"] * 1.02, (ne - leg) * 0.36, b * 1.02)))
    g.add("spine", egg((0, leg + (ne - leg) * 0.33, belly * 0.25), (P["shw"] * 0.86 + belly * 0.35, (ne - leg) * 0.36, b + belly * 0.5)))
    g.add("hips", egg((0, leg + 0.02 * P["k"], belly * 0.1), (P["hipw"] * 1.95 + belly * 0.25 + flare * 0.3, (ne - leg) * 0.24, b * 1.02 + belly * 0.25)))
    if coat:
        g.add("hips", limb((0, leg, 0), (0, leg - coat, 0), P["hipw"] * 1.7, P["hipw"] * 1.95 + flare, (1.1, 1, 0.92)))
        g.cut(brick((0, leg - coat - 0.5, 0), (1, 0.5, 1), 0.001), 0.01)
    g.add("chest", limb((-P["shw"] * 0.72, ne - P["drop"] * 0.7, 0), (P["shw"] * 0.72, ne - P["drop"] * 0.7, 0), b * 0.62, b * 0.62))
    if sleeves:
        s = P["sleeve"]
        for n in (".r", ".l"):
            a, e, w = at(J, "arm" + n), at(J, "fore" + n), at(J, "hand" + n)
            g.add("arm" + n, limb(a, e, s * 1.15, s))
            g.add("fore" + n, limb(e, w - (w - e) * 0.08, s, s * 0.92))
    return g


def trousers(J, P, look, faces, step, tone=None, low=None):
    k = P["thigh"]
    g = Garment(look, faces, step, 0.045 * P["k"], folds(0.005 * P["k"], 8), tone)
    g.add("hips", egg((0, P["leg"] + 0.01, 0), (P["hipw"] * 1.8, P["leg"] * 0.17, P["bulk"] * 0.92)))
    for s, n in ((-1, ".r"), (1, ".l")):
        a, e, w = at(J, "leg" + n), at(J, "shin" + n), at(J, "foot" + n)
        w = w + A(0, low or 0, 0)
        g.add("leg" + n, limb(a, e, k * 1.08, k * 0.86))
        g.add("shin" + n, limb(e, w, k * 0.86, k * 0.8))
    return g


def shoes(J, P, look, faces, step, tall=0.0, sole="leather #1a1613"):
    r = P["foot"]
    g = Garment(look, faces, step, 0.03 * P["k"])
    z = Garment(sole, faces // 4, step * 1.1, 0.02 * P["k"])
    for s, n in ((-1, ".r"), (1, ".l")):
        w = at(J, "foot" + n)
        x = w[0] + s * r * 0.1
        g.add("foot" + n, egg((x, r * 0.52, r * 1.0), (r * 0.62, r * 0.52, r * 0.95)))
        g.add("foot" + n, egg((x, r * 0.55, 0), (r * 0.56, r * 0.6, r * 0.7)))
        g.add("foot" + n, limb((x, r * 0.5, 0), w + A(0, 0.02 * P["k"], 0), r * 0.52, r * 0.5))
        if tall:
            g.add("shin" + n, limb(w, w + A(-s * 0.0, tall, 0), r * 0.56, r * 0.66))
            g.add("shin" + n, donut(w + A(0, tall + r * 0.12, 0), r * 0.66, r * 0.1))
        z.add("foot" + n, brick((x, r * 0.09, r * 0.6), (r * 0.62, r * 0.09, r * 1.28), r * 0.08))
    g.cut(brick((0, -0.5, 0), (1, 0.5, 1), 0.001), 0.004)
    return [g, z]


def band(name, bone, look, c, R, w, faces=500, step=0.008, squash=(1, 1, 1)):
    """A strip sewn round something."""
    c = A(*c)

    def f(p):
        q = (p - c) / A(*squash)
        return np.maximum(np.abs(np.hypot(q[:, 0], q[:, 2]) - R) - 0.007, np.abs(q[:, 1]) - w)

    return Garment(look, faces, step, 0.005).add(bone, f)


def build(name, J, G, extra=(), rays=36):
    bones = [b for b, _, _ in J]
    ms, ws = [], []
    for g in G:
        pts = []
        # Only look where the garment can be.
        lo, hi = SIZE[name]
        m, w = g.mesh(bones, *tight(g, lo, hi))
        del pts
        ms.append(m)
        ws.append(w)
    for m, w in extra:
        ms.append(m)
        ws.append(w)
    m = join(*ms)
    W = np.concatenate(ws)
    ao = shade(m, rays, reach=0.35, floor=False)
    top = np.argsort(-W, 1)[:, :4]
    w4 = np.take_along_axis(W, top, 1)
    w4[w4 < w4[:, :1] * 0.04] = 0
    w4 /= w4.sum(1, keepdims=True)
    print(f"{name:10s} {len(m.v):6d} v {len(m.t):6d} t  tall {m.v[:, 1].max():.2f}", flush=True)
    return (m, ao), (J, top, w4)


def tight(g, lo, hi):
    lo, hi = A(*lo), A(*hi)
    s = max(g.step * 2.5, 0.014)
    n = np.ceil((hi - lo) / s).astype(int) + 1
    p = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * s for i in range(3)], indexing="ij"), -1).reshape(-1, 3)
    d = np.concatenate([g.field(p[i : i + 300000]) for i in range(0, len(p), 300000)])
    q = p[d < s * 1.2]
    return q.min(0) - s, q.max(0) + s


SIZE = {}
WHO = {}


def who(lo, hi):
    def f(fn):
        n = fn.__name__
        SIZE[n] = (lo, hi)
        WHO[n] = fn
        return fn

    return f


@who((-0.6, -0.05, -0.45), (0.6, 1.25, 0.45))
def hero():
    """One metre tall, and mostly helmet."""
    P = dict(k=0.6, neck=0.665, leg=0.3, hipw=0.075, shw=0.135, arm=0.33, drop=0.05, necklen=0.03, neckr=0.055, head=0.152, bulk=0.12, sleeve=0.057, thigh=0.07, foot=0.088, ankle=0.085, hand=0.058, skin="plaster #e6b48e", hair="velvet #6b3a1e", iris="#3f7f96", jaw=1.08, nose=0.8, brow=0.12, eye=0.235, facef=3400, handf=1500, out=0.7)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    tan, dark, strip = "canvas #c08a45", "canvas #3c3a3a", "canvas #e8f0a0"

    def seams(p):
        d = np.abs(p[:, 0]) + np.where(p[:, 2] < 0, 1, 0)
        return folds(0.0045, 3, 13, 30)(p) - 0.006 * np.exp(-((d - 0.012) / 0.004) ** 2)

    coat = torso(J, P, tan, 4200, 0.0085, coat=0.13, press=seams, flare=0.035)
    G.append(coat)
    G += [trousers(J, P, dark, 1200, 0.01), *shoes(J, P, "leather #2e2a28", 1700, 0.0085, tall=0.075)]
    # Toe caps and the reflective strips.
    cap = Garment("leather #c8a13a", 400, 0.008, 0.01)
    for s, n in ((-1, ".r"), (1, ".l")):
        w = at(J, "foot" + n)
        cap.add("foot" + n, egg((w[0] + s * 0.009, 0.05, 0.125), (0.056, 0.046, 0.05)))
    G.append(cap)

    def strips(p):
        d = coat.field(p)
        y = p[:, 1]
        return np.maximum(np.abs(d - 0.002) - 0.0045, np.abs(np.abs(y - 0.305) - 0.052) - 0.013)

    body = Garment(strip, 900, 0.0075, 0.03)
    body.add("hips", lambda p: np.maximum(strips(p), np.abs(p[:, 0]) - 0.2))
    G.append(body)
    for n in (".r", ".l"):
        e, w = at(J, "fore" + n), at(J, "hand" + n)
        d = (w - e) / np.linalg.norm(w - e)
        m = e + d * 0.075

        def cuff(p, m=m, d=d):
            q = p - m
            t = q @ d
            return np.maximum(np.abs(np.linalg.norm(q - t[:, None] * d, axis=1) - 0.058) - 0.005, np.abs(t) - 0.013)

        G.append(Garment(strip, 260, 0.007, 0.01).add("fore" + n, cuff))
        G.append(Garment("canvas #7c2a22", 260, 0.008, 0.02).add("fore" + n, limb(w - d * 0.03, w + d * 0.012, 0.056, 0.062)))
    hands(J, P, G, "leather #8a5a2e")
    # Collar, belt, buckle, buttons.
    G.append(Garment("canvas #6d4a28", 700, 0.008, 0.02).add("chest", donut((0, 0.655, 0.005), 0.088, 0.024, ("x", 0.12), squash=1.5)))
    belt = Garment("leather #3a2417", 700, 0.008, 0.02).add("spine", lambda p: np.maximum(np.abs(coat.field(p) - 0.006) - 0.008, np.abs(p[:, 1] - 0.425) - 0.018))
    G.append(belt)
    brass = Garment("steel #d8a848 metal", 500, 0.005, 0.004).add("spine", brick((0, 0.425, 0.163), (0.032, 0.024, 0.008), 0.004))
    for y in (0.5, 0.56, 0.61):
        brass.add("chest", egg((0.03, y, 0.128 - (y - 0.5) * 0.12), 0.012))
    G.append(brass)
    # The coupling on the back, where the hose goes in.
    G.append(Garment("steel #d8a848 metal", 500, 0.007, 0.006).add("chest", limb((0, 0.5, -0.1), (0, 0.5, -0.19), 0.04, 0.034)).add("chest", donut((0, 0.5, -0.17), 0.042, 0.012, ("x", pi / 2))).add("chest", donut((0, 0.5, -0.135), 0.046, 0.012, ("x", pi / 2))))
    G.append(Garment("leather #3a2417", 500, 0.008, 0.02).both("chest*", lambda s: limb((s * 0.085, 0.64, 0.075), (s * 0.05, 0.5, -0.12), 0.017, 0.017), 0.01).both("chest*", lambda s: limb((s * 0.09, 0.64, 0.07), (s * 0.075, 0.45, 0.13), 0.017, 0.017), 0.01))
    # Helmet: brass, with a comb and a badge.
    hc = c + A(0, r * 0.66, -r * 0.08)

    def shell(p):
        q = p - hc
        return smin(egg(hc, (r * 1.12, r * 0.9, r * 1.2))(p), np.maximum(np.abs(np.hypot(q[:, 0] / 0.94, (q[:, 2] + r * 0.2) / 1.2) - r * 1.15) - r * 0.32, np.abs(q[:, 1] + r * (0.08 + 0.22 * np.clip(-q[:, 2] / r, 0, 2) ** 1.5 * 0.55) + (np.hypot(q[:, 0], q[:, 2]) - r) * 0.28) - r * 0.045), r * 0.12)

    helm = Garment("steel #c23a28", 3000, 0.0075, 0.01).add("head", shell)
    helm.cut(egg(hc - A(0, r * 0.1, 0), (r * 1.03, r * 0.86, r * 1.1)), 0.004)
    helm.cut(lambda p: p[:, 1] - hc[1] + r * 0.26 + np.clip(-(p[:, 2] - hc[2]) / r, 0, 2) * r * 0.3, 0.004)
    G.append(helm)
    comb = Garment("steel #e0b04c metal", 1100, 0.006, 0.012)
    a = np.linspace(-1.05, 1.15, 9)
    pts = [hc + A(0, np.cos(t) * r * 0.94, -np.sin(t) * r * 1.23) for t in a]
    for p, q in zip(pts, pts[1:]):
        comb.add("head", limb(p, q, r * 0.1, r * 0.1, (0.45, 1, 1)))
    comb.add("head", brick(hc + A(0, r * 0.34, r * 1.2), (r * 0.34, r * 0.4, r * 0.05), r * 0.04, ("x", -0.28)))
    comb.add("head", donut(hc + A(0, r * 0.02, 0), r * 1.2, r * 0.035), 0.004) if False else None
    G.append(comb)
    star = Garment("steel #c23a28", 260, 0.004, 0.004)
    for t in np.arange(5) * 2 * pi / 5:
        o = hc + A(0, r * 0.36, r * 1.27)
        star.add("head", limb(o, o + A(np.sin(t) * r * 0.2, np.cos(t) * r * 0.21, -np.cos(t) * r * 0.06), r * 0.06, r * 0.015, (1, 1, 0.7)))
    G.append(star)
    G.append(Garment("leather #3a2417", 420, 0.007, 0.01).both("head*", lambda s: limb(c + A(s * r * 0.95, r * 0.3, r * 0.05), c + A(s * r * 0.55, -r * 0.85, r * 0.3), 0.009, 0.009), 0.01).add("head", limb(c + A(-r * 0.55, -r * 0.85, r * 0.3), c + A(r * 0.55, -r * 0.85, r * 0.3), 0.009, 0.009), 0.01))
    # A tuft that won't stay in.
    G.append(Garment(P["hair"], 420, 0.007, 0.02).add("head", limb(c + A(-0.03, r * 0.5, r * 0.85), c + A(0.05, r * 0.34, r * 1.06), 0.026, 0.008)).add("head", limb(c + A(-0.05, r * 0.5, r * 0.8), c + A(-0.045, r * 0.3, r * 1.0), 0.024, 0.008)).both("head*", lambda s: egg(c + A(s * r * 0.82, r * 0.12, -r * 0.15), (r * 0.12, r * 0.32, r * 0.3))).add("head", egg(c + A(0, -r * 0.1, -r * 0.7), (r * 0.7, r * 0.45, r * 0.3))))
    return J, G


def adult(**kw):
    P = dict(k=1.0, neck=1.36, leg=0.8, hipw=0.095, shw=0.19, arm=0.6, drop=0.07, necklen=0.06, neckr=0.058, head=0.142, bulk=0.13, sleeve=0.06, thigh=0.082, foot=0.082, ankle=0.09, hand=0.058, skin="plaster #dca47c", hair="velvet #4a3020", out=0.42)
    P.update(kw)
    s = P.pop("size", 1.0)
    for q in ("neck", "leg", "hipw", "shw", "arm", "drop", "necklen", "neckr", "bulk", "sleeve", "thigh", "foot", "ankle", "hand", "k"):
        P[q] *= s
    return P


ADULT = ((-0.75, -0.05, -0.5), (0.75, 2.15, 0.6))


def moustache(c, r, look, w=1.0, droop=0.1):
    g = Garment(look, 420, r * 0.045, r * 0.08)
    for s in (-1, 1):
        g.add("head", limb(c + A(0, -r * 0.4, r * 0.95), c + A(s * r * 0.3 * w, -r * (0.44 + droop), r * 0.86), r * 0.1, r * 0.09))
        g.add("head", limb(c + A(s * r * 0.3 * w, -r * (0.44 + droop), r * 0.86), c + A(s * r * 0.52 * w, -r * (0.34 + droop * 0.6), r * 0.7), r * 0.08, r * 0.03))
    return g


def mop(c, r, look, faces=1400, amp=0.02, seed=1, front=0.35, low=-0.3):
    g = Garment(look, faces, r * 0.075, r * 0.15, lambda p: amp * noise(p * A(26, 7, 26), 1.0, seed) + amp * 0.5 * noise(p * A(60, 14, 60), 1.0, seed + 3))
    g.add("head", egg(c + A(0, r * 0.12, -r * 0.1), (r * 0.98, r * 1.02, r * 1.02)))
    g.cut(lambda p: np.maximum(c[2] + r * 0.05 - p[:, 2] + 0 * p[:, 0], p[:, 1] - c[1] - r * front) * 1.0, r * 0.1)
    g.cut(lambda p: p[:, 1] - c[1] - r * low, r * 0.1)
    return g


def buttons(ys, z, bone="chest", x=0.0, look="steel #d8a848 metal", r=0.014):
    g = Garment(look, 60 * len(ys), r * 0.45, 0.003)
    for y in ys:
        g.add(bone, egg((x, y, z(y)), (r, r, r * 0.6)))
    return g


@who(*ADULT)
def baker():
    P = adult(bulk=0.15, hair="velvet #5a3a24", skin="plaster #e2ab86", nose=1.35, jaw=1.12, brow=0.15, hand=0.066)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    white = "canvas #f0ebdf"
    G += [torso(J, P, white, 2600, 0.016, belly=0.2), trousers(J, P, "canvas #5a6470", 1200, 0.018), *shoes(J, P, "leather #4a2f1e", 800, 0.014)]
    hands(J, P, G, P["skin"])
    body = G[-5] if False else None
    del body
    shirt = [g for g in G if g.look == white][0]
    ap = Garment("canvas #d9d3c4", 1300, 0.014, 0.02)
    ap.add("spine", lambda p: np.maximum(np.maximum(np.abs(np.minimum(shirt.field(p), limb((0, 0.85, 0.06), (0, 0.45, 0.08), 0.19, 0.2)(p)) - 0.008) - 0.008, -p[:, 2] + 0.03), np.maximum(np.abs(p[:, 1] - 0.8) - 0.36, np.abs(p[:, 0]) - np.where(p[:, 1] > 1.0, 0.13, 0.21))))
    G.append(ap)
    G.append(Garment("canvas #b3423a", 500, 0.012, 0.03).add("neck", donut((0, 1.36, 0.01), 0.075, 0.024, ("x", 0.2))).add("neck", limb((0, 1.33, 0.09), (0.03, 1.25, 0.14), 0.026, 0.014)))
    # The hat.
    hat = Garment("canvas #f6f2e8", 1500, 0.013, 0.05, lambda p: 0.007 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 14) * (p[:, 1] < c[1] + r * 1.55))
    hat.add("head", limb(c + A(0, r * 0.62, -0.02), c + A(0, r * 1.35, -0.02), r * 0.9, r * 0.92)).add("head", egg(c + A(0.02, r * 1.75, -0.03), (r * 1.32, r * 0.62, r * 1.28))).add("head", egg(c + A(-0.05, r * 1.95, 0.03), (r * 0.8, r * 0.5, r * 0.8)))
    hat.cut(lambda p: p[:, 1] - c[1] - r * 0.5, 0.01)
    G += [hat, moustache(c, r, "velvet #5a3a24", 1.35, 0.02), mop(c, r, P["hair"], 500, 0.01, 2, 0.1, -0.25)]
    return J, G


@who(*ADULT)
def granny():
    P = adult(size=0.86, head=0.14, hair="velvet #d9d6d0", skin="plaster #e0b196", nose=1.2, jaw=0.95, tired=1, brow=0.05, bulk=0.14)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    spots = lambda p: np.where((noise(p * 16, 1.0, 4) > 0.42)[:, None], A(1.9, 1.7, 1.5), 1.0)
    G += [torso(J, P, "canvas #6d5a86", 2300, 0.015, coat=0.42, belly=0.1, flare=0.07, tone=spots), *shoes(J, P, "velvet #b0527a", 700, 0.012), trousers(J, P, "canvas #c9b9a4", 700, 0.018)]
    dress = G[-4]
    shawl = Garment("canvas #a8453e", 1600, 0.013, 0.05, folds(0.008, 7, 8, 14))
    shawl.add("chest", egg((0, 1.06, 0), (0.24, 0.14, 0.18)))
    shawl.both("arm", lambda s: limb((s * 0.15, 1.1, 0), (s * 0.24, 0.9, 0.02), 0.1, 0.085))
    shawl.cut(lambda p: np.hypot(p[:, 0], p[:, 1] - 1.0 + 0.0) * 0 + 0.06 - np.abs(p[:, 0]) * 0.6 + (p[:, 1] - 1.02) * -0.0 + np.where(p[:, 2] > 0, 0, 1), 0.02) if False else None
    G.append(shawl)
    hands(J, P, G, P["skin"])
    del dress
    G.append(mop(c, r, P["hair"], 1300, 0.012, 5, 0.42, -0.35))
    G.append(Garment(P["hair"], 500, 0.011, 0.02, lambda p: 0.006 * np.sin(p[:, 1] * 160)).add("head", egg(c + A(0, r * 1.05, -r * 0.45), r * 0.42)))
    sp = Garment("steel #c99a4a metal", 700, 0.005, 0.004)
    for s in (-1, 1):
        sp.add("head", donut(c + A(s * r * 0.36, r * 0.0, r * 1.0), r * 0.25, 0.0045, ("x", pi / 2)))
        sp.add("head", limb(c + A(s * r * 0.6, r * 0.05, r * 0.95), c + A(s * r * 0.92, r * 0.05, 0), 0.0042, 0.0042))
    sp.add("head", limb(c + A(-r * 0.12, r * 0.03, r * 1.06), c + A(r * 0.12, r * 0.03, r * 1.06), 0.0045, 0.0045))
    G.append(sp)
    return J, G


@who((-0.5, -0.05, -0.4), (0.5, 1.35, 0.5))
def twin():
    P = adult(size=0.6, head=0.133, skin="plaster #e8b795", hair="velvet #b5652c", nose=0.8, jaw=1.0, iris="#4a7a4a", brow=0.18, foot=0.08, hand=0.07, thigh=0.09, bulk=0.15)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    stripe = lambda p: np.where((np.sin(p[:, 1] * 130) > 0)[:, None], A(1, 1, 1), A(0.35, 0.62, 0.75))
    G += [torso(J, P, "canvas #f0e6d2", 1700, 0.011, tone=stripe), trousers(J, P, "canvas #a8453e", 900, 0.012, low=0.05), *shoes(J, P, "leather #3a4f6b", 700, 0.01)]
    G.append(Garment("canvas #a8453e", 500, 0.009, 0.01).add("chest", brick((0, 0.66, 0.105), (0.07, 0.06, 0.012), 0.01, ("x", -0.15))).both("chest*", lambda s: limb((s * 0.06, 0.71, 0.1), (s * 0.075, 0.8, 0.0), 0.013, 0.013), 0.01))
    hands(J, P, G, P["skin"])
    m = mop(c, r, P["hair"], 1500, 0.02, 9, 0.5, -0.2)
    m.add("head", limb(c + A(0, r * 1.0, 0), c + A(0.03, r * 1.38, -0.03), 0.03, 0.006)).add("head", limb(c + A(-0.02, r * 0.95, r * 0.4), c + A(0.06, r * 0.75, r * 0.95), 0.04, 0.012))
    G.append(m)
    fr = Garment("leather #b5714a", 160, 0.003, 0.002)
    for i in range(6):
        fr.add("head", egg(c + A((-1) ** i * r * (0.25 + 0.08 * (i // 2)), -r * (0.2 + 0.05 * (i % 3)), r * (0.93 - 0.05 * (i // 2))), 0.0045))
    G.append(fr)
    return J, G


@who(*ADULT)
def pianist():
    P = adult(neck=1.42, leg=0.86, bulk=0.115, shw=0.175, hair="velvet #2a2422", skin="plaster #d9a888", nose=1.5, jaw=0.9, brow=0.2, hand=0.062)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    tails = torso(J, P, "velvet #1d1b20", 2500, 0.015)
    tails.both("hips*", lambda s: limb((s * 0.07, 0.86, -0.08), (s * 0.08, 0.45, -0.13), 0.075, 0.05, (1, 1, 0.4)))
    G += [tails, trousers(J, P, "velvet #232127", 1100, 0.017), *shoes(J, P, "leather #100e0e", 700, 0.012)]
    G.append(Garment("canvas #f6f2e8", 700, 0.011, 0.01).add("chest", lambda p: np.maximum(np.abs(tails.field(p) - 0.005) - 0.006, np.maximum(np.abs(p[:, 0]) - 0.02 - np.clip(p[:, 1] - 1.0, 0, 1) * 0.13, np.maximum(-p[:, 2], np.abs(p[:, 1] - 1.18) - 0.2)))))
    G.append(Garment("canvas #f6f2e8", 400, 0.01, 0.01).add("neck", donut((0, 1.425, 0.01), 0.062, 0.018, squash=1.6)))
    G.append(Garment("velvet #f6f2e8", 300, 0.008, 0.01).both("neck*", lambda s: egg((s * 0.035, 1.39, 0.085), (0.036, 0.022, 0.014), ("z", s * 0.2))).add("neck", egg((0, 1.39, 0.092), 0.013)))
    hands(J, P, G, "canvas #f6f2e8")
    m = mop(c, r, P["hair"], 1900, 0.03, 12, 0.45, -0.75)
    m.both("head*", lambda s: egg(c + A(s * r * 0.95, r * 0.05, -r * 0.35), (r * 0.42, r * 0.62, r * 0.5))).add("head", egg(c + A(0, r * 0.7, -r * 0.1), (r * 0.85, r * 0.55, r * 0.9)))
    G += [m, moustache(c, r, P["hair"], 0.85, -0.08)]
    return J, G


@who(*ADULT)
def actor():
    P = adult(neck=1.38, leg=0.84, bulk=0.115, shw=0.165, hipw=0.1, hair="velvet #8a2f1e", skin="plaster #b87a55", nose=0.85, jaw=0.88, brow=0.3, iris="#4a3420")
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    gown = torso(J, P, "velvet #2f6d6a", 3000, 0.015, coat=0.72, flare=0.16, press=lambda p: 0.018 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 11) * np.clip((0.95 - p[:, 1]) * 2.2, 0, 1))
    G += [gown, *shoes(J, P, "velvet #c99a3a", 500, 0.013)]
    G.append(Garment("steel #d8b050 metal", 900, 0.01, 0.01).add("spine", lambda p: np.maximum(np.abs(gown.field(p) - 0.004) - 0.007, np.abs(p[:, 1] - 1.0) - 0.022)).add("hips", lambda p: np.maximum(np.abs(gown.field(p) - 0.004) - 0.008, np.abs(p[:, 1] - 0.16) - 0.022)))
    hands(J, P, G, P["skin"])
    fur = Garment("velvet #f0e6d2", 1100, 0.014, 0.04, lambda p: 0.012 * noise(p * 45, 1.0, 3))
    a = np.linspace(-0.4, pi + 0.4, 10)
    pts = [A(np.cos(t) * 0.2, 1.33 - 0.1 * np.sin(t) * 0 - 0.02, 0.03 - np.sin(t) * 0.12) for t in a]
    for p, q in zip(pts, pts[1:]):
        fur.add("chest", limb(p, q, 0.05, 0.05))
    G.append(fur)
    m = mop(c, r, P["hair"], 1700, 0.014, 4, 0.45, -0.5)
    m.add("head", egg(c + A(0, r * 0.95, -r * 0.35), (r * 0.72, r * 0.62, r * 0.7))).add("head", egg(c + A(r * 0.25, r * 1.45, -r * 0.35), (r * 0.42, r * 0.36, r * 0.4)))
    G.append(m)
    G.append(Garment("steel #e8c25a metal", 420, 0.007, 0.004).add("head", donut(c + A(0, r * 0.72, 0), r * 0.92, 0.009, ("x", 0.25))).add("head", egg(c + A(0, r * 0.92, r * 0.84), (0.018, 0.032, 0.012))).both("head*", lambda s: egg(c + A(s * r * 0.95, -r * 0.42, 0.01), (0.011, 0.026, 0.011))))
    return J, G


@who(*ADULT)
def sailor():
    P = adult(bulk=0.145, shw=0.2, hair="velvet #c9c4ba", skin="plaster #b9764f", nose=1.4, jaw=1.1, brow=0.05, hand=0.068)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    coat = torso(J, P, "velvet #22314a", 2700, 0.016, coat=0.16, belly=0.08, flare=0.02)
    G += [coat, trousers(J, P, "canvas #d9d2bf", 1100, 0.017), *shoes(J, P, "leather #191615", 800, 0.013)]
    hands(J, P, G, P["skin"])
    G.append(buttons([0.95, 1.05, 1.15, 1.25], lambda y: 0.165 - abs(y - 1.02) * 0.12, x=0.06, r=0.015))
    G.append(buttons([0.95, 1.05, 1.15, 1.25], lambda y: 0.165 - abs(y - 1.02) * 0.12, x=-0.06, r=0.015))
    G.append(Garment("steel #d8a848 metal", 400, 0.009, 0.01).both("chest*", lambda s: brick((s * 0.17, 1.345, 0), (0.055, 0.012, 0.04), 0.01, ("z", -s * 0.35)), 0.005))
    # Beard and cap.
    b = Garment(P["hair"], 1500, 0.0115, 0.03, lambda p: 0.012 * noise(p * A(40, 14, 40), 1.0, 2))
    b.add("head", egg(c + A(0, -r * 0.85, r * 0.5), (r * 0.62, r * 0.55, r * 0.5))).both("head*", lambda s: limb(c + A(s * r * 0.8, r * 0.1, r * 0.1), c + A(s * r * 0.55, -r * 0.7, r * 0.4), r * 0.16, r * 0.3)).cut(egg(c + A(0, -r * 0.44, r * 0.95), (r * 0.26, r * 0.12, r * 0.3)), 0.01)
    G += [b, moustache(c, r, P["hair"], 1.0, 0.06)]
    cap = Garment("canvas #f2eee2", 900, 0.012, 0.03).add("head", egg(c + A(0, r * 1.02, -r * 0.02), (r * 1.3, r * 0.36, r * 1.3)))
    G += [cap, Garment("velvet #1a2438", 500, 0.011, 0.01).add("head", limb(c + A(0, r * 0.62, 0), c + A(0, r * 0.86, 0), r * 0.98, r * 1.02)), Garment("leather #141210", 400, 0.01, 0.01).add("head", lambda p: np.maximum(egg(c + A(0, r * 0.62, r * 0.55), (r * 0.85, r * 0.12, r * 0.85), ("x", 0.25))(p), c[2] + r * 0.45 - p[:, 2])), Garment("steel #d8a848 metal", 200, 0.006, 0.006).add("head", egg(c + A(0, r * 0.86, r * 1.02), (0.028, 0.026, 0.012)))]
    return J, G


@who(*ADULT)
def builder():
    P = adult(bulk=0.145, shw=0.205, hair="velvet #2a1d16", skin="plaster #7f4f34", nose=1.2, jaw=1.05, brow=0.02, iris="#3a2618", hand=0.07)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    check = lambda p: np.where((np.sin(p[:, 1] * 75) > 0.2)[:, None], A(1, 1, 1), A(0.42, 0.42, 0.5)) * np.where((np.sin(p[:, 0] * 75) > 0.2)[:, None], A(1, 1, 1), A(0.6, 0.6, 0.66))
    shirt = torso(J, P, "canvas #b8623a", 2500, 0.014, belly=0.04, tone=check)
    G += [shirt, trousers(J, P, "canvas #41597a", 1200, 0.017), *shoes(J, P, "leather #a8743c", 900, 0.013, tall=0.1)]
    hands(J, P, G, "leather #c9a05a")
    vest = Garment("canvas #e8832a", 1600, 0.013, 0.02)
    vest.add("chest", lambda p: np.maximum(np.abs(shirt.field(p) - 0.012) - 0.014, np.maximum(np.abs(p[:, 0]) - 0.17, np.maximum(np.maximum(0.9 - p[:, 1], p[:, 1] - 1.37), np.where(p[:, 2] > 0, 0.035 + np.clip(p[:, 1] - 1.15, 0, 1) * 0.3 - np.abs(p[:, 0]), -1)))))
    G.append(vest)
    G.append(Garment("canvas #f0f4b0", 900, 0.011, 0.01).add("chest", lambda p: np.maximum(np.abs(vest.field(p) - 0.004) - 0.009, np.minimum(np.abs(p[:, 1] - 0.99) - 0.022, np.maximum(np.abs(np.abs(p[:, 0]) - 0.11) - 0.02, 0.9 - p[:, 1])))))
    G.append(Garment("leather #5b3a26", 500, 0.012, 0.01).add("spine", lambda p: np.maximum(np.abs(trouser_waist(P, p)) - 0.012, np.abs(p[:, 1] - 0.88) - 0.025)))
    hat = Garment("steel #e0a52a", 1300, 0.011, 0.02).add("head", egg(c + A(0, r * 0.5, -0.01), (r * 1.1, r * 0.95, r * 1.2))).add("head", egg(c + A(0, r * 0.52, r * 0.2), (r * 1.22, r * 0.07, r * 1.5))).add("head", limb(c + A(0, r * 1.38, r * 0.7), c + A(0, r * 1.4, -r * 0.8), 0.02, 0.02)).cut(lambda p: p[:, 1] - c[1] - r * 0.42, 0.006)
    G += [hat, mop(c, r, P["hair"], 500, 0.01, 2, 0.1, -0.3), moustache(c, r, P["hair"], 0.7, 0.0)]
    return J, G


def trouser_waist(P, p):
    return np.hypot(p[:, 0] / (P["hipw"] * 1.95), p[:, 2] / (P["bulk"] * 1.12)) * P["bulk"] - P["bulk"]


@who(*ADULT)
def driver():
    P = adult(size=0.97, bulk=0.14, hair="velvet #7a746c", skin="plaster #cf9a78", nose=1.25, jaw=1.0, brow=0.1, tired=1)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    shirt = torso(J, P, "canvas #a9b4bd", 2200, 0.015, belly=0.09)
    G += [shirt, trousers(J, P, "canvas #33465e", 1200, 0.017), *shoes(J, P, "leather #241c18", 800, 0.013)]
    G.append(Garment("canvas #33465e", 1100, 0.012, 0.02).add("chest", lambda p: np.maximum(np.abs(shirt.field(p) - 0.009) - 0.009, np.maximum(np.abs(p[:, 0]) - 0.11, np.maximum(0.75 - p[:, 1], p[:, 1] - np.where(p[:, 2] > 0, 1.14, 1.05))))).both("chest*", lambda s: limb((s * 0.09, 1.1, 0.13), (s * 0.1, 1.33, 0.02), 0.018, 0.018)).both("chest*", lambda s: limb((s * 0.1, 1.33, 0.02), (s * 0.06, 1.0, -0.14), 0.018, 0.018)))
    hands(J, P, G, "leather #6d4a30")
    G.append(Garment("canvas #a8302a", 500, 0.012, 0.03).add("neck", donut((0, 1.32, 0.01), 0.075, 0.022, ("x", 0.2))).add("neck", limb((0, 1.3, 0.085), (-0.03, 1.2, 0.14), 0.024, 0.012)))
    cap = Garment("canvas #33465e", 900, 0.012, 0.03).add("head", egg(c + A(0, r * 0.72, -r * 0.05), (r * 1.05, r * 0.62, r * 1.1))).add("head", lambda p: np.maximum(egg(c + A(0, r * 0.52, r * 0.6), (r * 0.72, r * 0.09, r * 0.85), ("x", 0.2))(p), c[2] + r * 0.4 - p[:, 2])).cut(lambda p: p[:, 1] - c[1] - r * 0.4, 0.008)
    gog = Garment("steel #c99a4a metal", 420, 0.008, 0.006).both("head*", lambda s: donut(c + A(s * r * 0.3, r * 0.84, r * 1.03), r * 0.2, 0.013, ("x", pi / 2 - 0.5)))
    G += [cap, gog, Garment("tiles #6f9aa8", 160, 0.009, 0.004).both("head*", lambda s: egg(c + A(s * r * 0.3, r * 0.84, r * 1.03), (r * 0.19, r * 0.19, 0.012), ("x", -0.5))), mop(c, r, P["hair"], 500, 0.012, 2, 0.1, -0.3), moustache(c, r, P["hair"], 1.15, 0.12)]
    return J, G


@who(*ADULT)
def crew():
    """The two who hold the blanket: big, calm, same uniform."""
    P = adult(bulk=0.155, shw=0.21, hair="velvet #33241a", skin="plaster #c98f6a", nose=1.2, jaw=1.12, hand=0.07)
    J = skeleton(P)
    G = []
    c, r = face(J, P, G)
    coat = torso(J, P, "canvas #c08a45", 2600, 0.016, coat=0.24, flare=0.03)
    G += [coat, trousers(J, P, "canvas #3c3a3a", 1000, 0.018), *shoes(J, P, "leather #2e2a28", 900, 0.013, tall=0.14)]
    G.append(Garment("canvas #e8f0a0", 900, 0.013, 0.02).add("hips", lambda p: np.maximum(np.abs(coat.field(p) - 0.003) - 0.007, np.maximum(np.abs(np.abs(p[:, 1] - 0.72) - 0.09) - 0.024, np.abs(p[:, 0]) - 0.26))))
    hands(J, P, G, "leather #8a5a2e")
    hc = c + A(0, r * 0.42, -r * 0.05)
    helm = Garment("steel #c23a28", 1200, 0.012, 0.02).add("head", egg(hc, (r * 1.12, r * 0.95, r * 1.22))).add("head", egg(hc + A(0, r * 0.02, -r * 0.18), (r * 1.4, r * 0.07, r * 1.75), ("x", -0.12))).cut(lambda p: p[:, 1] - hc[1] + r * 0.2, 0.006)
    comb = Garment("steel #e0b04c metal", 600, 0.01, 0.01)
    a = np.linspace(-1.05, 1.1, 7)
    pts = [hc + A(0, np.cos(t) * r * 1.0, -np.sin(t) * r * 1.26) for t in a]
    for p, q in zip(pts, pts[1:]):
        comb.add("head", limb(p, q, r * 0.09, r * 0.09, (0.45, 1, 1)))
    comb.add("head", brick(hc + A(0, r * 0.4, r * 1.14), (r * 0.3, r * 0.34, r * 0.05), r * 0.04, ("x", -0.28)))
    G += [helm, comb, moustache(c, r, P["hair"], 1.2, 0.05), mop(c, r, P["hair"], 400, 0.01, 2, 0.1, -0.3)]
    return J, G


# --- Animals. The same bone names in every one: body, neck, head, tail1-4, four legs.


def beast(P):
    y, l = P["y"], P["long"]
    J = [("body", -1, (0, y, 0)), ("rump", 0, (0, y, -l * 0.28)), ("neck", 0, (0, y + P["up"] * 0.35, l * 0.42)), ("head", 2, (0, y + P["up"], l * 0.42 + P["reach"]))]
    t = P["tail"]
    for i in range(4):
        J.append((f"tail{i + 1}", 1 if i == 0 else 3 + i, (0, y + P["tup"] * (i / 4) ** 1.3, -l * 0.5 - t * i / 4)))
    for s, n in ((-1, ".r"), (1, ".l")):
        for z, q, par in ((l * 0.34, "fore", 0), (-l * 0.34, "hind", 1)):
            k = len(J)
            J += [(q + n, par, (s * P["w"], y * P.get("hipup", 0.86), z)), (q + "paw" + n, k, (s * P["w"] * P.get("splay", 1.1), y * 0.4, z + P.get("knee", 0.0) * (1 if q == "hind" else -1)))]
    return J


@who((-0.2, -0.02, -0.5), (0.2, 0.5, 0.36))
def cat():
    P = dict(y=0.2, long=0.34, w=0.045, up=0.11, reach=0.035, tail=0.24, tup=0.14, knee=-0.02)
    J = beast(P)
    fur = "velvet #ffffff paint"
    stripe = lambda p: np.where((np.sin(p[:, 2] * 95 + np.abs(p[:, 0]) * 30 + 3 * noise(p * 14, 1.0, 2)) > 0.45)[:, None] & (p[:, 1] > 0.15)[:, None], 0.42, 1.0) * np.where((p[:, 1] < 0.045)[:, None], 1.9, 1.0)
    fluff = lambda p: 0.0035 * noise(p * A(90, 60, 50), 1.0, 1)
    g = Garment(fur, 3600, 0.0062, 0.04, fluff, stripe)
    g.add("body", egg((0, 0.215, 0.06), (0.062, 0.07, 0.11))).add("rump", egg((0, 0.215, -0.09), (0.065, 0.072, 0.1)))
    g.add("neck", limb((0, 0.24, 0.12), (0, 0.29, 0.165), 0.05, 0.042))
    h = at(J, "head") + A(0, 0.02, 0.02)
    g.add("head", egg(h, (0.063, 0.053, 0.056))).add("head", egg(h + A(0, -0.02, 0.038), (0.034, 0.025, 0.028)), 0.02).both("head*", lambda s: egg(h + A(s * 0.03, -0.014, 0.025), (0.026, 0.024, 0.026)), 0.02)
    g.both("head*", lambda s: limb(h + A(s * 0.036, 0.034, -0.004), h + A(s * 0.05, 0.082, -0.01), 0.026, 0.003, (1, 1, 0.5)), 0.015)
    for i in range(4):
        a = at(J, f"tail{i + 1}")
        b = at(J, f"tail{i + 2}") if i < 3 else a + A(0, 0.05, -0.04)
        g.add(f"tail{i + 1}", limb(a, b, 0.021, 0.019), 0.02)
    for s, n in ((-1, ".r"), (1, ".l")):
        for q, z, r in (("fore", 0.1, 0.026), ("hind", -0.12, 0.04)):
            a, b = at(J, q + n), at(J, q + "paw" + n)
            g.add(q + n, limb(a, b, r, 0.022), 0.025)
            g.add(q + "paw" + n, limb(b, (b[0], 0.02, z + 0.005), 0.021, 0.018), 0.02).add(q + "paw" + n, egg((b[0], 0.016, z + 0.022), (0.021, 0.016, 0.027)), 0.012)
    G = [g]
    for s in (-1, 1):
        o = h + A(s * 0.025, 0.006, 0.043)
        G += [Garment("tiles #d8c23a", 160, 0.0024).add("head", egg(o, 0.0135)), Garment("steel #0a0807", 60, 0.0016).add("head", egg(o + A(s * 0.001, 0, 0.0075), (0.0035, 0.0105, 0.0075)))]
        G.append(Garment("leather #e0a090", 80, 0.0035).add("head", limb(h + A(s * 0.037, 0.04, 0.006), h + A(s * 0.047, 0.07, 0.001), 0.014, 0.002, (1, 1, 0.4))))
    G.append(Garment("leather #c97a6a", 50, 0.002).add("head", egg(h + A(0, -0.008, 0.066), (0.008, 0.005, 0.005))))
    w = Garment("canvas #ffffff", 260, 0.0016, 0.0005)
    for s in (-1, 1):
        for k in (-0.35, 0, 0.35):
            w.add("head", limb(h + A(s * 0.018, -0.016 + k * 0.006, 0.058), h + A(s * 0.085, -0.014 + k * 0.05, 0.045), 0.0013, 0.001))
    G.append(w)
    G.append(Garment("leather #b3261e", 160, 0.004, 0.003).add("neck", donut((0, 0.262, 0.145), 0.047, 0.007, ("x", 0.75))))
    return J, G


@who((-0.3, -0.02, -0.42), (0.3, 0.42, 0.45))
def tortoise():
    P = dict(y=0.13, long=0.36, w=0.13, up=0.09, reach=0.09, tail=0.09, tup=-0.05, hipup=0.7, splay=1.3)
    J = beast(P)

    def scutes(p):
        # Raised plates, like a slow old map.
        c = []
        for i in range(-1, 2):
            c.append((0, 0.3, i * 0.125))
            for s in (-1, 1):
                c.append((s * 0.14, 0.23, i * 0.125 + 0.0))
        for s in (-1, 1):
            c += [(s * 0.07, 0.25, 0.2), (s * 0.07, 0.25, -0.2)]
        d = np.sort(np.stack([np.linalg.norm(p - A(*q), axis=1) for q in c], 1), 1)
        e = d[:, 1] - d[:, 0]
        return -0.012 * np.exp(-((e / 0.012) ** 2)) + 0.004 * np.sin(d[:, 0] * 260) * (d[:, 0] > 0.018)

    def shellcol(p):
        c = scutes(p)
        return np.clip(1.25 + c[:, None] * 60, 0.35, 1.5)

    sh = Garment("leather #8a6a3a", 3200, 0.0075, 0.03, scutes, shellcol)
    sh.add("body", egg((0, 0.13, 0), (0.205, 0.185, 0.25))).add("body", donut((0, 0.13, 0), 0.2, 0.022), 0.03)
    sh.cut(lambda p: p[:, 1] - 0.1, 0.02)
    G = [sh, Garment("leather #cfb27a", 500, 0.012, 0.02).add("body", egg((0, 0.115, 0), (0.185, 0.05, 0.23)))]
    pebble = lambda p: 0.0022 * noise(p * 95, 1.0, 5)
    sk = Garment("leather #7d7a52", 2400, 0.0075, 0.03, pebble)
    h = at(J, "head") + A(0, 0.0, 0.03)
    sk.add("neck", limb((0, 0.14, 0.16), h, 0.045, 0.036)).add("head", egg(h + A(0, 0.004, 0.02), (0.046, 0.042, 0.06))).add("head", egg(h + A(0, -0.012, 0.06), (0.032, 0.024, 0.028)))
    for s, n in ((-1, ".r"), (1, ".l")):
        for q in ("fore", "hind"):
            a, b = at(J, q + n), at(J, q + "paw" + n)
            sk.add(q + n, limb(a, b, 0.05, 0.042)).add(q + "paw" + n, limb(b, (b[0] * 1.03, 0.03, b[2]), 0.042, 0.044))
    sk.add("tail1", limb((0, 0.11, -0.2), (0, 0.06, -0.31), 0.025, 0.005))
    sk.cut(lambda p: p[:, 1], 0.006)
    G.append(sk)
    nails = Garment("leather #3a3226", 300, 0.004, 0.003)
    for n, s in ((".r", -1), (".l", 1)):
        for q in ("fore", "hind"):
            b = at(J, q + "paw" + n)
            for k in (-1, 0, 1):
                nails.add(q + "paw" + n, limb((b[0] * 1.03 + k * 0.022, 0.014, b[2] + 0.034), (b[0] * 1.03 + k * 0.025, 0.007, b[2] + 0.056), 0.008, 0.002))
    G.append(nails)
    for s in (-1, 1):
        o = h + A(s * 0.036, 0.016, 0.03)
        G += [Garment("steel #120e0a", 90, 0.002).add("head", egg(o, 0.0105)), Garment("leather #6d6a45", 90, 0.002).add("head", egg(o + A(0, 0.002, 0), 0.0125)).cut(lambda p, o=o: -(p[:, 1] - o[1] - 0.003), 0.001)]
    return J, G


@who((-0.3, -0.02, -0.7), (0.3, 0.5, 0.42))
def spark():
    """A fire salamander that has only just hatched. Black, with patches that glow."""
    P = dict(y=0.12, long=0.34, w=0.075, up=0.1, reach=0.06, tail=0.34, tup=0.06, hipup=0.85, splay=1.55, knee=0.02)
    J = beast(P)
    skin = lambda p: 0.0018 * noise(p * 70, 1.0, 5)
    B = Garment("leather #2a201e", 4200, 0.0068, 0.045, skin)

    def shape(g, fat=0.0):
        g.add("body", egg((0, 0.135, 0.05), (0.085 + fat, 0.075 + fat, 0.13 + fat))).add("rump", egg((0, 0.13, -0.1), (0.075 + fat, 0.068 + fat, 0.12 + fat)))
        h = at(J, "head") + A(0, 0.03, 0.04)
        g.add("neck", limb((0, 0.16, 0.13), h, 0.062 + fat, 0.06 + fat))
        g.add("head", egg(h, (0.098 + fat, 0.075 + fat, 0.095 + fat))).add("head", egg(h + A(0, -0.02, 0.06), (0.075 + fat, 0.045 + fat, 0.055 + fat)))
        for i in range(4):
            a = at(J, f"tail{i + 1}")
            b = at(J, f"tail{i + 2}") if i < 3 else a + A(0, 0.03, -0.09)
            r = [0.052, 0.042, 0.03, 0.019, 0.008]
            g.add(f"tail{i + 1}", limb(a, b, r[i] + fat, r[i + 1] + fat), 0.03)
        for s, n in ((-1, ".r"), (1, ".l")):
            for q, z in (("fore", 0.03), ("hind", 0.03)):
                a, b = at(J, q + n), at(J, q + "paw" + n)
                g.add(q + n, limb(a, b, 0.034 + fat, 0.026 + fat), 0.03).add(q + "paw" + n, limb(b, (b[0] + s * 0.01, 0.02, b[2] + z), 0.025 + fat, 0.02 + fat), 0.02)
                for k in (-1, 0, 1):
                    f = A(b[0] + s * 0.01, 0.014, b[2] + z)
                    g.add(q + "paw" + n, limb(f, f + A(k * 0.026, 0, 0.034), 0.013 + fat, 0.01 + fat), 0.012)
        return h

    h = shape(B)
    B.cut(limb(h + A(-0.05, -0.03, 0.105), h + A(0.05, -0.03, 0.105), 0.006, 0.006), 0.008)
    glow = Garment("leather #ff8a1e glow", 2600, 0.0062, 0.045)
    shape(glow, 0.0022)
    patch = lambda p: 0.1 - noise(p * A(17, 17, 13), 1.0, 11) * 0.5 - np.clip(p[:, 1] - 0.1, -0.1, 0.1) * 1.2
    glow.cut(lambda p: -(patch(p)) * 0.12, 0.002)
    G = [B, glow]
    for s in (-1, 1):
        o = h + A(s * 0.062, 0.035, 0.042)
        G += [Garment("tiles #1a100c", 260, 0.0045).add("head", egg(o, 0.034)), Garment("tiles #ffb52e glow", 120, 0.003).add("head", donut(o + A(s * 0.012, 0.004, 0.027), 0.014, 0.0035, ("x", pi / 2), ("y", s * 0.4))), Garment("tiles #ffffff glow", 40, 0.002).add("head", egg(o + A(s * 0.004, 0.017, 0.028), 0.006))]
        G.append(Garment("leather #2a201e", 200, 0.004).add("head", egg(o, 0.0375)).cut(lambda p, o=o: -(p[:, 1] - o[1] - 0.014), 0.002))
    # Frills that open when it is warm.
    fr = Garment("leather #ff6a1e glow", 700, 0.0048, 0.008)
    for s in (-1, 1):
        for i, a in enumerate((0.1, 0.55, 1.0)):
            q = h + A(s * 0.075, 0.0 + i * 0.022, -0.05)
            fr.add("neck", limb(q, q + A(s * np.cos(a) * 0.085, np.sin(a) * 0.085, -0.04), 0.013, 0.004))
    G.append(fr)
    return J, G


# --- What they carry


def nozzle():
    from forge import box, lathe, ring, rod, tube

    BR, IR = "steel #d8a848 metal", "steel #2c3034 metal"
    m = [lathe(BR, [(0.028, -0.2), (0.05, -0.19), (0.05, -0.13), (0.034, -0.11), (0.032, 0.0), (0.042, 0.02), (0.042, 0.06), (0.027, 0.09), (0.02, 0.27), (0.032, 0.285), (0.032, 0.31), (0.018, 0.315), (0.016, 0.24), (0, 0.24)], 20).turn("x", pi / 2)]
    m += [ring("leather #7c2a22", 0.034, 0.008, 0, 0, -0.1 + i * 0.016, 18, 6, "z") for i in range(6)]
    m += [tube(IR, [(0, 0.04, 0.04), (0, 0.09, 0.02), (0, 0.1, -0.06)], 0.01, 7), box(IR, 0.05, 0.012, 0.09, 0, -0.06, -0.02, 0.004), rod(IR, (0, -0.04, -0.02), (0, -0.12, -0.05), 0.013, 8)]
    m += [rod(BR, (np.cos(a) * 0.05, np.sin(a) * 0.05, -0.16), (np.cos(a) * 0.066, np.sin(a) * 0.066, -0.16), 0.009, 5) for a in (0.8, 2.4, 4.0, 5.5)]
    return m


def blanket():
    """Three rings of cloth, so the colours meet on a clean line."""
    from forge import ring, sheet

    def part(r0, r1, colour, n):
        def f(u, v):
            r = r0 + (r1 - r0) * v
            return np.cos(u * 2 * pi) * r * 1.55, 0.02 - 0.16 * (1 - r**2) + 0.012 * np.sin(u * 2 * pi * 8) * r, np.sin(u * 2 * pi) * r * 1.55

        return sheet(f"canvas {colour}", f, 40, n, 0.03)

    m = [part(0, 0.34, "#c22a22", 2), part(0.34, 0.88, "#e9e2d2", 4), part(0.88, 1.0, "#c22a22", 1)]
    return m + [ring("canvas #8f7f60", 1.56, 0.03, 0, 0.02, 0, 40, 6)] + [ring("canvas #8f7f60", 0.07, 0.014, np.cos(a) * 1.62, 0.02, np.sin(a) * 1.62, 10, 5) for a in np.arange(12) * pi / 6]


if __name__ == "__main__":
    out = sys.argv[1]
    want = sys.argv[2:] or list(WHO)
    models, skins = {}, {}
    for n in want:
        J, G = WHO[n]()
        models[n], skins[n] = build(n, J, [g for g in G if g])
    if not sys.argv[2:]:
        for n, f in (("nozzle", nozzle), ("blanket", blanket)):
            m = fix(join(f()))
            models[n] = (m, shade(m, 36, reach=0.3, floor=False))
    write(out, models, skins)
    print("all", sum(len(m.t) for m, _ in models.values()))

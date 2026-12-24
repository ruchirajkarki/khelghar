#!/usr/bin/env python3
"""Builds every prop in High Pressure.

  uv run --with numpy --with trimesh --with embreex --with mapbox_earcut python kit.py <out.glb> [name ...]

Sizes follow packages/high-pressure/src/models.ts: the rules bump into those
boxes, so the pictures must fill them.
"""

import sys

import numpy as np

from forge import *

pi = np.pi
IRON = "steel #2c3034 metal"
STEEL = "steel #8b9094 metal"
BRASS = "steel #c99a4a metal"
WOOD = "crate #c69a6b"
DARKWOOD = "planks #8a6040"
RED = "steel #b3261e"
K = {}


def model(f):
    K[f.__name__.rstrip("_")] = f
    return f


def legs(look, x, z, h, w=0.06, taper=0.8):
    out = []
    for sx in (-1, 1):
        for sz in (-1, 1):
            m = box(look, w, h, w, grain="v")
            m.bend(lambda p: np.stack([p[:, 0] * (taper + (1 - taper) * p[:, 1] / h), p[:, 1], p[:, 2] * (taper + (1 - taper) * p[:, 1] / h)], 1))
            out.append(m.at(sx * x, 0, sz * z))
    return out


def planks(look, w, d, y, n, t=0.03, along="x", gap=0.008, seed=0, x=0, z=0):
    """A top made of boards."""
    r = np.random.default_rng(seed)
    out = []
    s = (d if along == "x" else w) / n
    for i in range(n):
        c = -(d if along == "x" else w) / 2 + (i + 0.5) * s
        j = r.uniform(-0.006, 0.006)
        if along == "x":
            m = box(look, w + j * 2, t, s - gap, x, y + j * 0.4, z + c, 0.006, "l")
        else:
            m = box(look, s - gap, t, d + j * 2, x + c, y + j * 0.4, z, 0.006, "l")
        m.uv += r.uniform(0, 1, 2)
        m.col *= r.uniform(0.85, 1.08)
        out.append(m)
    return out


def bolts(look, pts, r=0.018, ax="z"):
    out = []
    for p in pts:
        m = lathe(look, [(r, 0), (r, r * 0.5), (r * 0.6, r), (0, r)], 6)
        if ax == "z":
            m.turn("x", pi / 2)
        if ax == "x":
            m.turn("z", -pi / 2)
        out.append(m.at(*p))
    return out


# --- The street


@model
def hydrant():
    m = [
        lathe(RED, [(0.17, 0), (0.17, 0.05), (0.12, 0.07), (0.115, 0.5), (0.15, 0.52), (0.15, 0.57), (0.135, 0.59), (0.13, 0.66), (0.1, 0.75), (0.05, 0.8), (0.0, 0.81)], 20),
        cyl(BRASS, 0.035, 0.07, 5, 0, 0.8, 0),
    ]
    for a in (0, pi / 2, pi):
        n = lathe(RED, [(0.065, 0), (0.065, 0.1), (0.085, 0.1), (0.085, 0.13)], 14)
        c = lathe(BRASS, [(0.075, 0.13), (0.078, 0.18), (0.03, 0.195), (0.03, 0.23), (0, 0.23)], 8)
        m.append(join(n, c).turn("z", -pi / 2).at(0.09, 0.42, 0).turn("y", a))
    m += around(6, 0.145, lambda: bolts(BRASS, [(0, 0, 0)], 0.016, "y")[0], 0.05)
    link = [(0.14 + 0.03 * np.cos(a), 0.4 - 0.12 * np.sin(a), 0.08 * np.cos(a * 1.0)) for a in np.linspace(0, pi, 9)]
    m.append(tube(STEEL, link, 0.007, 5))
    return m


@model
def lamp():
    p = "steel #26302e"
    m = [
        lathe(p, [(0.17, 0), (0.17, 0.08), (0.13, 0.1), (0.13, 0.3), (0.15, 0.33), (0.09, 0.42), (0.065, 0.6), (0.075, 0.9), (0.05, 0.94), (0.045, 3.5), (0.075, 3.54), (0.05, 3.6), (0.05, 3.72)], 14),
        tube(p, [(-0.36, 3.42, 0), (0.36, 3.42, 0)], 0.018, 6),
        ball(p, 0.03, -0.37, 3.39, 0, 6), ball(p, 0.03, 0.37, 3.39, 0, 6),
    ]
    # Lantern: four panes leaning out, a cap and a crown.
    glass = lathe("plaster #ffdca0 glow", [(0.0, 3.76), (0.13, 3.76), (0.21, 4.18), (0.0, 4.18)], 4, start=pi / 4)
    m.append(glass)
    for i in range(4):
        a = pi / 4 + i * pi / 2
        c, s = np.cos(a), np.sin(a)
        m.append(rod(p, (0.14 * c, 3.72, 0.14 * s), (0.225 * c, 4.2, 0.225 * s), 0.014, 5))
    m += [
        lathe(p, [(0.15, 3.7), (0.155, 3.76), (0.12, 3.77)], 4, start=pi / 4),
        lathe(p, [(0.27, 4.18), (0.27, 4.22), (0.16, 4.38), (0.09, 4.42), (0.08, 4.5), (0.03, 4.53), (0.025, 4.6), (0, 4.62)], 8, start=pi / 8),
    ]
    return m


@model
def bench():
    m = planks("painted #5b6b4a", 1.8, 0.4, 0.42, 4, 0.03, seed=2, z=0.05)
    m += [box("painted #5b6b4a", 1.8, 0.09, 0.03, 0, 0.56 + i * 0.13, -0.2 - i * 0.03, 0.008) for i in range(3)]
    for x in (-0.75, 0.75):
        m.append(tube(IRON, [(x, 0, 0.27), (x, 0.2, 0.2), (x, 0.4, 0.24), (x, 0.42, 0)], 0.02, 6))
        m.append(tube(IRON, [(x, 0, -0.3), (x, 0.25, -0.18), (x, 0.42, -0.15), (x, 0.85, -0.27)], 0.02, 6))
        m.append(tube(IRON, [(x, 0.6, -0.2), (x, 0.66, 0.05), (x, 0.62, 0.25), (x, 0.45, 0.24)], 0.018, 6))
    return m


@model
def barrel(tint="crate #b98a5a", hoop=IRON):
    r = lambda y: 0.32 + 0.08 * (1 - ((y - 0.55) / 0.55) ** 2)
    m = []
    n = 14
    for i in range(n):
        a0 = i / n * 2 * pi
        w = 2 * pi / n * 0.965

        def f(u, v, a0=a0, w=w):
            y = v * 1.1
            a = a0 + (u - 0.5) * w
            return r(y) * np.cos(a), y, r(y) * np.sin(a)

        s = sheet(tint, f, 2, 6, 0.02)
        s.uv = s.uv[:, ::-1] + i * 0.37
        s.col *= 0.86 + 0.22 * ((i * 7) % 5) / 4
        m.append(s)
    for y in (0.1, 0.3, 0.8, 1.0):
        m.append(lathe(hoop, [(r(y - 0.03) + 0.008, y - 0.03), (r(y) + 0.018, y - 0.028), (r(y) + 0.018, y + 0.028), (r(y + 0.03) + 0.008, y + 0.03)], 28))
    m.append(cyl(tint, 0.31, 0.03, 20, 0, 1.02, 0))
    return m


@model
def crate():
    m = [box("crate #a98058", 1.0, 1.0, 1.0, 0, 0.05, 0, 0.004)]
    for i in range(5):
        y = 0.02 + i * 0.216
        for s in (-1, 1):
            a = box(WOOD, 1.06, 0.2, 0.03, 0, y, s * 0.52, 0.006, "l")
            b = box(WOOD, 0.03, 0.2, 1.06, s * 0.52, y, 0, 0.006, "l")
            for k, q in enumerate((a, b)):
                q.uv += (i * 0.31 + k * 0.2 + s, i * 0.17)
                q.col *= 0.85 + 0.25 * ((i * 3 + k + s) % 4) / 3
            m += [a, b]
    m += planks(WOOD, 1.08, 1.08, 1.07, 5, 0.03, seed=5)
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.append(box("crate #d9ae7c", 0.12, 1.08, 0.035, sx * 0.485, 0.01, sz * 0.545, 0.006, "v"))
            m.append(box("crate #d9ae7c", 0.035, 1.08, 0.12, sx * 0.545, 0.01, sz * 0.485, 0.006, "v"))
    for s in (-1, 1):
        d = box("crate #d9ae7c", 1.26, 0.11, 0.03, 0, 0, 0, 0.006, "l", foot=False).turn("z", 0.75 * s).at(0, 0.54, s * 0.545)
        m.append(d)
    return m


@model
def cart():
    m = planks(DARKWOOD, 1.1, 2.0, 0.72, 6, 0.04, "z", seed=3, z=-0.1)
    for s in (-1, 1):
        m.append(box("planks #7b5638", 0.05, 0.36, 2.0, s * 0.56, 0.76, -0.1, 0.01, "l"))
        m.append(box("planks #6d4a30", 0.07, 0.08, 2.6, s * 0.4, 0.62, 0.05, 0.015, "l"))
        rim = ring("planks #6d4a30", 0.56, 0.045, s * 0.7, 0.6, -0.3, 28, 6, "x")
        tyre = ring(IRON, 0.6, 0.022, s * 0.7, 0.6, -0.3, 28, 5, "x")
        hub = cyl("planks #5d3f28", 0.1, 0.18, 12).turn("z", pi / 2).at(s * 0.7 + 0.09, 0.6, -0.3)
        m += [rim, tyre, hub]
        for i in range(10):
            a = i / 10 * 2 * pi
            m.append(rod("planks #7b5638", (s * 0.7, 0.6 + 0.08 * np.sin(a), -0.3 + 0.08 * np.cos(a)), (s * 0.7, 0.6 + 0.54 * np.sin(a), -0.3 + 0.54 * np.cos(a)), 0.024, 5))
    m.append(rod(IRON, (-0.72, 0.6, -0.3), (0.72, 0.6, -0.3), 0.03, 8))
    m += [box("planks #7b5638", 1.1, 0.36, 0.05, 0, 0.76, -1.1, 0.01, "l"), box("planks #7b5638", 1.1, 0.24, 0.05, 0, 0.76, 0.9, 0.01, "l")]
    m.append(rod("planks #6d4a30", (-0.4, 0.66, 1.3), (0.4, 0.66, 1.3), 0.03, 7))
    m += [box("planks #6d4a30", 0.07, 0.62, 0.07, s * 0.4, 0, 0.95, 0.01, "v") for s in (-1, 1)]
    # A load of sacks and greens.
    for i, (x, z, r) in enumerate([(-0.25, -0.6, 0.3), (0.26, -0.5, 0.28), (0.0, 0.05, 0.32), (-0.24, 0.5, 0.26), (0.28, 0.5, 0.25)]):
        m.append(rough(pillow("canvas #b9a37c", r * 1.9, 0.42, r * 2.0, x, 0.74, z, 9, 0.75), 0.03, 4, i))
    return m


def leaves(look, at, r, n, size, seed):
    """Clumps of leaf cards round a middle, facing outwards."""
    rng = np.random.default_rng(seed)
    out = []
    for i in range(n):
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        d[1] = d[1] * 0.8 + 0.1
        p = np.array(at) + d * r * rng.uniform(0.6, 1.0)
        s = size * rng.uniform(0.7, 1.3)
        a = rng.normal(size=3)
        a -= d * (a @ d)
        a /= np.linalg.norm(a) + 1e-9
        b = np.cross(d, a)
        q = [p - a * s * 0.5, p + b * s * 0.32 + d * s * 0.15, p + a * s * 0.62 + d * s * 0.05, p - b * s * 0.32 + d * s * 0.15]
        n_ = d * 0.8 + np.array([0, 0.35, 0])
        m = Mesh(q + q, [n_] * 4 + [n_] * 4, [(0, 0), (0.1, 0.1), (0.2, 0), (0.1, -0.1)] * 2, [(0, 1, 2), (0, 2, 3), (4, 6, 5), (4, 7, 6)], look)
        m.n /= np.linalg.norm(m.n, axis=1, keepdims=True)
        m.col *= rng.uniform(0.6, 1.25)
        out.append(m)
    return out


@model
def tree():
    bark = "bark #b9a68c"
    m = [tube(bark, [(0, 0, 0), (0.05, 0.9, 0.03), (-0.04, 1.9, 0), (0.08, 2.8, 0.05), (0.02, 3.7, 0)], [0.24, 0.17, 0.14, 0.11, 0.05], 10)]
    m += [rod(bark, (0, 0.1, 0), (np.cos(a) * 0.42, -0.02, np.sin(a) * 0.42), 0.1, 6, 0.03) for a in (0.3, 1.7, 3.0, 4.6)]
    tips = []
    for i in range(9):
        a = i * 2.4
        y = 1.9 + i * 0.22
        r = 1.15 - i * 0.05
        t = (np.cos(a) * r, y + 1.0, np.sin(a) * r)
        m.append(tube(bark, [(0.0, y, 0), (np.cos(a) * r * 0.5, y + 0.6, np.sin(a) * r * 0.5), t], [0.07, 0.045, 0.02], 6))
        tips.append(t)
    tips.append((0, 4.5, 0))
    for i, t in enumerate(tips):
        m.append(rough(pillow("forest #40582c", 1.5, 1.15, 1.5, t[0] * 0.86, t[1] - 0.55, t[2] * 0.86, 8, 1.0), 0.18, 1.9, i))
        m += leaves("velvet #5c7f30", (t[0] * 0.86, t[1] + 0.02, t[2] * 0.86), 0.9, 125, 0.3, 40 + i)
    return m


@model
def tub():
    m = [lathe("concrete #b8b0a2", [(0.3, 0), (0.32, 0.04), (0.42, 0.42), (0.45, 0.44), (0.45, 0.52), (0.39, 0.52), (0.38, 0.46), (0, 0.46)], 20)]
    m.append(ball("forest #3f5a2c", 0.36, 0, 0.42, 0, 9, 0.9))
    m += leaves("velvet #52782f", (0, 0.76, 0), 0.44, 260, 0.17, 8)
    r = np.random.default_rng(2)
    for i in range(16):
        d = r.normal(size=3)
        d /= np.linalg.norm(d)
        d[1] = abs(d[1])
        p = np.array([0, 0.76, 0]) + d * 0.42
        m.append(ball("velvet #d8483c", 0.035, p[0], p[1], p[2], 5))
    return m


@model
def chimney():
    m = [box("brick #ffffff", 0.9, 1.7, 0.9, 0, -0.2, 0, 0.02), box("stone #b5ab9b", 1.0, 0.12, 1.0, 0, 1.5, 0, 0.02), box("brick #ffffff", 0.82, 0.18, 0.82, 0, 1.62, 0, 0.02)]
    for x in (-0.2, 0.2):
        m.append(lathe("concrete #c06a43", [(0.15, 1.8), (0.15, 1.84), (0.115, 1.88), (0.1, 2.12), (0.13, 2.15), (0.13, 2.2), (0.08, 2.2), (0.08, 1.95)], 14, x))
    return m


@model
def watertank():
    m = [box("planks #6d4a30", 0.16, 1.1, 0.16, sx * 0.85, 0, sz * 0.85, 0.02, "v") for sx in (-1, 1) for sz in (-1, 1)]
    m += [box("planks #6d4a30", 2.1, 0.14, 0.14, 0, 0.9, s * 0.85, 0.02, "l") for s in (-1, 1)]
    m += [box("planks #6d4a30", 0.14, 0.14, 2.1, s * 0.85, 0.9, 0, 0.02, "l") for s in (-1, 1)]
    for s in (-1, 1):
        m.append(rod(IRON, (-0.85, 0.05, s * 0.85), (0.85, 0.95, s * 0.85), 0.015, 5))
        m.append(rod(IRON, (0.85, 0.05, s * 0.85), (-0.85, 0.95, s * 0.85), 0.015, 5))
    n = 26
    for i in range(n):
        a = i / n * 2 * pi
        b = box("crate #b08a62", 2 * pi * 1.12 / n * 0.97, 2.0, 0.05, 0, 0, 0, 0.012, "v")
        b.uv += i * 0.23
        b.col *= 0.8 + 0.3 * ((i * 5) % 7) / 6
        m.append(b.turn("y", pi / 2 - a).at(np.cos(a) * 1.12, 1.06, np.sin(a) * 1.12))
    m += [ring(IRON, 1.16, 0.018, 0, y, 0, 36, 5) for y in (1.25, 1.6, 2.05, 2.6, 2.95)]
    m.append(lathe("tin #7f8b88", [(1.3, 3.05), (1.3, 3.08), (0.1, 3.75), (0.08, 3.85), (0.03, 3.95), (0, 3.96)], 20))
    m.append(cyl(IRON, 1.05, 0.06, 20, 0, 1.03, 0))
    m += [tube(STEEL, [(0, 1.05, 0), (0, 0.6, 0), (0.0, 0.45, 0.35), (0, 0.4, 0.7)], 0.09, 10), lathe(RED, [(0.17, 0), (0.17, 0.05), (0, 0.05)], 12).turn("x", pi / 2).at(0, 0.4, 0.7)]
    return m


@model
def dormer():
    return [box("plaster #e6d9ba", 1.6, 1.4, 1.8, 0, 0, 0, 0.02)]


@model
def skylight():
    m = [box("steel #4e5a57", 2.0, 0.16, 1.6, 0, 0, 0, 0.02)]
    for s in (-1, 1):
        p = box("steel #7d97a3 metal", 1.8, 0.03, 0.82, 0, 0, 0, 0.004, foot=False).turn("x", s * 0.5).at(0, 0.36, s * 0.38)
        m.append(p)
        m += [box("steel #4e5a57", 0.045, 0.05, 0.84, x, 0, 0, 0.006, foot=False).turn("x", s * 0.5).at(0, 0.375, s * 0.38) for x in (-0.9, -0.45, 0, 0.45, 0.9)]
    m.append(box("steel #4e5a57", 1.9, 0.06, 0.07, 0, 0.54, 0, 0.01))
    m += [cut("steel #4e5a57", [(-0.72, 0), (0.72, 0), (0, 0.4)], 0.04).turn("y", pi / 2).at(x, 0.15, 0) for x in (-0.93, 0.93)]
    return m


@model
def engine():
    """The fire engine: an old open-cab pumper."""
    red, dark = "steel #b01f1a", "steel #23272a"
    m = []
    # Chassis and body.
    m += [box(dark, 0.9, 0.16, 6.4, 0, 0.62, 0, 0.03), box(red, 2.1, 0.75, 2.9, 0, 0.8, -1.75, 0.06), box(red, 2.24, 0.1, 6.0, 0, 0.72, -0.2, 0.04)]
    for s in (-1, 1):
        m.append(box(BRASS, 0.03, 0.05, 2.8, s * 1.06, 1.42, -1.75, 0.01))
        for z in (-2.55, -1.75, -0.95):
            m += [box("steel #c22a22", 0.04, 0.56, 0.7, s * 1.055, 0.88, z, 0.02), ball(BRASS, 0.035, s * 1.09, 1.1, z + 0.24, 6)]
    # Bonnet, grille, cab.
    hood = pillow(red, 1.2, 1.0, 1.7, 0, 0.8, 2.35, 12, 0.32)
    m += [hood, lathe(BRASS, [(0.0, 0), (0.5, 0), (0.52, 0.03), (0.5, 0.07), (0.44, 0.07)], 24).turn("x", pi / 2).size(1, 0.92, 1).at(0, 1.3, 3.16)]
    m += [box(dark, 0.03, 0.8, 0.02, x, 0.9, 3.21, 0.005) for x in np.linspace(-0.36, 0.36, 9)]
    m += [box(red, 2.0, 0.62, 0.12, 0, 0.8, 1.42, 0.04), box(red, 2.0, 0.7, 0.12, 0, 0.8, -0.24, 0.04)]
    m += [box(red, 0.08, 0.36, 1.6, s * 0.98, 0.8, 0.6, 0.03) for s in (-1, 1)]
    m += [pillow("leather #4a2c1d", 1.7, 0.24, 0.6, 0, 1.12, 0.12, 10, 0.45), pillow("leather #4a2c1d", 1.7, 0.6, 0.18, 0, 1.3, -0.12, 10, 0.45)]
    m += [box("steel #9db4ba metal", 1.7, 0.62, 0.025, 0, 1.5, 1.36, 0.005), *[rod(BRASS, (s * 0.88, 1.4, 1.38), (s * 0.88, 2.16, 1.34), 0.022, 6) for s in (-1, 1)], rod(BRASS, (-0.88, 2.14, 1.34), (0.88, 2.14, 1.34), 0.022, 6)]
    m += [ring(dark, 0.24, 0.02, 0, 0, 0, 18, 6).turn("x", 0.9).at(-0.45, 1.56, 0.92), rod(IRON, (-0.45, 1.55, 0.93), (-0.45, 1.2, 1.35), 0.018, 6)]
    # Wheels.
    for z in (2.1, -2.0):
        for s in (-1, 1):
            w = [ring("leather #2a2a2a", 0.46, 0.13, seg=26, sides=10, ax="x"), cyl(red, 0.36, 0.1, 18).turn("z", pi / 2).at(0.05, 0, 0), lathe(BRASS, [(0.12, 0), (0.12, 0.06), (0.05, 0.12), (0, 0.12)], 12).turn("z", -pi / 2 * s).at(s * 0.04, 0, 0)]
            w += [box("steel #8f1814", 0.12, 0.62, 0.07, 0, 0, 0, 0.02, foot=False).turn("x", k * pi / 5) for k in range(5)]
            m += [join(w).at(s * 0.92, 0.59, z)]
            m.append(tube(red, [(s * 0.95, 0.72 + 0.55 * np.sin(a), z + 0.72 * np.cos(a)) for a in np.linspace(0.05, pi - 0.05, 12)], 0.05, 6))
    # Lamps, bell, ladder, hose reel, pump.
    for s in (-1, 1):
        m += [lathe(BRASS, [(0, 0), (0.09, 0.02), (0.17, 0.1), (0.18, 0.18), (0.16, 0.18)], 18).turn("x", pi / 2).at(s * 0.72, 1.36, 2.96), lathe("plaster #ffe6b0 glow", [(0, 0.0), (0.155, 0.0)], 18).turn("x", pi / 2).at(s * 0.72, 1.36, 3.13), rod(IRON, (s * 0.72, 0.8, 3.0), (s * 0.72, 1.22, 3.0), 0.02, 6)]
        m.append(rod(WOOD, (s * 0.3 + 0.05, 1.98, 1.1), (s * 0.3 + 0.05, 2.02, -3.3), 0.035, 7))
    m += [rod(WOOD, (-0.25, 1.99, z), (0.35, 1.99, z), 0.02, 6) for z in np.linspace(-3.1, 0.9, 13)]
    m += [box(BRASS, 0.9, 0.05, 0.05, 0.05, 1.93, z, 0.01) for z in (-3.0, -0.4)] + [rod(BRASS, (s * 0.42 + 0.05, 1.5, z), (s * 0.42 + 0.05, 1.95, z), 0.02, 6) for s in (-1, 1) for z in (-3.0, -0.4)]
    m += [lathe(BRASS, [(0.13, 0), (0.12, 0.03), (0.09, 0.07), (0.08, 0.16), (0.03, 0.2), (0, 0.2)], 16).at(0.7, 1.72, 1.5), tube(BRASS, [(0.55, 1.45, 1.5), (0.55, 1.96, 1.5), (0.7, 2.0, 1.5), (0.7, 1.92, 1.5)], 0.014, 6)]
    reel = [cyl(BRASS, 0.42, 0.04, 22).turn("z", pi / 2).at(x, 0, 0) for x in (-0.3, 0.34)] + [ring("canvas #a63a2a", 0.26 + 0.05 * (i % 2), 0.05, -0.24 + i * 0.075, 0, 0, 22, 6, "x") for i in range(8)]
    m.append(join(reel).at(-0.55, 1.9, -2.5))
    m += [cyl(STEEL, 0.08, 0.14, 12).turn("z", -pi / 2 * s).at(s * 1.06, 1.05, -0.55) for s in (-1, 1)]
    m.append(tube("canvas #a63a2a", [(1.18, 1.05, -0.55), (1.35, 0.95, -0.5), (1.4, 0.5, -0.3), (1.36, 0.06, 0.2), (1.3, 0.05, 1.2)], 0.05, 8))
    return m


# --- Rooms


@model
def oven():
    b = "brick #ffffff"
    arch = [(-1.6, 0), (1.6, 0), (1.6, 2.2), (1.2, 2.62), (0.5, 2.85), (-0.5, 2.85), (-1.2, 2.62), (-1.6, 2.2)]
    a = np.linspace(0, pi, 13)
    hole = [(-0.55, 1.0), *[(-0.55 * np.cos(t), 1.35 + 0.42 * np.sin(t)) for t in a], (0.55, 1.0)]
    low = [(-0.5, 0.18), *[(-0.5 * np.cos(t), 0.5 + 0.22 * np.sin(t)) for t in a], (0.5, 0.18)]
    m = [cut(b, arch, 0.4, 0.02, [hole, low], z=0.85), cut(b, arch, 1.6, 0.02, z=-0.25)]
    m += [box("stone #b9ad9a", 3.36, 0.14, 0.34, 0, 0.84, 1.0, 0.03), box("stone #b9ad9a", 3.36, 0.12, 0.34, 0, 2.12, 1.0, 0.03)]
    for i in range(9):
        t = (i + 0.5) / 9 * pi
        m.append(box("stone #a89a86", 0.2, 0.26, 0.1, 0, 0.0, 0, 0.02, foot=False).turn("z", t - pi / 2).at(-0.0 + np.cos(t) * 0.7, 1.35 + np.sin(t) * 0.57, 1.07))
    m += [lathe("plaster #ff7a2a glow", [(0, 0), (0.5, 0)], 18).turn("x", pi / 2).size(1, 0.7, 1).at(0, 1.3, 0.62), lathe("plaster #ff5a1a glow", [(0, 0), (0.44, 0)], 18).turn("x", pi / 2).size(1, 0.6, 1).at(0, 0.44, 0.62)]
    door = cut(IRON, [(-0.52, 0), *[(-0.52 * np.cos(t), 0.34 + 0.4 * np.sin(t)) for t in a], (0.52, 0)], 0.05).at(0.52, 0, 0).turn("y", 1.9).at(0.56, 1.02, 1.1)
    m += [door, cyl(IRON, 0.13, 1.0, 14, 0.9, 2.6, -0.4), rod(WOOD, (-1.3, 0.02, 1.16), (-1.42, 2.3, 1.1), 0.022, 7), box(WOOD, 0.34, 0.46, 0.025, -1.43, 2.2, 1.1, 0.008, "v")]
    return m


@model
def counter():
    m = [box("painted #44624f", 3.1, 0.98, 0.66, 0, 0.04, 0, 0.01, "v"), box(IRON, 3.0, 0.06, 0.6, 0, 0, 0, 0.01), box("marble #ffffff", 3.24, 0.06, 0.82, 0, 1.03, 0, 0.02)]
    for i in range(4):
        x = -1.17 + i * 0.78
        m += [box("painted #51735d", 0.66, 0.78, 0.03, x, 0.14, 0.34, 0.012, "v"), box("painted #3a5543", 0.5, 0.6, 0.025, x, 0.23, 0.355, 0.01, "v")]
    m.append(box("painted #51735d", 3.16, 0.05, 0.72, 0, 0.98, 0, 0.012))
    # A till and a cake stand.
    m += [box(BRASS, 0.42, 0.24, 0.36, 1.1, 1.09, 0, 0.03), box(BRASS, 0.36, 0.22, 0.14, 1.1, 1.3, -0.08, 0.03), rod(BRASS, (1.33, 1.22, 0), (1.42, 1.34, 0.05), 0.012, 6)]
    m += [ball("steel #f0e6d0", 0.018, 0.96 + i % 5 * 0.07, 1.33 + i // 5 * 0.0, 0.1 + i // 5 * 0.05, 5) for i in range(10)]
    m += [lathe("tiles #f3eee2", [(0.13, 1.09), (0.03, 1.12), (0.03, 1.26), (0.22, 1.29), (0.23, 1.31), (0, 1.3)], 18, -0.9), lathe("leather #7a4526", [(0.17, 1.31), (0.18, 1.41), (0.15, 1.44), (0, 1.45)], 16, -0.9)]
    return m


@model
def rack():
    m = [box(WOOD, 0.06, 2.2, 0.62, s * 0.86, 0, 0, 0.012, "v") for s in (-1, 1)]
    rng = np.random.default_rng(4)
    for y in (0.15, 0.68, 1.21, 1.74):
        m += planks(WOOD, 1.7, 0.6, y, 4, 0.025, seed=int(y * 10))
        x = -0.72
        while x < 0.7:
            k = rng.integers(3)
            w = (0.2, 0.3, 0.16)[k] * rng.uniform(0.95, 1.1)
            l = loaf_mesh(k).size(1.15).turn("y", rng.uniform(1.35, 1.8)).at(x + w / 2, y + 0.028, rng.uniform(0.0, 0.08))
            m.append(l)
            x += w + 0.02
    m.append(box(WOOD, 1.8, 0.12, 0.05, 0, 2.08, -0.28, 0.012, "l"))
    return m


def loaf_mesh(kind=0):
    if kind == 0:
        b = pillow("leather #c07a35", 0.34, 0.17, 0.17, 0, 0, 0, 7, 0.7)
    elif kind == 1:
        b = pillow("leather #a55f28", 0.26, 0.15, 0.26, 0, 0, 0, 7, 0.95)
    else:
        b = pillow("leather #cf9148", 0.44, 0.12, 0.13, 0, 0, 0, 7, 0.8)
    rough(b, 0.012, 9, kind)
    top = b.v[:, 1] / b.v[:, 1].max()
    b.col = b.col * np.clip(1.5 - 0.75 * top, 0.5, 1.5)[:, None]
    # Slashes where the crust opened.
    s = [pillow("canvas #ecd09a", 0.02, 0.02, 0.11, x, b.v[:, 1].max() - 0.016, 0, 4, 0.9).turn("y", 0.5) for x in (-0.08, 0, 0.08)]
    return join(b, *s)


@model
def table():
    m = planks("planks #a87a4e", 2.0, 1.2, 0.84, 6, 0.05, seed=7)
    m += [box("planks #8a6040", 1.8, 0.1, 0.04, 0, 0.74, s * 0.52, 0.01, "l") for s in (-1, 1)] + [box("planks #8a6040", 0.04, 0.1, 1.0, s * 0.9, 0.74, 0, 0.01, "l") for s in (-1, 1)]
    m += legs("planks #8a6040", 0.9, 0.5, 0.84, 0.09)
    m += [lathe("tiles #e9e2d2", [(0.05, 0.89), (0.12, 0.93), (0.14, 0.99), (0.125, 0.99), (0.1, 0.93), (0, 0.92)], 16, -0.4, 0, 0.1), rod(WOOD, (0.1, 0.92, -0.2), (0.6, 0.92, 0.0), 0.028, 8)]
    return m


@model
def chair():
    m = legs(DARKWOOD, 0.2, 0.2, 0.45, 0.045) + [pillow("velvet #8f2430 paint", 0.46, 0.08, 0.46, 0, 0.44, 0, 9, 0.4)]
    m += [rod(DARKWOOD, (s * 0.2, 0.45, -0.21), (s * 0.18, 1.0, -0.27), 0.02, 7) for s in (-1, 1)]
    m += [tube(DARKWOOD, [(-0.18, 1.0, -0.27), (0, 1.05, -0.29), (0.18, 1.0, -0.27)], 0.022, 7)] + [rod(DARKWOOD, (x, 0.47, -0.22), (x * 0.9, 1.0, -0.275), 0.011, 5) for x in (-0.09, 0, 0.09)]
    return m


@model
def sacks():
    m = []
    for i, (x, y, z, a) in enumerate([(-0.38, 0, 0.12, 0.2), (0.38, 0, 0.08, -0.3), (0.0, 0, -0.3, 0.1), (0.02, 0.38, 0.0, 1.4)]):
        s = pillow("canvas #d8c6a0", 0.72, 0.44, 0.5, 0, 0, 0, 9, 0.55)
        rough(s, 0.035, 5, i)
        ears = [pillow("canvas #d8c6a0", 0.1, 0.09, 0.08, sx * 0.31, 0.27, sz * 0.18, 4, 0.8) for sx in (-1, 1) for sz in (-1, 1)]
        seam = tube("canvas #a98c5c", [(-0.33, 0.3, 0.19), (0, 0.34, 0.22), (0.33, 0.3, 0.19)], 0.008, 4)
        m.append(join(s, *ears, seam).turn("y", a).at(x, y, z))
    return m


@model
def bed():
    m = [box(DARKWOOD, 1.2, 0.18, 2.1, 0, 0.18, 0, 0.02, "l"), box(DARKWOOD, 1.28, 0.95, 0.07, 0, 0, -1.06, 0.03, "l"), box(DARKWOOD, 1.28, 0.6, 0.07, 0, 0, 1.06, 0.03, "l")]
    m += [ball(DARKWOOD, 0.06, sx * 0.6, 0.9 if z < 0 else 0.56, z, 8) for sx in (-1, 1) for z in (-1.06, 1.06)]
    m.append(pillow("canvas #e8e2d4", 1.18, 0.26, 2.02, 0, 0.34, 0, 12, 0.3))
    q = pillow("canvas #5b7f94 paint", 1.3, 0.24, 1.4, 0, 0.47, 0.28, 18, 0.35)
    q.bend(lambda p: p + np.stack([0 * p[:, 0], 0.02 * np.sin(p[:, 0] * 16) * np.sin(p[:, 2] * 16) + 0.03 * noise(p, 5, 3), 0 * p[:, 0]], 1))
    m += [q, rough(pillow("canvas #f2ede2", 0.95, 0.2, 0.42, 0, 0.55, -0.72, 12, 0.6), 0.02, 6)]
    return m


@model
def wardrobe():
    m = [box(DARKWOOD, 1.36, 2.06, 0.62, 0, 0.12, 0, 0.02, "v"), box(DARKWOOD, 1.46, 0.1, 0.7, 0, 2.16, 0, 0.03, "l"), box(DARKWOOD, 1.42, 0.1, 0.68, 0, 0.05, 0, 0.02, "l")]
    for s in (-1, 1):
        m += [box("planks #9c6f49", 0.62, 1.8, 0.03, s * 0.33, 0.26, 0.32, 0.012, "v"), box("planks #7b5638", 0.44, 0.72, 0.025, s * 0.33, 1.2, 0.335, 0.012, "v"), box("planks #7b5638", 0.44, 0.72, 0.025, s * 0.33, 0.36, 0.335, 0.012, "v"), ball(BRASS, 0.025, s * 0.06, 1.1, 0.37, 7)]
    m += [cut(DARKWOOD, [(-0.6, 0), (0.6, 0), (0.45, 0.07), (0.15, 0.09), (0, 0.16), (-0.15, 0.09), (-0.45, 0.07)], 0.06).at(0, 2.26, 0.28)]
    m += legs(DARKWOOD, 0.6, 0.26, 0.08, 0.1)
    return m


@model
def armchair():
    c = "velvet #7c3b2e paint"
    m = [pillow(c, 0.92, 0.36, 0.86, 0, 0.12, 0.02, 12, 0.35), pillow(c, 0.66, 0.2, 0.7, 0, 0.42, 0.1, 12, 0.45), pillow(c, 0.92, 0.86, 0.24, 0, 0.24, -0.34, 12, 0.4)]
    m += [pillow(c, 0.2, 0.5, 0.86, s * 0.4, 0.18, 0.04, 12, 0.5) for s in (-1, 1)]
    m += [ball(BRASS, 0.012, x, 0.78 - (abs(x) > 0.15) * 0.0 - r * 0.16, -0.215, 5) for r in range(2) for x in (-0.24, -0.08, 0.08, 0.24)]
    m += [x.at(0, 0, 0) for x in legs(DARKWOOD, 0.36, 0.34, 0.14, 0.06)]
    return m


@model
def shelf():
    m = [box(WOOD, 0.05, 2.3, 0.56, s * 0.87, 0, 0, 0.01, "v") for s in (-1, 1)] + [box("crate #9c7350", 1.7, 2.24, 0.02, 0, 0.04, -0.26, 0.004, "v")]
    r = np.random.default_rng(6)
    pal = ["#8f2430", "#2f5a52", "#b78a3a", "#3d4f6b", "#6d4a30", "#a9a08c"]
    for y in (0.06, 0.62, 1.18, 1.74):
        m.append(box(WOOD, 1.7, 0.035, 0.54, 0, y, 0, 0.008, "l"))
        x = -0.8
        while x < 0.72:
            t = r.integers(4)
            if t < 2:
                for _ in range(r.integers(3, 7)):
                    w, h = r.uniform(0.03, 0.06), r.uniform(0.26, 0.4)
                    if x + w > 0.8:
                        break
                    m.append(box(f"leather {pal[r.integers(6)]}", w, h, 0.3, x + w / 2, y + 0.036, 0.02, 0.006))
                    x += w + 0.003
            elif t == 2:
                m.append(lathe(f"tiles {pal[r.integers(6)]}", [(0.05, 0), (0.09, 0.03), (0.1, 0.16), (0.06, 0.22), (0.07, 0.25), (0.05, 0.25)], 12, x + 0.12, y + 0.036, 0.03))
                x += 0.26
            else:
                m.append(box(f"plaster {pal[r.integers(6)]}", 0.3, 0.2, 0.32, x + 0.17, y + 0.036, 0.02, 0.01))
                x += 0.36
    m.append(box(WOOD, 1.84, 0.05, 0.6, 0, 2.25, 0, 0.012, "l"))
    return m


def folds(w, h, amp, waves, look, seed=0, gather=0.75, thick=0.02, nu=28, nv=12, tie=None):
    """A hanging cloth."""
    rng = np.random.default_rng(seed)
    ph = rng.uniform(0, 6, 3)

    def f(u, v):
        y = h * v
        fall = 1 - v
        g = 1 - (1 - gather) * 0.4 * (1 - fall)
        x = (u - 0.5) * w * g
        a = amp * (0.55 + 0.45 * fall)
        z = a * np.sin(u * waves * 2 * pi + ph[0] + 0.5 * np.sin(v * 3 + ph[1])) + a * 0.35 * np.sin(u * waves * 4.3 * pi + ph[2])
        if tie:
            k = np.exp(-(((v - tie) / 0.2) ** 2))
            x = x * (1 - 0.55 * k) - w * 0.22 * k
        return x, y, z

    return sheet(look, f, nu, nv, thick)


@model
def drape():
    m = [folds(1.0, 2.6, 0.05, 4, "velvet #7c8f5a paint", 1, tie=0.4), rod(BRASS, (-0.58, 2.64, 0), (0.58, 2.64, 0), 0.016, 7)]
    m += [ring(BRASS, 0.028, 0.005, x, 2.63, 0, 10, 4, "x") for x in np.linspace(-0.44, 0.44, 7)] + [ball(BRASS, 0.035, s * 0.6, 2.605, 0, 7) for s in (-1, 1)]
    return m


# --- The toy factory


@model
def teddy():
    f, p = "velvet #b07a42", "velvet #e2c08e"
    m = [pillow(f, 1.9, 2.0, 1.6, 0, 0.2, 0, 18, 0.9), pillow(p, 1.2, 1.4, 0.7, 0, 0.45, 0.5, 14, 0.95)]
    m += [pillow(f, 1.6, 1.45, 1.4, 0, 1.95, 0.05, 18, 0.92), pillow(p, 0.8, 0.56, 0.6, 0, 2.2, 0.62, 12, 0.95), pillow("leather #33211a", 0.26, 0.18, 0.16, 0, 2.52, 0.88, 9, 0.9)]
    m.append(tube("leather #33211a", [(0, 2.54, 0.92), (0, 2.4, 0.93), (-0.13, 2.32, 0.89)], 0.018, 5))
    m.append(tube("leather #33211a", [(0, 2.4, 0.93), (0.13, 2.32, 0.89)], 0.018, 5))
    for s in (-1, 1):
        m += [pillow(f, 0.56, 0.56, 0.3, s * 0.58, 3.05, 0, 11, 0.95), pillow(p, 0.36, 0.36, 0.16, s * 0.58, 3.13, 0.1, 9, 0.95), lathe("steel #17110d", [(0.09, 0), (0.08, 0.03), (0.04, 0.05), (0, 0.055)], 12).turn("x", pi / 2).at(s * 0.33, 2.85, 0.62)]
        arm = pillow(f, 0.56, 1.15, 0.56, 0, 0, 0, 12, 0.92).turn("z", s * 0.7).turn("x", -0.5).at(s * 1.05, 1.1, 0.2)
        leg = pillow(f, 0.72, 0.72, 1.3, s * 0.66, 0.0, 0.62, 13, 0.9)
        pad = pillow(p, 0.5, 0.5, 0.12, s * 0.66, 0.11, 1.24, 10, 0.95)
        m += [arm, leg, pad]
    # Seam and bow.
    m.append(tube("canvas #6d4a2a", [(0, 0.5 + t * 1.3, 0.87 - (t - 0.5) ** 2 * 0.5) for t in np.linspace(0, 1, 9)], 0.012, 4))
    for s in (-1, 1):
        m.append(pillow("velvet #b3261e", 0.6, 0.36, 0.16, s * 0.3, 1.8, 0.72, 10, 0.75).turn("z", 0.0))
    m.append(ball("velvet #8f1c17", 0.12, 0, 1.87, 0.78, 8))
    for q in m[:2] + m[2:4]:
        rough(q, 0.03, 2.4, 3)
    return m


LETTERS = {
    "A": [[(-0.36, -0.42), (-0.2, -0.42), (-0.12, -0.18), (0.12, -0.18), (0.2, -0.42), (0.36, -0.42), (0.09, 0.42), (-0.09, 0.42)], [(-0.07, -0.02), (0.07, -0.02), (0, 0.24)]],
    "K": [[(-0.3, -0.42), (-0.14, -0.42), (-0.14, -0.12), (-0.04, -0.02), (0.16, -0.42), (0.35, -0.42), (0.08, 0.1), (0.33, 0.42), (0.13, 0.42), (-0.14, 0.1), (-0.14, 0.42), (-0.3, 0.42)]],
    "H": [[(-0.3, -0.42), (-0.14, -0.42), (-0.14, -0.08), (0.14, -0.08), (0.14, -0.42), (0.3, -0.42), (0.3, 0.42), (0.14, 0.42), (0.14, 0.08), (-0.14, 0.08), (-0.14, 0.42), (-0.3, 0.42)]],
}


@model
def block():
    m = [box("crate #e6c794", 1.36, 1.36, 1.36, 0, 0.02, 0, 0.06)]
    cols = ["#c4433c", "#2f7f77", "#d9a52c"]
    for i, (ax, a) in enumerate([("y", 0), ("y", pi / 2), ("y", pi), ("y", -pi / 2)]):
        L = list(LETTERS.values())[i % 3]
        c = cut(f"painted {cols[i % 3]}", [(x * 1.15, y * 1.15) for x, y in L[0]], 0.05, 0.012, [[(x * 1.15, y * 1.15) for x, y in h] for h in L[1:]])
        fr = [box(f"painted {cols[(i + 1) % 3]}", 1.3, 0.09, 0.04, 0, s * 0.6 - 0.045, 0, 0.012) for s in (-1, 1)] + [box(f"painted {cols[(i + 1) % 3]}", 0.09, 1.12, 0.04, s * 0.6, -0.56, 0, 0.012) for s in (-1, 1)]
        m.append(join(c, *fr).at(0, 0.7, 0.69).turn(ax, a))
    return m


@model
def vat():
    m = [lathe(STEEL, [(0.78, 0), (0.82, 0.03), (0.82, 1.66), (0.86, 1.68), (0.86, 1.76), (0.79, 1.76), (0.78, 1.5), (0, 1.5)], 28)]
    m += [ring(IRON, 0.83, 0.025, 0, y, 0, 28, 6) for y in (0.4, 1.2)]
    m.append(lathe("leather #ffffff paint", [(0.785, 1.58), (0.3, 1.6), (0, 1.59)], 24))
    for i, a in enumerate((0.4, 1.1, 1.9, 3.4, 5.2)):
        L = 0.3 + 0.17 * (i * 2 % 5)
        m.append(tube("leather #ffffff paint", [(np.cos(a) * 0.8, 1.77, np.sin(a) * 0.8), (np.cos(a) * 0.87, 1.7, np.sin(a) * 0.87), (np.cos(a) * 0.835, 1.7 - L, np.sin(a) * 0.835)], [0.05, 0.045, 0.035], 6))
    m.append(rod(WOOD, (0.2, 1.3, 0.1), (0.75, 2.05, 0.35), 0.035, 7))
    return m


@model
def press():
    g, d = "steel #3f6b5e", "steel #2b3a36"
    m = [box(g, 1.9, 0.5, 1.5, 0, 0, 0, 0.05), box(g, 0.34, 2.1, 0.9, -0.72, 0.5, 0, 0.05), box(g, 0.34, 2.1, 0.9, 0.72, 0.5, 0, 0.05), box(g, 1.96, 0.62, 1.2, 0, 2.55, 0, 0.08)]
    m += [cyl(STEEL, 0.16, 1.0, 18, 0, 1.6, 0), box(d, 0.9, 0.24, 0.8, 0, 1.42, 0, 0.03), box(STEEL, 1.0, 0.16, 0.9, 0, 0.5, 0, 0.02)]
    m += [ring(RED, 0.36, 0.035, 0, 0, 0, 22, 7, "z").at(0, 2.86, 0.72)] + [rod(RED, (0, 2.86, 0.72), (0.35 * np.cos(a), 2.86 + 0.35 * np.sin(a), 0.72), 0.022, 6) for a in np.linspace(0, 2 * pi, 5, endpoint=False)]
    m += bolts(BRASS, [(x, y, 0.45) for x in (-0.72, 0.72) for y in (0.7, 1.3, 1.9, 2.4)], 0.04) + [lathe(BRASS, [(0, 0), (0.13, 0), (0.14, 0.03), (0.12, 0.05)], 16).turn("x", pi / 2).at(-0.55, 2.86, 0.61), lathe("plaster #ffffff", [(0, 0), (0.115, 0)], 16).turn("x", pi / 2).at(-0.55, 2.86, 0.645)]
    m += [tube(STEEL, [(0.95, 2.8, 0.2), (1.0, 2.2, 0.3), (0.95, 0.8, 0.3)], 0.035, 7)]
    return m


@model
def horse():
    b, r = "painted #e9e2d2", "painted #b3261e"
    prof = [(-0.62, 0.62), (-0.5, 0.5), (0.3, 0.48), (0.42, 0.62), (0.62, 0.98), (0.8, 0.95), (0.84, 1.06), (0.62, 1.26), (0.5, 1.36), (0.44, 1.24), (0.3, 0.92), (0.1, 0.8), (-0.45, 0.82), (-0.6, 0.78)]
    m = [cut(b, prof, 0.3, 0.08).turn("y", -pi / 2)]
    for sx in (-1, 1):
        for z, k in ((0.32, 0.42), (-0.42, -0.42)):
            m.append(rod(b, (sx * 0.12, 0.58, z), (sx * 0.24, 0.12, z + k * 0.5), 0.065, 8, 0.04))
        a = np.linspace(-1.0, 1.0, 15)
        m.append(tube(r, [(sx * 0.26, 0.92 - np.cos(t) * 0.88, np.sin(t) * 0.95) for t in a], 0.035, 7))
        m.append(ball("steel #15120f", 0.028, sx * 0.155, 1.12, 0.6, 7))
    m += [rod(r, (-0.26, 0.12, z), (0.26, 0.12, z), 0.025, 7) for z in (-0.55, 0.52)]
    m += [pillow("leather #8a4a22", 0.36, 0.12, 0.42, 0, 0.78, -0.12, 9, 0.6), rod(WOOD, (-0.24, 1.1, 0.5), (0.24, 1.1, 0.5), 0.022, 7)]
    m += [pillow("velvet #6a3b20", 0.1, 0.26, 0.16, 0, 0.95 + i * 0.1, 0.24 + i * 0.075, 7, 0.9) for i in range(4)]
    m.append(tube("velvet #6a3b20", [(0, 0.76, -0.6), (0, 0.7, -0.78), (0, 0.4, -0.8)], [0.05, 0.07, 0.02], 7))
    return m


@model
def toybox():
    m = [box("plaster #c98f55", 1.36, 0.72, 0.96, 0, 0.0, 0, 0.012)]
    for s, a in ((-1, 0.5), (1, 0.35)):
        m.append(box("plaster #d8a066", 1.34, 0.015, 0.46, 0, 0, 0, 0.004).at(0, 0, s * 0.23).turn("x", s * a * 1.4).at(0, 0.73, s * 0.48))
    m += [box("plaster #b3261e", 1.37, 0.2, 0.97, 0, 0.26, 0, 0.013)]
    r = np.random.default_rng(3)
    for i in range(9):
        x, z = r.uniform(-0.5, 0.5), r.uniform(-0.3, 0.3)
        c = ["#c4433c", "#2f7f77", "#d9a52c", "#4a6fa5"][i % 4]
        m.append(ball(f"leather {c}", 0.13, x, 0.62 + r.uniform(0, 0.06), z, 9) if i % 2 else box(f"painted {c}", 0.2, 0.2, 0.2, 0, 0.62, 0, 0.02).turn("y", r.uniform(0, 1.5)).at(x, 0, z))
    m.append(pillow("velvet #b07a42", 0.3, 0.3, 0.28, 0.2, 0.7, 0.0, 9, 0.95))
    m += [pillow("velvet #b07a42", 0.12, 0.12, 0.07, 0.2 + s * 0.12, 0.93, 0, 6, 0.95) for s in (-1, 1)]
    return m


# --- The theatre


@model
def seats():
    c = "velvet #8f2430 paint"
    m = []
    for i in range(4):
        x = -1.1 + i * 0.73
        m += [pillow(c, 0.6, 0.14, 0.5, x, 0.36, 0.04, 6, 0.4), pillow(c, 0.6, 0.6, 0.14, x, 0.42, -0.24, 6, 0.4), pillow("planks #6d4a30", 0.62, 0.66, 0.06, x, 0.4, -0.31, 4, 0.3)]
    for i in range(5):
        x = -1.465 + i * 0.7325
        m += [box(IRON, 0.05, 0.6, 0.42, x, 0, -0.06, 0.015), pillow("planks #8a6040", 0.09, 0.06, 0.46, x, 0.6, -0.04, 5, 0.4), ball(BRASS, 0.03, x, 0.42, 0.16, 4)]
    return m


@model
def curtain():
    m = [folds(3.0, 6.5, 0.17, 7, "velvet #8f2430 paint", 3, 0.94, 0.03, 44, 7)]
    hem = folds(3.02, 0.34, 0.18, 7, "velvet #d0a24a", 3, 1.0, 0.05, 44, 1)
    m += [hem, rod(BRASS, (-1.5, 6.62, 0), (1.5, 6.62, 0), 0.05, 9)] + [ring(BRASS, 0.075, 0.012, x, 6.58, 0, 12, 5, "x") for x in np.linspace(-1.4, 1.4, 11)]
    return m


@model
def chandelier():
    m = [rod(BRASS, (0, 1.75, 0), (0, 2.9, 0), 0.02, 6), lathe(BRASS, [(0, 0.55), (0.1, 0.6), (0.16, 0.75), (0.07, 0.9), (0.06, 1.2), (0.12, 1.3), (0.05, 1.42), (0.04, 1.76), (0, 1.78)], 16)]
    for tier, (R, y, n) in enumerate([(1.15, 0.85, 12), (0.68, 1.3, 8)]):
        m.append(ring(BRASS, R, 0.025, 0, y, 0, 36, 6))
        for i in range(n):
            a = i / n * 2 * pi
            c, s = np.cos(a), np.sin(a)
            m.append(tube(BRASS, [(0.08 * c, y + 0.1, 0.08 * s), (R * 0.5 * c, y - 0.12, R * 0.5 * s), (R * c, y, R * s)], 0.014, 5))
            m += [lathe(BRASS, [(0.02, 0), (0.06, 0.05), (0.02, 0.05)], 8, R * c, y, R * s), cyl("plaster #f5ecd8", 0.022, 0.14, 7, R * c, y + 0.05, R * s), lathe("plaster #ffdf9a glow", [(0, 0), (0.02, 0.03), (0.012, 0.07), (0, 0.1)], 6, R * c, y + 0.19, R * s)]
            for k in range(3):
                t = (k + 0.5) / 3 / n * 2 * pi + a
                q = y - 0.12 - 0.06 * np.sin((k + 0.5) / 3 * pi)
                m.append(lathe("tiles #dfe9ee metal", [(0, -0.05), (0.022, 0), (0, 0.035)], 5, R * np.cos(t), q, R * np.sin(t)))
    m.append(lathe("tiles #dfe9ee metal", [(0, 0.3), (0.1, 0.42), (0.07, 0.52), (0, 0.56)], 8))
    return m


@model
def flat():
    r = np.random.default_rng(3)
    m = [box("canvas #8fb0b8 paint", 2.7, 3.7, 0.05, 0, 0.05, 0.02, 0.01)]
    m += [box(WOOD, 0.1, 3.8, 0.06, s * 1.33, 0, -0.03, 0.01, "v") for s in (-1, 1)] + [box(WOOD, 2.6, 0.1, 0.06, 0, y, -0.03, 0.01, "l") for y in (0.02, 1.9, 3.68)]
    # Painted hills and a castle, laid on in thin boards.
    hill = lambda y, a, f, c, z: cut(f"canvas {c}", [(-1.33, 0.08), (1.33, 0.08), *[(x, y + a * np.sin(x * f + y * 3)) for x in np.linspace(1.33, -1.33, 15)]], 0.012, 0.003).at(0, 0, z)
    m += [hill(1.7, 0.2, 2.1, "#6f8f7a", 0.05), hill(1.1, 0.16, 3.0, "#4f7350", 0.06), hill(0.5, 0.1, 4.2, "#39553a", 0.07)]
    c = [(-0.5, 1.4), (0.5, 1.4), (0.5, 2.6), (0.62, 2.6), (0.42, 3.1), (0.22, 2.6), (0.3, 2.6), (0.3, 2.3), (-0.1, 2.3), (-0.1, 2.9), (0.0, 2.9), (-0.24, 3.45), (-0.48, 2.9), (-0.38, 2.9), (-0.5, 2.0)]
    m.append(cut("canvas #b9a98c", c, 0.012, 0.003).at(0, 0, 0.055))
    m += [box("canvas #3a3026", 0.07, 0.16, 0.012, x, y, 0.066, 0.002) for x, y in ((-0.25, 2.55), (0.4, 2.35), (-0.3, 1.9), (0.1, 1.9))]
    m += [rod(WOOD, (s * 1.1, 1.9, -0.05), (s * 1.1, 0.02, -0.11), 0.03, 6) for s in (-1, 1)]
    del r
    return m


@model
def spotlight():
    d = "steel #23272a"
    m = [lathe(d, [(0, 0), (0.12, 0.0), (0.19, 0.06), (0.2, 0.42), (0.23, 0.44), (0.23, 0.5), (0.2, 0.5)], 18), lathe("plaster #ffe9b8 glow", [(0, 0.47), (0.195, 0.47)], 18)]
    m += [ring(d, 0.205, 0.012, 0, y, 0, 18, 5) for y in (0.14, 0.22, 0.3)]
    h = join(*m).turn("x", pi * 0.7).at(0, 0.45, 0.0)
    return [h, tube(d, [(-0.25, 0.4, 0), (-0.25, 0.72, 0), (0.25, 0.72, 0), (0.25, 0.4, 0)], 0.018, 6), rod(d, (0, 0.72, 0), (0, 0.95, 0), 0.025, 7)]


@model
def trunk():
    m = [box("leather #5b3a26", 1.36, 0.56, 0.8, 0, 0.02, 0, 0.02)]
    lid = sheet("leather #5b3a26", lambda u, v: ((u - 0.5) * 1.36, 0.58 + 0.24 * np.sin(v * pi), -0.4 * np.cos(v * pi)), 4, 10, 0.03)
    m += [lid] + [cut("leather #5b3a26", [(-0.4 * np.cos(t), 0.24 * np.sin(t)) for t in np.linspace(0, pi, 12)][::-1], 0.03).turn("y", pi / 2).at(s * 0.67, 0.58, 0) for s in (-1, 1)]
    for x in (-0.55, 0, 0.55):
        m += [box(BRASS, 0.07, 0.56, 0.83, x, 0.02, 0, 0.008), sheet(BRASS, lambda u, v, x=x: (x + (u - 0.5) * 0.07, 0.585 + 0.25 * np.sin(v * pi), -0.412 * np.cos(v * pi)), 1, 10, 0.03)]
    m += [box(BRASS, 0.18, 0.2, 0.03, 0, 0.48, 0.42, 0.01)] + [tube("leather #3a2417", [(s * 0.7, 0.38, -0.12), (s * 0.75, 0.32, 0), (s * 0.7, 0.38, 0.12)], 0.02, 6) for s in (-1, 1)]
    return m


@model
def piano():
    """A grand, on brass wheels."""
    b = "steel #1a1512"
    a = np.linspace(0, 1, 18)
    curve = [(-0.95, 0.72), (0.95, 0.72), (0.95, 0.2), *[(0.95 - 0.75 * t - 0.12 * np.sin(t * pi * 1.4), 0.2 - 1.1 * t + 0.28 * np.sin(t * pi * 2) * 0.5) for t in a[1:]], (-0.1, -1.02), (-0.7, -1.02), (-0.95, -0.85)]
    P = [(x, -z) for x, z in curve]
    body = cut(b, P, 0.3, 0.02).turn("x", -pi / 2).at(0, 0.82, 0)
    inner = cut("steel #c0913f metal", [(x * 0.92, y * 0.9 + 0.02) for x, y in P], 0.02, 0.004).turn("x", -pi / 2).at(0, 0.975, 0)
    lid = cut(b, P, 0.03, 0.01).at(0.95, 0, 0).turn("x", -pi / 2).turn("z", 0.62).at(-0.95, 1.0, 0)
    m = [body, inner, lid, rod(b, (0.5, 0.98, -0.1), (0.28, 1.84, -0.1), 0.012, 6)]
    m += [rod(STEEL, (x, 0.995, 0.35), (x * 0.65 - 0.2, 0.995, -0.8 + abs(x) * 0.2), 0.002, 3) for x in np.linspace(-0.8, 0.8, 22)]
    m += [box(b, 1.9, 0.05, 0.3, 0, 0.74, 0.84, 0.015), box(b, 1.9, 0.18, 0.04, 0, 0.8, 0.68, 0.01)]
    m += [box("tiles #f4efe2", 0.03, 0.025, 0.19, -0.8 + i * 0.0327, 0.79, 0.86, 0.003) for i in range(50)]
    m += [box("steel #0d0b0a", 0.016, 0.03, 0.11, -0.784 + i * 0.0327, 0.805, 0.815, 0.003) for i in range(49) if i % 7 not in (2, 6)]
    m += [cut(b, [(-0.4, 0), (0.4, 0), (0.36, 0.26), (-0.36, 0.26)], 0.02).turn("x", -0.25).at(0, 1.0, 0.45), *[box("plaster #f6f1e4", 0.2, 0.25, 0.006, s * 0.105, 1.01, 0.47, 0.002).turn("x", 0.0) for s in (-1, 1)]]
    for x, z in ((-0.78, 0.6), (0.78, 0.6), (-0.3, -0.75)):
        m += [lathe(b, [(0.05, 0.1), (0.04, 0.14), (0.05, 0.3), (0.085, 0.55), (0.06, 0.62), (0.09, 0.68)], 12, x, 0, z), cyl(BRASS, 0.055, 0.03, 14).turn("z", pi / 2).at(x + 0.015, 0.055, z)]
    m += [box(b, 0.24, 0.05, 0.1, 0, 0.12, 0.3, 0.01), rod(b, (-0.06, 0.15, 0.3), (-0.06, 0.68, 0.3), 0.015, 6), rod(b, (0.06, 0.15, 0.3), (0.06, 0.68, 0.3), 0.015, 6)] + [box(BRASS, 0.04, 0.015, 0.12, x, 0.1, 0.4, 0.005) for x in (-0.07, 0, 0.07)]
    return m


# --- The harbour


@model
def lifeboat():
    def hull(s):
        def f(u, v):
            z = (u - 0.5) * 3.9
            k = np.sqrt(np.clip(1 - (2 * u - 1) ** 2 * 0.97, 0, 1)) ** 0.8
            a = v * pi / 2
            return s * 0.72 * k * np.sin(a) ** 0.7, 0.95 - 0.75 * np.cos(a) * (0.35 + 0.65 * k) + 0.18 * (2 * u - 1) ** 2, z

        return f

    m = [sheet("painted #ece6d6", hull(s), 18, 8, 0.03) for s in (-1, 1)]
    for s in (-1, 1):
        g = [(s * 0.74 * np.sqrt(max(0, 1 - (2 * u - 1) ** 2 * 0.97)) ** 0.8, 0.97 + 0.18 * (2 * u - 1) ** 2, (u - 0.5) * 3.92) for u in np.linspace(0, 1, 19)]
        m.append(tube("planks #7b5638", g, 0.032, 6))
        m.append(tube(RED, [(x * 1.02, y - 0.14, z) for x, y, z in g], 0.022, 5))
    m += [box("planks #a87a4e", 1.3 * np.sqrt(1 - (z / 2) ** 2) ** 0.8, 0.035, 0.24, 0, 0.78, z, 0.008) for z in (-1.0, 0, 1.0)]
    m += [box("steel #59635f", 0.1, 0.5, 0.5, s * 0.0, -0.1, z, 0.02) for s in (0,) for z in (-1.1, 1.1)]
    m += [rod(WOOD, (-0.2, 0.86, -1.5), (-0.1, 0.9, 1.4), 0.024, 6), rod(WOOD, (0.15, 0.86, -1.4), (0.2, 0.9, 1.5), 0.024, 6)]
    return m


@model
def funnel():
    m = [lathe("steel #ffffff paint", [(1.02, 0), (1.05, 0.1), (0.98, 0.14), (0.95, 3.1)], 28), lathe("steel #1d1f21", [(0.952, 3.1), (0.95, 4.1), (1.02, 4.14), (1.02, 4.24), (0.88, 4.24), (0.86, 3.6), (0, 3.6)], 28), lathe("steel #ece6d6", [(0.962, 2.2), (0.96, 2.75)], 28)]
    m += [ring(IRON, 0.97, 0.03, 0, y, 0, 28, 6) for y in (1.0, 2.2, 2.75, 3.5)]
    m += [tube(BRASS, [(0.3, 0, 1.05), (0.3, 3.8, 1.02), (0.3, 4.1, 1.12)], 0.06, 9), lathe(BRASS, [(0.05, 0), (0.1, 0.03), (0.1, 0.22), (0.03, 0.26), (0, 0.26)], 10, 0.3, 4.05, 1.14)]
    m += [rod(IRON, (-0.24, y, 1.03), (0.04, y, 1.03), 0.012, 5) for y in np.arange(0.4, 4.0, 0.36)] + [rod(IRON, (x, 0.2, 1.03), (x, 4.0, 1.01), 0.015, 5) for x in (-0.24, 0.04)]
    return m


@model
def mast():
    m = [rod("planks #b98a5a", (0, 0, 0), (0, 9, 0), 0.15, 12, 0.07), rod("planks #b98a5a", (-0.1, 6.8, 0), (0.1, 6.8, 0), 0.03, 8)]
    m += [ring(IRON, 0.155 - y * 0.008, 0.02, 0, y, 0, 14, 5) for y in (0.3, 1.8, 5.2, 7.0)]
    m += [cyl("steel #ece6d6", 0.5, 0.05, 16, 0, 5.4, 0), ring("steel #ece6d6", 0.5, 0.02, 0, 5.95, 0, 20, 5)] + around(8, 0.5, lambda: rod("steel #ece6d6", (0, 0, 0), (0, 0.55, 0), 0.012, 5), 5.42)
    boom = rod("planks #b98a5a", (0.1, 1.5, 0), (-3.4, 3.4, 0), 0.08, 9, 0.05)
    m += [boom, rod("canvas #c9b58a", (0, 7.6, 0), (-3.3, 3.4, 0), 0.018, 5), rod("canvas #c9b58a", (-3.3, 3.4, 0), (-3.3, 1.2, 0), 0.016, 5), join(ring(IRON, 0.09, 0.022, 0, 0, 0, 12, 6, "z"), ball(IRON, 0.08, 0, 0.08, 0, 7)).at(-3.3, 1.05, 0)]
    for s in (-1, 1):
        for z in (-0.8, 0.8):
            m.append(rod("canvas #8f7f60", (0, 7.2, 0), (s * 0.85, 0.02, z), 0.014, 4))
    return m


@model
def vent():
    m = [lathe("steel #ece6d6", [(0.2, 0), (0.22, 0.04), (0.15, 0.08), (0.15, 0.95)], 16)]
    m.append(tube("steel #ece6d6", [(0, 0.95, 0), (0, 1.15, 0.02), (0, 1.3, 0.12), (0, 1.34, 0.28)], [0.15, 0.18, 0.25, 0.32], 16, cap=False))
    m += [lathe(RED, [(0, 0), (0.29, 0.0)], 18).turn("x", pi / 2).at(0, 1.33, 0.2), ring("steel #ece6d6", 0.32, 0.02, 0, 0, 0, 18, 5, "z").at(0, 1.34, 0.29)]
    return m


@model
def drum():
    m = [lathe("rust #ffffff", [(0, 0), (0.33, 0), (0.35, 0.02), (0.345, 0.32), (0.365, 0.34), (0.345, 0.36), (0.345, 0.64), (0.365, 0.66), (0.345, 0.68), (0.35, 0.98), (0.33, 1.0), (0.32, 0.97), (0, 0.97)], 22), cyl(BRASS, 0.04, 0.03, 8, 0.2, 0.97, 0)]
    m.append(sheet("steel #d9a52c", lambda u, v: (0.352 * np.cos(u * 1.2 + 1), 0.42 + v * 0.18, 0.352 * np.sin(u * 1.2 + 1)), 8, 1, 0.006))
    return m


@model
def bollard():
    return [lathe(IRON, [(0.28, 0), (0.28, 0.05), (0.18, 0.1), (0.17, 0.42), (0.26, 0.5), (0.27, 0.58), (0.2, 0.66), (0, 0.69)], 18), *[ring("canvas #c9b58a", 0.2, 0.032, 0, 0.18 + i * 0.062, 0, 20, 6) for i in range(3)]]


@model
def winch():
    g = "steel #3f6b5e"
    m = [box(g, 1.5, 0.1, 0.95, 0, 0, 0, 0.02)] + [cut(g, [(-0.4, 0), (0.4, 0), (0.18, 0.75), (-0.18, 0.75)], 0.08).turn("y", pi / 2).at(s * 0.6, 0.1, 0) for s in (-1, 1)]
    m += [cyl(IRON, 0.16, 1.1, 14).turn("z", pi / 2).at(0.55, 0.55, 0)] + [ring("canvas #c9b58a", 0.19 + 0.045 * (i % 2), 0.03, -0.42 + i * 0.06, 0.55, 0, 18, 5, "x") for i in range(15)]
    m += [ring(IRON, 0.36, 0.03, 0.72, 0.55, 0, 20, 6, "x"), rod(WOOD, (0.74, 0.88, 0), (0.95, 0.88, 0), 0.025, 7)] + [rod(IRON, (0.72, 0.55, 0), (0.72, 0.55 + 0.35 * np.cos(a), 0.35 * np.sin(a)), 0.02, 5) for a in (0, 2.1, 4.2)]
    return m


@model
def coil():
    m = []
    for k in range(5):
        R = 0.48 - (k % 2) * 0.03
        m.append(ring("canvas #c9b58a", R, 0.05, 0.01 * (k % 3), 0.05 + k * 0.085, 0, 26, 7))
        m.append(ring("canvas #bfa877", R - 0.1, 0.05, 0, 0.05 + k * 0.085, 0.01, 24, 7))
    m.append(tube("canvas #c9b58a", [(0.4, 0.44, 0.2), (0.55, 0.3, 0.3), (0.62, 0.05, 0.36), (0.75, 0.05, 0.5)], 0.048, 7))
    return m


@model
def bow():
    """The Marigold's bow: from x 0 (joins the hull) to a point at x 7."""
    def side(s):
        def f(u, v):
            x = u * 6.6 + v * 1.1 * u
            k = np.sqrt(np.clip(1 - u**2.1, 0, 1))
            wide = 5.8 * k * (0.55 + 0.45 * v)
            return x, -2.4 + v * (5.2 + 0.9 * u * u), s * wide

        return f

    m = [sheet("steel #2b2f33", side(s), 14, 8, 0.06) for s in (-1, 1)]
    m += [sheet("steel #7d2f28", lambda u, v, s=s: tuple(np.array(side(s)(u, v * 0.22)) * np.array([1.002, 1, 1.01])[:, None, None]), 14, 2, 0.07) for s in (-1, 1)]
    for s in (-1, 1):
        x, y, z = side(s)(np.linspace(0, 1, 15), np.ones(15))
        p = np.stack([x, y, z], 1)
        m += [tube("planks #7b5638", p + (0, 0.04, 0), 0.08, 7), tube("steel #ece6d6", p + (0, 0.95, 0), 0.03, 6)] + [rod("steel #ece6d6", a, a + (0, 0.95, 0), 0.025, 5) for a in p[::2]]
    # Anchor.
    a = [rod(IRON, (0, 0, 0), (0, 1.1, 0), 0.06, 8), tube(IRON, [(-0.45, 0.35, 0), (-0.25, 0.05, 0), (0, -0.04, 0), (0.25, 0.05, 0), (0.45, 0.35, 0)], 0.06, 8), rod(IRON, (-0.25, 0.95, 0), (0.25, 0.95, 0), 0.04, 7), ring(IRON, 0.12, 0.025, 0, 1.22, 0, 14, 5, "z")]
    m.append(join(*a).turn("y", 0.55).at(4.0, 0.2, 4.6))
    # Name plate dots.
    m.append(box(BRASS, 1.6, 0.26, 0.04, 0, 0, 0, 0.02).turn("y", 0.5).at(2.6, 1.6, 5.32))
    return m


# --- The fireworks shop


@model
def rockets():
    m = [box("crate #8a6040", 1.16, 0.06, 0.7, 0, 0, 0, 0.012, "l"), box("crate #8a6040", 1.16, 0.06, 0.34, 0, 0.72, -0.1, 0.012, "l")]
    m += [box("crate #8a6040", 0.05, 1.2, 0.06, s * 0.55, 0, -0.24, 0.01, "v") for s in (-1, 1)] + [box("crate #8a6040", 0.05, 0.75, 0.06, s * 0.55, 0, 0.05, 0.01, "v") for s in (-1, 1)]
    pal = ["#c4433c", "#d9a52c", "#2f7f77", "#3d4f9b", "#d86a94"]
    for i in range(12):
        x = -0.46 + (i % 6) * 0.184
        z = -0.17 + (i // 6) * 0.14
        c = pal[(i * 3) % 5]
        r = [rod(WOOD, (0, -0.6, -0.04), (0, 0.5, -0.04), 0.01, 5), cyl(f"plaster {c}", 0.055, 0.42, 12, 0, 0.1, 0), lathe(f"plaster {pal[(i + 1) % 5]}", [(0.07, 0.5), (0.068, 0.52), (0, 0.7)], 12), lathe("plaster #f2e6c4", [(0.0565, 0.24), (0.0565, 0.3)], 12), tube("canvas #6d6253", [(0, 0.1, 0), (0.01, 0.03, 0.01), (0.03, -0.02, 0.03)], 0.006, 4)]
        m.append(join(*r).turn("x", -0.08).at(x, 0.72, z))
    return m


@model
def mortar():
    m = [box("crate #6d4a30", 0.86, 0.3, 0.86, 0, 0, 0, 0.02, "l"), lathe("steel #2f3438", [(0.24, 0.1), (0.24, 1.14), (0.28, 1.16), (0.28, 1.22), (0.2, 1.22), (0.19, 0.7), (0, 0.7)], 20)]
    m += [ring(BRASS, 0.25, 0.02, 0, y, 0, 20, 5) for y in (0.45, 0.85)]
    m += [ball("plaster #c4433c", 0.19, 0, 0.98, 0, 12), ring("plaster #f2e6c4", 0.185, 0.012, 0, 1.17, 0, 18, 4), tube("canvas #efe6d0", [(0, 1.35, 0), (0.05, 1.42, 0.02), (0.14, 1.4, 0.05), (0.2, 1.3, 0.08)], 0.012, 5)]
    m += [rod(IRON, (sx * 0.36, 0.3, sz * 0.36), (sx * 0.2, 0.75, sz * 0.2), 0.02, 5) for sx in (-1, 1) for sz in (-1, 1)]
    return m


@model
def lantern():
    P = [(0.12, 0.0), (0.16, 0.03), (0.34, 0.2), (0.38, 0.36), (0.34, 0.52), (0.16, 0.7), (0.12, 0.73)]
    m = [lathe("plaster #ff7a50 glow paint", P, 20, sharp=80)]
    for i in range(10):
        a = i / 10 * 2 * pi
        m.append(tube("crate #5d3f28", [(np.cos(a) * r * 1.01, y, np.sin(a) * r * 1.01) for r, y in P], 0.006, 4))
    m += [cyl("steel #2c2018", 0.13, 0.04, 14, 0, -0.03, 0), cyl("steel #2c2018", 0.13, 0.04, 14, 0, 0.72, 0), rod("canvas #3a2417", (0, 0.76, 0), (0, 1.0, 0), 0.008, 4)]
    m += [rod("velvet #b3261e", (0.02 * np.cos(a), -0.02, 0.02 * np.sin(a)), (0.03 * np.cos(a), -0.24, 0.03 * np.sin(a)), 0.006, 4) for a in np.linspace(0, 6.28, 7)[:-1]]
    return m


@model
def stall():
    m = planks("crate #a87f55", 2.9, 0.9, 0.96, 4, 0.04, seed=3)
    m += [box("crate #8a6040", 2.86, 0.86, 0.04, 0, 0.08, 0.42, 0.01, "v")] + [box("crate #6d4a30", 0.08, 2.5 + (z < 0) * 0.3, 0.08, s * 1.42, 0, z, 0.012, "v") for s in (-1, 1) for z in (-0.6, 0.6)]

    def top(u, v):
        return (u - 0.5) * 3.1, 2.76 - 0.4 * v - 0.1 * np.sin(v * pi) - 0.02 * np.cos(u * 40), -0.72 + 1.6 * v

    s = sheet("canvas #ffffff paint", top, 30, 6, 0.012)
    s.col = s.col * np.where((np.floor(s.v[:, 0] / 0.31 + 50) % 2)[:, None] > 0, 1.0, np.array([[3.0, 3.0, 3.0]]))
    m.append(s)
    m += [cut("canvas #ffffff paint", [(-0.155, 0.12), (0.155, 0.12), (0.155, 0), (0.08, -0.07), (-0.08, -0.07), (-0.155, 0)], 0.012, 0.002).at(-1.4 + i * 0.311, 2.26, 0.88) for i in range(10)]
    for i in range(7):
        c = ["#c4433c", "#d9a52c", "#2f7f77"][i % 3]
        m.append(cyl(f"plaster {c}", 0.08, 0.3, 10, -1.2 + i * 0.4, 1.0, 0.1 * (-1) ** i))
    return m


# --- The tower


@model
def mixer():
    m = [box("steel #d9a52c", 0.9, 0.08, 1.4, 0, 0.3, 0, 0.02)]
    drum = lathe("steel #d9a52c", [(0.18, -0.45), (0.42, -0.25), (0.52, 0.05), (0.46, 0.3), (0.28, 0.62), (0.31, 0.64), (0.27, 0.66), (0.22, 0.6), (0.38, 0.2), (0, 0.1)], 22)
    m += [join(drum, ring(IRON, 0.53, 0.03, 0, 0.04, 0, 26, 5), rough(cyl("concrete #a7a297", 0.33, 0.1, 14, 0, 0.18, 0), 0.03, 8)).turn("x", 0.75).at(0, 1.05, 0.1)]
    m += [cut("steel #d9a52c", [(-0.4, 0), (0.4, 0), (0.07, 0.8), (-0.07, 0.8)], 0.06).turn("y", pi / 2).at(s * 0.56, 0.32, 0) for s in (-1, 1)]
    m += [join(ring("leather #2a2a2a", 0.22, 0.07, seg=20, sides=8, ax="x"), cyl(STEEL, 0.13, 0.08, 12).turn("z", pi / 2).at(0.04, 0, 0)).at(s * 0.5, 0.28, -0.6) for s in (-1, 1)]
    m += [box(IRON, 0.5, 0.4, 0.45, 0, 0.38, -0.5, 0.03), box("steel #d9a52c", 0.07, 0.34, 0.07, 0, 0, 0.62, 0.01)]
    return m


@model
def reel():
    m = [cyl("crate #b98a5a", 0.78, 0.07, 26).turn("x", pi / 2).at(0, 0.8, z) for z in (-0.44, 0.37)]
    m += [ring(IRON, 0.78, 0.02, 0, 0.8, z, 28, 5, "z") for z in (-0.4, 0.41)]
    m += [ring("leather #2b2b2f", 0.46 + 0.06 * (i % 2), 0.045, 0, 0.8, -0.32 + i * 0.072, 26, 6, "z") for i in range(10)]
    m += bolts(IRON, [(0.55 * np.cos(a), 0.8 + 0.55 * np.sin(a), 0.44) for a in np.linspace(0, 6.28, 7)[:-1]], 0.03)
    return m


@model
def bricks():
    r = np.random.default_rng(1)
    m = planks("crate #a87f55", 1.2, 0.9, 0.08, 5, 0.03, "z", 0.05, 3) + [box("crate #8a6040", 1.2, 0.08, 0.09, 0, 0, z, 0.008, "l") for z in (-0.38, 0, 0.38)]
    for y in range(6):
        for i in range(5):
            for k in range(3):
                if y == 5 and r.random() < 0.45:
                    continue
                b = box("concrete #b0583a", 0.215, 0.115, 0.27, 0, 0, 0, 0.01).turn("y", r.normal(0, 0.03))
                b.col *= r.uniform(0.75, 1.15)
                m.append(b.at(-0.45 + i * 0.225, 0.115 + y * 0.122, -0.29 + k * 0.29))
    return m


@model
def timber():
    r = np.random.default_rng(2)
    m = [box("crate #8a6040", 0.09, 0.08, 1.0, x, 0, 0, 0.01, "l") for x in (-1.1, 0, 1.1)]
    for y in range(6):
        for k in range(5):
            b = box("crate #dcb588", 2.95 + r.uniform(-0.1, 0.05), 0.09, 0.18, r.normal(0, 0.03), 0.09 + y * 0.1, -0.39 + k * 0.195, 0.008, "l")
            b.uv += r.uniform(0, 1, 2)
            b.col *= r.uniform(0.75, 1.1)
            m.append(b)
    m += [tube(STEEL, [(x, 0.08, -0.5), (x, 0.7, -0.5), (x, 0.7, 0.5), (x, 0.08, 0.5)], 0.008, 4) for x in (-0.8, 0.8)]
    return m


@model
def privy():
    b = "painted #3e78a8"
    m = [box(b, 1.06, 2.1, 1.06, 0, 0.08, 0, 0.03, "v"), box("painted #2f5f88", 1.1, 0.1, 1.1, 0, 0, 0, 0.02), box("painted #e9e6da", 0.74, 1.76, 0.04, 0, 0.18, 0.545, 0.02, "v")]
    m += [sheet("painted #e9e6da", lambda u, v: ((u - 0.5) * 1.16, 2.18 + 0.12 * np.sin(u * pi), (v - 0.5) * 1.16), 10, 1, 0.04), box(IRON, 0.12, 0.05, 0.03, 0.28, 1.05, 0.575, 0.01), cut("steel #20303a", [(0.08 * np.cos(a), 0.11 * np.sin(a)) for a in np.linspace(0, 6.28, 14)[:-1]], 0.02, 0.004).at(0, 1.62, 0.565)]
    m.append(cyl("steel #8f9698", 0.05, 0.4, 9, -0.4, 2.15, -0.4))
    return m


@model
def hook():
    y = "steel #d9a52c"
    m = [box(y, 0.3, 0.42, 0.2, 0, 0.62, 0, 0.04), cyl(STEEL, 0.14, 0.24, 16).turn("x", pi / 2).at(0, 0.86, -0.12), rod(STEEL, (0, 0.62, 0), (0, 0.45, 0), 0.04, 8)]
    a = np.linspace(pi / 2, -pi, 15)
    m.append(tube(STEEL, [(0, 0.46, 0), *[(0.17 * np.cos(t), 0.22 + 0.17 * np.sin(t), 0) for t in a]], [0.04] * 8 + list(np.linspace(0.055, 0.015, 8)), 9))
    m += [rod(IRON, (s * 0.07, 1.0, 0), (s * 0.07, 3.7, 0), 0.012, 5) for s in (-1, 1)]
    return m


@model
def lift():
    y = "steel #d9a52c"
    m = [box("steel #6b7672", 2.6, 0.08, 2.8, 0, 0.16, 0, 0.02)] + [rod(y, (sx * 1.24, 0.24, sz * 1.34), (sx * 1.24, 1.2, sz * 1.34), 0.035, 7) for sx in (-1, 1) for sz in (-1, 1)]
    m += [rod(y, (-1.24, h, s * 1.34), (1.24, h, s * 1.34), 0.025, 6) for s in (-1, 1) for h in (0.7, 1.18)]
    return m


@model
def helicopter():
    r, d = "steel #c22a22", "steel #23272a"
    m = [pillow(r, 1.7, 1.6, 3.2, 0, 0.5, 0.6, 18, 0.85), pillow("steel #6f8f9c metal", 1.5, 1.1, 1.5, 0, 0.72, 1.55, 14, 0.9)]
    m += [tube(r, [(0, 1.5, -0.6), (0, 1.6, -2.4), (0, 1.75, -4.6)], [0.42, 0.24, 0.13], 14), cut(r, [(-0.4, 0), (0.25, 0), (0.0, 1.0), (-0.3, 1.0)], 0.07).turn("y", pi / 2).at(0, 1.6, -4.7), box(r, 1.5, 0.05, 0.36, 0, 1.68, -4.0, 0.02)]
    m += [cyl(d, 0.12, 0.5, 12, 0, 2.05, 0.4), box(r, 0.7, 0.3, 1.2, 0, 1.95, 0.3, 0.1)]
    for s in (-1, 1):
        m += [tube(d, [(s * 0.8, 0.02, -0.9), (s * 0.8, 0.0, 1.6), (s * 0.8, 0.18, 2.1)], 0.045, 7), rod(d, (s * 0.8, 0.02, -0.3), (s * 0.5, 0.65, -0.1), 0.035, 6), rod(d, (s * 0.8, 0.02, 1.2), (s * 0.5, 0.65, 1.1), 0.035, 6), box("steel #ece6d6", 0.04, 0.3, 1.8, s * 0.83, 1.15, 0.4, 0.02)]
    m += [rod(d, (0, 0.6, 0.3), (0, -6.4, 0.3), 0.02, 5)]
    return m


@model
def rotor():
    d = "steel #23272a"
    return [cyl(d, 0.16, 0.12, 12), box(d, 9.0, 0.03, 0.26, 0, 0.05, 0, 0.01), box(d, 0.26, 0.03, 9.0, 0, 0.05, 0, 0.01)]


@model
def bucket_big():
    m = [lathe("steel #d8662a", [(0, 0), (0.62, 0.0), (0.72, 0.08), (0.95, 1.3), (1.0, 1.34), (1.0, 1.42), (0.92, 1.42), (0.88, 1.1), (0, 1.1)], 24), ring(IRON, 0.96, 0.03, 0, 1.4, 0, 28, 6)]
    m += [rod(IRON, (0.95 * np.cos(a), 1.4, 0.95 * np.sin(a)), (0, 2.7, 0), 0.014, 5) for a in (0.3, 1.87, 3.44, 5.0)] + [ring(IRON, 0.1, 0.02, 0, 2.78, 0, 12, 5, "z")]
    return m


# --- The railway


@model
def loco():
    """The Night Mail's engine. Rails at y 0, cab at the back (-z), 1.4 floor."""
    g, d, r = "steel #1f4a3f", "steel #1d2022", "steel #a02a22"
    m = [cyl(g, 1.05, 5.6, 28).turn("x", pi / 2).at(0, 2.5, -1.2), cyl(d, 1.08, 0.95, 28).turn("x", pi / 2).at(0, 2.5, 4.4 - 0.0)]
    m += [lathe(d, [(0, 0), (0.92, 0), (1.0, 0.05), (0.98, 0.1), (0.8, 0.15), (0, 0.17)], 26).turn("x", pi / 2).at(0, 2.5, 5.33), ring(BRASS, 0.45, 0.02, 0, 2.5, 5.52, 22, 6, "z"), box(BRASS, 0.5, 0.05, 0.03, 0, 2.48, 5.52, 0.01)]
    m += [ring(BRASS, 1.065, 0.022, 0, 2.5, z, 30, 6, "z") for z in (-0.9, 0.5, 1.9, 3.3, 4.38)]
    m += [box(d, 3.1, 0.1, 9.0, 0, 1.32, 1.0, 0.02), box(r, 3.14, 0.16, 9.04, 0, 1.2, 1.0, 0.02), box(d, 1.1, 0.5, 8.4, 0, 0.72, 0.9, 0.03)]
    # Chimney, dome, bell, whistle, lamp.
    m += [lathe(d, [(0.4, 3.42), (0.3, 3.55), (0.27, 4.3), (0.36, 4.42), (0.42, 4.6), (0.42, 4.7), (0.3, 4.7), (0.28, 4.3)], 22, 0, 0, 4.6), lathe(BRASS, [(0.46, 3.4), (0.38, 3.52), (0.36, 3.9), (0.26, 4.1), (0, 4.18)], 22, 0, 0, 2.4), lathe(BRASS, [(0.2, 0), (0.17, 0.05), (0.12, 0.12), (0.1, 0.24), (0, 0.28)], 14, 0, 3.72, 1.0), tube(IRON, [(-0.24, 3.45, 1.0), (-0.24, 3.98, 1.0), (0, 4.06, 1.0), (0.24, 3.98, 1.0), (0.24, 3.45, 1.0)], 0.025, 6)]
    m += [lathe(BRASS, [(0, 0), (0.16, 0.02), (0.25, 0.16), (0.26, 0.3), (0.23, 0.3)], 18).turn("x", pi / 2).at(0, 3.72, 5.1), lathe("plaster #fff0c4 glow", [(0, 0.0), (0.225, 0.0)], 18).turn("x", pi / 2).at(0, 3.72, 5.38)]
    # Buffers and cowcatcher.
    m += [box(r, 2.7, 0.44, 0.16, 0, 0.9, 5.6, 0.02)] + [join(cyl(IRON, 0.09, 0.34, 10), cyl(IRON, 0.2, 0.05, 14, 0, 0.34, 0)).turn("x", pi / 2).at(s * 0.9, 1.12, 5.66) for s in (-1, 1)]
    m += [rod(d, (x, 0.95, 5.65), (x * 0.45, 0.12, 6.4), 0.04, 6) for x in np.linspace(-1.2, 1.2, 9)]
    # Cab.
    m += [box(g, 0.08, 1.35, 2.5, s * 1.55, 1.4, -2.7, 0.02) for s in (-1, 1)] + [box(g, 0.08, 1.5, 0.16, s * 1.55, 2.7, z, 0.02) for s in (-1, 1) for z in (-3.85, -1.52)]
    m += [sheet(d, lambda u, v: ((u - 0.5) * 3.6, 4.2 + 0.3 * np.sin(u * pi), -4.4 + v * 3.2), 14, 2, 0.07)]
    for s in (-1, 1):
        m += [box(g, 0.44, 2.8, 0.1, s * 1.33, 1.4, -1.46, 0.02), box(BRASS, 0.03, 0.05, 2.4, s * 1.6, 2.76, -2.7, 0.01)]
    m += [box(g, 2.2, 0.5, 0.1, 0, 3.8, -1.46, 0.02)]
    # Backhead: fire door open, gauges, pipes.
    m += [cyl(d, 1.0, 0.12, 26).turn("x", pi / 2).at(0, 2.5, -1.72), box(d, 1.6, 1.1, 0.2, 0, 1.4, -1.68, 0.04), ring(IRON, 0.36, 0.05, 0, 2.0, -1.8, 22, 6, "z"), lathe("plaster #ff7a22 glow", [(0, 0), (0.33, 0)], 20).turn("x", -pi / 2).at(0, 2.0, -1.8)]
    m += [join(lathe(BRASS, [(0, 0), (0.12, 0), (0.13, 0.04), (0.11, 0.05)], 14), lathe("plaster #ffffff", [(0, 0.045), (0.105, 0.045)], 14)).turn("x", -pi / 2).at(x, y, -1.8) for x, y in ((-0.5, 2.9), (0, 3.1), (0.5, 2.9))]
    m += [tube(BRASS, [(-0.75, 1.6, -1.85), (-0.8, 2.6, -1.9), (-0.5, 2.75, -1.85)], 0.025, 7), tube(BRASS, [(0.75, 1.6, -1.85), (0.8, 2.6, -1.9), (0.5, 2.75, -1.85)], 0.025, 7), rod(RED, (0.2, 2.65, -1.86), (0.6, 2.5, -1.95), 0.022, 7)]
    # Driving wheels, rods, cylinders.
    for s in (-1, 1):
        for z, R in ((-1.0, 0.86), (1.0, 0.86), (3.0, 0.86), (4.9, 0.5)):
            w = [ring(STEEL, R - 0.05, 0.07, seg=32, sides=8, ax="x"), ring(r, R - 0.13, 0.05, seg=32, sides=6, ax="x"), cyl(r, 0.18, 0.18, 14).turn("z", pi / 2).at(0.09, 0, 0)]
            w += [rod(r, (0, 0, 0), (0, (R - 0.12) * np.cos(a), (R - 0.12) * np.sin(a)), 0.035, 5) for a in np.linspace(0, 2 * pi, 12)[:-1]]
            m.append(join(*w).at(s * 0.98, R, z))
        m += [box(STEEL, 0.06, 0.13, 4.2, s * 1.2, 0.62, 1.0, 0.02), cyl(d, 0.32, 0.9, 18).turn("x", pi / 2).at(s * 1.2, 0.9, 4.0), rod(STEEL, (s * 1.24, 0.9, 4.0), (s * 1.24, 0.72, 1.0), 0.05, 7), tube(BRASS, [(s * 0.95, 3.0, -1.5), (s * 1.02, 3.0, 2.0), (s * 0.95, 2.9, 4.2)], 0.035, 7)]
    return [join(*m).at(0, 0, -1.6)]


@model
def bogie():
    d = "steel #23272a"
    m = [box(d, 1.3, 0.2, 1.9, 0, 0.42, 0, 0.03)]
    for s in (-1, 1):
        m += [box(d, 0.12, 0.26, 2.2, s * 0.78, 0.36, 0, 0.03)]
        for z in (-0.7, 0.7):
            m += [join(ring(STEEL, 0.32, 0.05, seg=22, sides=6, ax="x"), cyl(d, 0.3, 0.05, 18).turn("z", pi / 2).at(0.025, 0, 0), cyl(STEEL, 0.07, 0.14, 10).turn("z", pi / 2).at(0.07, 0, 0)).at(s * 0.72, 0.37, z)]
            m += [ring(STEEL, 0.07, 0.014, s * 0.78, 0.64 + i * 0.035, z * 0.4, 12, 4) for i in range(4)]
    return m


@model
def pine():
    m = [rod("bark #a08a70", (0, 0, 0), (0, 8.6, 0), 0.24, 9, 0.03)]
    rng = np.random.default_rng(5)
    y = 1.8
    while y < 8.5:
        k = (8.9 - y) / 7.2
        n = 7
        for i in range(n):
            a = i / n * 2 * pi + y * 2.1 + rng.uniform(-0.2, 0.2)
            L = 1.75 * k * rng.uniform(0.8, 1.1) + 0.15
            c, s = np.cos(a), np.sin(a)
            side = np.array([-s, 0, c])
            for q in range(2):
                t = 0.38 * k + 0.12
                r0, r1 = np.array([0, y + 0.1, 0]), np.array([c * L, y - 0.42 * L + rng.uniform(-0.05, 0.05), s * L])
                mid = (r0 + r1) / 2 + (0, 0.12, 0)
                up = np.array([0, 0.1 * (1 - 2 * q), 0])
                V = [r0, mid + side * t + up * 0.5 - (0, 0.1, 0), r1, mid - side * t + up * 0.5 - (0, 0.1, 0), mid + (0, 0.1, 0)]
                N = np.array([c * 0.4, 0.8, s * 0.4])
                mm = Mesh(V, [N] * 5, [(0, 0), (0.3, 0.3), (0.6, 0), (0.3, -0.3), (0.3, 0)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 4), (2, 1, 4), (3, 2, 4), (0, 3, 4)] if q == 0 else [], "forest #4a6b48")
                mm.col *= rng.uniform(0.6, 1.2)
                if q == 0:
                    m.append(mm)
        y += 0.36 + 0.2 * k
    return m


@model
def logs():
    r = np.random.default_rng(4)
    m = []
    for x, y, R in [(-0.62, 0.28, 0.27), (0.0, 0.28, 0.28), (0.62, 0.28, 0.27), (-0.31, 0.78, 0.26), (0.31, 0.79, 0.27), (0, 1.24, 0.2)]:
        L = 2.7 + r.uniform(-0.1, 0.1)
        b = rough(rod("bark #a08a70", (-L / 2, 0, 0), (L / 2, 0, 0), R, 14), 0.02, 4, int(x * 10))
        e = [lathe("crate #d8b383", [(0, 0), (R * 0.96, 0)], 14).turn("z", -s * pi / 2).at(s * (L / 2 + 0.004), 0, 0) for s in (-1, 1)]
        m.append(join(b, *e).at(0, y, x))
    m += [tube(IRON, [(x, 0.02, -0.92), (x, 0.7, -0.75), (x, 1.46, 0), (x, 0.7, 0.75), (x, 0.02, 0.92)], 0.02, 5) for x in (-0.8, 0.8)]
    return m


@model
def signal():
    m = [rod("painted #e9e6da", (0, 0, 0), (0, 4.6, 0), 0.08, 9, 0.05), box(RED, 1.1, 0.2, 0.03, 0.45, 4.1, 0.06, 0.01), box("painted #ffffff", 0.14, 0.2, 0.034, 0.75, 4.1, 0.06, 0.01), lathe("plaster #ff4a3a glow", [(0, 0), (0.08, 0)], 12).turn("x", pi / 2).at(-0.05, 4.2, 0.12)]
    return m


@model
def luggage():
    m = []
    for i, (x, y, z, w, h, d, c, a) in enumerate([(-0.2, 0, 0, 0.95, 0.42, 0.62, "#8a4a22", 0.05), (0.5, 0, 0.05, 0.3, 0.7, 0.6, "#3a4f45", -0.1), (-0.25, 0.43, 0, 0.7, 0.28, 0.5, "#6b2f2a", -0.2), (-0.2, 0.72, 0.02, 0.5, 0.22, 0.36, "#b78a3a", 0.3)]):
        b = [box(f"leather {c}", w, h, d, 0, 0, 0, 0.035)]
        b += [box("leather #3a2417", 0.04, h + 0.012, d + 0.012, s * w * 0.28, -0.006, 0, 0.01) for s in (-1, 1)] + [tube("leather #3a2417", [(-0.08, h * 0.6, d / 2), (-0.06, h * 0.6 + 0.02, d / 2 + 0.05), (0.06, h * 0.6 + 0.02, d / 2 + 0.05), (0.08, h * 0.6, d / 2)], 0.012, 5)]
        b += [box(BRASS, 0.05, 0.05, 0.05, sx * w / 2.02, h - 0.045, sz * d / 2.02, 0.01).at(-sx * 0.02, 0, -sz * 0.02) for sx in (-1, 1) for sz in (-1, 1)]
        m.append(join(*b).turn("y", a).at(x, y, z))
    return m


@model
def coal():
    r = np.random.default_rng(2)
    m = [rough(pillow("asphalt #6a6a70", 2.0, 0.8, 2.0, 0, -0.1, 0, 12, 0.8), 0.12, 3)]
    for i in range(70):
        a, q = r.uniform(0, 6.28), r.uniform(0, 0.9) ** 0.6
        s = r.uniform(0.1, 0.24)
        y = 0.68 * (1 - q**2.2) - 0.03
        b = lathe("asphalt #4c4c52", [(0, -s * 0.5), (s * 0.5, -s * 0.2), (s * 0.45, s * 0.25), (0, s * 0.45)], 5, sharp=5).turn("x", r.uniform(0, 3)).turn("y", r.uniform(0, 6))
        m.append(b.at(np.cos(a) * q * 0.95, max(0.03, y), np.sin(a) * q * 0.95))
    return m


@model
def lens():
    """The lighthouse lamp: rings of prisms in a brass cage."""
    P = []
    for i in range(9):
        y = 0.15 + i * 0.2
        R = 0.62 - abs(i - 4) ** 1.6 * 0.035
        P += [(R - 0.07, y), (R + 0.03, y + 0.1), (R - 0.07, y + 0.2)]
    m = [lathe("tiles #cfe6ea metal", P, 24, sharp=10)]
    m += [rod(BRASS, (0.66 * np.cos(a), 0.05, 0.66 * np.sin(a)), (0.66 * np.cos(a), 2.0, 0.66 * np.sin(a)), 0.02, 6) for a in np.linspace(0, 2 * pi, 9)[:-1]]
    m += [lathe(BRASS, [(0, 0), (0.7, 0), (0.7, 0.08), (0.6, 0.12)], 24), lathe(BRASS, [(0.6, 1.94), (0.7, 1.98), (0.7, 2.05), (0.3, 2.25), (0, 2.3)], 24)]
    return m


@model
def cupola():
    c = "steel #3d5a52"
    m = [lathe(c, [(2.5, 0), (2.45, 0.1), (2.2, 0.55), (1.6, 1.15), (0.9, 1.55), (0.3, 1.75), (0.28, 2.0), (0.4, 2.1), (0.4, 2.25), (0.15, 2.4), (0.04, 2.5), (0.03, 3.6), (0, 3.62)], 28)]
    m += [tube(c, [(r * np.cos(a), y + 0.02, r * np.sin(a)) for r, y in [(2.45, 0.1), (2.2, 0.55), (1.6, 1.15), (0.9, 1.55), (0.3, 1.75)]], 0.035, 5) for a in np.linspace(0, 2 * pi, 13)[:-1]]
    rail = [ring("steel #33403c", 4.05, 0.03, 0, y - 3.4, 0, 48, 6) for y in (0.5, 0.95)] + around(16, 4.05, lambda: rod("steel #33403c", (0, 0, 0), (0, 0.95, 0), 0.025, 5), -3.4)
    return m + rail


@model
def brazier():
    a = np.linspace(0, 2 * pi, 11)[:-1]
    m = [rod(IRON, (0.12 * np.cos(t), 0.5, 0.12 * np.sin(t)), (0.36 * np.cos(t), 0, 0.36 * np.sin(t)), 0.025, 6) for t in (0.5, 2.6, 4.7)]
    m += [lathe(IRON, [(0, 0.44), (0.14, 0.46), (0.22, 0.56)], 14), ring(IRON, 0.24, 0.02, 0, 0.6, 0, 20, 5), ring(IRON, 0.34, 0.025, 0, 0.88, 0, 22, 6)] + [rod(IRON, (0.22 * np.cos(t), 0.56, 0.22 * np.sin(t)), (0.35 * np.cos(t), 0.96, 0.35 * np.sin(t)), 0.016, 5) for t in a]
    m += [rod("bark #6d5a48", (0.2 * np.cos(t), 0.58, 0.2 * np.sin(t)), (-0.1 * np.cos(t + 0.6), 0.95, -0.12 * np.sin(t + 0.4)), 0.05, 7) for t in (0.2, 1.5, 2.7, 4.0, 5.2)]
    m.append(rough(ball("asphalt #ff5a1a glow", 0.2, 0, 0.5, 0, 9, 0.8), 0.04, 7))
    return m


# --- For show


@model
def sign():
    m = [box("painted #2f4a3f", 3.1, 0.72, 0.06, 0, 0.03, 0, 0.02, "l")] + [box(BRASS, 3.16, 0.04, 0.09, 0, y, 0, 0.01) for y in (0, 0.74)] + [box(BRASS, 0.04, 0.78, 0.09, s * 1.56, 0, 0, 0.01) for s in (-1, 1)]
    return m


@model
def awning():
    def top(u, v):
        return (u - 0.5) * 3.6, 0.82 - 0.62 * v + 0.05 * np.sin(v * pi), -0.55 + 1.3 * v

    s = sheet("canvas #ffffff paint", top, 36, 5, 0.012)
    s.col = s.col * np.where((np.floor(s.v[:, 0] / 0.3 + 60) % 2)[:, None] > 0, 1.0, np.array([[2.6, 2.6, 2.6]]))
    m = [s] + [cut("canvas #ffffff paint", [(-0.15, 0.1), (0.15, 0.1), (0.15, 0), (0.07, -0.09), (-0.07, -0.09), (-0.15, 0)], 0.012, 0.002).at(-1.65 + i * 0.3, 0.12, 0.76) for i in range(12)]
    m += [rod(IRON, (s * 1.75, 0.15, -0.5), (s * 1.75, 0.22, 0.74), 0.018, 6) for s in (-1, 1)] + [rod(IRON, (-1.78, 0.22, 0.74), (1.78, 0.22, 0.74), 0.016, 6)]
    return m


@model
def bunting():
    x = np.linspace(-3, 3, 17)
    dip = lambda t: 0.45 - 0.4 * (1 - (t / 3) ** 2)
    m = [tube("canvas #d8ceb8", [(t, dip(t), 0) for t in x], 0.008, 4)]
    pal = ["#c4433c", "#e9dfc6", "#2f7f77", "#d9a52c"]
    for i in range(14):
        t = -2.75 + i * 0.423
        m.append(cut(f"canvas {pal[i % 4]}", [(-0.15, 0), (0.15, 0), (0.02, -0.32)], 0.008, 0.001).turn("x", 0.15 * (-1) ** i).at(t, dip(t), 0))
    return m


@model
def poster():
    m = [box(BRASS, 0.9, 1.3, 0.04, 0, 0, 0, 0.012), box("plaster #efe2c0", 0.8, 1.2, 0.02, 0, 0.05, 0.02, 0.003), box("plaster #8f2430", 0.72, 0.5, 0.01, 0, 0.62, 0.032, 0.002)]
    m += [cut("plaster #f0c860", [(0.2 * np.cos(a) * (1 if i % 2 else 0.5), 0.2 * np.sin(a) * (1 if i % 2 else 0.5)) for i, a in enumerate(np.linspace(0, 2 * pi, 17)[:-1])], 0.008, 0.001).at(0, 0.88, 0.04)] + [box("plaster #3a2a20", w, 0.035, 0.008, 0, y, 0.032, 0.001) for w, y in ((0.6, 0.5), (0.44, 0.4), (0.55, 0.3), (0.3, 0.2))]
    return m


@model
def pipe():
    return [rod("steel #4e5a57", (0, 0, 0), (0, 4, 0), 0.055, 10)] + [ring("steel #4e5a57", 0.065, 0.014, 0, y, 0, 14, 5) for y in (0.4, 1.8, 3.4)]


@model
def clock():
    m = [lathe(IRON, [(0, 0), (0.58, 0), (0.6, 0.06), (0.55, 0.12), (0.52, 0.08)], 28).turn("x", pi / 2).at(0, 0.6, 0), lathe("plaster #fff2d0 glow", [(0, 0.05), (0.53, 0.05)], 28).turn("x", pi / 2).at(0, 0.6, 0)]
    m += [box(IRON, 0.03, 0.09, 0.01, 0, 0.4, 0, 0.002).turn("z", i * pi / 6).at(0, 0.6, 0.07) for i in range(12)] + [box(IRON, 0.035, 0.42, 0.012, 0, 0, 0, 0.004).turn("z", -0.6).at(0, 0.6, 0.075), box(IRON, 0.045, 0.28, 0.012, 0, 0, 0, 0.004).turn("z", 1.2).at(0, 0.6, 0.085)]
    return m


@model
def wheel_():
    """A hand wheel on a pipe, turned by the jet."""
    m = [ring(RED, 0.46, 0.045, 0, 0, 0, 28, 8, "z"), lathe(BRASS, [(0.1, -0.05), (0.1, 0.05), (0.06, 0.09), (0, 0.09)], 12).turn("x", pi / 2)]
    m += [rod(RED, (0, 0, 0), (0.44 * np.cos(a), 0.44 * np.sin(a), 0), 0.03, 6) for a in np.linspace(0, 2 * pi, 6)[:-1]]
    return m


@model
def valve():
    m = [rod(IRON, (0, 0, -0.06), (0, 0, -0.35), 0.05, 9), box(IRON, 0.3, 0.3, 0.3, 0, -0.15, -0.5, 0.05), rod(STEEL, (0, -2.2, -0.5), (0, 1.9, -0.5), 0.07, 10)]
    return m + [ring(IRON, 0.08, 0.03, 0, y, -0.5, 14, 6) for y in (-0.4, 0.4)]


@model
def foam():
    m = [lathe(RED, [(0, 0), (0.2, 0), (0.22, 0.03), (0.22, 0.55), (0.18, 0.68), (0.06, 0.73), (0.06, 0.8), (0, 0.8)], 20), lathe("plaster #f2e6c4", [(0.224, 0.2), (0.224, 0.42)], 20), tube("leather #23272a", [(0.05, 0.78, 0), (0.2, 0.82, 0.05), (0.3, 0.6, 0.08), (0.27, 0.25, 0.08)], 0.022, 7), box(BRASS, 0.05, 0.05, 0.2, 0, 0.8, 0.02, 0.01)]
    return m


@model
def door():
    """A leaf one metre wide and one tall, hinge at x 0; the game stretches it."""
    c = "painted #ffffff paint"
    m = [box(c, 1.0, 1.0, 0.07, 0.5, 0, 0, 0.004, "v")]
    for s in (-1, 1):
        m += [box(c, 0.32, 0.36, 0.02, x, y, s * 0.036, 0.008, "v") for x in (0.27, 0.73) for y in (0.08, 0.54)]
        m += [ball(BRASS, 0.03, 0.92, 0.44, s * 0.07, 7, 0.6), box(BRASS, 0.06, 0.1, 0.01, 0.92, 0.4, s * 0.038, 0.002)]
    return m


# --- Loose things


@model
def loaf():
    return [loaf_mesh(0).at(0, -0.085, 0)]


@model
def basket():
    w = "canvas #c08f52"
    m = [lathe(w, [(0.22, -0.2), (0.26, -0.18), (0.34, 0.1), (0.31, 0.1), (0.24, -0.16), (0, -0.16)], 22)] + [ring("canvas #a97a42", 0.265 + (y + 0.18) * 0.27, 0.014, 0, y, 0, 26, 5) for y in np.arange(-0.17, 0.1, 0.045)]
    m += [tube("canvas #a97a42", [(-0.33, 0.08, 0), (-0.26, 0.3, 0), (0, 0.4, 0), (0.26, 0.3, 0), (0.33, 0.08, 0)], 0.02, 6)]
    m += [loaf_mesh(k % 3).turn("z", 0.5 * (-1) ** k).turn("y", k * 1.1).at(0.1 * np.cos(k * 2.0), -0.02, 0.1 * np.sin(k * 2.0)) for k in range(5)]
    return m


@model
def ball_():
    m = []
    for i, c in enumerate(["#ffffff", "#e9dfc6"] * 3):
        a0 = i * pi / 3
        m.append(sheet(f"leather {c} paint", lambda u, v, a0=a0: (0.3 * np.sin(v * pi) * np.cos(a0 + u * pi / 3), 0.3 * np.cos(v * pi), 0.3 * np.sin(v * pi) * np.sin(a0 + u * pi / 3)), 5, 12, 0.004))
        m[-1].surf[:, 1] = 2 if i % 2 == 0 else 0
    return m


@model
def blockling():
    m = block()
    return [join(*m).size(0.28).at(0, -0.196, 0)]


@model
def bucket():
    return [lathe(STEEL, [(0, -0.18), (0.15, -0.18), (0.16, -0.16), (0.22, 0.16), (0.235, 0.17), (0.22, 0.18), (0.205, 0.16), (0.14, -0.15), (0, -0.15)], 18), tube(IRON, [(-0.22, 0.15, 0), (-0.16, 0.32, 0.03), (0, 0.38, 0.04), (0.16, 0.32, 0.03), (0.22, 0.15, 0)], 0.01, 5)]


@model
def hat():
    return [lathe("velvet #211d22", [(0.24, -0.1), (0.25, -0.09), (0.13, -0.085), (0.125, 0.16), (0.14, 0.17), (0, 0.175)], 20), lathe("velvet #8f2430", [(0.133, -0.08), (0.131, -0.03)], 20)]


@model
def bottle():
    return [lathe("tiles #2f5a3c", [(0, -0.16), (0.055, -0.16), (0.06, -0.15), (0.06, 0.02), (0.02, 0.09), (0.02, 0.16), (0.025, 0.165), (0.025, 0.18), (0, 0.18)], 14), lathe("plaster #e9dfc6", [(0.0615, -0.12), (0.0615, -0.02)], 14)]


@model
def buoy():
    m = [ring("canvas #ece6d6", 0.24, 0.085, 0, 0, 0, 28, 10, "z")]
    m += [tube("canvas #c22a22", [(0.24 * np.cos(a0 + t), 0.24 * np.sin(a0 + t), 0) for t in np.linspace(0, 0.6, 6)], 0.09, 10) for a0 in np.arange(4) * pi / 2 + 0.5]
    return m + [ring("canvas #c9b58a", 0.35, 0.012, 0, 0, 0, 28, 5, "z")]


@model
def helmet():
    return [pillow("steel #e0a52a", 0.32, 0.36, 0.38, 0, -0.18, 0, 14, 0.95), lathe("steel #e0a52a", [(0.15, -0.02), (0.24, -0.04), (0.24, -0.02), (0.15, 0.0)], 20).size(0.92, 1, 1.1), pillow("steel #e0a52a", 0.04, 0.08, 0.32, 0, 0.13, 0, 8, 0.6)]


@model
def cone():
    c = "leather #e0602a"
    return [box(c, 0.38, 0.03, 0.38, 0, -0.22, 0, 0.012), lathe(c, [(0.15, -0.19), (0.035, 0.26), (0.02, 0.26), (0.02, 0.2)], 16), lathe("plaster #ffffff", [(0.112, -0.03), (0.08, 0.1)], 16)]


@model
def pinecone():
    return [pillow("bark #a08a70", 0.16, 0.24, 0.16, 0, -0.12, 0, 9, 0.95)]


@model
def case():
    return [join(box("leather #8a4a22", 0.5, 0.34, 0.18, 0, -0.17, 0, 0.03), *[box("leather #3a2417", 0.035, 0.352, 0.192, s * 0.14, -0.176, 0, 0.006) for s in (-1, 1)], tube("leather #3a2417", [(-0.07, 0.17, 0), (-0.05, 0.21, 0), (0.05, 0.21, 0), (0.07, 0.17, 0)], 0.012, 6))]


# --- Fronts: windows and doors on the houses you can't go into


def pane_grid(w, h, nx, ny, look, z, bar=0.035):
    m = [box(look, bar, h, 0.04, -w / 2 + i * w / nx, 0, z, 0.006, "v") for i in range(nx + 1)]
    return m + [box(look, w + bar, bar, 0.04, 0, j * h / ny - bar / 2, z, 0.006, "l") for j in range(ny + 1)]


@model
def front_window():
    """On every house across the road, so kept light: eased edges only where the light catches."""
    f = "painted #e6e0d0"
    m = [box("tiles #ffcf8a glow", 0.98, 1.56, 0.02, 0, 0.02, 0.02, 0), box(f, 0.1, 1.7, 0.12, -0.54, 0, 0.05, 0, "v"), box(f, 0.1, 1.7, 0.12, 0.54, 0, 0.05, 0, "v"), box(f, 1.3, 0.12, 0.16, 0, 1.6, 0.06, 0.02, "l"), box("stone #b9ad9a", 1.36, 0.1, 0.26, 0, -0.08, 0.1, 0.02)]
    m += [box(f, 0.05, 1.6, 0.05, 0, 0.02, 0.05, 0, "v")] + [box(f, 0.98, 0.045, 0.05, 0, y, 0.05, 0) for y in (0.54, 1.07)]
    for s in (-1, 1):
        q = [box("painted #4f6f62", 0.5, 1.66, 0.04, 0, 0, 0, 0.01, "v")] + [box("painted #3d574c", 0.4, 0.05, 0.012, 0, 0.14 + i * 0.2, 0.024, 0) for i in range(8)]
        m.append(join(*q).at(s * 0.86, 0.0, 0.04))
    return m


@model
def front_door():
    m = [box("painted #5b2f28", 0.98, 2.3, 0.06, 0, 0, 0.03, 0.01, "v"), box("stone #b9ad9a", 0.16, 2.5, 0.2, -0.58, 0, 0.06, 0.02), box("stone #b9ad9a", 0.16, 2.5, 0.2, 0.58, 0, 0.06, 0.02), box("stone #b9ad9a", 1.4, 0.2, 0.26, 0, 2.44, 0.08, 0.02), box("stone #a89a86", 1.4, 0.14, 0.5, 0, 0, 0.2, 0.02)]
    m += [box("painted #6d3a31", 0.34, h, 0.03, s * 0.23, y, 0.065, 0.01, "v") for s in (-1, 1) for y, h in ((0.3, 0.75), (1.2, 0.85))] + [ball(BRASS, 0.035, 0.38, 1.05, 0.1, 8), ring(BRASS, 0.07, 0.012, 0, 1.55, 0.09, 14, 5, "z"), box("tiles #ffcf8a glow", 0.86, 0.22, 0.02, 0, 2.1, 0.07, 0.003)]
    return m


@model
def quoin():
    r = np.random.default_rng(1)
    m = []
    for i in range(9):
        a = i % 2
        m.append(rough(box("stone #b9ad9a", 0.46 if a else 0.3, 0.39, 0.3 if a else 0.46, 0.0, i * 0.4, 0.0, 0.03), 0.006, 5, i))
    del r
    return m


if __name__ == "__main__":
    out = sys.argv[1]
    want = sys.argv[2:] or list(K)
    done = {}
    for name in want:
        m = weld(fix(join(K[name]())))
        ao = shade(m, 40)
        done[name.replace("front_", "front:")] = (m, ao)
        print(f"{name:14s} {len(m.v):6d} v {len(m.t):6d} t  {np.ptp(m.v, 0).round(2)}  low {m.v[:, 1].min():.2f}", flush=True)
    write(out, done)
    print("all", sum(len(m.t) for m, _ in done.values()))

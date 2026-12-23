"""Everybody in Tidewick who breathes, ticks or squeaks.

  python people.py <out folder> [names]
"""

import json
import sys

import numpy as np
from field import cells, fbm, smooth
from kit import *
from props import BRASS, IRON, STEEL, ring, wheel
from sculpt import Clay, Rig, shape

SKIN = dict(juno="#9a6243", mimms="#e2b79b", constable="#c98f70", baker="#d9a584", nan="#c68b68", carter="#7a4a32", girl="#e0ae8e")


def build(cfg):
    """A person. Lengths come from a few numbers so everyone shares one set of bones and movements."""
    H = cfg.get("tall", 1.4)
    k = H / 1.4
    g = cfg.get("girth", 1.0)
    hs = cfg.get("head", 1.0)
    leg = cfg.get("leg", 1.0)
    skin = rgb(SKIN[cfg["name"]])
    hip, knee, ank = 0.63 * k * leg, 0.35 * k * leg, 0.085 * k
    sh, neck = hip + 0.36 * k, hip + 0.4 * k
    sx = 0.125 * k * (0.75 + 0.25 * g)
    hd = neck + 0.045 * k
    A = np.radians(28)
    L1, L2 = 0.2 * k, 0.185 * k
    el = np.array([sx + np.sin(A) * L1 + 0.02 * k, sh - np.cos(A) * L1, -0.005])
    wr = el + np.array([np.sin(A) * L2, -np.cos(A) * L2, 0.02 * k])
    hx = 0.068 * k * (0.7 + 0.3 * g)
    B = {
        "hips": (None, (0, hip, 0), (0, hip + 0.12 * k, 0)),
        "chest": ("hips", (0, hip + 0.14 * k, 0), (0, sh, 0)),
        "head": ("chest", (0, neck, 0), (0, neck + 0.28 * k * hs, 0)),
    }
    for s, n in ((1, "L"), (-1, "R")):
        m = lambda p: (p[0] * s, p[1], p[2])
        B[f"arm{n}"] = ("chest", m((sx, sh, 0)), m(el))
        B[f"fore{n}"] = (f"arm{n}", m(el), m(wr))
        B[f"hand{n}"] = (f"fore{n}", m(wr), m(wr + np.array([0.03, -0.075, 0.01]) * k))
        B[f"thigh{n}"] = ("hips", m((hx, hip, 0)), m((hx, knee, 0)))
        B[f"shin{n}"] = (f"thigh{n}", m((hx, knee, 0)), m((hx, ank, 0)))
        B[f"foot{n}"] = (f"shin{n}", m((hx, ank, 0)), m((hx, 0.03 * k, 0.12 * k)))
    c = np.array([0, hd + 0.135 * k * hs, 0.012 * k])
    e = k * hs
    eye = c + np.array([0.046, 0.0, 0.093]) * e
    B["eyes"] = ("head", tuple(c + np.array([0, 0.0, 0.09]) * e), tuple(c + np.array([0, 0.0, 0.14]) * e))
    B["lids"] = ("head", tuple(eye * [0, 1, 1]), tuple(eye * [0, 1, 1] + np.array([0, 0, 0.03 * k])))
    B["tail"] = ("hips", (0, hip + 0.02 * k, -0.06 * k), (0, hip - 0.2 * k, -0.09 * k))
    rig = Rig(B)

    # --- Head
    old = cfg.get("old", 0)
    jaw = cfg.get("jaw", 1.0)
    f = Clay()
    f.egg(c + np.array([0, 0.03, -0.012]) * e, np.array([0.104, 0.115, 0.115]) * e)
    f.egg(c + np.array([0, -0.045, 0.02]) * e, np.array([0.084 * jaw, 0.083, 0.086]) * e, k=0.05 * e)
    f.egg(c + np.array([0, -0.103, 0.056]) * e, np.array([0.034 * jaw, 0.026, 0.032]) * e, k=0.045 * e)
    f.egg(c + np.array([0.052, -0.038, 0.066]) * e, np.array([0.036, 0.032, 0.03]) * e, k=0.035 * e, both=True)
    f.egg(c + np.array([0.047, 0.0, 0.108]) * e, np.array([0.03, 0.021, 0.022]) * e, k=0.025 * e, cut=True, both=True)
    f.cone(c + np.array([0.02, 0.031, 0.096]) * e, c + np.array([0.07, 0.03, 0.078]) * e, 0.013 * e, 0.008 * e, k=0.02 * e, both=True)
    n = cfg.get("nose", 1.0)
    f.cone(c + np.array([0, 0.012, 0.096]) * e, c + np.array([0, -0.024 - 0.006 * n, 0.108 + 0.018 * n]) * e, 0.0095 * e, 0.0125 * e * n**0.5, k=0.018 * e)
    f.egg(c + np.array([0.0105, -0.031, 0.105]) * e, np.array([0.008, 0.007, 0.009]) * e * n**0.4, k=0.009 * e, both=True)
    # Lips: two soft rolls with a crease between.
    f.egg(c + np.array([0, -0.0585, 0.0995]) * e, np.array([0.024, 0.0065, 0.0095]) * e, k=0.008 * e)
    f.egg(c + np.array([0, -0.0725, 0.0965]) * e, np.array([0.02, 0.0075, 0.0095]) * e, k=0.008 * e)
    f.cone(c + np.array([-0.026, -0.0635, 0.103]) * e, c + np.array([0.026, -0.0635, 0.103]) * e, 0.0022 * e, 0.0022 * e, k=0.004 * e, cut=True)
    f.egg(c + np.array([0.107, -0.008, -0.008]) * e, np.array([0.012, 0.03, 0.02]) * e, (0, 20, -8), k=0.01 * e, both=True)
    f.egg(c + np.array([0.116, -0.004, 0.0]) * e, np.array([0.006, 0.019, 0.011]) * e, (0, 20, -8), k=0.006 * e, cut=True, both=True)
    f.cone((0, neck - 0.03 * k, -0.004), c + np.array([0, -0.06, -0.02]) * e, 0.04 * k * (0.8 + 0.2 * g), 0.043 * e, k=0.03 * e)
    if old:
        f.bumps(lambda p: 0.0016 * e * old * np.sin((p[:, 1] - c[1]) * 420 / e + 5 * fbm(p * 22 / e, 2, 3)) * smooth(0.02, 0.05, p[:, 1] - c[1]) * (p[:, 2] > c[2] + 0.05 * e))

    def face(v, nrm):
        q = (v - c) / e
        col = np.tile(skin, (len(v), 1))
        col *= (1 + 0.07 * fbm(q * 9, 3, 2))[:, None]
        blush = np.exp(-(((np.abs(q[:, 0]) - 0.055) / 0.026) ** 2 + ((q[:, 1] + 0.036) / 0.024) ** 2)) * (q[:, 2] > 0.03)
        tip = np.exp(-((q[:, 0] / 0.02) ** 2 + ((q[:, 1] + 0.03) / 0.018) ** 2)) * (q[:, 2] > 0.1)
        warm = skin * np.array([1.25, 0.62, 0.55])
        t = np.clip(0.5 * blush + 0.45 * tip, 0, 0.7)[:, None]
        col = col * (1 - t) + warm * t
        lip = np.exp(-(((q[:, 0]) / 0.024) ** 4 + ((q[:, 1] + 0.0655) / 0.0115) ** 4)) * (q[:, 2] > 0.08)
        col = col * (1 - 0.75 * lip[:, None]) + skin * np.array([0.95, 0.42, 0.4]) * 0.75 * lip[:, None]
        sock = np.exp(-(((np.abs(q[:, 0]) - 0.046) / 0.03) ** 2 + ((q[:, 1]) / 0.022) ** 2)) * (q[:, 2] > 0.05)
        return col * (1 - 0.28 * sock)[:, None]

    head = rig.fixed(shape(f, 0.0042 * k, cfg.get("face", 3400), "skin", None, 0.16, face), "head")
    # Eyes that look, lids that close.
    r = 0.0235 * e
    for s in (1, -1):
        b = ball(r, 2)
        paint(b, "smooth", "#f3efe8", 0.3)
        b = b.move(*(eye * [s, 1, 1] - [0, 0, 0.007 * e]))
        q = (b.v - (eye * [s, 1, 1] - [0, 0, 0.007 * e])) / r
        b2 = lathe([(0.52, 0.86), (0.5, 0.875), (0.25, 0.98), (0.0, 1.03)], "smooth", cfg.get("iris", "#4a2f1a"), 18, 0.3).scale(r).turn(np.pi / 2, "x").move(*(eye * [s, 1, 1] - [0, 0, 0.007 * e]))
        b3 = lathe([(0.27, 0.985), (0.2, 1.035), (0, 1.06)], "smooth", "#050505", 14, 0.3).scale(r).turn(np.pi / 2, "x").move(*(eye * [s, 1, 1] - [0, 0, 0.007 * e]))
        rig.fixed(join([b, b2, b3]), "eyes")
        lid = ball(r * 1.13, 2)
        keep = lid.v[lid.t].mean(1)
        lid.t = lid.t[(keep[:, 1] > r * 0.36) & (keep[:, 2] > -r * 0.5)]
        paint(lid, "skin", skin * 0.86, 0.16)
        rig.fixed(lid.move(*(eye * [s, 1, 1] - [0, 0, 0.007 * e])), "lids")
        low = ball(r * 1.09, 2)
        keep = low.v[low.t].mean(1)
        low.t = low.t[(keep[:, 1] < -r * 0.52) & (keep[:, 2] > -r * 0.5)]
        paint(low, "skin", skin * 0.9, 0.16)
        rig.fixed(low.move(*(eye * [s, 1, 1] - [0, 0, 0.007 * e])), "head")
        # Brow.
        w = [(0.018, 0.036, 0.113), (0.045, 0.045, 0.107), (0.074, 0.034, 0.088)]
        rig.fixed(tube([c + np.array([x * s, y, z]) * e for x, y, z in w], np.array([0.0052, 0.0062, 0.0028]) * e * cfg.get("brow", 1), "rope", cfg.get("hairc", "#2a1a12"), 6, 0.08), "head")

    hair(rig, cfg, c, e, k)

    # --- Hands
    for s, nme in ((1, "L"), (-1, "R")):
        h = Clay()
        d = np.array([0.42 * s, -0.9, 0.12])
        d /= np.linalg.norm(d)
        w = wr * [s, 1, 1]
        side = np.array([0, 0, 1.0])
        h.egg(w + d * 0.034 * k, np.array([0.014, 0.032, 0.025]) * k, (0, 0, 25 * s), k=0.012 * k)
        for i in range(4):
            a = w + d * 0.055 * k + side * (i - 1.4) * 0.0125 * k
            b = a + (d + [-0.25 * s, 0, 0]) * 0.036 * k * (1 - 0.09 * abs(i - 1.3))
            h.cone(a, b, 0.0077 * k, 0.0065 * k, k=0.005 * k)
        h.cone(w + d * 0.02 * k + side * 0.02 * k, w + d * 0.048 * k + side * 0.042 * k, 0.0095 * k, 0.0075 * k, k=0.01 * k)
        h.cone(w - d * 0.03 * k, w + d * 0.01 * k, 0.017 * k, 0.0165 * k, k=0.012 * k)
        rig.fixed(shape(h, 0.0032 * k, 620, "skin", skin * (0.98 if not cfg.get("gloves") else 1), 0.16), f"hand{nme}")

    clothes(rig, cfg, locals())
    return rig.out()


def hair(rig, cfg, c, e, k):
    st, col = cfg.get("hair", "short"), cfg.get("hairc", "#2a1a12")
    strand = lambda p, amp, dens: amp * e * (0.6 * np.sin(np.arctan2(p[:, 0], p[:, 2] - c[2]) * dens + 4 * fbm((p - c) / e * 7, 2, 3)) + 0.5 * fbm((p - c) / e * np.array([26, 5, 26]), 3, 5))
    f = Clay()
    if st in ("bob", "plaits"):
        f.egg(c + np.array([0, 0.034, -0.016]) * e, np.array([0.124, 0.124, 0.131]) * e)
        low = -0.085 if st == "bob" else -0.03
        f.cone(c + np.array([0.092, 0.01, 0.0]) * e, c + np.array([0.1, low, 0.018]) * e, 0.036 * e, 0.027 * e, k=0.04 * e, both=True)
        f.egg(c + np.array([0, -0.04, -0.07]) * e, np.array([0.108, 0.075, 0.062]) * e, k=0.05 * e)
        # The face, left open below a fringe.
        f.egg(c + np.array([0.0, -0.052, 0.12]) * e, np.array([0.083, 0.093, 0.085]) * e, k=0.012 * e, cut=True)
        f.cone(c + np.array([-0.07, 0.062, 0.098]) * e, c + np.array([0.075, 0.05, 0.094]) * e, 0.024 * e, 0.021 * e, k=0.02 * e)
        f.bumps(lambda p: strand(p, 0.0032, 34))
        rig.fixed(shape(f, 0.0045 * k, 3000, "rope", col, 0.14), "head")
        rig.fixed(join([lathe([(0.0, 0), (0.012, 0.0), (0.012, 0.004), (0, 0.005)], "smooth", "#d9a02c", 12).scale(e).turn(np.pi / 2, "z").turn(np.pi, "y").move(*(c + np.array([0.116, 0.045, 0.055]) * e))]), "head")
        if st == "plaits":
            for s in (1, -1):
                p = [c + np.array([s * (0.105 + 0.012 * i ** 0.5), -0.04 - 0.028 * i, -0.01 + 0.004 * i]) * e for i in range(8)]
                rig.fixed(tube(p, [0.02 * e * (1 + 0.22 * (-1) ** i) * (1 - 0.05 * i) for i in range(8)], "rope", col, 9, 0.1), "head")
    elif st == "short":
        f.egg(c + np.array([0, 0.038, -0.018]) * e, np.array([0.113, 0.117, 0.124]) * e)
        f.egg(c + np.array([0, -0.045, 0.1]) * e, np.array([0.12, 0.105, 0.108]) * e, k=0.014 * e, cut=True)
        f.egg(c + np.array([0, -0.115, -0.02]) * e, np.array([0.14, 0.07, 0.16]) * e, k=0.02 * e, cut=True)
        f.bumps(lambda p: strand(p, 0.003, 30))
        rig.fixed(shape(f, 0.0045 * k, 1500, "rope", col, 0.14), "head")
    elif st == "bun":
        f.egg(c + np.array([0, 0.036, -0.02]) * e, np.array([0.115, 0.118, 0.125]) * e)
        f.egg(c + np.array([0, -0.05, 0.105]) * e, np.array([0.105, 0.108, 0.1]) * e, k=0.012 * e, cut=True)
        f.egg(c + np.array([0, -0.12, 0.0]) * e, np.array([0.14, 0.06, 0.16]) * e, k=0.02 * e, cut=True)
        f.egg(c + np.array([0, 0.1, -0.105]) * e, np.array([0.05, 0.048, 0.048]) * e, k=0.015 * e)
        f.bumps(lambda p: strand(p, 0.0028, 30))
        rig.fixed(shape(f, 0.0045 * k, 1800, "rope", col, 0.14), "head")
    elif st == "fringe":
        # Bald on top, wool round the ears.
        for s in (1, -1):
            f.egg(c + np.array([s * 0.1, -0.005, -0.045]) * e, np.array([0.024, 0.045, 0.052]) * e, k=0.02 * e)
        f.egg(c + np.array([0, -0.02, -0.108]) * e, np.array([0.08, 0.036, 0.02]) * e, k=0.03 * e)
        f.bumps(lambda p: strand(p, 0.004, 40))
        rig.fixed(shape(f, 0.0045 * k, 900, "rope", col, 0.1), "head")
    if cfg.get("tache"):
        t = cfg["tache"]
        for s in (1, -1):
            p = [c + np.array([s * x, y, z]) * e for x, y, z in ((0.002, -0.047, 0.116), (0.026, -0.05, 0.112), (0.05, -0.055 + 0.01 * t, 0.096), (0.07 + 0.012 * t, -0.044 + 0.022 * t, 0.082), (0.076 + 0.012 * t, -0.03 + 0.03 * t, 0.08))]
            rig.fixed(tube(p, np.array([0.008, 0.0095, 0.0075, 0.004, 0.0012]) * e, "rope", col, 8, 0.09), "head")
    hat = cfg.get("hat")
    top = c + np.array([0, 0.095, -0.016]) * e
    if hat == "boater":
        m = lathe([(0.0, 0.0), (0.112, 0.0), (0.112, 0.0), (0.186, -0.004), (0.188, 0.0), (0.186, 0.004), (0.116, 0.008), (0.116, 0.008), (0.112, 0.066), (0.108, 0.072), (0.108, 0.072), (0, 0.074)], "rope", "#e3c98a", 32, 0.12)
        b = lathe([(0.1165, 0.01), (0.1155, 0.036)], "linen", "#7a1f28", 32, 0.1)
        rig.fixed(join([m, b]).scale(e).turn(-0.08, "x").move(*(top - np.array([0, 0.004, 0]) * e)), "head")
    elif hat == "helmet":
        m = lathe([(0.0, 0.0), (0.12, -0.005), (0.15, -0.014), (0.152, -0.008), (0.122, 0.006), (0.12, 0.05), (0.108, 0.11), (0.075, 0.15), (0.03, 0.168), (0.012, 0.172), (0.016, 0.185), (0, 0.194)], "knit", "#1f2836", 26, 0.2)
        b = lathe([(0.122, 0.012), (0.1225, 0.026)], "smooth", "#0e1218", 26)
        star = lathe([(0, 0.0), (0.03, 0.0), (0.024, 0.008), (0, 0.012)], "metal", STEEL, 8).turn(np.pi / 2, "x").move(0, 0.07, 0.115)
        strap = tube([np.array([np.sin(a) * 0.112, -0.005 - np.cos(a) * 0.19, 0.045 + 0.0 * a]) for a in np.linspace(-1.35, 1.35, 13)], 0.004, "leather", "#14161a", 5)
        rig.fixed(join([m, b, star]).scale(e).move(*(top - np.array([0, 0.012, 0]) * e)), "head")
        del strap
    elif hat == "baker":
        m = lathe([(0.108, -0.01), (0.112, 0.0), (0.11, 0.04), (0.11, 0.04), (0.135, 0.06), (0.15, 0.1), (0.13, 0.14), (0.07, 0.155), (0, 0.158)], "linen", "#f7f2e6", 30, 0.2, flute=0.045, flutes=9)
        rig.fixed(m.scale(e).turn(-0.1, "x").move(*(top - np.array([0, 0.008, 0]) * e)), "head")
    elif hat == "sou":
        m = lathe([(0.0, 0.0), (0.105, -0.01), (0.112, -0.012), (0.185, -0.05), (0.188, -0.046), (0.12, 0.004), (0.11, 0.06), (0.07, 0.095), (0, 0.105)], "smooth", "#d9a02c", 26, 0.4)
        m.v[:, 2] -= smooth(0.1, 0.18, -m.v[:, 2]) * 0.05
        rig.fixed(m.scale(e).turn(-0.06, "x").move(*(top - np.array([0, 0.01, 0]) * e)), "head")
    elif hat == "cap":
        g = Clay().egg((0, 0.02, -0.01), (0.135, 0.045, 0.145), k=0.02).egg((0, 0.0, 0.125), (0.09, 0.012, 0.055), (12, 0, 0), k=0.02)
        g.bumps(lambda p: 0.004 * fbm(p * 14, 3, 2))
        rig.fixed(shape(g, 0.006, 900, "knit", cfg.get("hatc", "#5a5046"), 0.12).scale(e).move(*(top - np.array([0, 0.0, 0]) * e)), "head")


def folds(amp, seed=0, drop=9):
    return lambda p: amp * (np.maximum(0, fbm(p * np.array([13, drop, 13]) + seed, 3, seed)) ** 1.4 - 0.1)


def clothes(rig, cfg, L):
    k, g, hip, knee, ank, sh, neck, sx, el, wr, hx = (L[q] for q in ("k", "g", "hip", "knee", "ank", "sh", "neck", "sx", "el", "wr", "hx"))
    wear = cfg["wear"]
    main, second = cfg.get("main", "#2c6b70"), cfg.get("second", "#d9a02c")
    arms = [f"{b}{s}" for s in "LR" for b in ("arm", "fore")]
    legs = [f"{b}{s}" for s in "LR" for b in ("thigh", "shin")]
    belly = cfg.get("belly", 0.0)

    def torso(fat, low, flare, r_arm, cuff):
        f = Clay()
        f.egg((0, sh - 0.075 * k, -0.004 * k), (0.13 * k * (0.7 + 0.3 * g) + fat, 0.125 * k, 0.092 * k * (0.6 + 0.4 * g) + fat), k=0.05 * k)
        f.egg((0, hip + 0.1 * k, belly * 0.03 * k), (0.115 * k * g + fat, 0.13 * k, (0.09 + 0.04 * belly) * k * g + fat), k=0.07 * k)
        if low is not None:
            f.cone((0, hip + 0.08 * k, 0), (0, low, 0), 0.1 * k * g + fat, 0.105 * k * g + fat + flare, k=0.05 * k, flat=0.82)
            # An open hem.
            f.slab((0, low - 0.2 * k, 0), (0.6 * k, 0.2 * k, 0.6 * k), k=0.006 * k, soft=0.002, cut=True)
        for s in (1, -1):
            f.cone((sx * s * 0.86, sh - 0.012 * k, 0), el * [s, 1, 1], 0.05 * k * r_arm, 0.043 * k * r_arm, k=0.035 * k)
            f.cone(el * [s, 1, 1], wr * [s, 1, 1] - np.array([0.006 * s, -0.014, 0]) * k, 0.043 * k * r_arm, 0.036 * k * r_arm * cuff, k=0.02 * k)
        return f

    def leg(r0, r1, r2, layer, tint, tile, y0=None, tris=700, crease=0.006):
        for s, n in ((1, "L"), (-1, "R")):
            f = Clay().cone((hx * s, hip - 0.0 * k, 0), (hx * s, knee, 0.004 * k), r0 * k, r1 * k, k=0.03 * k).cone((hx * s, knee, 0.004 * k), (hx * s, y0 or ank, 0), r1 * k, r2 * k, k=0.02 * k)
            f.bumps(folds(crease * k, 3 + s, 22))
            rig.tie(shape(f, 0.0075 * k, tris, layer, tint, tile), [f"thigh{n}", f"shin{n}"], 6)

    def boot(tall, tint, layer="smooth", heel=0.0, r=1.0):
        for s, n in ((1, "L"), (-1, "R")):
            x = hx * s
            f = Clay()
            f.egg((x, 0.043 * k, 0.045 * k), (0.041 * k * r, 0.041 * k, 0.092 * k), k=0.02 * k)
            f.egg((x, 0.048 * k, -0.014 * k), (0.037 * k * r, 0.048 * k, 0.042 * k), k=0.03 * k)
            f.cone((x, 0.06 * k, -0.008 * k), (x, tall, -0.004 * k), 0.037 * k * r, 0.052 * k * r, k=0.03 * k)
            f.slab((x, tall + 0.1 * k, 0), (0.2 * k, 0.1 * k, 0.2 * k), k=0.004 * k, soft=0.002, cut=True)
            f.slab((x, -0.05 * k, 0), (0.2 * k, 0.05 * k, 0.3 * k), k=0.004 * k, soft=0.002, cut=True)
            f.bumps(lambda p: 0.004 * k * np.sin(p[:, 1] * 150 / k) * smooth(0.06 * k, 0.09 * k, p[:, 1]) * smooth(0.16 * k, 0.11 * k, p[:, 1]))
            m = shape(f, 0.0055 * k, 900, layer, tint, 0.3)
            sole = slab([(x + np.sin(a) * 0.043 * k * r * (1 if np.cos(a) > 0 else 0.86), 0.028 * k + np.cos(a) * 0.112 * k) for a in np.linspace(0, 2 * np.pi, 22, endpoint=False)], 0, 0.016 * k, "smooth", "#2a2320", 0.003 * k)
            rim = lathe([(0.05 * k * r, 0), (0.0565 * k * r, 0.004 * k), (0.0565 * k * r, 0.012 * k), (0.05 * k * r, 0.016 * k)], layer, rgb(tint) * 0.8, 18).move(x, tall - 0.012 * k, -0.004 * k)
            both = join([m, sole])
            low = both.v[:, 1] < 0.075 * k
            W = np.zeros((len(both.v), len(rig.names)), F)
            t = smooth(0.05 * k, 0.1 * k, both.v[:, 1])
            W[:, rig.names.index(f"foot{n}")] = 1 - t
            W[:, rig.names.index(f"shin{n}")] = t
            rig.parts.append((both, W))
            del low
            if tall > knee * 0.6:
                rig.fixed(rim, f"shin{n}")

    if wear == "duffle":
        f = torso(0.016 * k, hip - 0.12 * k, 0.045 * k, 1.12, 1.12)
        f.bumps(folds(0.011 * k, 4))
        rig.tie(shape(f, 0.0075 * k, 4200, "knit", main, 0.2), ["hips", "chest", *arms, "thighL", "thighR"], 4)
        # Hood lying on her back, front edge, pockets, toggles, scarf, satchel.
        h = Clay().egg((0, neck - 0.012 * k, -0.075 * k), (0.1 * k, 0.055 * k, 0.06 * k), (24, 0, 0), k=0.02 * k).egg((0, neck + 0.03 * k, -0.045 * k), (0.066 * k, 0.05 * k, 0.05 * k), (20, 0, 0), k=0.02 * k, cut=True)
        h.bumps(folds(0.009 * k, 9))
        rig.fixed(shape(h, 0.0065 * k, 900, "knit", main, 0.2), "chest")
        zf = lambda y: np.interp(y, [hip - 0.12 * k, hip + 0.08 * k, sh - 0.05 * k], [0.142 * k, 0.118 * k, 0.106 * k])
        for i in range(4):
            y = sh - 0.07 * k - i * 0.085 * k
            z = zf(y) + 0.004 * k
            t = tube([(-0.018 * k, y, z), (0.018 * k, y, z)], 0.0072 * k, "wood", "#e2c38f", 8, 0.1)
            r1 = [tube([(s * 0.05 * k, y + 0.003 * k, z - 0.008 * k), (s * 0.025 * k, y + 0.004 * k, z), (0, y, z + 0.004 * k)], 0.0028 * k, "rope", "#d8c08a", 5, 0.05) for s in (1, -1)]
            rig.tie(join([t, *r1]), ["chest", "hips"], 5)
        for s in (1, -1):
            p = box(-0.042 * k, 0.042 * k, -0.045 * k, 0.045 * k, -0.006 * k, 0.012 * k, "knit", rgb(main) * 0.9, 0.006 * k, 0.2)
            q = box(-0.046 * k, 0.046 * k, 0.026 * k, 0.05 * k, -0.004 * k, 0.017 * k, "knit", rgb(main) * 0.82, 0.005 * k, 0.2)
            rig.tie(join([p, q]).turn(s * 0.62).move(s * 0.083 * k, hip - 0.015 * k, 0.105 * k), ["hips", "thighL" if s > 0 else "thighR"], 3)
        a = np.linspace(0, 2 * np.pi, 30)
        sc = tube(np.stack([np.sin(a) * 0.068 * k, neck + 0.012 * k + 0.012 * k * np.cos(a * 2) + 0.01 * k * np.cos(a), np.cos(a) * 0.066 * k], 1), 0.029 * k * (1 + 0.1 * np.sin(a * 5)), "knit", second, 12, 0.1, cap=False)
        rig.fixed(sc, "chest")

        def end(u, v):
            y = neck - v * 0.24 * k
            return np.stack([0.03 * k + (u - 0.5) * 0.062 * k + 0.012 * k * v, y, 0.1 * k + 0.012 * k * np.sin(v * 5) + 0.008 * k * np.sin(u * 6) + 0.02 * k * v], 1)

        e_ = sheet(end, 6, 10, "knit", second, 0.1, two=True)
        band = np.abs(((neck - e_.v[:, 1]) / (0.24 * k) * 5) % 1 - 0.5) < 0.16
        e_.col[band] = rgb("#f3e6c4")
        rig.tie(e_, ["chest", "hips"], 4)
        bag = Clay().slab((0, 0, 0), (0.026 * k, 0.062 * k, 0.078 * k), k=0.01 * k, soft=0.014 * k)
        b = shape(bag, 0.006 * k, 420, "leather", "#8a5230", 0.3)
        fl = box(0.022 * k, 0.031 * k, -0.03 * k, 0.06 * k, -0.08 * k, 0.08 * k, "leather", "#7a4527", 0.004 * k, 0.3)
        bu = box(0.029 * k, 0.034 * k, -0.034 * k, -0.018 * k, -0.01 * k, 0.01 * k, "metal", BRASS, 0.002 * k)
        rig.tie(join([b, fl, bu]).turn(-0.12, "z").move(0.158 * k, hip - 0.02 * k, -0.02 * k), ["hips"], 3)
        st = np.array([(0.15, hip / k + 0.04, -0.015), (0.115, hip / k + 0.13, 0.085), (0.03, sh / k - 0.11, 0.108), (-0.07, sh / k + 0.012, 0.045), (-0.075, sh / k + 0.018, -0.03), (0.0, sh / k - 0.12, -0.112), (0.1, hip / k + 0.12, -0.1), (0.15, hip / k + 0.04, -0.03)]) * k
        rig.tie(tube(st, 0.009 * k, "leather", "#7a4527", 7, 0.3, flat=0.5), ["hips", "chest"], 4)
        leg(0.052, 0.04, 0.034, "knit", "#c9b58f", 0.09, tris=420, crease=0.002)
        boot(0.27 * k, "#b3261e")
    elif wear == "waistcoat":
        # Mimms: shirt, tweed waistcoat, bow tie, pinstripe trousers, spats.
        f = torso(0.004 * k, None, 0, 0.98, 1.0)
        f.bumps(folds(0.012 * k, 2))
        rig.tie(shape(f, 0.0075 * k, 3000, "linen", "#f3ecdc", 0.2), ["hips", "chest", *arms], 4)
        w = Clay()
        w.egg((0, sh - 0.08 * k, -0.004 * k), (0.135 * k * (0.7 + 0.3 * g), 0.13 * k, 0.1 * k * (0.6 + 0.4 * g)), k=0.05 * k)
        w.egg((0, hip + 0.1 * k, 0), (0.122 * k * g, 0.135 * k, 0.1 * k * g), k=0.07 * k)
        w.cone((sx * 0.95, sh + 0.03 * k, 0), (sx * 1.6, sh - 0.12 * k, 0), 0.05 * k, 0.05 * k, k=0.012 * k, cut=True, both=True)
        w.cone((0, neck + 0.05 * k, 0.06 * k), (0, sh - 0.13 * k, 0.13 * k), 0.07 * k, 0.012 * k, k=0.006 * k, cut=True)
        w.bumps(folds(0.004 * k, 5))

        def weave(v, n):
            c = np.tile(rgb(main), (len(v), 1))
            a = (np.abs(((v[:, 0] / k * 26) % 1) - 0.5) < 0.09) | (np.abs(((v[:, 1] / k * 26) % 1) - 0.5) < 0.09)
            c[a] = rgb(second)
            return c

        rig.tie(shape(w, 0.006 * k, 3200, "knit", main, 0.12, weave), ["hips", "chest"], 4)
        for i in range(4):
            rig.tie(ball(0.0085 * k, 1).scale((1, 1, 0.5)).move(0, sh - 0.14 * k - i * 0.045 * k, 0.107 * k), ["chest", "hips"], 4)
            paint(rig.parts[-1][0], "metal", BRASS)
        a = np.linspace(0, 1, 10)
        rig.tie(tube([(0.01 * k + 0.085 * k * t, hip + 0.13 * k - 0.03 * k * np.sin(t * np.pi), 0.112 * k - 0.03 * k * t) for t in a], 0.0028 * k, "metal", BRASS, 5), ["hips", "chest"], 4)
        for s in (1, -1):
            rig.fixed(shape(Clay().cone((0, 0, 0), (0.045 * k * s, 0.0, 0), 0.007 * k, 0.021 * k, flat=0.6), 0.004 * k, 200, "linen", "#7a1f28", 0.1).move(0, neck + 0.008 * k, 0.062 * k), "chest")
        # Sleeve garters and a loupe pushed up on a strap.
        for s, n in ((1, "L"), (-1, "R")):
            m_ = (np.array([sx, sh, 0]) * 0.45 + el * 0.55) * [s, 1, 1]
            rig.fixed(ring(0.052 * k, 0.006 * k, "metal", BRASS, 16, 6).turn(s * 0.48, "z").move(*m_), f"arm{n}")
        leg(0.066, 0.05, 0.05, "knit", "#4b4a55", 0.16, ank * 0.9, 800, 0.01)
        boot(0.1 * k, "#1e1a1a", "leather", r=0.92)
    elif wear == "uniform":
        f = torso(0.012 * k, hip - 0.05 * k, 0.012 * k, 1.05, 1.0)
        f.bumps(folds(0.008 * k, 6))
        rig.tie(shape(f, 0.0075 * k, 3800, "knit", main, 0.16), ["hips", "chest", *arms, "thighL", "thighR"], 4)
        for i in range(6):
            y = sh - 0.05 * k - i * 0.06 * k
            rig.tie(ball(0.0095 * k, 1).move(0, y, (0.108 + 0.018 * belly + 0.012 * np.sin(i / 5 * np.pi)) * k * (0.6 + 0.4 * g)), ["chest", "hips"], 4)
            paint(rig.parts[-1][0], "metal", STEEL)
        rig.tie(lathe([(0.122 * g + 0.006, -0.017), (0.13 * g + 0.006, -0.012), (0.13 * g + 0.006, 0.012), (0.122 * g + 0.006, 0.017)], "leather", "#14161a", 30).scale((k, k, k * 0.95)).move(0, hip + 0.07 * k, belly * 0.022 * k), ["hips"], 3)
        rig.tie(box(-0.022 * k, 0.022 * k, -0.02 * k, 0.02 * k, 0, 0.008 * k, "metal", STEEL, 0.004 * k).move(0, hip + 0.07 * k, (0.128 * g + 0.02 * belly) * k), ["hips"], 3)
        rig.fixed(lathe([(0.058, 0), (0.062, 0.02), (0.052, 0.036)], "knit", main, 20, 0.16).scale(k).move(0, neck - 0.018 * k, 0), "chest")
        for s in (1, -1):
            rig.tie(box(-0.036 * k, 0.036 * k, -0.03 * k, 0.03 * k, -0.004 * k, 0.01 * k, "knit", rgb(main) * 0.85, 0.005 * k, 0.16).turn(s * 0.35).move(s * 0.062 * k * g, sh - 0.12 * k, 0.093 * k * (0.6 + 0.4 * g)), ["chest"], 3)
        leg(0.07 * (0.6 + 0.4 * g), 0.053, 0.05, "knit", main, 0.16, ank * 0.9, 800, 0.009)
        boot(0.1 * k, "#141414", "leather", r=1.05)
    elif wear in ("apron", "dress"):
        long = wear == "dress"
        f = torso(0.008 * k, knee - 0.04 * k if long else hip - 0.16 * k, 0.05 * k, 1.05, 0.96)
        f.bumps(lambda p: folds(0.008 * k, 7)(p) + 0.012 * k * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 11) * smooth(hip, hip - 0.2 * k, p[:, 1]))

        def print_(v, n):
            c = np.tile(rgb(main), (len(v), 1))
            if cfg.get("spots"):
                a, _ = cells(v / k * 34, 3)
                c[a < 0.26] = rgb(second)
            return c

        rig.tie(shape(f, 0.0075 * k, 4200, "linen", main, 0.2, print_), ["hips", "chest", *arms, "thighL", "thighR"], 4)
        if cfg.get("apron", True):
            lo = knee - 0.0 * k if long else hip - 0.13 * k

            def ap(u, v):
                y = sh - 0.075 * k + (lo - sh + 0.075 * k) * v
                w_ = np.interp(v, [0, 0.38, 0.42, 1], [0.07, 0.085, 0.12 * g, 0.135 * g]) * k
                x = (u - 0.5) * 2 * w_
                base = np.interp(y, [knee - 0.04 * k, hip - 0.15 * k, hip + 0.08 * k, sh - 0.07 * k], [0.168 * g, 0.152 * g, (0.122 + 0.04 * belly) * g, 0.102 * (0.6 + 0.4 * g)]) * k + 0.014 * k
                z = base * np.sqrt(np.clip(1 - (x / (base * 1.25)) ** 2, 0.05, 1)) + 0.004 * k * np.sin(u * 17) * v
                return np.stack([x, y, z], 1)

            rig.tie(sheet(ap, 14, 18, "linen", cfg.get("apronc", "#f3ecdc"), 0.2, two=True), ["hips", "chest", "thighL", "thighR"], 4)
        leg(0.05, 0.043, 0.036, "knit", cfg.get("legs", "#6d6157"), 0.1, tris=420, crease=0.002)
        boot(cfg.get("bootc", 0.1) * k, cfg.get("boot", "#4a2f22"), "leather" if cfg.get("bootc", 0.1) < 0.2 else "smooth")
    else:
        # A fisherman's jersey, or a child's.
        f = torso(0.01 * k, hip - 0.045 * k, 0.006 * k, 1.06, 1.0)
        f.bumps(folds(0.009 * k, 8))

        def stripe(v, n):
            c = np.tile(rgb(main), (len(v), 1))
            if cfg.get("stripes"):
                c[(v[:, 1] / k * 22) % 1 < 0.42] = rgb(second)
            return c

        rig.tie(shape(f, 0.0075 * k, 3800, "knit", main, 0.1, stripe), ["hips", "chest", *arms], 4)
        rig.fixed(lathe([(0.055, 0), (0.063, 0.01), (0.06, 0.04), (0.05, 0.046)], "knit", main, 20, 0.08, flute=0.03, flutes=20).scale(k).move(0, neck - 0.018 * k, 0), "chest")
        leg(0.066 * (0.6 + 0.4 * g), 0.052, 0.05, "linen", cfg.get("legs", "#3b4657"), 0.2, ank * 0.9, 800, 0.01)
        boot(cfg.get("bootc", 0.1) * k, cfg.get("boot", "#3a2c22"), "leather" if cfg.get("bootc", 0.1) < 0.2 else "smooth")


PEOPLE = dict(
    juno=dict(tall=1.4, hair="bob", hairc="#241710", wear="duffle", main="#2b7077", second="#e0a42c", iris="#4a2c16", face=4200, head=1.06),
    mimms=dict(tall=1.78, girth=0.8, leg=1.08, head=0.86, hair="fringe", hairc="#b9b2a4", tache=1.0, hat="boater", wear="waistcoat", main="#7a5b34", second="#a9834a", iris="#4d6a78", nose=1.7, jaw=0.86, old=0.8),
    constable=dict(tall=1.72, girth=1.35, belly=1.0, head=0.88, hair="short", hairc="#6b4a30", tache=0.2, hat="helmet", wear="uniform", main="#27324a", iris="#54707c", nose=1.25, jaw=1.15),
    baker=dict(tall=1.58, girth=1.35, belly=0.8, head=0.94, hair="bun", hairc="#8a4a26", hat="baker", wear="apron", main="#c9695a", second="#f4e6cf", spots=1, iris="#4f6b3c", jaw=1.1, old=0.3),
    nan=dict(tall=1.46, girth=1.05, head=1.0, hair="bun", hairc="#cfc9be", hat="sou", wear="dress", main="#3f5d74", apron=True, apronc="#8a7a5c", iris="#5a7a86", nose=1.25, old=1.4, bootc=0.26, boot="#2f3b36"),
    carter=dict(tall=1.7, girth=1.1, head=0.9, hair="short", hairc="#1a1310", hat="cap", hatc="#6a5a48", wear="jersey", main="#d8cfb8", iris="#3a2416", legs="#4a4238"),
    girl=dict(tall=1.12, girth=0.95, head=1.2, hair="plaits", hairc="#b5652c", wear="jersey", main="#f0e8d6", second="#b3322a", stripes=1, iris="#4c7a5a", legs="#3f5d74", bootc=0.18, boot="#d9a02c"),
)


# --- Animals ---------------------------------------------------------------------------


def cat():
    """The bakery cat: 0.62 m nose to rump, standing, nose to +z."""
    B = {
        "hips": (None, (0, 0.25, -0.16), (0, 0.25, -0.02)), "chest": ("hips", (0, 0.25, 0.0), (0, 0.25, 0.15)), "neck": ("chest", (0, 0.27, 0.16), (0, 0.33, 0.22)), "head": ("neck", (0, 0.335, 0.225), (0, 0.34, 0.33)),
        "tail1": ("hips", (0, 0.27, -0.2), (0, 0.31, -0.33)), "tail2": ("tail1", (0, 0.31, -0.33), (0, 0.4, -0.42)), "tail3": ("tail2", (0, 0.4, -0.42), (0, 0.52, -0.43)),
    }
    for s, n in ((1, "L"), (-1, "R")):
        B[f"fore{n}"] = ("chest", (0.052 * s, 0.22, 0.13), (0.052 * s, 0.12, 0.12))
        B[f"wrist{n}"] = (f"fore{n}", (0.052 * s, 0.12, 0.12), (0.052 * s, 0.02, 0.14))
        B[f"thigh{n}"] = ("hips", (0.055 * s, 0.22, -0.15), (0.058 * s, 0.13, -0.1))
        B[f"shin{n}"] = (f"thigh{n}", (0.058 * s, 0.13, -0.1), (0.055 * s, 0.05, -0.19))
        B[f"paw{n}"] = (f"shin{n}", (0.055 * s, 0.05, -0.19), (0.055 * s, 0.015, -0.13))
        B[f"ear{n}"] = ("head", (0.036 * s, 0.39, 0.225), (0.046 * s, 0.445, 0.22))
    B["lids"] = ("head", (0, 0.352, 0.29), (0, 0.352, 0.31))
    r = Rig(B)
    f = Clay()
    f.egg((0, 0.245, 0.06), (0.076, 0.088, 0.13), k=0.05).egg((0, 0.242, -0.09), (0.08, 0.09, 0.13), k=0.06).egg((0, 0.21, -0.02), (0.075, 0.07, 0.15), k=0.05)
    f.cone((0, 0.27, 0.13), (0, 0.325, 0.215), 0.06, 0.05, k=0.05)
    for s in (1, -1):
        f.egg((0.05 * s, 0.215, -0.14), (0.042, 0.075, 0.07), (20, 0, 0), k=0.03)
        f.cone((0.058 * s, 0.14, -0.105), (0.055 * s, 0.055, -0.185), 0.032, 0.017, k=0.025)
        f.cone((0.055 * s, 0.055, -0.185), (0.055 * s, 0.02, -0.145), 0.017, 0.018, k=0.015)
        f.egg((0.055 * s, 0.018, -0.135), (0.021, 0.018, 0.034), k=0.012)
        f.cone((0.05 * s, 0.22, 0.125), (0.052 * s, 0.12, 0.12), 0.036, 0.022, k=0.03)
        f.cone((0.052 * s, 0.12, 0.12), (0.052 * s, 0.03, 0.125), 0.021, 0.016, k=0.015)
        f.egg((0.052 * s, 0.018, 0.14), (0.021, 0.018, 0.031), k=0.012)
    f.cone((0, 0.27, -0.19), (0, 0.31, -0.33), 0.03, 0.024, k=0.03).cone((0, 0.31, -0.33), (0, 0.4, -0.42), 0.024, 0.023, k=0.02).cone((0, 0.4, -0.42), (0, 0.52, -0.43), 0.023, 0.017, k=0.02)
    f.bumps(lambda p: 0.0032 * fbm(p * np.array([60, 60, 26]), 3, 3) + 0.004 * fbm(p * 13, 2, 5))

    def fur(v, n):
        base, dark, white = rgb("#cf7f38"), rgb("#8a4418"), rgb("#f3e6d2")
        z = v[:, 2] + 0.35 * np.abs(v[:, 0]) + 0.014 * fbm(v * 12, 2, 4)
        stripe = smooth(0.1, 0.65, np.sin(z * 62 + np.where(v[:, 2] < -0.2, v[:, 1] * 40, 0))) * smooth(0.12, 0.22, v[:, 1])
        c = base * (1 - stripe[:, None]) + dark * stripe[:, None]
        w = np.maximum(smooth(-0.35, -0.85, n[:, 1]) * (v[:, 1] > 0.1) * (v[:, 2] > -0.2), smooth(0.06, 0.035, v[:, 1]))
        w = np.maximum(w, smooth(0.09, 0.03, np.abs(v[:, 0])) * smooth(0.1, 0.16, v[:, 2]) * smooth(0.3, 0.25, v[:, 1]) * (n[:, 2] > 0.2))
        return c * (1 - w[:, None]) + white * w[:, None]

    bones = [b for b in B if b not in ("lids", "earL", "earR", "head")]
    r.tie(shape(f, 0.006, 5200, "rope", None, 0.16, fur), bones, 5)
    h = Clay()
    h.egg((0, 0.352, 0.245), (0.06, 0.054, 0.057)).egg((0, 0.33, 0.293), (0.027, 0.02, 0.022), k=0.022).egg((0.024, 0.326, 0.282), (0.02, 0.016, 0.018), k=0.014, both=True).egg((0, 0.313, 0.283), (0.016, 0.01, 0.016), k=0.012)
    h.egg((0.027, 0.355, 0.297), (0.017, 0.015, 0.014), k=0.01, cut=True, both=True)
    for s in (1, -1):
        pass
    h.bumps(lambda p: 0.0016 * fbm(p * 70, 3, 3))

    def facefur(v, n):
        c = fur(v, n * 0 + [0, 1, 0])
        q = v - [0, 0.35, 0.245]
        lines = smooth(0.2, 0.8, np.sin(np.abs(q[:, 0]) * 210)) * (q[:, 1] > 0.02)
        c = rgb("#cf7f38") * (1 - lines[:, None]) + rgb("#8a4418") * lines[:, None]
        w = np.exp(-((q[:, 0] / 0.03) ** 2 + ((q[:, 1] + 0.028) / 0.02) ** 2)) * (q[:, 2] > 0.02)
        return c * (1 - w[:, None]) + rgb("#f6ecdc") * w[:, None]

    r.fixed(shape(h, 0.0035, 2200, "rope", None, 0.1, facefur), "head")
    for s, n in ((1, "L"), (-1, "R")):
        e = Clay().cone((0.036 * s, 0.385, 0.232), (0.046 * s, 0.447, 0.222), 0.026, 0.004, k=0.01, flat=0.5).cone((0.037 * s, 0.386, 0.246), (0.046 * s, 0.437, 0.234), 0.017, 0.002, k=0.004, cut=True, flat=0.5)
        r.fixed(shape(e, 0.0032, 420, "rope", None, 0.1, lambda v, nn, s=s: np.where((nn[:, 2] > 0.35)[:, None], rgb("#dd9a86"), rgb("#b5672a"))), f"ear{n}")
        at = np.array([0.027 * s, 0.355, 0.288])
        b = ball(0.0165, 2)
        paint(b, "smooth", "#b7c23a", 0.2)
        pu = lathe([(0.0062, 0.0158), (0.003, 0.0172), (0, 0.0175)], "smooth", "#050505", 12).scale((0.62, 1, 1.5)).turn(np.pi / 2, "x")
        r.fixed(join([b, pu]).turn(s * 0.22).move(*at), "head")
        lid = ball(0.0182, 2)
        kk = lid.v[lid.t].mean(1)
        lid.t = lid.t[(kk[:, 1] > 0.0085)]
        paint(lid, "rope", "#a85f28", 0.1)
        r.fixed(lid.move(*at), "lids")
        for i in range(4):
            a = 0.25 - i * 0.17
            r.fixed(tube([(0.02 * s, 0.329 - i * 0.003, 0.297), (0.06 * s, 0.331 + a * 0.05 - i * 0.004, 0.3), (0.1 * s, 0.322 + a * 0.12 - i * 0.004, 0.288)], [0.0009, 0.0007, 0.0002], "smooth", "#f4efe6", 4), "head")
    r.fixed(shape(Clay().egg((0, 0.338, 0.314), (0.0075, 0.005, 0.005)), 0.0015, 160, "skin", "#c9705f", 0.1), "head")
    a = np.linspace(0, 2 * np.pi, 25)
    col = tube(np.stack([np.sin(a) * 0.058, 0.292 + 0.02 * np.cos(a), 0.185 + np.cos(a) * 0.056], 1), 0.006, "leather", "#7a1f28", 7, 0.2, cap=False)
    tag = lathe([(0, 0), (0.012, 0), (0.012, 0.003), (0, 0.004)], "metal", BRASS, 14).turn(np.pi / 2, "x").move(0, 0.296, 0.247)
    r.tie(join([col, tag]), ["neck"], 3)
    return r.out()


def gull():
    """A herring gull with a 1.3 m span, wings out, beak to +z."""
    B = {"body": (None, (0, 0, -0.1), (0, 0, 0.12)), "head": ("body", (0, 0.05, 0.16), (0, 0.09, 0.26)), "tail": ("body", (0, 0.0, -0.18), (0, 0.01, -0.32))}
    for s, n in ((1, "L"), (-1, "R")):
        B[f"wing{n}"] = ("body", (0.05 * s, 0.04, 0.05), (0.3 * s, 0.06, 0.06))
        B[f"tip{n}"] = (f"wing{n}", (0.3 * s, 0.06, 0.06), (0.64 * s, 0.04, -0.06))
        B[f"leg{n}"] = ("body", (0.03 * s, -0.05, -0.02), (0.03 * s, -0.15, -0.02))
    r = Rig(B)
    f = Clay().egg((0, 0, 0.0), (0.075, 0.072, 0.17)).egg((0, 0.012, 0.1), (0.06, 0.058, 0.1), k=0.05).cone((0, 0.03, 0.14), (0, 0.075, 0.215), 0.046, 0.036, k=0.04).egg((0, 0.084, 0.225), (0.037, 0.036, 0.042), k=0.02).cone((0, 0, -0.14), (0, 0.012, -0.2), 0.045, 0.02, k=0.04)
    f.bumps(lambda p: 0.0015 * fbm(p * np.array([40, 40, 14]), 3, 2))
    grey, white = rgb("#8f9ba3"), rgb("#f6f4ef")

    def plume(v, n):
        t = smooth(0.25, 0.7, n[:, 1]) * smooth(0.09, 0.05, v[:, 2]) * smooth(-0.17, -0.12, v[:, 2])
        return white * (1 - t[:, None]) + grey * t[:, None]

    r.tie(shape(f, 0.006, 2600, "rope", None, 0.18, plume), ["body", "head"], 5)
    y = "#e8b22e"
    bk = Clay().cone((0, 0.078, 0.255), (0, 0.072, 0.315), 0.0125, 0.0075, k=0.01).egg((0, 0.067, 0.318), (0.0065, 0.01, 0.009), k=0.008)
    r.fixed(shape(bk, 0.0025, 420, "smooth", None, 0.2, lambda v, n: np.where(((v[:, 2] > 0.298) & (v[:, 2] < 0.312) & (v[:, 1] < 0.07))[:, None], rgb("#c8321f"), rgb(y))), "head")
    for s in (1, -1):
        b = ball(0.0075, 2).move(0.0315 * s, 0.092, 0.238)
        paint(b, "smooth", "#e9d98a")
        p = ball(0.0045, 1).move(0.0365 * s, 0.092, 0.24)
        paint(p, "smooth", "#050505")
        r.fixed(join([b, p]), "head")
        n = "L" if s > 0 else "R"
        # Coverts over long feathers.
        def cov(u, v, s=s):
            x = s * (0.045 + 0.56 * u)
            zf = 0.1 + 0.04 * np.sin(u * np.pi) - 0.13 * np.clip(u - 0.45, 0, 1) ** 1.2
            c = np.interp(u, [0, 0.4, 0.8, 1], [0.17, 0.15, 0.09, 0.03])
            yy = 0.045 + 0.02 * np.sin(u * 2.6) + 0.016 * np.sin(np.clip(v, 0, 1) * np.pi) * (1 - u * 0.7)
            return np.stack([x, yy, zf - v * c], 1)

        m = sheet(cov, 12, 5, "rope", "#8f9ba3", 0.2, two=True)
        m.col[(np.abs(m.v[:, 0]) > 0.56)] = rgb("#23272a")
        r.tie(m, [f"wing{n}", f"tip{n}"], 6)
        for i in range(17):
            u = 0.06 + 0.94 * i / 16
            x = s * (0.045 + 0.56 * u)
            zf = 0.1 + 0.04 * np.sin(u * np.pi) - 0.13 * max(0, u - 0.45) ** 1.2 - np.interp(u, [0, 0.4, 0.8, 1], [0.1, 0.09, 0.05, 0.01])
            L = np.interp(u, [0, 0.4, 0.75, 1], [0.12, 0.13, 0.18, 0.19])
            a = np.interp(u, [0, 0.45, 1], [0.05, 0.12, 1.02]) * s
            tip = u > 0.62

            def fe(p, q, x=x, zf=zf, L=L, a=a, u=u):
                w = 0.021 * np.sin(np.clip(0.12 + p * 0.88, 0, 1) * np.pi) ** 0.45
                lx = (q - 0.5) * 2 * w
                lz = -p * L
                return np.stack([x + lx * np.cos(a) - lz * np.sin(a), 0.045 + 0.02 * np.sin(u * 2.6) - 0.004 * p + 0.0015 * (i % 2) + 0.003 * np.abs(q - 0.5), zf + lx * np.sin(a) + lz * np.cos(a)], 1)

            fm = sheet(fe, 6, 2, "rope", "#24282b" if tip else "#8f9ba3", 0.2, two=True)
            e_ = np.abs(fm.v[:, 2] - zf)
            fm.col[e_ > L * abs(np.cos(a)) * 0.88] = rgb("#f6f4ef")
            r.tie(fm, [f"wing{n}", f"tip{n}"], 8)
        r.fixed(join([tube([(0.03 * s, -0.05, -0.02), (0.03 * s, -0.145, -0.02)], 0.005, "skin", "#d99a86", 6), *[tube([(0.03 * s, -0.146, -0.02), ((0.03 + 0.02 * q) * s, -0.15, 0.03)], [0.0045, 0.003], "skin", "#d99a86", 5) for q in (-1, 0, 1)]]), f"leg{n}")
    for i in range(7):
        a = (i - 3) * 0.13
        fm = sheet(lambda p, q: np.stack([np.sin(a) * (0.02 + p * 0.15) + (q - 0.5) * 0.045 * np.cos(a), 0.008 + 0.002 * (i % 2) + 0 * p, -0.16 - np.cos(a) * p * 0.16 + (q - 0.5) * 0.045 * np.sin(a)], 1), 5, 2, "rope", "#f6f4ef", 0.2, two=True)
        r.tie(fm, ["tail"], 5)
    return r.out()


# --- Toys: painted tin, rubber and wood. Stiff parts, each on its own bone. ---------------------


def duck():
    """A bath duck, 1 tall, standing on y=0, beak to +z."""
    B = {"body": (None, (0, 0.3, 0), (0, 0.5, 0)), "head": ("body", (0, 0.6, 0.12), (0, 0.9, 0.15)), "beak": ("head", (0, 0.72, 0.3), (0, 0.7, 0.45)), "tail": ("body", (0, 0.35, -0.35), (0, 0.5, -0.5))}
    r = Rig(B)
    y = "#f0bd22"
    f = Clay().egg((0, 0.28, 0), (0.37, 0.28, 0.45)).egg((0, 0.3, 0.12), (0.32, 0.26, 0.3), k=0.1).cone((0, 0.36, -0.3), (0, 0.55, -0.52), 0.16, 0.035, k=0.14).cone((0, 0.45, 0.12), (0, 0.62, 0.14), 0.2, 0.17, k=0.12)
    for s in (1, -1):
        f.egg((0.33 * s, 0.33, -0.06), (0.06, 0.13, 0.24), (12, 8 * s, 0), k=0.03)
        for i in range(3):
            f.cone((0.4 * s, 0.4 - i * 0.07, -0.02), (0.385 * s, 0.37 - i * 0.05, -0.28), 0.012, 0.004, k=0.02, cut=True)
    f.slab((0, -0.2, 0), (1, 0.21, 1), k=0.03, soft=0.02, cut=True)
    f.bumps(lambda p: 0.0035 * np.exp(-((p[:, 0] / 0.006) ** 2)))
    r.tie(shape(f, 0.011, 4200, "rubber", y, 0.6), ["body"], 3)
    h = Clay().egg((0, 0.79, 0.14), (0.205, 0.2, 0.21)).egg((0.13, 0.74, 0.22), (0.085, 0.075, 0.08), k=0.05, both=True).cone((0, 0.62, 0.13), (0, 0.72, 0.14), 0.16, 0.18, k=0.05).cone((0, 0.97, 0.08), (0, 1.03, -0.0), 0.05, 0.02, k=0.05)
    r.fixed(shape(h, 0.0085, 3000, "rubber", y, 0.6), "head")
    b = Clay().egg((0, 0.745, 0.35), (0.115, 0.034, 0.12), (-14, 0, 0)).egg((0, 0.7, 0.33), (0.095, 0.026, 0.1), (10, 0, 0), k=0.01).egg((0.03, 0.775, 0.38), (0.01, 0.008, 0.014), k=0.004, cut=True, both=True)
    r.fixed(shape(b, 0.006, 1400, "rubber", "#e0591e", 0.5), "beak")
    for s in (1, -1):
        q = np.array([0.105 * s, 0.86, 0.285])
        d = np.array([0.42 * s, 0.22, 0.88])
        d /= np.linalg.norm(d)
        parts = []
        for rr, hh, c, o in ((0.058, 0.012, "#f7f4ec", 0.0), (0.036, 0.01, "#2a6a94", 0.011), (0.022, 0.008, "#0a0a0a", 0.019), (0.008, 0.004, "#ffffff", 0.026)):
            z = lathe([(rr, 0), (rr * 0.92, hh * 0.7), (rr * 0.5, hh), (0, hh * 1.1)], "smooth", c, 22).turn(np.pi / 2, "x").turn(-np.arcsin(d[1]), "x").turn(np.arctan2(d[0], d[2]))
            p = q + d * (o - 0.006) + (np.array([0.01 * s, 0.014, 0.0]) if rr < 0.01 else 0)
            parts.append(z.move(*p))
        r.fixed(join(parts), "head")
        r.fixed(tube([q + np.array([-0.05 * s, 0.075, 0.0]), q + np.array([0.02 * s, 0.1, -0.012]), q + np.array([0.07 * s, 0.06, -0.06])], [0.012, 0.015, 0.006], "smooth", "#7a4a12", 7), "head")
    # The valve at the back, where someone small could get in.
    r.fixed(join([lathe([(0.075, 0), (0.08, 0.012), (0.07, 0.02), (0.05, 0.02), (0.05, 0.0)], "rubber", "#d8d4c6", 24), lathe([(0.05, 0.003), (0, 0.003)], "smooth", "#0a0806", 20)]).turn(-np.pi / 2, "x").move(0, 0.16, -0.425), "body")
    return r.out()


def major():
    """A tin soldier, 1 tall, facing +z, with a key in his back."""
    B = {"hips": (None, (0, 0.44, 0), (0, 0.5, 0)), "chest": ("hips", (0, 0.5, 0), (0, 0.72, 0)), "head": ("chest", (0, 0.73, 0), (0, 0.95, 0)), "jaw": ("head", (0, 0.775, 0.04), (0, 0.765, 0.08)), "key": ("chest", (0, 0.61, -0.09), (0, 0.61, -0.2))}
    for s, n in ((1, "L"), (-1, "R")):
        B[f"arm{n}"] = ("chest", (0.125 * s, 0.69, 0), (0.155 * s, 0.43, 0))
        B[f"leg{n}"] = ("hips", (0.055 * s, 0.44, 0), (0.055 * s, 0.03, 0))
    r = Rig(B)
    red, navy, gold, white, face = "#b3261e", "#1d2b45", "#d6a548", "#f3eee2", "#e8b79a"
    T = "tin"
    r.fixed(join([lathe([(0, 0.42), (0.085, 0.42), (0.1, 0.45), (0.1, 0.5), (0.095, 0.52)], T, navy, 24), lathe([(0.102, 0.495), (0.108, 0.5), (0.108, 0.525), (0.102, 0.53)], T, white, 24), box(-0.022, 0.022, 0.492, 0.535, 0.1, 0.114, "metal", gold, 0.004)]).scale((1, 1, 0.8)), "hips")
    body = lathe([(0.098, 0.51), (0.098, 0.54), (0.122, 0.64), (0.12, 0.7), (0.09, 0.73), (0.05, 0.742), (0.045, 0.75)], T, red, 28).scale((1, 1, 0.78))
    bits = [body]
    for i in range(5):
        y = 0.55 + i * 0.033
        z = 0.078 + 0.018 * np.sin((y - 0.5) * 6)
        bits.append(ball(0.0085, 1).move(0, y, z + 0.003))
        paint(bits[-1], "metal", gold)
        for s in (1, -1):
            bits.append(tube([(0.008 * s, y, z), (0.052 * s, y + 0.01, z - 0.012)], 0.0036, "metal", gold, 5))
    for s in (1, -1):
        bits.append(tube([(-0.095 * s, 0.7, 0.045), (0, 0.6, 0.1), (0.095 * s, 0.53, 0.05)], 0.0095, T, white, 7, flat=0.6))
        ep = lathe([(0.0, 0.0), (0.042, 0.0), (0.046, 0.008), (0.03, 0.018), (0, 0.022)], "metal", gold, 18).move(0.118 * s, 0.712, 0)
        fr = [tube([((0.118 + 0.042 * np.cos(a)) * s, 0.712, 0.042 * np.sin(a)), ((0.118 + 0.047 * np.cos(a)) * s, 0.685, 0.047 * np.sin(a))], 0.0036, "metal", gold, 4) for a in np.linspace(-1.5, 1.5, 9)]
        bits += [ep, *fr]
    r.fixed(join(bits), "chest")
    h = [lathe([(0.04, 0.735), (0.05, 0.745), (0.068, 0.77), (0.073, 0.81), (0.07, 0.85), (0.06, 0.87)], T, face, 26)]
    for s in (1, -1):
        h.append(lathe([(0.0135, 0), (0.0125, 0.003), (0, 0.0045)], "smooth", "#ffffff", 14).turn(np.pi / 2, "x").move(0.026 * s, 0.822, 0.068))
        h.append(lathe([(0.0075, 0), (0.006, 0.002), (0, 0.003)], "smooth", "#101418", 12).turn(np.pi / 2, "x").move(0.026 * s, 0.821, 0.0722))
        h.append(tube([(0.01 * s, 0.846, 0.07), (0.028 * s, 0.852, 0.067), (0.044 * s, 0.842, 0.057)], [0.004, 0.0048, 0.002], T, "#2a1a12", 6))
        h.append(tube([(0.002 * s, 0.793, 0.079), (0.024 * s, 0.791, 0.076), (0.046 * s, 0.804, 0.062), (0.052 * s, 0.82, 0.058)], [0.0062, 0.0075, 0.005, 0.0012], T, "#2a1a12", 7))
        h.append(lathe([(0.016, 0), (0, 0.001)], T, "#e07f6a", 14).turn(np.pi / 2, "x").move(0.045 * s, 0.797, 0.0565))
    h.append(ball(0.012, 2).move(0, 0.806, 0.078))
    paint(h[-1], T, face)
    # The bearskin: tall, black, hairy.
    bs = Clay().egg((0, 0.95, -0.004), (0.088, 0.115, 0.09)).cone((0, 0.865, 0), (0, 0.95, 0), 0.078, 0.086, k=0.03).slab((0, 0.76, 0.0), (0.3, 0.1, 0.3), k=0.006, soft=0.002, cut=True)
    bs.bumps(lambda p: 0.006 * fbm(p * np.array([60, 20, 60]), 3, 2) + 0.003 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 40 + p[:, 1] * 30))
    h.append(shape(bs, 0.006, 1900, "rope", "#16171b", 0.12))
    h.append(tube([(0.07 * np.sin(a), 0.85 - 0.085 * np.cos(a), 0.012 + 0.045 * np.cos(a)) for a in np.linspace(-1.5, 1.5, 15)], 0.0042, "metal", gold, 6))
    h.append(tube([(-0.086, 0.93, 0.02), (-0.096, 0.99, 0.02), (-0.09, 1.05, 0.015)], [0.012, 0.014, 0.004], "rope", "#f3eee2", 7, 0.06))
    r.fixed(join(h), "head")
    r.fixed(join([box(-0.022, 0.022, 0.752, 0.776, 0.03, 0.074, T, face, 0.006), box(-0.017, 0.017, 0.7755, 0.778, 0.05, 0.0745, T, "#f7f4ec", 0.001)]), "jaw")
    k = [tube([(0, 0.61, -0.08), (0, 0.61, -0.165)], 0.012, "metal", gold, 10)]
    for s in (1, -1):
        k.append(ring(0.036, 0.0095, "metal", gold, 18, 8).turn(np.pi / 2, "x").move(0.042 * s, 0.61, -0.18))
    r.fixed(join(k), "key")
    for s, n in ((1, "L"), (-1, "R")):
        a = [tube([(0.128 * s, 0.692, 0), (0.15 * s, 0.57, 0.004), (0.155 * s, 0.475, 0.01)], [0.036, 0.029, 0.028], T, red, 12)]
        a.append(tube([(0.154 * s, 0.49, 0.009), (0.156 * s, 0.462, 0.011)], 0.033, "metal", gold, 14))
        a.append(ball(0.029, 2).scale((0.8, 1.15, 1)).move(0.156 * s, 0.434, 0.014))
        paint(a[-1], T, white)
        if s < 0:
            # A drum-major's mace.
            a += [tube([(-0.156, 0.2, 0.03), (-0.156, 0.74, 0.03)], 0.008, "wood", "#5a3a22", 8), lathe([(0, 0), (0.03, 0.01), (0.034, 0.035), (0.02, 0.06), (0, 0.068)], "metal", gold, 16).move(-0.156, 0.735, 0.03)]
        r.fixed(join(a), f"arm{n}")
        l = [tube([(0.055 * s, 0.45, 0), (0.055 * s, 0.24, 0.004), (0.055 * s, 0.09, 0)], [0.045, 0.036, 0.032], T, navy, 12)]
        l.append(tube([((0.055 + 0.041) * s, 0.42, 0.0), ((0.055 + 0.033) * s, 0.1, 0.0)], 0.0055, T, red, 5))
        l.append(shape(Clay().egg((0.055 * s, 0.038, 0.022), (0.036, 0.034, 0.07)).cone((0.055 * s, 0.05, 0), (0.055 * s, 0.2, 0), 0.034, 0.042, k=0.02).slab((0.055 * s, -0.05, 0), (0.2, 0.052, 0.3), k=0.004, soft=0.002, cut=True), 0.0055, 520, T, "#15171b", 0.4))
        r.fixed(join(l), f"leg{n}")
    return r.out()


def cockerel():
    """The gilded weathercock come to life, 1 tall, beak to +z."""
    B = {"body": (None, (0, 0.42, 0), (0, 0.55, 0)), "head": ("body", (0, 0.64, 0.16), (0, 0.85, 0.22)), "tail": ("body", (0, 0.52, -0.2), (0, 0.8, -0.4))}
    for s, n in ((1, "L"), (-1, "R")):
        B[f"wing{n}"] = ("body", (0.13 * s, 0.52, 0.08), (0.16 * s, 0.45, -0.18))
        B[f"leg{n}"] = ("body", (0.06 * s, 0.32, 0), (0.06 * s, 0.02, 0))
    r = Rig(B)
    g = "#c9973c"
    f = Clay().egg((0, 0.46, 0.0), (0.15, 0.155, 0.23), (-18, 0, 0)).egg((0, 0.45, 0.13), (0.12, 0.13, 0.12), k=0.08).cone((0, 0.52, 0.14), (0, 0.7, 0.19), 0.105, 0.062, k=0.06).cone((0, 0.52, -0.16), (0, 0.6, -0.26), 0.09, 0.04, k=0.05)

    def scales(p):
        a = np.arctan2(p[:, 0], p[:, 1] - 0.4)
        u = p[:, 2] * 22 + p[:, 1] * 8
        row = np.floor(u)
        return 0.006 * ((u - row) * (1 - 0.7 * np.abs(((a * 5 + row * 0.5) % 1) - 0.5) * 2))

    f.bumps(scales)
    r.tie(shape(f, 0.0062, 4200, "metal", g, 0.5), ["body"], 3)
    h = Clay().egg((0, 0.775, 0.2), (0.058, 0.06, 0.068)).cone((0, 0.66, 0.175), (0, 0.76, 0.195), 0.066, 0.05, k=0.03)
    bits = [shape(h, 0.0055, 1100, "metal", g, 0.5), shape(Clay().cone((0, 0.775, 0.25), (0, 0.76, 0.33), 0.024, 0.004), 0.004, 260, "metal", "#8a5a1e", 0.3)]
    comb = Clay()
    for i, (z, y, q) in enumerate(((0.255, 0.835, 0.028), (0.215, 0.862, 0.036), (0.17, 0.862, 0.036), (0.13, 0.84, 0.028))):
        comb.egg((0, y, z), (0.013, q * 1.25, q * 0.75), k=0.014)
    comb.egg((0.012, 0.705, 0.262), (0.011, 0.036, 0.019), k=0.01, both=True)
    bits.append(shape(comb, 0.0045, 900, T_ := "tin", "#b3261e", 0.3))
    for s in (1, -1):
        bits += [lathe([(0.014, 0), (0.012, 0.004), (0, 0.006)], "smooth", "#fff6dc", 14).turn(s * -np.pi / 2, "z").move(0.052 * s, 0.79, 0.225), lathe([(0.0075, 0), (0, 0.004)], "smooth", "#101010", 10).turn(s * -np.pi / 2, "z").move(0.057 * s, 0.79, 0.228)]
    r.fixed(join(bits), "head")
    tail = []
    for i in range(9):
        a = 0.2 + i * 0.17
        s = (-1) ** i * (0.012 + 0.008 * (i % 3))
        L = 0.42 - 0.018 * i
        p = [(s * (1 + t), 0.56 + np.sin(a) * L * t * 0.9 + 0.16 * t * (1 - t), -0.2 - np.cos(a) * L * t * 0.6 - 0.14 * np.sin(t * 2.2)) for t in np.linspace(0, 1, 9)]
        tail.append(tube(p, np.interp(np.linspace(0, 1, 9), [0, 0.3, 0.8, 1], [0.014, 0.034, 0.03, 0.006]), "metal", [g, "#a87324", "#2f6a5c"][i % 3], 8, 0.4, flat=0.3))
    r.fixed(join(tail), "tail")
    for s, n in ((1, "L"), (-1, "R")):
        w = [tube([(0.14 * s, 0.55 - i * 0.022, 0.09 - i * 0.02), (0.168 * s, 0.5 - i * 0.03, -0.04 - i * 0.01), (0.15 * s, 0.44 - i * 0.022, -0.17 - 0.012 * i)], [0.02, 0.036, 0.008], "metal", [g, "#a87324"][i % 2], 8, 0.4, flat=0.45) for i in range(5)]
        r.fixed(join(w), f"wing{n}")
        l = [tube([(0.06 * s, 0.34, 0), (0.06 * s, 0.2, 0.01)], [0.055, 0.02], "metal", g, 10), tube([(0.06 * s, 0.21, 0.01), (0.06 * s, 0.02, 0.0)], 0.013, "metal", "#8a5a1e", 8)]
        for a in (-0.5, 0, 0.5, np.pi):
            l.append(tube([(0.06 * s, 0.018, 0), (0.06 * s + np.sin(a) * 0.05, 0.014, np.cos(a) * 0.05), (0.06 * s + np.sin(a) * 0.085, 0.006, np.cos(a) * 0.085)], [0.012, 0.01, 0.003], "metal", "#8a5a1e", 6))
        r.fixed(join(l), f"leg{n}")
    return r.out()


def horse():
    """A carousel horse, 1 tall at the ears, nose to +z."""
    B = {"body": (None, (0, 0.55, -0.1), (0, 0.55, 0.1)), "neck": ("body", (0, 0.6, 0.2), (0, 0.82, 0.32)), "head": ("neck", (0, 0.86, 0.33), (0, 0.78, 0.5)), "tail": ("body", (0, 0.6, -0.32), (0, 0.38, -0.44))}
    for s, n in ((1, "L"), (-1, "R")):
        B[f"fore{n}"] = ("body", (0.085 * s, 0.5, 0.2), (0.085 * s, 0.27, 0.22))
        B[f"shin{n}"] = (f"fore{n}", (0.085 * s, 0.27, 0.22), (0.085 * s, 0.02, 0.2))
        B[f"thigh{n}"] = ("body", (0.09 * s, 0.5, -0.24), (0.09 * s, 0.29, -0.27))
        B[f"hock{n}"] = (f"thigh{n}", (0.09 * s, 0.29, -0.27), (0.09 * s, 0.02, -0.28))
    r = Rig(B)
    f = Clay().egg((0, 0.54, 0.16), (0.125, 0.145, 0.15)).egg((0, 0.55, -0.2), (0.135, 0.145, 0.16), k=0.08).egg((0, 0.53, -0.02), (0.125, 0.13, 0.2), k=0.08)
    f.cone((0, 0.6, 0.2), (0, 0.83, 0.32), 0.105, 0.062, k=0.07, flat=1.15).cone((0, 0.85, 0.33), (0, 0.79, 0.44), 0.06, 0.042, k=0.04).egg((0, 0.765, 0.485), (0.038, 0.038, 0.05), (25, 0, 0), k=0.035)
    for s in (1, -1):
        f.cone((0.026 * s, 0.9, 0.31), (0.036 * s, 0.965, 0.315), 0.018, 0.004, k=0.012, both=False)
        for up, kn, ho in (((0.08, 0.48, 0.2), (0.085, 0.27, 0.225), (0.085, 0.07, 0.2)), ((0.085, 0.5, -0.24), (0.09, 0.29, -0.275), (0.09, 0.07, -0.27))):
            u, q, w = (np.array(p) * [s, 1, 1] for p in (up, kn, ho))
            f.cone(u, q, 0.072, 0.033, k=0.06).cone(q, w, 0.031, 0.021, k=0.015).egg(q, (0.033, 0.036, 0.034), k=0.02).cone(w, w - [0, 0.045, -0.008], 0.023, 0.03, k=0.015)
    f.egg((0.05, 0.79, 0.47), (0.0, 0.0, 0.0) if False else (0.006, 0.008, 0.01), k=0.006, cut=True, both=True)
    f.bumps(lambda p: 0.003 * fbm(p * 6, 2, 3))

    def coat(v, n):
        c = np.tile(rgb("#f1ece0"), (len(v), 1))
        a, _ = cells(v * 13, 3)
        d = smooth(0.38, 0.2, a) * (v[:, 1] > 0.35) * (v[:, 2] < 0.1) * 0.5
        c = c * (1 - d[:, None]) + rgb("#8f8a86") * d[:, None]
        c[v[:, 1] < 0.055] = rgb("#3a2a20")
        nose = smooth(0.46, 0.5, v[:, 2])
        return c * (1 - nose[:, None]) + rgb("#c9968a") * nose[:, None]

    bones = [b for b in B if b != "tail"]
    r.tie(shape(f, 0.0085, 6200, "tin", None, 0.5, coat), bones, 5)
    gold, red, blue = "#d6a548", "#b3261e", "#24507a"
    for s in (1, -1):
        r.fixed(join([lathe([(0.0145, 0), (0.012, 0.005), (0, 0.007)], "smooth", "#1a0f0a", 14).turn(-s * np.pi / 2, "z").move(0.049 * s, 0.842, 0.385)]), "head")
    # Mane and tail in curls.
    for i in range(11):
        t = i / 10
        a = np.array([0, 0.93 - 0.3 * t, 0.29 - 0.16 * t])
        s = 1 if i % 2 else -1
        r.tie(tube([a, a + [0.05 * s, 0.0, -0.03], a + [0.085 * s, -0.06, -0.02], a + [0.07 * s, -0.11, 0.0]], [0.022, 0.026, 0.02, 0.004], "rope", "#d9b36a", 8, 0.12), ["neck", "head"], 4)
    for i in range(7):
        a = (i - 3) * 0.012
        r.tie(tube([(a, 0.6, -0.33), (a * 2, 0.6, -0.42), (a * 3, 0.48, -0.47), (a * 3.5, 0.34, -0.44), (a * 3, 0.27, -0.47)], [0.02, 0.026, 0.026, 0.018, 0.003], "rope", "#d9b36a", 8, 0.12), ["tail"], 3)
    # Saddle, cloth, bridle, pole.
    sd = [sheet(lambda u, v: np.stack([np.sin((v - 0.5) * 3.0) * 0.143, 0.55 + np.cos((v - 0.5) * 3.0) * 0.15, -0.15 + u * 0.27], 1), 6, 18, "linen", red, 0.2, two=True)]
    for z in (-0.15, 0.12):
        sd.append(tube([(np.sin(a) * 0.146, 0.55 + np.cos(a) * 0.153, z) for a in np.linspace(-1.5, 1.5, 17)], 0.0085, "metal", gold, 6))
    sd.append(shape(Clay().egg((0, 0.695, -0.02), (0.085, 0.03, 0.12)).egg((0, 0.725, 0.07), (0.05, 0.035, 0.025), k=0.03).egg((0, 0.725, -0.12), (0.08, 0.04, 0.025), k=0.03), 0.006, 900, "leather", "#7a3a22", 0.3))
    sd.append(tube([(0, 0.1 if False else 0.4, 0.13), (0, 1.75, 0.13)], 0.017, "metal", gold, 10))
    r.fixed(join(sd), "body")
    br = [tube([(np.sin(a) * 0.052, 0.8 + np.cos(a) * 0.05, 0.43) for a in np.linspace(0, 2 * np.pi, 19)], 0.006, "leather", blue, 6), ball(0.022, 2).move(0, 0.945, 0.36)]
    paint(br[-1], "metal", gold)
    for s in (1, -1):
        br.append(tube([(0.052 * s, 0.8, 0.43), (0.06 * s, 0.86, 0.345), (0.02 * s, 0.92, 0.33)], 0.006, "leather", blue, 6))
    r.fixed(join(br), "head")
    ch = [tube([(np.sin(a) * 0.115, 0.58 - np.cos(a) * 0.05, 0.27 + np.cos(a) * 0.045) for a in np.linspace(-1.5, 1.5, 13)], 0.012, "leather", blue, 6)]
    for a in np.linspace(-1.2, 1.2, 5):
        b = ball(0.014, 1).move(np.sin(a) * 0.12, 0.578 - np.cos(a) * 0.05, 0.283 + np.cos(a) * 0.045)
        paint(b, "metal", gold)
        ch.append(b)
    r.fixed(join(ch), "body")
    return r.out()


def trike():
    """Mimms' clockwork tricycle, 1.2 long, front to +z. He is put on the saddle by the game."""
    B = {"body": (None, (0, 0.4, 0), (0, 0.6, 0)), "fork": ("body", (0, 0.85, 0.38), (0, 0.4, 0.5)), "front": ("fork", (0, 0.42, 0.5), (0.1, 0.42, 0.5)), "back": ("body", (0, 0.24, -0.42), (0.1, 0.24, -0.42))}
    r = Rig(B)
    g = "#23493f"
    frame = [tube(p, 0.022, "smooth", g, 9) for p in ([(0, 0.8, 0.36), (0, 0.62, 0.1), (0, 0.34, -0.3), (0, 0.24, -0.42)], [(0, 0.62, 0.1), (0, 0.78, -0.12)], [(-0.3, 0.24, -0.42), (0.3, 0.24, -0.42)])]
    frame.append(shape(Clay().egg((0, 0.83, -0.14), (0.1, 0.03, 0.09)).egg((0, 0.835, -0.02), (0.035, 0.025, 0.1), k=0.05), 0.006, 700, "leather", "#6a3a22", 0.3))
    # A works-box with a key, and a hamper for the loot.
    frame += [box(-0.13, 0.13, 0.28, 0.5, -0.36, -0.12, "metal", BRASS, 0.02), tube([(0.13, 0.4, -0.24), (0.24, 0.4, -0.24)], 0.014, "metal", BRASS, 8), ring(0.045, 0.012, "metal", BRASS, 16, 7).turn(np.pi / 2, "x").turn(np.pi / 2).move(0.27, 0.4, -0.29), ring(0.045, 0.012, "metal", BRASS, 16, 7).turn(np.pi / 2, "x").turn(np.pi / 2).move(0.27, 0.4, -0.19)]
    frame += [box(-0.22, 0.22, 0.52, 0.76, -0.62, -0.3, "rope", "#b08e5e", 0.02, 0.2), box(-0.235, 0.235, 0.75, 0.79, -0.635, -0.285, "rope", "#9a7a4e", 0.012, 0.2)]
    r.fixed(join(frame), "body")
    fk = [tube([(0.045 * s, 0.42, 0.5), (0.045 * s, 0.75, 0.42), (0, 0.86, 0.38)], 0.014, "smooth", g, 7) for s in (1, -1)]
    fk.append(tube([(-0.26, 0.98, 0.2), (-0.2, 1.04, 0.3), (0, 1.02, 0.36), (0.2, 1.04, 0.3), (0.26, 0.98, 0.2)], 0.013, "metal", STEEL, 8))
    fk.append(tube([(0, 0.86, 0.38), (0, 1.03, 0.355)], 0.016, "smooth", g, 8))
    for s in (1, -1):
        fk.append(tube([(0.265 * s, 0.975, 0.19), (0.29 * s, 0.94, 0.1)], 0.018, "leather", "#6a3a22", 8))
    lamp = lathe([(0.03, -0.03), (0.055, 0.0), (0.06, 0.04), (0.06, 0.04), (0.05, 0.043), (0, 0.045)], "metal", BRASS, 18).turn(np.pi / 2, "x").move(0, 0.9, 0.44)
    fk.append(lamp)
    r.fixed(join(fk), "fork")
    r.fixed(wheel(0.42, 0.03, "#7a1f28", 16).turn(np.pi / 2).move(0, 0.42, 0.5), "front")
    r.fixed(join([wheel(0.24, 0.028, "#7a1f28", 10).turn(np.pi / 2).move(0.3 * s, 0.24, -0.42) for s in (1, -1)]), "back")
    return r.out()


def ant():
    """12 mm long as built; feelers to +z."""
    k = 0.001
    c = "#2a1510"
    m = [shape(Clay().egg((0, 3.2, -3.6), (1.5, 1.45, 2.2)).egg((0, 3.4, 0.2), (0.85, 0.85, 1.5), k=0.6).egg((0, 3.5, -1.3), (0.45, 0.5, 0.5), k=0.4).egg((0, 3.7, 2.9), (1.25, 1.1, 1.35), k=0.4), 0.3, 420, "smooth", c, 9)]
    for s in (1, -1):
        for i, z in enumerate((1.0, 0.1, -0.8)):
            m.append(tube([(0.5 * s, 3.2, z), (2.0 * s, 4.4, z + (1 - i) * 1.2), (3.3 * s, 0.05, z + (1 - i) * 2.4)], [0.22, 0.18, 0.1], "smooth", c, 4))
        m.append(tube([(0.5 * s, 4.2, 3.8), (1.4 * s, 5.4, 4.8), (1.7 * s, 5.0, 6.4)], [0.14, 0.12, 0.09], "smooth", c, 4))
    return join(m).scale(k)


ALL = dict(cat=cat, gull=gull, duck=duck, major=major, cockerel=cockerel, horse=horse, trike=trike, ant=ant)
for _n, _c in PEOPLE.items():
    ALL[_n] = lambda c=dict(name=_n, **_c): build(c)

if __name__ == "__main__":
    from town import save, shaded
    from trace import Tree

    out = sys.argv[1]
    for n in sys.argv[2:] or list(ALL):
        m = ALL[n]()
        size = np.linalg.norm(m.v.max(0) - m.v.min(0))
        shaded(m, Tree(m.v, m.t), size * 0.12, 48, size * 0.002)
        m.ao = 0.25 + 0.75 * m.ao
        save(out, f"m_{n}", m, kind="model", model=n)
        if hasattr(m, "rig"):
            np.savez(f"{out}/m_{n}.skin.npz", j=m.joints, w=m.weights.astype(F))
            json.dump(m.rig, open(f"{out}/m_{n}.rig.json", "w"))
        print(n, len(m.t), m.v.min(0).round(2), m.v.max(0).round(2), flush=True)

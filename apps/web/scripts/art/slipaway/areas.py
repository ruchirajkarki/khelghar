"""Builds each room out of its plan: walls and furniture from the solids,
modelled props, trims, signs and lights. Then unwraps it for the light bake.

  python areas.py <folder with plan.json> <fonts folder> [area ...]
"""

import json
import sys

import parts
from kit import *
from parts import GLASS, GLOW, LAYERS, SIGN, bev, bent, disc, face_uv, lump, quad, ring, rod, turned
from PIL import ImageDraw, ImageFont

RAW, FONTS = sys.argv[1:3]
plan = json.load(open(f"{RAW}/plan.json"))
NAMES = {v: k for k, v in LAYERS.items()}
AREAS = ["hall", "kitchen", "vents", "penguins", "shop", "plant", "tank", "roof"]
only = sys.argv[3:] or AREAS


# --- Signs, drawn once -------------------------------------------------------------


def draw_signs():
    S = 1024
    im = Image.new("RGB", (S, S), "#888888")
    d = ImageDraw.Draw(im)
    font = lambda f, s: ImageFont.truetype(f"{FONTS}/{f}.ttf", s)
    head, body = "head", "body"

    def put(name, box, bg):
        x0, y0, x1, y1 = box
        parts.SIGNS[name] = (x0 / S, y0 / S, x1 / S, y1 / S)
        d.rectangle(box, fill=bg)
        return x0, y0, x1, y1

    def text(cx, cy, s, f, size, fill, anchor="mm"):
        d.text((cx, cy), s, font=font(f, size), fill=fill, anchor=anchor)

    x0, y0, x1, y1 = put("wet", (0, 0, 180, 240), "#f2c21c")
    d.polygon([(90, 16), (164, 142), (16, 142)], outline="#141414", width=9)
    # A slipping octopus: somebody at the aquarium has a sense of humour.
    d.ellipse((66, 66, 108, 104), fill="#141414")
    for k in range(6):
        a = 60 + 9 * k
        d.line([(a, 100), (a - 14 + 6 * k, 118), (a - 20 + 9 * k, 130)], fill="#141414", width=5)
    text(90, 172, "Careful,", body, 34, "#141414")
    text(90, 206, "wet floor", body, 34, "#141414")

    def wide(name, box, bg, fg, a, b=None):
        x0, y0, x1, y1 = put(name, box, bg)
        if b:
            text((x0 + x1) / 2, y0 + (y1 - y0) * 0.38, a, head, int((y1 - y0) * 0.46), fg)
            text((x0 + x1) / 2, y0 + (y1 - y0) * 0.76, b, body, int((y1 - y0) * 0.24), fg)
        else:
            text((x0 + x1) / 2, (y0 + y1) / 2, a, head, int((y1 - y0) * 0.55), fg)

    wide("reef", (190, 0, 700, 110), "#123240", "#f0e6cc", "The Reef Hall", "Please don't tap on the glass")
    wide("staff", (190, 114, 446, 196), "#e8e2d0", "#a8321e", "Staff only")
    wide("exit", (450, 114, 700, 196), "#0c5a34", "#d8ffe4", "Way out")
    wide("shop", (190, 200, 700, 300), "#8a3a2c", "#f6e6c4", "The Gift Shop")
    wide("penguins", (704, 0, 1024, 110), "#16405a", "#eaf4fa", "Penguins", "They bite. So does the food.")
    wide("great", (704, 114, 1024, 224), "#0c2c40", "#d8eef6", "The Great Tank", "Whale shark, one, enormous")
    wide("van", (704, 228, 1024, 388), "#dfe6e2", "#1c5a70", "Harbour Fish", "Fresh every morning. Sorry.")
    x0, y0, x1, y1 = put("gauge", (0, 250, 128, 378), "#f4efe0")
    d.ellipse((4, 254, 124, 374), outline="#202020", width=5)
    for k in range(11):
        a = np.radians(140 + 26 * k)
        d.line([(64 + 50 * np.cos(a), 314 + 50 * np.sin(a)), (64 + 40 * np.cos(a), 314 + 40 * np.sin(a))], fill="#202020" if k < 8 else "#c02818", width=4)
    d.line([(64, 314), (64 + 38 * np.cos(4.4), 314 + 38 * np.sin(4.4))], fill="#c02818", width=5)
    x0, y0, x1, y1 = put("alarm", (134, 304, 262, 432), "#e8e4da")
    text(198, 340, "Break", body, 30, "#b02018")
    text(198, 372, "glass", body, 30, "#b02018")
    text(198, 408, "sprinklers", body, 22, "#202020")

    def picture(name, box, sky, sea, what):
        x0, y0, x1, y1 = put(name, box, sky)
        w, h = x1 - x0, y1 - y0
        d.rectangle((x0, y0 + h * 0.45, x1, y1), fill=sea)
        cx, cy = x0 + w / 2, y0 + h * 0.6
        if what == "whale":
            d.ellipse((cx - w * 0.36, cy - h * 0.13, cx + w * 0.3, cy + h * 0.13), fill="#e8f0ec")
            d.polygon([(cx + w * 0.26, cy), (cx + w * 0.44, cy - h * 0.14), (cx + w * 0.4, cy + h * 0.12)], fill="#e8f0ec")
        elif what == "octopus":
            d.ellipse((cx - w * 0.16, cy - h * 0.25, cx + w * 0.16, cy + h * 0.02), fill="#d85a3a")
            for k in range(6):
                a = cx - w * 0.14 + k * w * 0.056
                d.line([(a, cy), (a + (k - 2.5) * w * 0.05, cy + h * 0.13), (a + (k - 2.5) * w * 0.1, cy + h * 0.24)], fill="#d85a3a", width=max(2, int(w * 0.05)))
        elif what == "penguin":
            d.ellipse((cx - w * 0.15, cy - h * 0.28, cx + w * 0.15, cy + h * 0.2), fill="#16181c")
            d.ellipse((cx - w * 0.09, cy - h * 0.16, cx + w * 0.09, cy + h * 0.17), fill="#f0ece0")
        elif what == "sun":
            d.ellipse((cx - w * 0.2, y0 + h * 0.2, cx + w * 0.2, y0 + h * 0.2 + w * 0.4), fill="#f6d060")
        elif what == "boat":
            d.polygon([(cx - w * 0.26, cy - h * 0.06), (cx + w * 0.3, cy - h * 0.06), (cx + w * 0.2, cy + h * 0.06), (cx - w * 0.2, cy + h * 0.06)], fill="#f0e8d8")
            d.polygon([(cx, cy - h * 0.34), (cx, cy - h * 0.08), (cx + w * 0.22, cy - h * 0.08)], fill="#d84a34")
        else:
            for k in range(5):
                a = cx - w * 0.3 + k * w * 0.15
                d.line([(a, y1 - 2), (a + w * 0.05, cy), (a - w * 0.02, cy - h * 0.12)], fill=["#e87a5a", "#e8b84a", "#c87ac0"][k % 3], width=max(3, int(w * 0.05)))
        d.rectangle((x0, y0, x1 - 1, y1 - 1), outline="#f4ecdc", width=max(3, int(w * 0.035)))

    cards = [("#f0c890", "#2a7a90", "whale"), ("#a8d8e0", "#1c6a80", "octopus"), ("#d8e8f0", "#6aa0b8", "penguin"), ("#f08a5a", "#3a5a88", "sun"), ("#c8e4e8", "#2a8a98", "boat"), ("#8ac8d0", "#1a5a70", "coral")]
    for k, (a, b, c) in enumerate(cards):
        picture(f"card{k}", (2 + 96 * k, 440, 92 + 96 * k, 570), a, b, c)
    for k, (a, b, c, t) in enumerate([("#0e3a50", "#0a2838", "whale", "Meet Isolde"), ("#e8a850", "#b8502c", "octopus", "Eight arms, three hearts"), ("#bfe0ee", "#4a90b0", "penguin", "Feeding, half past two"), ("#f4d8a0", "#1c7a88", "coral", "The living reef")]):
        box = (2 + 206 * k, 580, 202 + 206 * k, 880)
        picture(f"poster{k}", box, a, b, c)
        text(box[0] + 100, 610, t, head, 26 if len(t) < 14 else 18, "#f6eedc" if k in (0,) else "#142028")
    im.save(f"{RAW}/signs.png")


draw_signs()


# --- From solids to surfaces -----------------------------------------------------------


def place(m, s):
    if s["m"]:
        r = np.array(s["m"]).reshape(3, 3).T
        return m.moved(r, s["at"])
    return m.moved(None, s["at"])


def solid_parts(s, area):
    layer, tint = NAMES[s["mat"]], s["tint"]
    h = np.array(s["half"])
    if s["shape"] == "box":
        see = [area in f for f in s["faces"]]
        if not any(see):
            return []
        r = s["round"] if s["round"] > 0.012 else 0.0
        if layer in ("ice", "rock") and s["round"] > 0.07:
            r = s["round"]
        m = bev(h * 2, (0, -h[1], 0), r, 0, see)
        return [(place(m, s), layer, tint)]
    if s["area"] != area:
        return []
    if s["shape"] == "ball":
        if layer in ("rock", "ice"):
            big = h.max() > 1
            return [(place(lump((0, 0, 0), h * 0.97, s["i"], 0.11 if layer == "rock" else 0.04, 2.4, 1300 if big else 420), s), layer, tint)]
        return [(place(lump((0, 0, 0), h, s["i"], 0.03, 2, 300), s), layer, tint)]
    r, half = h[0], h[1]
    sides = 24 if r > 0.9 else 18 if r > 0.3 else 12 if r > 0.09 else 8 if r > 0.04 else 6
    m = rod((0, -half, 0), (0, half, 0), r, sides)
    out = [(place(m, s), layer, tint)]
    if layer == "paint" and 0.1 < r < 0.3 and half > 0.8 and area == "plant":
        # Flanges and bolts where lengths of pipe meet.
        n = max(1, int(half / 1.1))
        for k in range(n):
            y = -half + (k + 0.5) * 2 * half / n
            f = [turned([(r, -0.03), (r * 1.45, -0.03), (r * 1.45, 0.03), (r, 0.03)], (0, y, 0), 16)]
            f += [rod((np.cos(a) * r * 1.27, y - 0.045, np.sin(a) * r * 1.27), (np.cos(a) * r * 1.27, y + 0.045, np.sin(a) * r * 1.27), 0.016, 6) for a in np.linspace(0, 6.283, 7)[:-1]]
            out.append((place(join(*f), s), "steel", 0xB8BCB8))
    return out


def wall_trim(area):
    """Skirting, cornices, frames, notices and light fittings."""
    out = []
    room = next(r for r in plan["rooms"] if r["area"] == area)
    lo, hi = ([room[k][c] for c in "xyz"] for k in ("lo", "hi"))
    B = lambda a, b, layer, tint, r=0.008: out.append((bev(np.subtract(b, a), ((a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2), r), layer, tint))

    def skirting(h, t, layer, tint, gaps, y=0.0, sides="nsew"):
        for side in sides:
            along = (lo[0], hi[0]) if side in "ns" else (lo[2], hi[2])
            cuts = sorted(gaps.get(side, []))
            at = along[0]
            for g in [*cuts, (along[1], along[1])]:
                if g[0] - at > 0.05:
                    if side in "ns":
                        z = lo[2] if side == "n" else hi[2] - t
                        B((at, y, z), (g[0], y + h, z + t), layer, tint)
                    else:
                        x = lo[0] if side == "w" else hi[0] - t
                        B((x, y, at), (x + t, y + h, g[0]), layer, tint)
                at = g[1]

    def frame(axis, at, u, v, w=0.09, d=0.05, layer="paint", tint=0x3A4A50, foot=False):
        """Round an opening, on the plane axis = at, standing out by d."""
        rects = [((u[0] - w, v[0] if foot else v[0] - w), (u[0], v[1] + w)), ((u[1], v[0] if foot else v[0] - w), (u[1] + w, v[1] + w)), ((u[0], v[1]), (u[1], v[1] + w))]
        if not foot:
            rects.append(((u[0], v[0] - w), (u[1], v[0])))
        for (a, b), (c, e) in rects:
            if axis == "x":
                B((min(at, at + d), b, a), (max(at, at + d), e, c), layer, tint)
            else:
                B((a, b, min(at, at + d)), (c, e, max(at, at + d)), layer, tint)

    def notice(name, w, h, at, yaw, thick=0.02, back=0x2A3438):
        m = bev((w + 0.05, h + 0.05, thick), (0, -h / 2 - 0.025, thick / 2), 0.006).moved(rot("y", yaw), at)
        out.append((m, "wood", back))
        out.append((face_uv(quad(w, h, (0, 0, thick + 0.004)), name).moved(rot("y", yaw), at), SIGN, 0xFFFFFF))

    def panel(at, size, color, down=0.05, housing=0xD8DCDC):
        x, y, z = at
        out.append((bev((size[0] + 0.1, down, size[1] + 0.1), (x, y + 0.004, z), 0.01), "paint", housing))
        q = quad(size[0], size[1], (0, 0, 0)).moved(rot("x", np.pi / 2), (x, y, z))
        if q.n[0][1] > 0:
            q.n, q.t = -q.n, q.t[:, ::-1]
        out.append((q, GLOW, color))

    if area == "hall":
        skirting(0.16, 0.03, "wood", 0x4A3A30, {"e": [(1.9, 3.3), (8.9, 10.5)]})
        skirting(0.12, 0.09, "plaster", 0x5A7480, {}, 4.88)
        # Panelling to waist height.
        skirting(0.05, 0.045, "wood", 0x4A3A30, {"e": [(1.9, 3.3), (8.9, 10.5)], "s": [(2.35, 9.65)], "n": [(2, 4), (6, 8), (10, 12)]}, 1.02)
        frame("x", 16, (2, 3.2), (0, 2.1), foot=True, d=-0.04)
        frame("x", 16, (9, 10.4), (0, 2.2), foot=True, d=-0.04)
        frame("z", 12, (2.5, 9.5), (0.7, 4.3), 0.16, -0.12, "paint", 0x2A3C44)
        for x in (4.83, 7.17):
            B((x - 0.04, 0.7, 11.94), (x + 0.04, 4.3, 12.0), "paint", 0x2A3C44)
        notice("staff", 0.62, 0.2, (15.99, 2.36, 2.6), -np.pi / 2)
        notice("shop", 1.2, 0.24, (15.99, 2.46, 9.7), -np.pi / 2)
        notice("reef", 1.7, 0.37, (8.99, 3.1, 0.01), 0)
        notice("great", 1.4, 0.48, (11.2, 2.9, 11.99), np.pi)
        notice("poster1", 0.8, 1.2, (0.01, 1.9, 9.6), np.pi / 2)
        notice("poster0", 0.8, 1.2, (13.3, 1.9, 11.99), np.pi)
        notice("poster3", 0.8, 1.2, (15.99, 1.9, 6.1), -np.pi / 2)
        panel((12.8, 4.93, 9.6), (0.5, 0.5), 0xFFD9A8)
        panel((8.5, 4.93, 1.6), (0.5, 0.5), 0x334450)
        for x in (2, 6, 10):
            frame("z", 0.9, (x + 0.06, x + 1.94), (1.02, 2.33), 0.07, 0.035, "paint", 0x3A5864)
        for x, z in ((0.5, 3.2), (4.5, 3.2), (0.5, 7.2), (4.5, 7.2)):
            B((x - 0.05, 0.78, z - 0.05), (x + 0.05, 3.24, z + 0.05), "steel", 0x8898A0)
        B((0.42, 0.76, 3.12), (4.58, 0.83, 7.28), "steel", 0x8898A0, 0.015)
        out.extend((ring((8.5, y, 5.5), 1.46, 0.055, "y", 40, 6), "steel", 0x8898A0) for y in (0.72, 4.18))
        # Reef in each wall tank, and in yours and the round one.
        out.extend(parts.garden(3, [(2.5, 1.0, 0.45), (3.2, 1.0, 0.35), (6.6, 1, 0.4), (7.5, 1, 0.45), (10.5, 1, 0.4), (11.4, 1, 0.45)], 0.5))
        out.extend(parts.garden(8, [(2.55, 0.92, 6.45), (2.85, 0.92, 6.3), (2.4, 0.92, 6.75), (1.0, 1.7, 6.0), (1.9, 1.62, 6.2), (3.6, 1.25, 6.6), (1.2, 1.7, 3.95), (3.9, 0.92, 3.6)], 0.5))
        out.extend((lump((8.5 + 0.7 * np.cos(a), 0.9, 5.5 + 0.7 * np.sin(a)), (0.45, 0.7 + 0.25 * np.sin(a * 2), 0.45), 40 + k, 0.2), "rock", 0xB8A898) for k, a in enumerate((0, 1.6, 3.1, 4.6)))
        out.extend(parts.garden(12, [(8.5, 1.0, 5.5), (9.1, 1.5, 5.6), (8.4, 1.75, 6.15), (7.9, 1.5, 5.4), (8.6, 1.4, 4.9)], 0.75))
        out.extend((lump((x, 1.0, 0.45), (0.85, 0.12, 0.38), 60 + x, 0.1), "sand", 0xFFFFFF) for x in (3, 7, 11))
        # Shells and stars in the children's pool.
        for x, z, r, c in ((12.0, 9.2, 0.13, 0xE07040), (13.4, 10.2, 0.11, 0xC04858), (13.7, 9.0, 0.12, 0xE0A040)):
            arms = [bent([(x, 0.15, z), (x + np.cos(a) * r * 0.6, 0.155, z + np.sin(a) * r * 0.6), (x + np.cos(a) * r, 0.13, z + np.sin(a) * r)], [0.032, 0.022, 0.006], 6) for a in np.linspace(0, 6.283, 6)[:-1] + x]
            out.append((join(*arms), "coral", c))
    elif area == "kitchen":
        skirting(0.1, 0.02, "whiteTile", 0x6A7478, {"w": [(1.9, 3.3)]})
        frame("x", 16.3, (2, 3.2), (0, 2.1), foot=True, d=0.04)
        frame("x", 26, (5, 6), (1, 1.55), 0.07, -0.05, "steel", 0xB8C0C0)
        panel((19.2, 3.34, 2.2), (1.4, 0.25), 0xFFF2DA)
        panel((23, 3.34, 6.2), (1.4, 0.25), 0xFFF2DA)
        panel((22, 1.985, 0.35), (0.7, 0.2), 0xFFD9A0, 0.02, 0x909898)
        out.append((parts.lever_plate(None, 0)[0][0].moved(None, (20.7, 1.75, 0)), "steel", 0x8A9294))
        # A rail of ladles, a knife rack, a shelf of tins, a clock.
        out.append((rod((17.2, 1.55, 0.09), (20.2, 1.55, 0.09), 0.012), "steel", 0xFFFFFF))
        for k, x in enumerate(np.linspace(17.4, 20.0, 9)):
            l = 0.24 + 0.05 * (k % 3)
            out.append((rod((x, 1.54, 0.09), (x, 1.54 - l, 0.09), 0.007, 5), "steel", 0xF0F0F0))
            out.append((turned([(1e-3, -0.05), (0.035, -0.035), (0.045, 0), (0.04, 0), (0.03, -0.03), (1e-3, -0.042)], (x, 1.52 - l, 0.105), 9), "steel", 0xF0F0F0))
        B((17.2, 1.95, 0), (20.2, 1.985, 0.3), "steel", 0xD8DCDC)
        rng = np.random.default_rng(6)
        x = 17.32
        while x < 20.1:
            r, h = rng.uniform(0.045, 0.075), rng.uniform(0.12, 0.26)
            out.append((turned([(1e-3, 0), (r, 0), (r, h), (r * 0.92, h), (1e-3, h - 0.004)], (x + r, 1.985, 0.15), 12), rng.choice(["steel", "plastic", "card"]), int(rng.choice([0xC84A34, 0xE0B040, 0x4A88A0, 0xE8E0D0, 0x5A8A5A]))))
            x += 2 * r + 0.02
        for k in range(7):
            out.append((bev((0.24, 0.02, 0.17), (24.0 - 0.015 * (k % 2), 0.9 + 0.0, 0.1), 0.004), "plastic", 0xE8E8E0)) if k == 0 else None
        B((23.05, 0, 0.02), (24.75, 0.9, 0.78), "steel", 0xD8DCDC, 0.012)
        out.append((bev((0.42, 0.03, 0.28), (23.6, 0.9, 0.4), 0.008), "plastic", 0x68A888))
        out.append((parts.bent([(23.45, 0.94, 0.45), (23.7, 0.94, 0.42)], 0.012, 6), "plastic", 0x202020))
        out.append((bev((0.24, 0.004, 0.045), (23.83, 0.937, 0.405), 0.001, 0.12), "steel", 0xFFFFFF))
        # What the lobster is in.
        out.append((bev((0.76, 0.3, 0.46), (22.7, 0.925, 4.0), 0.004), "ice", 0xE8F0F0))
        # Boxes on the rack.
        for y, z, c, h in ((0.18, 6.8, 0xC8A878, 0.32), (0.18, 7.35, 0xD8C098, 0.26), (0.7, 6.75, 0xE8E4D8, 0.2), (1.78, 6.85, 0xC8A878, 0.24), (1.78, 7.5, 0xB89868, 0.3)):
            out.append((bev((0.55, h, 0.42), (25.3, y, z), 0.005, 0.1 * (h - 0.25) * 10), "card", c))
        for k in range(4):
            out.append((turned([(1e-3, 0), (0.12, 0.003), (0.17, 0.035), (0.165, 0.037), (0.11, 0.01), (1e-3, 0.008)], (25.25, 1.245 + 0.018 * k, 7.55), 16), "plastic", 0xF0F0E8))
    elif area == "vents":
        out.clear()
    elif area == "penguins":
        frame("x", 26.3, (5, 6), (1, 1.55), 0.07, 0.05, "steel", 0xB8C0C0)
        panel((30, 4.93, 3), (4, 0.6), 0xD8F0FF)
        panel((35, 4.93, 5.5), (3, 0.5), 0xBFE0FF)
        notice("penguins", 2.2, 0.75, (32.6, 3.1, 7.99), np.pi)
        out.append((bev((0.95, 2.05, 0.06), (28.2, 0, 7.96), 0.01), "paint", 0x5A7C8C))
        frame("z", 8, (27.72, 28.68), (0, 2.06), 0.08, -0.07, "steel", 0x9AA8A8, True)
        frame("z", 8, (34.6, 35.4), (-1.5, -0.7), 0.1, -0.05, "steel", 0x9AA8A8)
        # A painted horizon, icicles, ice on the walls.
        rng = np.random.default_rng(5)
        for _ in range(38):
            x, l = rng.uniform(26.6, 37.8), rng.uniform(0.1, 0.45)
            out.append((turned([(1e-3, 0), (0.012, l * 0.4), (0.035, l)], (x, 5 - l, rng.uniform(0.1, 0.5)), 6), "ice", 0xE8F6FF))
        for k in range(9):
            out.append((lump((26.35 + rng.uniform(0, 5.5), rng.uniform(0.0, 0.1), rng.choice([0.2, 7.85])), (rng.uniform(0.4, 0.8), rng.uniform(0.25, 0.7), 0.3), 70 + k, 0.12, 2.2, 260), "ice", 0xF0F8FF))
        for x in (28.6, 31.4, 34.2, 37):
            out.append((lump((x, 0.9, -0.05), (1.7, 1.3 + 0.5 * np.sin(x), 0.35), int(x * 7), 0.2, 1.8, 420), "ice", 0xB8D8EC))
    elif area == "shop":
        skirting(0.14, 0.025, "wood", 0x5A3C2C, {"w": [(8.9, 10.5)], "e": [(15.9, 17.3)]})
        skirting(0.1, 0.07, "wood", 0x7A5A40, {}, 3.5)
        frame("x", 16.3, (9, 10.4), (0, 2.2), foot=True, d=0.04, tint=0x5A3C2C, layer="wood")
        frame("x", 29.7, (16, 17.2), (0, 2.1), foot=True, d=-0.04)
        frame("z", 20, (19, 27), (0.9, 2.9), 0.12, -0.08, "wood", 0x5A3C2C)
        for x in (21, 23, 25):
            B((x - 0.035, 0.9, 19.95), (x + 0.035, 2.9, 20.02), "wood", 0x5A3C2C)
        notice("staff", 0.62, 0.2, (29.69, 2.33, 16.6), -np.pi / 2)
        notice("exit", 0.62, 0.2, (16.31, 2.45, 9.7), np.pi / 2)
        for k, x in enumerate((18.2, 20.0, 24.6, 26.2)):
            notice(f"poster{k}", 0.8, 1.2, (x, 2.0, 8.31), 0)
        panel((20.2, 3.55, 12.2), (0.6, 0.2), 0xFFDDB0)
        panel((25, 3.55, 16.8), (0.6, 0.2), 0x4A4038)
        # Behind the till: the guard's chair, his mug, a rug.
        x, z = 26.4, 9.55
        out.append((bev((0.52, 0.09, 0.5), (x, 0.44, z), 0.035), "fabric", 0x6A4038))
        out.append((bev((0.5, 0.62, 0.09), (x, 0.6, z - 0.24), 0.035).moved(None, (0, 0, 0)), "fabric", 0x6A4038))
        out.append((rod((x, 0.08, z), (x, 0.45, z), 0.03), "steel", 0xC0C0C0))
        out.extend((rod((x, 0.09, z), (x + 0.28 * np.cos(a), 0.05, z + 0.28 * np.sin(a)), 0.02, 6), "steel", 0xC0C0C0) for a in np.linspace(0, 6.283, 6)[:-1])
        out.extend((m, l, t) for m, l, t in parts.mug((26.55, 1.03, 10.75), 0xE8E0D0, 0.6))
        out.append((bev((3.2, 0.012, 2.2), (21, 0, 11.6), 0.004), "fabric", 0x8A4A3A))
        out.append((bev((2.8, 0.004, 1.8), (21, 0.012, 11.6), 0.001), "fabric", 0xC8A070))
    elif area == "plant":
        frame("x", 30, (16, 17.2), (0, 2.1), foot=True, d=0.04)
        frame("x", 30, (13, 13.9), (-3.3, -2.4), 0.12, 0.09, "steel", 0x788080)
        frame("z", 8.3, (34.6, 35.4), (-1.5, -0.7), 0.12, 0.09, "steel", 0x788080)
        panel((33, 2.72, 12), (1.2, 0.2), 0xFFE0B0)
        panel((39.8, 2.72, 18), (1.2, 0.2), 0xFFE0B0)
        out.append((turned([(0.07, 0), (0.07, 0.03), (0.05, 0.09), (1e-3, 0.11)], (0, 0, 0), 10).moved(rot("z", -np.pi / 2), (30.02, -1.8, 13.45)), GLOW, 0xFF4A30))
        out.append((ring((30.05, -1.8, 13.45), 0.085, 0.014, "x", 14, 5), "steel", 0x606868))
        # Bars under the walkway, and handrail feet.
        for x in np.arange(30.3, 40.4, 0.55):
            B((x - 0.015, -0.14, 15.8), (x + 0.015, -0.08, 17.4), "steel", 0x505858, 0.002)
        for z in np.arange(9.8, 15.8, 0.55):
            B((39.2, -0.14, z - 0.015), (40.4, -0.08, z + 0.015), "steel", 0x505858, 0.002)
        for k in range(5):
            out.append((bev((0.62, 0.95, 0.4), (32.6 + 0.7 * k, -4, 8.5), 0.015), "paint", 0x5A6A6A))
            out.append((bev((0.03, 0.02, 0.01), (32.5 + 0.7 * k, -3.35, 8.706), 0.002), GLOW, [0x58E890, 0x58E890, 0xFFB040, 0x58E890, 0xFF5038][k]))
        out.append((face_uv(quad(0.3, 0.3, (0, 0, 0)).moved(rot("y", np.pi / 2), (30.02, -1.35, 13.45)), "gauge"), SIGN, 0xFFFFFF))
        out.extend((rod((38.6, 1.9, 14.6), (38.6, 1.68, 14.6), 0.04, 8), "steel", 0xC0B090) for _ in range(1))
        out.extend((rod((x, -0.9, 19.6), (x, -0.9, 19.4), 0.045, 8), "steel", 0xC0B090) for x in (34.7, 32.3))
        out.append((rod((33.4, -0.9, 19.6), (33.4, -0.9, 19.42), 0.05, 8), "steel", 0xC0B090))
        out.append((rod((41.5, 1.5, 18.6), (41.24, 1.5, 18.6), 0.05, 8), "steel", 0xC0B090))
        out.append((rod((36.2, -2.3, 13.6), (36.2, -2.3, 13.74), 0.05, 8), "steel", 0xC0B090))
        out.extend(parts.crate((0.8,), 0) and [(m.moved(rot("y", 0.3), (33.2, -4, 14.2)), l, t) for m, l, t in parts.crate((0.8, 0.8, 0.8), 0)])
    elif area == "tank":
        frame("z", 12.3, (2.5, 9.5), (0.7, 4.3), 0.16, 0.12, "concrete", 0x8AA0A4)
        frame("x", 16, (13, 13.9), (-3.3, -2.4), 0.14, -0.1, "steel", 0x788080)
        frame("x", 0, (23.5, 29.5), (-3.98, -0.2), 0.2, 0.12, "steel", 0x687070)
        frame("z", 32, (2.8, 3.8), (4.5, 6.6), 0.08, -0.05, "steel", 0x788080, True)
        B((2.8, 4.5, 31.94), (3.8, 6.6, 31.99), "paint", 0x4A6A78)
        # Rails round the deck, a ladder, floats.
        for a, b in (((2.52, 5.4, 12.4), (2.52, 5.4, 29.6)), ((2.52, 5.4, 29.68), (15.9, 5.4, 29.68)), ((2.52, 4.95, 12.4), (2.52, 4.95, 29.6)), ((2.52, 4.95, 29.68), (15.9, 4.95, 29.68))):
            out.append((rod(a, b, 0.022, 6), "paint", 0xD8D8D0))
        for z in np.arange(12.5, 29.6, 1.9):
            out.append((rod((2.52, 4.5, z), (2.52, 5.42, z), 0.024, 6), "paint", 0xD8D8D0))
        for x in np.arange(4.3, 16, 1.9):
            out.append((rod((x, 4.5, 29.68), (x, 5.42, 29.68), 0.024, 6), "paint", 0xD8D8D0))
        for k in range(3):
            out.append((ring((0.2, 5.6, 17 + 0.9 * k), 0.3, 0.07, "x", 20, 8), "plastic", 0xE8622C if k % 2 else 0xF0F0E8))
        # Lamps in the roof: long blue panels between the beams.
        for z in (14.2, 18.5, 24.2, 29.4):
            for x in (4, 12):
                panel((x, 8.33, z), (3.2, 0.5), 0x9FD8FF, 0.05, 0x506068)
        rng = np.random.default_rng(31)
        for k in range(26):
            x, z = rng.uniform(0.6, 15.4), rng.uniform(13, 31.4)
            s = rng.uniform(0.12, 0.4)
            out.append((lump((x, -4, z), (s, s * 0.7, s * 0.9), 200 + k, 0.2, 2.2, 150), "rock", 0xC0B0A0))
        out.extend(parts.garden(77, [(rng.uniform(0.8, 15), -3.98, rng.uniform(13, 31)) for _ in range(14)], 0.5))
    elif area == "roof":
        for a, b in (((7.2, 8.7, 21.2), (7.4, 8.95, 22.8)), ((8.6, 8.7, 21.2), (8.8, 8.95, 22.8)), ((7.4, 8.7, 21.2), (8.6, 8.95, 21.4)), ((7.4, 8.7, 22.6), (8.6, 8.95, 22.8))):
            B(a, b, "steel", 0x788484, 0.015)
        # The front of the building: tall dark windows with stone round them.
        for z in (2.5, 5.5, 8.5, 14.6, 17.6, 20.6, 23.6, 26.6, 29.6):
            for y in (1.7, 5.0):
                lit = (z, y) in ((5.5, 1.7), (20.6, 5.0))
                frame("x", -0.3, (z - 0.55, z + 0.55), (y, y + 2.1), 0.14, -0.07, "concrete", 0xD0C8B8)
                q = quad(1.1, 2.1, (0, 0, 0)).moved(rot("y", -np.pi / 2), (-0.306, y + 1.05, z))
                out.append((q, GLOW if lit else "steel", 0xE8B060 if lit else 0x1C2A34))
        B((-0.42, 8.3, -0.3), (-0.3, 8.75, 32.3), "concrete", 0xD0C8B8, 0.03)
        B((-0.36, 4.3, -0.3), (-0.3, 4.5, 32.3), "concrete", 0xD0C8B8, 0.02)
        # Strings of bulbs.
        for a, b, n in (((0, 9.3, 23.6), (-10.5, 7, 21.6), 30), ((-4.5, 5.2, 25), (-10.5, 7, 21.6), 18), ((-4.5, 5.0, 12), (-4.5, 5.0, 18.4), 16), ((-4.5, 5.0, 25), (-4.5, 5.0, 32), 16)):
            t = np.linspace(0, 1, n + 1)
            sag = 0.7 if n != 16 else 0.45
            line = np.stack([a[k] + (b[k] - a[k]) * t - (np.sin(np.pi * t) * sag if k == 1 else 0) for k in range(3)], 1)
            out.append((parts.bent(line, 0.01, 4), "plastic", 0x202020))
            bulbs = [turned([(1e-3, -0.09), (0.028, -0.065), (0.024, -0.035), (0.012, -0.01), (1e-3, -0.01)], q, 6) for q in line[1:-1:2]]
            out.append((join(*bulbs), GLOW, 0xFFC878))
        # Bollards, a rope coil, lobster pots, the edge of the quay.
        for z in (9, 14.5, 32.5, 36):
            out.append((turned([(0.17, 0), (0.13, 0.05), (0.12, 0.32), (0.19, 0.38), (0.19, 0.46), (0.1, 0.52), (1e-3, 0.53)], (-11.5, 0.6, z), 14), "steel", 0x3A4040))
        out.extend((ring((-9.8, 0.63 + 0.045 * k, 33.4), 0.36 - 0.012 * k, 0.03, "y", 20, 5), "fabric", 0xC8B080) for k in range(5))
        B((-12.05, 0.42, 6), (-11.75, 0.66, 38), "concrete", 0xC8C4B8, 0.04)
        for k, z in enumerate((19.2, 20.2, 28.6)):
            for i in range(7):
                a = np.linspace(0, np.pi, 7)
                out.append((parts.bent([(-9.9 + 0.1 * i, 0.62 + 0.3 * np.sin(q), z + 0.28 * np.cos(q)) for q in a], 0.012, 4), "wood", 0xB09060))
            out.append((bev((0.72, 0.03, 0.58), (-9.6, 0.6, z), 0.006), "wood", 0x8A7048))
        for k in range(11):
            out.append((rod((-12.15, -6, 7 + 2.9 * k), (-12.15, 0.3, 7 + 2.9 * k), 0.14, 9), "wood", 0x5A4A3A))
        # The far side of the harbour: low hills and a few lit windows.
        rng = np.random.default_rng(44)
        for k in range(9):
            a = np.pi + (k - 4) * 0.33
            c = np.array([np.cos(a) * 95 - 5, -3, np.sin(a) * 95 + 22])
            out.append((lump(c, (24, rng.uniform(7, 15), 16), 300 + k, 0.25, 1.6, 300), "tar", 0x4A5A78))
            for _ in range(7):
                q = c * 0.86 + (rng.uniform(-14, 14), 0, rng.uniform(-14, 14))
                q[1] = rng.uniform(0.5, 4)
                out.append((bev((0.35, 0.45, 0.35), q, 0.001), GLOW, int(rng.choice([0xFFC070, 0xFFE0A8, 0xE89850]))))
        # The lighthouse.
        out.append((turned([(2, -2), (1.5, 7), (1.9, 7.1), (1.9, 7.5), (1e-3, 7.5)], (-46, 0, 2), 16), "plaster", 0xD8D0C4))
        out.append((turned([(1.0, 7.5), (1.0, 9.0), (1e-3, 9.0)], (-46, 0, 2), 12), GLOW, 0xFFF0C8))
        out.append((turned([(1.4, 9.0), (0.9, 9.8), (1e-3, 10.4)], (-46, 0, 2), 14), "paint", 0xA83A2C))
    return out


SMALL = {"coral", "fabric", "card"}


def unhex(t):
    return np.array([(t >> 16) & 255, (t >> 8) & 255, t & 255], F) / 255


def assemble(area):
    walls, detail, glow, signs, glass = [], [], [], [], []

    def put(m, layer, tint, prop=False):
        c = np.ones((len(m.v), 4), F)
        c[:, :3] = unhex(int(tint))
        if layer in (GLOW, SIGN, GLASS):
            m.c = c
            {GLOW: glow, SIGN: signs, GLASS: glass}[layer].append(m)
            return
        c[:, 3] = (LAYERS[layer] * 8 + 4) / 255
        m.c = c
        # Big plain surfaces get a light map; small busy things carry light at their corners.
        size = np.ptp(m.v, 0).max()
        (walls if size > 1.1 and len(m.t) < 260 and layer not in SMALL else detail).append(m)

    for i, s in enumerate(plan["solids"]):
        s["i"] = i
        if s["live"] or s["proxy"]:
            continue
        if s["clear"]:
            if s["area"] == area and s["tag"] is None:
                h = np.array(s["half"])
                m = bev(h * 2, (0, -h[1], 0), 0) if s["shape"] == "box" else turned([(h[0], -h[1]), (h[0], h[1])], (0, 0, 0), 48)
                put(place(m, s), GLASS, s["tint"])
            continue
        for m, l, t in solid_parts(s, area):
            put(m, l, t)
    for p in plan["props"]:
        if p["area"] != area:
            continue
        for m, l, t in parts.PROPS[p["model"]](p["size"], p.get("tint", 0xFFFFFF)):
            put(m.moved(rot("y", p["yaw"]), p["at"]), l, t, True)
    for m, l, t in wall_trim(area):
        put(m, l, t)
    return walls, detail, glow, signs, glass


def covered(uv, t):
    a, b = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
    return np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2


for area in only:
    walls, detail, glow, signs, glass = assemble(area)
    w = join(*walls)
    # Split shared corners apart so every face can sit on its own in the light map.
    src, t, uv = unwrap(w.v, w.t, 1024, 2)
    out = dict(wv=w.v[src], wn=w.n[src], wc=w.c[src], wt=t, wuv=uv)
    d = join(*detail)
    out.update(dv=d.v, dn=d.n, dc=d.c, dt=d.t)
    for tag, ms in (("g", glow), ("s", signs), ("c", glass)):
        if ms:
            q = join(*ms)
            out.update({f"{tag}v": q.v, f"{tag}n": q.n, f"{tag}c": q.c, f"{tag}t": q.t, f"{tag}uv": q.uv})
    np.savez_compressed(f"{RAW}/area_{area}.npz", **out)
    print(area, "walls", len(t), "detail", len(d.t), "glow", sum(len(m.t) for m in glow), "signs", sum(len(m.t) for m in signs), "glass", sum(len(m.t) for m in glass), "map filled", round(float(covered(uv, t)), 2), flush=True)

if not sys.argv[3:]:
    g = Glb()
    for name, f in parts.MOVING.items():
        prims = {}
        for m, l, t in f((1, 1, 1), 0xE8C060):
            m.c = np.ones((len(m.v), 4), F)
            m.c[:, :3] = unhex(int(t))
            key = {GLOW: "glow", SIGN: "sign", GLASS: "glass"}.get(l, "solid")
            if key == "solid":
                m.c[:, 3] = (LAYERS[l] * 8 + 4) / 255
            prims.setdefault(key, []).append(m)
        g.mesh(name, [(join(*ms), k) for k, ms in prims.items()])
    # Doors and gates, to the size of what they close.
    for s in plan["solids"]:
        if not s["live"] or not s["tag"]:
            continue
        w, h, d = np.array(s["half"]) * 2
        tint = s["tint"]
        L = NAMES[s["mat"]]
        ps = []
        if s["tag"] == "skylight":
            ps = [(bev((w, h, d), (0, -h / 2, 0), 0.01), GLASS, tint)] + [(bev((0.05, 0.05, d), (x, -0.03, 0), 0.006), "steel", 0x788484) for x in (-w / 2 + 0.03, 0, w / 2 - 0.03)]
        elif s["tag"].startswith("grille") or s["tag"] in ("drain", "sluice"):
            flat = int(np.argmin([w, h, d]))
            a, b = [q for q in range(3) if q != flat]
            size = [w, h, d]
            for i, j in ((a, b), (b, a)):
                for k in (-1, 1):
                    q = [0.03] * 3
                    q[i] = size[i]
                    c = [0.0] * 3
                    c[j] = k * (size[j] / 2 - 0.015)
                    ps.append((bev(q, (c[0], c[1] - q[1] / 2, c[2]), 0.004), L, 0xB8C0C0))
            for k in np.linspace(-0.5, 0.5, 9)[1:-1]:
                q = [0.014] * 3
                q[a] = size[a]
                c = [0.0] * 3
                c[b] = k * size[b]
                ps.append((bev(q, (c[0], c[1] - q[1] / 2, c[2]), 0.003), L, 0xB8C0C0))
        elif s["tag"] == "door-shop":
            ps = [(rod((0, -h / 2 + 0.05 + 0.1 * k, -d / 2), (0, -h / 2 + 0.05 + 0.1 * k, d / 2), 0.052, 8), "steel", 0xA8B4B8) for k in range(int(h / 0.1))]
        elif s["tag"] == "sea-gate":
            ps = [(bev((w, h, d), (0, -h / 2, 0), 0.01), "paint", 0x8F5A3C)] + [(bev((w + 0.1, 0.16, d), (0, y, 0), 0.02), "steel", 0x7A6858) for y in np.linspace(-h / 2, h / 2 - 0.16, 6)] + [(bev((w + 0.14, h, 0.16), (0, -h / 2, z), 0.02), "steel", 0x7A6858) for z in np.linspace(-d / 2 + 0.1, d / 2 - 0.1, 5)]
        elif s["tag"].startswith("shark"):
            continue
        else:
            ps = [(bev((w, h, d), (0, -h / 2, 0), 0.008), L, tint)]
            if s["tag"].startswith("door"):
                for x in (-1, 1):
                    ps.append((bev((0.012, 0.35, d * 0.8), (x * w / 2, -h / 2 + 0.03, 0), 0.004), "steel", 0xC8CCC8))
                    ps.append((bev((0.02, 0.24, 0.06), (x * (w / 2 + 0.004), 0.0, d * 0.38), 0.005), "steel", 0xE0D8B0))
                    ps.append((rod((x * (w / 2 + 0.05), 0.12, d * 0.38), (x * (w / 2 + 0.05), 0.12, d * 0.28), 0.011, 8), "steel", 0xE8E0C0))
                    ps.append((bev((0.012, 0.5, d * 0.42), (x * w / 2, h / 2 - 0.72, 0), 0.01), "steel", 0x24343C))
        prims = {}
        for m, l, t in ps:
            m.c = np.ones((len(m.v), 4), F)
            m.c[:, :3] = unhex(int(t))
            key = "glass" if l == GLASS else "solid"
            if key == "solid":
                m.c[:, 3] = (LAYERS[l] * 8 + 4) / 255
            prims.setdefault(key, []).append(m)
        g.mesh(s["tag"], [(join(*ms), k) for k, ms in prims.items()])
    g.save(f"{RAW}/moving.glb")

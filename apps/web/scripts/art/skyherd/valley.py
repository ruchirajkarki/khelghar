#!/usr/bin/env python3
"""Shape Skyherd's valley: one long hanging valley above a sea of clouds.

  python valley.py <public/models/skyherd folder> [preview.png]

Writes valley.bin (heights, deflated; the rules and the picture both read it),
ground.webp (forest, fields, open sky, river) and river.json for the picture.
x runs east 0..2048 m, z south 0..4096 m, one sample every 4 m.
"""

import json
import sys
import zlib

import numpy as np
from numba import njit
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

OUT = sys.argv[1]
W, D, CELL = 513, 1025, 4.0
X, Z = np.meshgrid(np.arange(W) * CELL, np.arange(D) * CELL)
rng = np.random.default_rng(42)

# The river's course: x, z, height of its bed.
SPINE = np.array([
    (1000, -40, 560), (1000, 150, 508), (1010, 420, 478), (1070, 640, 474), (1115, 740, 432),
    (1060, 1050, 408), (980, 1290, 388), (900, 1620, 360), (960, 1860, 356), (1050, 2000, 338),
    (985, 2150, 320), (1090, 2300, 302), (1040, 2450, 284), (965, 2650, 268), (1065, 2950, 252),
    (1000, 3180, 234), (980, 3450, 206), (1015, 3760, 204), (1000, 3990, 196), (1000, 4140, 190),
], float)
# Half the width of the valley floor, and how high the walls stand over it.
WIDE = np.array([(0, 120), (300, 200), (560, 210), (680, 120), (900, 230), (1250, 250), (1600, 290), (1850, 170),
                 (1960, 58), (2150, 46), (2330, 50), (2430, 90), (2600, 300), (3000, 340), (3300, 380), (3650, 360), (3900, 230), (4096, 200)], float)
WALL = np.array([(0, 330), (400, 300), (700, 250), (1200, 260), (1700, 290), (2000, 300), (2300, 320), (2700, 360), (3200, 330), (3700, 270), (4096, 160)], float)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def layer(size, seed):
    """Soft noise with bumps about `size` metres across."""
    r = np.random.default_rng(seed)
    n = (int(D * CELL / size) + 4, int(W * CELL / size) + 4)
    g = r.normal(0, 1, n)
    return map_coordinates(g, [Z / size + 1, X / size + 1], order=3, mode="nearest") * 0.75


def fbm(size, octaves, seed, gain=0.5):
    return sum(layer(size / 2**o, seed + o) * gain**o for o in range(octaves))


def ridges(size, octaves, seed, gain=0.52):
    out, w = 0, 1.0
    for o in range(octaves):
        r = 1 - np.abs(np.clip(layer(size / 2**o, seed + o), -1.2, 1.2))
        out = out + r * r * w
        w *= gain
    return out


curve = lambda pts: PchipInterpolator(pts[:, 0], pts[:, 1])(np.clip(Z, pts[0, 0], pts[-1, 0]))
straight = PchipInterpolator(SPINE[:, 1], SPINE[:, 0])


def bed_x(z):
    """It wanders where the floor is wide, and runs straight through the gorge and the lakes."""
    calm = smooth(760, 900, z) * (1 - smooth(1380, 1480, z)) + smooth(2480, 2600, z) * (1 - smooth(3140, 3260, z)) + 0.7 * smooth(3680, 3780, z) * (1 - smooth(3900, 3980, z))
    return straight(z) + calm * (34 * np.sin(z / 61) + 15 * np.sin(z / 27 + 1))


bed_y = PchipInterpolator(SPINE[:, 1], SPINE[:, 2])

# Distance from the river, square to its course.
zz = np.linspace(-40, 4140, 1400)
from scipy.spatial import cKDTree

line = np.stack([bed_x(zz), zz], 1)
dist, near = cKDTree(line).query(np.stack([X.ravel(), Z.ravel()], 1))
dist, near = dist.reshape(X.shape), near.reshape(X.shape)
floor = gaussian_filter(bed_y(zz)[near], 5)
side = np.where(X > bed_x(Z), 1.0, -1.0)

wob = fbm(420, 3, 11) * 60
wide, wall = curve(WIDE), curve(WALL)
gorge = smooth(1890, 1990, Z) * (1 - smooth(2400, 2500, Z))
d = np.maximum(0, dist + wob * (1 - gorge * 0.85) * smooth(40, 200, dist))
run = 330 * (1 - gorge) + 70 * gorge
rise = smooth(0, 1, (d - wide) / run)
# The gorge climbs to a hot flat pan before the mountains go on.
pan = gorge * smooth(0, 1, (d - 330) / 220)
tall = wall * (1 + 0.35 * fbm(600, 3, 23)) * (rise * (1 - gorge) + gorge * (rise * 0.78 + pan * 0.4))
h = floor + np.minimum(d / wide, 1) ** 2 * 9 + tall
crag = rise * (1 - gorge * (1 - pan) * 0.85)
h += (ridges(420, 6, 40) - 1.0) * 95 * crag + fbm(160, 5, 60) * (3.5 + 10 * crag)

# A lip closes off the tarn bowl; the old way over the mountains leaves on the east.
lip = np.exp(-(((Z - 700) / 46) ** 2)) * smooth(16, 60, dist)
h += lip * 78
back = smooth(150, 0, Z) * 150
h += back


def flatten(cx, cz, r, y, soft=0.55):
    """Ease the ground towards one height round a spot."""
    global h
    q = np.hypot(X - cx, Z - cz) / r
    k = 1 - smooth(1 - soft, 1.0, q + fbm(90, 2, int(cx + cz)) * 0.06)
    h = h * (1 - k) + (y + (h - y) * 0.06) * k


# The eastern pass: a high saddle with a ravine across it.
flatten(1610, 2700, 300, 706, 0.7)
# The windmill shoulder, up on the west.
flatten(430, 3030, 250, 452, 0.6)
# The pine shelf slopes, but gently.
k = np.exp(-((((X - 1400) / 210) ** 2 + ((Z - 1600) / 240) ** 2) ** 2))
h = h * (1 - k) + (floor + 40 + np.clip(X - 1200, 0, 420) * 0.3 + fbm(120, 3, 77) * 5) * k
# The roost: a crag that looks over the bowl.
flatten(1010, 190, 60, 600, 0.75)

# Outside the ridges everything falls away to the clouds.
edge = np.minimum(np.minimum(X, 2048 - X), np.minimum(Z + 120, 4096 - Z + 60)) + fbm(200, 4, 91) * 34
fall = smooth(-10, 230, edge)
spill = smooth(3990, 4090, Z)
h = -110 + (h + 110) * fall ** 0.8
h = np.where(Z > 3900, h * (1 - spill) + (-110) * spill, h)


# --- Weather it -----------------------------------------------------------------


@njit(cache=True)
def rain(h, drops, seed, radius=3):
    """Hydraulic erosion: drops run downhill, cut where they're quick, drop silt where slow."""
    np.random.seed(seed)
    H, L = h.shape
    for _ in range(drops):
        x, y = np.random.random() * (L - 3) + 1, np.random.random() * (H - 3) + 1
        dx = dy = 0.0
        v, water, silt = 1.0, 1.0, 0.0
        for _ in range(46):
            i, j = int(x), int(y)
            u, w = x - i, y - j
            a, b, c, e = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
            gx = (b - a) * (1 - w) + (e - c) * w
            gy = (c - a) * (1 - u) + (e - b) * u
            old = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + e * u * w
            dx, dy = dx * 0.08 - gx * 0.92, dy * 0.08 - gy * 0.92
            l = (dx * dx + dy * dy) ** 0.5
            if l < 1e-6:
                break
            dx, dy = dx / l, dy / l
            x += dx
            y += dy
            if x < 1 or y < 1 or x >= L - 2 or y >= H - 2:
                break
            i2, j2 = int(x), int(y)
            u2, w2 = x - i2, y - j2
            new = h[j2, i2] * (1 - u2) * (1 - w2) + h[j2, i2 + 1] * u2 * (1 - w2) + h[j2 + 1, i2] * (1 - u2) * w2 + h[j2 + 1, i2 + 1] * u2 * w2
            fall = new - old
            room = max(-fall / 4.0, 0.012) * v * water * 9.0
            if silt > room or fall > 0:
                put = min(fall, silt) if fall > 0 else (silt - room) * 0.25
                silt -= put
                h[j, i] += put * (1 - u) * (1 - w)
                h[j, i + 1] += put * u * (1 - w)
                h[j + 1, i] += put * (1 - u) * w
                h[j + 1, i + 1] += put * u * w
            else:
                take = min((room - silt) * 0.28, -fall)
                total = 0.0
                for q in range(-radius, radius + 1):
                    for p in range(-radius, radius + 1):
                        if 0 <= j + q < H and 0 <= i + p < L:
                            total += max(0.0, radius - (p * p + q * q) ** 0.5)
                for q in range(-radius, radius + 1):
                    for p in range(-radius, radius + 1):
                        if 0 <= j + q < H and 0 <= i + p < L:
                            h[j + q, i + p] -= take * max(0.0, radius - (p * p + q * q) ** 0.5) / total
                silt += take
            v = max(0.1, v * v - fall * 0.6) ** 0.5
            water *= 0.975


@njit(cache=True)
def crumble(h, times, steep):
    """Loose rock slides off anything steeper than it can hold."""
    H, L = h.shape
    for _ in range(times):
        for j in range(1, H - 1):
            for i in range(1, L - 1):
                for q, p in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                    s = h[j, i] - h[j + q, i + p] - steep[j, i]
                    if s > 0:
                        h[j, i] -= s * 0.2
                        h[j + q, i + p] += s * 0.2


before = h.copy()
rain(h, 520_000, 5)
# The rim of the grid has no neighbours to hold it up.
h = np.clip(h, before - 45, before + 30)
h = h * (1 - gorge * 0.45) + before * gorge * 0.45
steep = 5.5 + 9 * np.clip(fbm(260, 2, 7) + 0.5, 0, 1) + 14 * gorge
crumble(h, 14, steep)
worn = before - h

# --- Places people and water need ------------------------------------------------

LAKES = {
    # centre x, z, radii, water level, depth
    "tarn": (1010, 430, 92, 74, 480.0, 9),
    "mirror": (900, 1630, 150, 118, 362.0, 14),
    "pan": (985, 3470, 250, 190, 209.0, 12),
}
for name, (cx, cz, rx, rz, level, deep) in LAKES.items():
    a = np.arctan2(Z - cz, X - cx)
    r = 1 + 0.1 * np.sin(a * 3 + cx) + 0.07 * np.sin(a * 5 + cz) + 0.04 * np.sin(a * 9)
    q = np.hypot((X - cx) / rx, (Z - cz) / rz) / r
    shore = smooth(1.75, 1.0, q)
    beach = level + 1.2 + np.maximum(0, q - 1) * 14 + np.maximum(0, h - level) * 0.12
    h = h * (1 - shore) + np.minimum(h, beach) * shore
    h = np.where(q < 1.75, np.maximum(h, level + (q - 1) * 5), h)
    h = np.where(q < 1.02, level - deep * (1 - np.clip(q, 0, 1.02) ** 2.2 / 1.045), h)

# Farm terraces: steps cut along the contours.
fields = np.zeros_like(h)

flatten(1600, 2705, 270, 704, 0.55)
h += np.exp(-((np.hypot(X - 1600, Z - 2705) / 260) ** 4)) * fbm(150, 4, 555) * 7


def terraces(cx, cz, rx, rz, step):
    global h
    q = np.hypot((X - cx) / rx, (Z - cz) / rz) + fbm(110, 3, int(cx)) * 0.12
    k = 1 - smooth(0.75, 1.0, q)
    s = gaussian_filter(h, 7)
    t = s / step
    f = t - np.floor(t)
    cut = (np.floor(t) + smooth(0.78, 1.0, f)) * step
    h = h * (1 - k) + cut * k
    np.maximum(fields, k, out=fields)


terraces(800, 1010, 170, 230, 5.0)
terraces(1290, 980, 90, 150, 5.0)
terraces(730, 2760, 130, 210, 4.5)
terraces(1300, 2860, 90, 150, 4.5)

SITES = {
    # where houses stand
    "hamlet": (1180, 1090, 58), "orchard": (1110, 2700, 95), "mills": (430, 3030, 120), "farm": (1130, 2490, 40), "delta": (1210, 3760, 60),
}
for cx, cz, r in SITES.values():
    q = np.hypot(X - cx, Z - cz) / r
    k = 1 - smooth(0.6, 1.25, q)
    y = h[int(cz / 4), int(cx / 4)]
    h = h * (1 - k) + (y + (gaussian_filter(h, 6) - y) * 0.25) * k

# The ravine the caravan has to cross, up on the pass.
ravine = np.abs((Z - 2705) + 26 * np.sin(X / 70) + 9 * np.sin(X / 23))
k = np.clip(1 - np.abs(X - 1600) / 250, 0, 1) ** 0.3
h -= 46 * np.exp(-((ravine / 22) ** 4)) * np.where(np.abs(X - 1600) < 250, k, 0)

# The bed of the river, always running down.
deep = 3.2 + 1.8 * smooth(1000, 3000, Z)
half = 6 + 7 * smooth(300, 3000, Z)
bed = bed_y(zz)[near] - deep
inlake = np.zeros_like(h, bool)
for cx, cz, rx, rz, level, _ in LAKES.values():
    inlake |= np.hypot((X - cx) / rx, (Z - cz) / rz) < 1.0
k = smooth(half * 3.2, half * 0.8, dist)
carved = np.minimum(h, bed + np.maximum(0, dist - half) * 0.5)
h = np.where(inlake | (Z > 4040), h, h * (1 - k) + carved * k)
h = np.where((dist < half * 0.9) & ~inlake & (Z < 4030), bed + (dist / half) ** 2 * 1.2, h)

# --- What grows and what the sky sees ---------------------------------------------

gy, gx = np.gradient(gaussian_filter(h, 1.2), CELL)
slope = np.hypot(gx, gy)
clump = fbm(130, 4, 301)
wood = np.clip(0.55 + clump * 0.8, 0, 1) * (1 - smooth(0.55, 0.95, slope)) * smooth(690, 560, h)
band = np.exp(-(((np.hypot((X - 1400) / 230, (Z - 1600) / 260)) ** 4)))
wood = np.clip(wood * smooth(0.05, 0.5, rise) * 0.8 + band * (0.55 + 0.45 * np.clip(clump + 0.6, 0, 1)), 0, 1)
wood *= (1 - np.clip(fields * 1.4, 0, 1)) * smooth(half * 1.6, half * 3.2, dist) * (h > 60)
for cx, cz, r in SITES.values():
    wood *= smooth(0.8, 1.5, np.hypot(X - cx, Z - cz) / r)
for cx, cz, rx, rz, level, _ in LAKES.values():
    wood *= smooth(1.02, 1.3, np.hypot((X - cx) / rx, (Z - cz) / rz))
wood *= 1 - gorge * smooth(330, 200, dist) * 0.9


@njit(cache=True)
def open_sky(h, cell, dirs=16, steps=22):
    H, L = h.shape
    out = np.zeros((H, L), np.float32)
    for j in range(H):
        for i in range(L):
            s = 0.0
            for k in range(dirs):
                a = 2 * np.pi * (k + 0.5) / dirs
                cx, cz = np.cos(a), np.sin(a)
                top, d = 0.0, 1.4
                for _ in range(steps):
                    x, z = int(i + cx * d + 0.5), int(j + cz * d + 0.5)
                    if x < 0 or z < 0 or x >= L or z >= H:
                        break
                    t = (h[z, x] - h[j, i]) / (d * cell)
                    if t > top:
                        top = t
                    d *= 1.22
                s += 1 - top / (1 + top * top) ** 0.5
            out[j, i] = s / dirs
    return out


sky = open_sky(h.astype(np.float32), CELL)
print("heights", h.min().round(1), h.max().round(1), "slope", np.percentile(slope, [50, 90, 99]).round(2))

LOW, STEP = -120.0, 1 / 48
q = np.clip((h - LOW) / STEP, 0, 65535).round().astype(np.uint16)
# Guess each sample from its neighbours and keep the miss: squeezes far better.
p = q.astype(np.int32)
guess = np.zeros_like(p)
guess[1:, 1:] = p[1:, :-1] + p[:-1, 1:] - p[:-1, :-1]
guess[0, 1:] = p[0, :-1]
guess[1:, 0] = p[:-1, 0]
miss = (p - guess).astype(np.int16)
zig = ((miss.astype(np.int32) << 1) ^ (miss.astype(np.int32) >> 31)).astype(np.uint16)
raw = (zig & 255).astype(np.uint8).tobytes() + (zig >> 8).astype(np.uint8).tobytes()
c = zlib.compressobj(9, zlib.DEFLATED, -15)
data = c.compress(raw) + c.flush()
open(f"{OUT}/valley.bin", "wb").write(data)
print("valley.bin", len(data) // 1024, "KB")

course = np.clip(1 - dist / 90, 0, 1)
# Two pictures side by side, with nothing in the alpha a browser could spoil.
g = np.stack([wood, np.clip(fields, 0, 1), sky, np.where(inlake, 1, course), np.zeros_like(h), np.zeros_like(h)], -1)
g = (np.clip(g, 0, 1) * 255 + 0.5).astype(np.uint8)[:1024, :512]
Image.fromarray(np.concatenate([g[..., :3], g[..., 3:]], 1)).save(f"{OUT}/ground.webp", quality=88)

# The river's surface, for drawing: x, z, height, half its width.
run_z = np.concatenate([np.arange(130, 4036, 9.0), np.arange(4036, 4110, 6.0)])
river = []
for z in run_z:
    x = float(bed_x(z))
    j, i = int(min(z, 4096) / 4), int(x / 4)
    y = float(bed_y(z)) - (3.2 + 1.8 * float(smooth(1000, 3000, z))) + 1.7
    for cx, cz, rx, rz, level, _ in LAKES.values():
        if np.hypot((x - cx) / rx, (z - cz) / rz) < 1.08:
            y = level
    if z > 4030:
        y = river[-1][2] - (z - 4028) * 0.42 if z < 4045 else river[-1][2] - 26
    river.append([round(x, 1), round(float(z), 1), round(y, 2), round(float(half[min(j, D - 1), i]) * 1.25, 1)])
for a, b in zip(river, river[1:]):
    b[2] = min(a[2], b[2])
json.dump(river, open(f"{OUT}/river.json", "w"), separators=(",", ":"))
json.dump({k: [round(float(h[int(z / 4), int(x / 4)]), 1) for x, z in [v[:2]]] for k, v in SITES.items()}, sys.stdout)

if len(sys.argv) > 2:
    n = np.stack([-gx, np.ones_like(gx), -gy], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    sun = np.array([-0.6, 0.55, -0.55])
    sun /= np.linalg.norm(sun)
    lit = np.clip(n @ sun, 0, 1) * 0.75 + sky * 0.35
    c = np.array([0.72, 0.6, 0.42]) * (1 - wood[..., None]) + np.array([0.25, 0.33, 0.18]) * wood[..., None]
    c = np.where((h > 690)[..., None], 0.92, c)
    c = np.where((fields > 0.4)[..., None], np.array([0.75, 0.68, 0.4]), c)
    c = np.where(((dist < half) | inlake)[..., None], np.array([0.25, 0.45, 0.6]), c)
    c = np.where((h < -20)[..., None], np.array([0.9, 0.93, 0.97]), c)
    im = (np.clip(c * lit[..., None] * 1.15, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
    Image.fromarray(im).save(sys.argv[2])

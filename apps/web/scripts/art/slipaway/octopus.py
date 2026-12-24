"""Nori: a giant Pacific octopus. Head, mantle and web are sculpted as one
field; the arms are tubes with two rows of real suckers, bent by bones.

  python octopus.py <output folder> [draft]
"""

import sys

from kit import *

OUT = sys.argv[1]
DRAFT = len(sys.argv) > 2
SIZE = 512 if DRAFT else 1024
ARMS, JOINTS, LENGTH = 8, 14, 1.02
SEG = LENGTH / (JOINTS - 1)
ROOT_R, ROOT_Y = 0.085, -0.05
angles = [(i + 0.5) / ARMS * 2 * np.pi for i in range(ARMS)]
out = lambda a: A(np.cos(a), 0, np.sin(a))
thick = lambda s: 0.05 * np.clip(1 - s / (JOINTS - 1), 0, 1) ** 0.85 + 0.007

BONES = [("root", None, (0, 0, 0)), ("mantle1", "root", (-0.1, 0.09, 0)), ("mantle2", "mantle1", (-0.22, 0.12, 0)), ("mantle3", "mantle2", (-0.35, 0.13, 0))]
EYE = A(0.055, 0.128, 0.081)
for tag, s in (("r", 1), ("l", -1)):
    BONES += [(f"eye.{tag}", "root", (EYE[0], EYE[1], EYE[2] * s)), (f"lid.{tag}", "root", (EYE[0], EYE[1], EYE[2] * s))]
BONES.append(("siphon", "root", (-0.05, 0.0, 0.1)))
for i, a in enumerate(angles):
    for j in range(JOINTS):
        p = out(a) * (ROOT_R + j * SEG) + A(0, ROOT_Y, 0)
        BONES.append((f"arm{i}.{j}", f"arm{i}.{j - 1}" if j else "root", tuple(p)))
NAMES = [b[0] for b in BONES]


# --- The body ------------------------------------------------------------------


def web(p):
    """Skin stretched between the arms, scalloped at its edge."""
    r = np.hypot(p[:, 0], p[:, 2])
    a = np.arctan2(p[:, 2], p[:, 0])
    near = np.cos(a * ARMS + np.pi)  # 1 along an arm, -1 half way between
    edge = 0.262 + 0.075 * near
    y = ROOT_Y + 0.012 - 0.012 * (1 - near) * smooth(0.08, 0.2, r) + 0.03 * smooth(0.13, 0.05, r)
    half = 0.02 - 0.0135 * smooth(0.07, 0.19, r)
    return np.maximum(np.abs(p[:, 1] - y) - half, (r - edge) * 0.8)


def detail(p):
    """Leathery folds, warts and the stretch lines of the mantle."""
    up = smooth(-0.06, 0.02, p[:, 1])
    a, b = cells(p + 0.012 * np.stack([noise(p, 14, s) for s in (1, 2, 3)], 1), 34, 5)
    warts = np.clip(0.42 - a, 0, 1) * 0.016
    c, d = cells(p, 85, 11)
    pebble = np.clip(d - c, 0, 0.35) * 0.0045
    folds = ridged(p * A(0.6, 1, 1.4), 11, 2, 3) * 0.0022
    eye = np.minimum(np.linalg.norm(p - EYE, axis=1), np.linalg.norm(p - EYE * A(1, 1, -1), axis=1))
    rings = np.sin(np.clip(eye - 0.04, 0, 0.04) * 420) * 0.0016 * smooth(0.075, 0.045, eye)
    return (warts * smooth(0.036, 0.055, eye) + pebble + folds + rings) * (0.25 + 0.75 * up)


body = Body(detail)
body.add(egg((0.0, 0.035, 0), (0.115, 0.1, 0.105)), "root")
body.add(egg((-0.09, 0.085, 0), (0.09, 0.085, 0.088), 0.3), "root", 0.07)
body.add(egg((-0.2, 0.115, 0), (0.15, 0.125, 0.135), -0.12), "mantle1", 0.07)
body.add(egg((-0.3, 0.125, 0), (0.15, 0.115, 0.125), -0.1), "mantle2", 0.09)
body.add(egg((-0.385, 0.12, 0), (0.09, 0.075, 0.08), -0.05), "mantle3", 0.08)
# Brow and eye bumps.
body.add(egg((0.045, 0.118, 0.066), (0.06, 0.056, 0.046)), "root", 0.05, True)
body.add(egg((0.03, 0.155, 0.074), (0.026, 0.014, 0.016), 0.4), "root", 0.03, True)
body.add(limb([(-0.13, 0.03, 0.09), (-0.06, 0.005, 0.12), (0.0, -0.002, 0.135)], [0.03, 0.023, 0.015]), "siphon", 0.03)
body.add(web, "root", 0.03)
for i, a in enumerate(angles):
    s = np.linspace(0, 3.6, 9)
    body.add(limb([out(a) * (ROOT_R - 0.03 + 0.0 + q * SEG) + A(0, ROOT_Y, 0) for q in s], [float(thick(q)) for q in s]), f"arm{i}.0", 0.035)
body.cut(egg((EYE[0] + 0.008, EYE[1], EYE[2] + 0.012), (0.036, 0.03, 0.03)), 0.012, True)
body.cut(egg((0.018, -0.002, 0.143), (0.02, 0.008, 0.008)), 0.006)
# The gap where the mantle opens, behind the head.
body.cut(limb([(-0.118, 0.03, 0.125), (-0.128, 0.0, 0.07), (-0.13, -0.012, 0)], [0.012, 0.012, 0.012]), 0.02, True)
CUT = 0.36
clipped = body.field


def field(p):
    return np.maximum(clipped(p), np.hypot(p[:, 0], p[:, 2]) - 0.62)


def paint(p, n):
    red, dark, cream = lin("#863322"), lin("#3c110f"), lin("#d9a58c")
    under = smooth(0.15, -0.75, n[:, 1]) * smooth(0.02, -0.045, p[:, 1])
    big = fbm(p, 9, 3, 21)
    a, b = cells(p, 26, 31)
    net = smooth(0.16, 0.02, b - a)
    c = mix(red, lin("#a94f30"), smooth(-0.1, 0.7, big))
    c = mix(c, dark, 0.55 * net * smooth(-0.6, 0.2, big))
    spots = smooth(0.2, 0.05, cells(p, 60, 41)[0])
    c = mix(c, lin("#c67a52"), 0.4 * spots)
    c = mix(c, cream, under * 0.85)
    eye = np.minimum(np.linalg.norm(p - EYE, axis=1), np.linalg.norm(p - EYE * A(1, 1, -1), axis=1))
    c = mix(c, dark, 0.7 * smooth(0.046, 0.034, eye))
    return dict(rgb=c, rough=0.42 + 0.12 * noise(p, 40, 9) + 0.1 * net, spare=1 - under)


print("sculpting")
hi = 0.375
v, t = polygonise(body.field, (-0.5, -0.12, -hi), (hi, 0.27, hi), 0.0062 if DRAFT else 0.0045, 9500)
src, t2, uv = unwrap(v, t, SIZE, 3)
n = gradient(body.field, v, 0.004)
w = np.zeros((len(v), len(NAMES)), F)
idx = NAMES.index
r = np.hypot(v[:, 0], v[:, 2])
# Head and mantle by where they are along the back.
high = smooth(-0.015, 0.03, v[:, 1])
x = v[:, 0]
m1, m2, m3 = smooth(-0.09, -0.17, x), smooth(-0.2, -0.28, x), smooth(-0.32, -0.4, x)
w[:, idx("mantle3")] = high * m3
w[:, idx("mantle2")] = high * (m2 - m3)
w[:, idx("mantle1")] = high * (m1 - m2)
w[:, idx("root")] = high * (1 - m1)
sip = smooth(0.03, 0.0, limb([(-0.09, 0.015, 0.11), (0.0, -0.002, 0.135)], [0.025, 0.015])(v)) * smooth(-0.12, -0.06, x)
low = 1 - high
ang = np.arctan2(v[:, 2], v[:, 0]) % (2 * np.pi)
go = smooth(0.07, 0.15, r)
w[:, idx("root")] += low * (1 - go)
for i, a in enumerate(angles):
    d = np.abs((ang - a + np.pi) % (2 * np.pi) - np.pi) / (2 * np.pi / ARMS)
    share = np.clip(1 - d, 0, 1)
    share = share * share * (3 - 2 * share)
    s = np.clip((r - ROOT_R) / SEG, 0, JOINTS - 1.001)
    for j in range(6):
        c = np.clip(1.5 - np.abs(s - j - 0.5), 0, 1.5)
        b = np.where(c > 1, 0.75 - (1.5 - c) ** 2, 0.5 * c * c)
        w[:, idx(f"arm{i}.{j}")] += low * go * share * b
w *= (1 - sip)[:, None]
w[:, idx("siphon")] += sip
atlas = Atlas(SIZE)
top = Mesh(v[src], t2, uv, n[src], w[src])
# Colour channel: how much the skin can raise itself into bumps.
top.c[:, 0] = np.clip(smooth(-0.045, -0.01, top.v[:, 1]) * smooth(0.034, 0.06, np.minimum(np.linalg.norm(top.v - EYE, axis=1), np.linalg.norm(top.v - EYE * A(1, 1, -1), axis=1))), 0, 1)
atlas.add(top, (0, 0, 0.62, 0.62), field=body.field, paint=paint, reach=0.07)

# --- One arm, along +x from its first joint -------------------------------------

sides = 11
S = np.concatenate([np.linspace(3.35, 11, 26), np.linspace(11.4, 13, 7)])
squash = 0.92


def arm_bend(p):
    """Skin of the arm in its own space: x along, y up."""
    q = p * A(1, 1, 1)
    a, b = cells(q, 60, 3)
    c, d = cells(q, 130, 13)
    rings = np.sin(p[:, 0] * 210 + 2 * noise(p, 20, 4)) * 0.0004
    return np.clip(d - c, 0, 0.35) * 0.0022 + np.clip(0.4 - a, 0, 1) * 0.004 * smooth(-0.01, 0.01, p[:, 1]) + rings


def arm_paint(p, n):
    red, dark, cream = lin("#863322"), lin("#3c110f"), lin("#d9a58c")
    under = smooth(0.1, -0.65, n[:, 1])
    big = fbm(p, 9, 3, 71)
    a, b = cells(p, 26, 33)
    net = smooth(0.16, 0.02, b - a)
    c = mix(red, lin("#a94f30"), smooth(-0.1, 0.7, big))
    c = mix(c, dark, 0.5 * net)
    bands = smooth(0.35, 0.8, np.sin(p[:, 0] * 38 + 2.2 * noise(p, 6, 8)))
    c = mix(c, lin("#c67a52"), 0.35 * bands)
    c = mix(c, cream, under * 0.9)
    return dict(rgb=c, rough=0.42 + 0.12 * noise(p, 40, 9), spare=1 - under)


P = np.stack([S * SEG, 0 * S, 0 * S], 1)
tubem = tube(P, [float(thick(s)) for s in S], sides, flat=squash)
# Close the tip.
tip = len(tubem.v)
tubem.v = np.vstack([tubem.v, [[13.12 * SEG, 0, 0]]]).astype(F)
tubem.n = np.vstack([tubem.n, [[1, 0, 0]]]).astype(F)
tubem.uv = np.vstack([tubem.uv, [[0.5, 1]]]).astype(F)
last = tip - sides - 1
tubem.t = np.vstack([tubem.t, [(last + k, tip, last + k + 1) for k in range(sides)]])
fn = np.cross(tubem.v[tubem.t[-1][1]] - tubem.v[tubem.t[-1][0]], tubem.v[tubem.t[-1][2]] - tubem.v[tubem.t[-1][0]])
if fn[0] < 0:
    tubem.t[-sides:] = tubem.t[-sides:, ::-1]
tubem.uv = tubem.uv[:, ::-1].copy()
atlas.add(tubem, (0, 0.63, 1, 0.86), bend=arm_bend, paint=arm_paint)

# A sucker: a rim round a cup.
cup = lathe([(0.62, 0.0), (0.98, 0.42), (0.9, 0.62), (0.62, 0.52), (0.3, 0.22), (0.0, 0.16)], 9)


def cup_paint(p, n):
    r = np.hypot(p[:, 0], p[:, 2])
    ray = 0.5 + 0.5 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 16)
    c = mix(lin("#d9a48e"), lin("#a8604f"), smooth(0.75, 0.35, r) * (0.7 + 0.3 * ray))
    c = mix(c, lin("#7a3a34"), smooth(0.2, 0.0, r))
    return dict(rgb=c, rough=0.35, spare=0.0, ao=1 - 0.55 * smooth(0.7, 0.1, r))


atlas.add(cup, (0.64, 0.02, 0.84, 0.22), bend=lambda p: 0.03 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 16) * smooth(0.25, 0.6, np.hypot(p[:, 0], p[:, 2])), paint=cup_paint)
cups, at = [], 0.9
k = 0
while at < 12.6:
    size = float(thick(at)) * 0.46 * (1.12 if 4 < at < 8 else 1)
    side = 1 if k % 2 else -1
    R = float(thick(at))
    a = side * 0.52
    # Under the arm, splayed a little to its side.
    m = rot("x", np.pi) @ np.diag([size, size * 0.95, size])
    turn_ = rot("x", -a)
    centre = A(at * SEG, -np.cos(a) * R * squash * 0.93, np.sin(a) * R * 0.93)
    cups.append(cup.moved(turn_ @ m, centre))
    at += size * 1.12 / SEG
    k += 1
print(k, "suckers an arm")
suckers = join(*cups)


def arm_weights(m, i):
    s = np.clip(m.v[:, 0] / SEG, 0, JOINTS - 1.0001)
    w = np.zeros((len(m.v), len(NAMES)), F)
    for j in range(JOINTS - 1):
        c = np.clip(1.5 - np.abs(s - j - 0.5), 0, 1.5)
        w[:, idx(f"arm{i}.{j}")] = np.where(c > 1, 0.75 - (1.5 - c) ** 2, 0.5 * c * c)
    return w


# --- Eyes: a ball with a slit pupil drawn by the game, and lids of skin. ---------

ball = lathe([(np.sin(a) * 0.0335, np.cos(a) * 0.0335) for a in np.linspace(0, np.pi, 9)], 14)
# Its pole looks outward; uv holds the direction, for the pupil.
ball = ball.moved(rot("x", np.pi / 2))
ball.uv = np.stack([ball.v[:, 0] / 0.0335 * 0.5 + 0.5, ball.v[:, 1] / 0.0335 * 0.5 + 0.5], 1)
lidp = [(np.sin(a) * 0.0365, np.cos(a) * 0.0365) for a in np.linspace(0, np.pi * 0.5, 6)] + [(0.0335, -0.0008)]
lid = lathe(lidp, 14)
# The lids borrow a stretch of skin from the back of an arm.
back = tubem.uv[(tubem.n[:, 1] > 0.9) & (tubem.v[:, 0] > 0.32) & (tubem.v[:, 0] < 0.5)]
lid.uv = back.mean(0) + np.stack([lid.v[:, 0], lid.v[:, 2]], 1) / 0.0365 * 0.022

arms = []
for i, a in enumerate(angles):
    turn_ = rot("y", -a)
    for m in (tubem, suckers):
        q = m.moved(turn_, out(a) * ROOT_R + A(0, ROOT_Y, 0))
        q.w = arm_weights(m, i)
        q.c = np.ones((len(q.v), 4), F)
        q.c[:, 0] = np.clip(q.n[:, 1] * 1.5, 0, 1) if m is tubem else 0
        arms.append(q)
lids, eyes = [], []
for tag, s in (("r", 1), ("l", -1)):
    c = EYE * A(1, 1, s)
    m = lid.moved(None, c)
    m.c[:, 0] = 0
    lids.append(skin(m, NAMES, f"lid.{tag}"))
    e = ball.moved(np.diag([1, 1, s]), c)
    # Keep only which side it is, for the glint.
    e.c[:, 1] = 1 if s > 0 else 0
    eyes.append(skin(e, NAMES, f"eye.{tag}"))
atlas.save(OUT, "octopus")
g = Glb()
g.mesh("octopus", [(join(top, *arms, *lids), "skin"), (join(*eyes), "eye")], BONES)
g.save(f"{OUT}/octopus.glb")
print("bones", len(BONES), "body", len(top.t), "arm", len(tubem.t) + len(suckers.t))

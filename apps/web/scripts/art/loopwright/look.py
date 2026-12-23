"""Look at a model large, lit by a sun and the sky, with its real surfaces.

  python look.py <file.glb> <maps> <out.png> <name[,name]> ["azimuth,height[,zoom[,x,y,z]]" ...] [--night]

A small ray tracer, so models can be judged without the game or a graphics card.
"""

import json
import struct
import sys

import numpy as np
from embreex import rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
from PIL import Image

args = [a for a in sys.argv[1:] if not a.startswith("--")]
NIGHT = "--night" in sys.argv
src, maps, out, names = args[:4]
views = args[4:] or ["35,18", "150,30"]
F = np.float32
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)

raw = open(src, "rb").read()
n = struct.unpack("<I", raw[12:16])[0]
j = json.loads(raw[20 : 20 + n])
b = raw[28 + n :]


def acc(i):
    a = j["accessors"][i]
    v = j["bufferViews"][a["bufferView"]]
    ty = {5126: F, 5125: np.uint32, 5121: np.uint8}[a["componentType"]]
    k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    d = np.frombuffer(b, ty, a["count"] * k, v["byteOffset"]).reshape(-1, k)
    return d.astype(F) / 255 if a.get("normalized") else d


def model(name):
    m = next(m for m in j["meshes"] if m["name"] == name)["primitives"][0]
    a = m["attributes"]
    return [acc(a[k]) for k in ("POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0")] + [acc(m["indices"]).reshape(-1, 3)]


C, N = {}, {}
tex = lambda d, p, i: d.setdefault(i, np.asarray(Image.open(f"{maps}/{p}_{i:02}.png"), F) / 255)
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)
W, H, SS = 520, 420, 2


def shoot(m, view):
    v, nn, uv, two, col, t = m
    q = [float(x) for x in view.split(",")]
    lo, hi = v.min(0), v.max(0)
    mid, size = (lo + hi) / 2, np.linalg.norm(hi - lo)
    if len(q) > 5:
        mid = np.array(q[3:6], F)
    az, el = np.radians(q[0]), np.radians(q[1])
    zoom = q[2] if len(q) > 2 else 1
    d = np.array([np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el)], F)
    eye = mid + d * size * 1.55 / zoom
    f = -d
    r = unit(np.cross(f, [0, 1, 0]))
    u = np.cross(r, f)
    w, h = W * SS, H * SS
    X, Y = np.meshgrid((np.arange(w) + 0.5) / w * 2 - 1, 1 - (np.arange(h) + 0.5) / h * 2)
    k = 0.36
    dirs = unit(f + r * (X[..., None] * k * W / H) + u * (Y[..., None] * k)).reshape(-1, 3).astype(F)
    y = lo[1] - 0.02
    g = np.array([[-900, y, -900], [900, y, -900], [900, y, 900], [-900, y, 900]], F)
    tri = np.concatenate([v[t], g[[[0, 2, 1], [0, 3, 2]]]]).astype(F)
    sc = rs.EmbreeScene()
    TriangleMesh(sc, tri)
    o = np.tile(eye.astype(F), (len(dirs), 1))
    hit = sc.run(o, dirs, query="INTERSECT", output=True)
    pid, a, bb, far = hit["primID"], hit["u"], hit["v"], hit["tfar"]
    sky = np.array([0.02, 0.03, 0.05]) if NIGHT else np.array([0.55, 0.66, 0.8])
    img = np.tile(np.where(NIGHT, sky * 0.5, sky), (len(dirs), 1)) * (0.75 + 0.35 * np.clip(dirs[:, 1:2] * -1 + 0.4, 0, 1))
    sun = unit(np.cross([0, 1, 0], d) * 0.9 + d * 0.55 + np.array([0, 0.85, 0]))
    p = o + dirs * far[:, None]
    on = pid >= 0
    floor = on & (pid >= len(t))
    body = on & ~floor
    lit = np.zeros(len(dirs), F)
    ns = np.zeros_like(dirs)
    ns[floor] = (0, 1, 0)
    I = t[pid[body]]
    ww = np.stack([1 - a[body] - bb[body], a[body], bb[body]], 1)[..., None]
    get = lambda q: (q[I] * ww).sum(1)
    n0 = unit(get(nn))
    e1, e2 = v[I[:, 1]] - v[I[:, 0]], v[I[:, 2]] - v[I[:, 0]]
    d1, d2 = uv[I[:, 1]] - uv[I[:, 0]], uv[I[:, 2]] - uv[I[:, 0]]
    det = d1[:, :1] * d2[:, 1:] - d2[:, :1] * d1[:, 1:]
    det = np.where(np.abs(det) < 1e-9, 1e-9, det)
    T = unit((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det)
    B = unit((e2 * d1[:, :1] - e1 * d2[:, :1]) / det)
    U = get(uv)
    L = np.round(two[I[:, 0], 0]).astype(int)
    c4, nm = np.zeros((len(I), 4), F), np.zeros((len(I), 2), F)
    for i in np.unique(L):
        s = L == i
        x = (np.floor(U[s, 0] * 512).astype(int)) % 512
        yy = (np.floor(U[s, 1] * 512).astype(int)) % 512
        c4[s] = tex(C, "c", int(i))[yy, x]
        nm[s] = tex(N, "n", int(i))[yy, x][:, [0, 3]] * 2 - 1
    nb = unit(n0 + (T * nm[:, :1] + B * nm[:, 1:]) * 0.8)
    ns[body] = nb
    face = n0
    blocked = sc.run((p + ns * 0)[on].astype(F) + (np.where(floor[on][:, None], [[0, 0.02, 0]], 0)).astype(F) + sun.astype(F) * 0.05, np.tile(sun.astype(F), (on.sum(), 1)), query="OCCLUDED")
    lit[on] = (blocked != 0) if blocked.dtype == bool else (blocked < 0)
    cc = get(col)
    base = lin(cc[:, :3]) * lin(c4[:, :3]) / 0.22
    ao = cc[:, 3:]
    pack = two[I[:, 0], 1]
    glow = np.floor(pack + 1e-3)
    metal = np.clip((pack - glow) * 2, 0, 1)[:, None]
    rough = np.clip(c4[:, 3:], 0.05, 1)
    nl = np.clip(nb @ sun, 0, 1)[:, None] * lit[body][:, None] * np.clip((face @ sun)[:, None] * 6, 0, 1)
    hv = unit(sun - dirs[body])
    nh = np.clip((nb * hv).sum(1), 0, 1)[:, None]
    al = rough**2
    D = al**2 / (np.pi * (nh**2 * (al**2 - 1) + 1) ** 2)
    nv = np.clip(-(nb * dirs[body]).sum(1), 0.02, 1)[:, None]
    f0 = 0.04 * (1 - metal) + base * metal
    fr = f0 + (1 - f0) * (1 - nv) ** 5
    power = np.array([0.3, 0.35, 0.5]) if NIGHT else np.array([3.0, 2.75, 2.35])
    amb = (np.array([0.05, 0.07, 0.12]) if NIGHT else np.array([0.55, 0.66, 0.82])) * (0.65 + 0.35 * nb[:, 1:2]) + (0 if NIGHT else np.array([0.12, 0.11, 0.09]) * np.clip(-nb[:, 1:2] + 0.4, 0, 1))
    refl = dirs[body] - 2 * (dirs[body] * nb).sum(1, keepdims=True) * nb
    env = (np.array([0.03, 0.04, 0.07]) if NIGHT else np.array([0.6, 0.72, 0.9])) * (0.35 + 0.65 * np.clip(refl[:, 1:2] * 2 + 0.5, 0, 1))
    img[body] = base * (1 - metal) * (nl * power / np.pi * 1.0 + amb * ao) + np.minimum(D * fr / 4 / nv, 6) * nl * power * 0.35 + env * fr * ao * (1 - rough * 0.65) + base * glow[:, None] * (3 if NIGHT else 0.15) * 1.5
    gl = np.clip(sun[1], 0, 1) * lit[floor][:, None]
    img[floor] = np.array([0.3, 0.29, 0.27]) * (gl * power / np.pi + (np.array([0.05, 0.07, 0.12]) if NIGHT else np.array([0.55, 0.66, 0.82])))
    img[floor] = img[floor] * 0.6 + 0.4 * np.minimum(img[floor], 0.5)
    img = img.reshape(H, SS, W, SS, 3).mean((1, 3))
    x = img * 0.9
    x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)
    return (np.clip(srgb(x), 0, 1) * 255).astype(np.uint8)


rows = []
for name in names.split(","):
    m = model(name)
    rows.append(np.concatenate([shoot(m, q) for q in views], 1))
Image.fromarray(np.concatenate(rows, 0)).save(out)

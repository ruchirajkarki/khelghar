"""A quick look at a model without Blender: a small rasteriser with sun, shadow,
sky light, relief and baked shade.

  python look.py in.glb maps_folder out.png [views az,el,zoom;...] [mesh name] [pose bone=x,y,z;...]

TINT=r,g,b colours a gibbon's coat. AT=x,y,z looks at a spot. CLEAR=1 leaves the background out. W, H: size of each view.
"""

import json
import math
import os
import struct
import sys

import numpy as np
from numba import njit
from PIL import Image

F = np.float32
TYPES = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    data = b[28 + n :]

    def acc(i):
        a = j["accessors"][i]
        v = j["bufferViews"][a["bufferView"]]
        w = WIDE[a["type"]]
        x = np.frombuffer(data, TYPES[a["componentType"]], a["count"] * w, v.get("byteOffset", 0) + a.get("byteOffset", 0))
        x = x.reshape(a["count"], w) if w > 1 else x
        return x.astype(F) / 255 if a.get("normalized") else x

    return j, acc


def euler(x, y, z):
    x, y, z = [math.radians(v) for v in (x, y, z)]
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return X @ Y @ Z


def gather(path, only="", pose=""):
    """Every triangle: positions, normals, uvs, shade, material."""
    j, acc = load(path)
    turn = {}
    for item in filter(None, pose.split(";")):
        k, r = item.split("=")
        turn[k] = euler(*[float(x) for x in r.split(",")])
    world = {}

    def visit(i, m):
        n = j["nodes"][i]
        l = np.eye(4)
        l[:3, 3] = n.get("translation", (0, 0, 0))
        r = turn.get(n.get("name", "").split(":")[-1])
        if r is not None:
            l[:3, :3] = r
        world[i] = m @ l
        for c in n.get("children", []):
            visit(c, world[i])

    for r in j["scenes"][0]["nodes"]:
        visit(r, np.eye(4))
    out = []
    for i, n in enumerate(j["nodes"]):
        if "mesh" not in n or (only and n.get("name") not in only.split(",")):
            continue
        for p in j["meshes"][n["mesh"]]["primitives"]:
            a = p["attributes"]
            v, nn = acc(a["POSITION"]), acc(a["NORMAL"])
            if "skin" in n:
                s = j["skins"][n["skin"]]
                inv = acc(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
                M = np.stack([world[k] for k in s["joints"]]) @ inv
                k, w = acc(a["JOINTS_0"]).astype(int), acc(a["WEIGHTS_0"])
                T = (M[k] * w[..., None, None]).sum(1)
                v = np.einsum("nij,nj->ni", T[:, :3, :3], v) + T[:, :3, 3]
                nn = np.einsum("nij,nj->ni", T[:, :3, :3], nn)
            else:
                v = v + world[i][:3, 3]
            uv = acc(a["TEXCOORD_0"]) if "TEXCOORD_0" in a else np.zeros((len(v), 2), F)
            shade = acc(a["COLOR_0"])[:, :2] if "COLOR_0" in a else np.ones((len(v), 2), F)
            out.append((v.astype(F), nn.astype(F), uv, shade, acc(p["indices"]).reshape(-1, 3).astype(np.int64), j["materials"][p["material"]]["name"]))
    return out


@njit(cache=True)
def raster(P, T, W, H, zbuf, idb, bar, base, UV, alpha, cutoff):
    ah, aw = alpha.shape
    for k in range(len(T)):
        a, b, c = P[T[k, 0]], P[T[k, 1]], P[T[k, 2]]
        if a[2] <= 0.01 or b[2] <= 0.01 or c[2] <= 0.01:
            continue
        x0 = max(0, int(math.floor(min(a[0], b[0], c[0]))))
        x1 = min(W - 1, int(math.ceil(max(a[0], b[0], c[0]))))
        y0 = max(0, int(math.floor(min(a[1], b[1], c[1]))))
        y1 = min(H - 1, int(math.ceil(max(a[1], b[1], c[1]))))
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
                v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
                w = 1 - u - v
                if u < 0 or v < 0 or w < 0:
                    continue
                iz = u / a[2] + v / b[2] + w / c[2]
                z = 1 / iz
                if z < zbuf[y, x]:
                    if cutoff > 0:
                        q = UV[T[k, 0]] * (u / a[2] * z) + UV[T[k, 1]] * (v / b[2] * z) + UV[T[k, 2]] * (w / c[2] * z)
                        if alpha[int(q[1] % 1 * ah) % ah, int(q[0] % 1 * aw) % aw] < cutoff:
                            continue
                    zbuf[y, x] = z
                    idb[y, x] = base + k
                    bar[y, x, 0], bar[y, x, 1], bar[y, x, 2] = u / a[2] * z, v / b[2] * z, w / c[2] * z


def project(v, eye, at, W, H, f, flat=0.0):
    d = at - eye
    d = d / np.linalg.norm(d)
    r = np.cross(d, (0, 1, 0))
    r /= np.linalg.norm(r)
    u = np.cross(r, d)
    q = v - eye
    x, y, z = q @ r, q @ u, q @ d
    s = f * H / (flat or 1) if flat else f * H / z
    if flat:
        return np.stack([W / 2 + x * s, H / 2 - y * s, z], 1).astype(np.float64)
    return np.stack([W / 2 + x * s, H / 2 - y * s, z], 1).astype(np.float64)


def srgb_in(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def tone(x):
    x = np.maximum(x, 0)
    y = x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14)
    y = np.clip(y, 0, 1)
    return np.where(y <= 0.0031308, y * 12.92, 1.055 * y ** (1 / 2.4) - 0.055)


MAPS = {"gibbon-fur": "gibbon"}
LAYERS = ["hide", "moss", "litter", "mud", "rock", "bark", "vine", "bone"]


def view(parts, maps, az, el, zoom, at=None, W=700, H=700):
    V = np.concatenate([p[0] for p in parts])
    lo, hi = np.percentile(V, 0.2, 0), np.percentile(V, 99.8, 0)
    mid = (lo + hi) / 2 if at is None else np.asarray(at, float)
    size = np.linalg.norm(hi - lo)
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)])
    eye = mid + d * size * 2.2 / zoom
    side = np.cross(d, (0, 1, 0))
    sun = d * 0.55 - side * 0.75 + np.array([0, 0.95, 0])
    sun /= np.linalg.norm(sun)
    S = 1400
    zb, idb, bar = np.full((H, W), 1e9), np.full((H, W), -1, np.int64), np.zeros((H, W, 3))
    zs, ids, bs = np.full((S, S), 1e9), np.full((S, S), -1, np.int64), np.zeros((S, S, 3))
    base = 0
    offs = []
    for v, n, uv, sh, t, mat in parts:
        img = maps.get(mat)
        cut = 0.5 if img is not None and img[2] else 0.0
        al = img[0][..., 3] if img is not None else np.ones((1, 1), F)
        raster(project(v, eye, mid, W, H, 2.0), t, W, H, zb, idb, bar, base, uv, al, cut)
        raster(project(v, mid + sun * size * 3, mid, S, S, 1.0, size * 1.1), t, S, S, zs, ids, bs, base, uv, al, cut)
        offs.append(base)
        base += len(t)
    out = np.zeros((H, W, 3))
    out[:] = np.linspace(0.16, 0.07, H)[:, None, None] * np.array([0.9, 1.0, 1.05])
    tint = np.array([float(x) for x in os.environ.get("TINT", "0.72,0.5,0.28").split(",")])
    for (v, n, uv, sh, t, mat), o in zip(parts, offs):
        m = (idb >= o) & (idb < o + len(t))
        if not m.any():
            continue
        T = t[idb[m] - o]
        B = bar[m][..., None]
        p = (v[T] * B).sum(1)
        nn = (n[T] * B).sum(1)
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        q = (uv[T] * B).sum(1)
        ss = (sh[T][..., 0] * B[..., 0]).sum(1)
        mm = (sh[T][..., 1] * B[..., 0]).sum(1)
        look = eye - p
        look /= np.linalg.norm(look, axis=1, keepdims=True)
        rgb, rough, ao, thin = np.full((len(p), 3), 0.4), np.full(len(p), 0.8), 1.0, 0.0
        if mat in maps:
            A, Bm, leaf = maps[mat]
            h, w = A.shape[:2]
            ix, iy = (q[:, 0] % 1 * w).astype(int) % w, (q[:, 1] % 1 * h).astype(int) % h
            rgb, s = A[iy, ix, :3].copy(), Bm[iy % Bm.shape[0], ix % Bm.shape[1]]
            if mat.startswith("gibbon"):
                rgb *= 1 - A[iy, ix, 3:4] * (1 - tint)
            if "." in mat:
                A2, B2, _ = maps["+" + mat]
                k = np.clip((mm * 1.6 - 0.3 + (A2[iy, ix, 3] - A[iy, ix, 3]) * 0.6) * 2, 0, 1)[:, None]
                rgb = rgb * (1 - k) + A2[iy, ix, :3] * k
                s = s * (1 - k) + B2[iy, ix] * k
            thin = 0.5 if leaf else 0.0
            rough, ao = s[:, 2], s[:, 3]
            if "fur" not in mat:
                e1, e2 = v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]
                d1, d2 = uv[T[:, 1]] - uv[T[:, 0]], uv[T[:, 2]] - uv[T[:, 0]]
                r = d1[:, 0] * -d2[:, 1] + d2[:, 0] * d1[:, 1]
                r = np.where(np.abs(r) < 1e-12, 1e-12, r)[:, None]
                tt = (e1 * -d2[:, 1:] + e2 * d1[:, 1:]) / r
                bb = (e2 * d1[:, :1] - e1 * d2[:, :1]) / r
                tt -= nn * (tt * nn).sum(1, keepdims=True)
                tt /= np.maximum(np.linalg.norm(tt, axis=1, keepdims=True), 1e-9)
                c = np.cross(nn, tt)
                c *= np.sign((c * bb).sum(1, keepdims=True))
                x, y = s[:, 0:1] * 2 - 1, s[:, 1:2] * 2 - 1
                nn = nn * np.sqrt(np.maximum(1 - x * x - y * y, 0.05)) + tt * x + c * y
                nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        back = (nn * look).sum(1) < 0
        if thin or "fur" in mat:
            nn[back] *= -1
        sp = project(p + nn * size * 0.004, mid + sun * size * 3, mid, S, S, 1.0, size * 1.1)
        X, Y = sp[:, 0], sp[:, 1]
        lit = np.zeros(len(p))
        for dx, dy in ((0, 0), (1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5)):
            xi, yi = np.clip(X + dx, 0, S - 1).astype(int), np.clip(Y + dy, 0, S - 1).astype(int)
            lit += (zs[yi, xi] > sp[:, 2] - size * 0.006) / 5
        nl = (nn * sun).sum(1)
        dif = np.clip(nl, 0, 1) if "fur" not in mat else np.clip(nl * 0.7 + 0.3, 0, 1)
        sky = 0.5 + 0.5 * nn[:, 1]
        amb = (np.outer(sky, (0.42, 0.5, 0.6)) + np.outer(1 - sky, (0.2, 0.19, 0.13))) * (np.asarray(ao).reshape(-1, 1) if np.ndim(ao) else ao)
        half = look + sun
        half /= np.linalg.norm(half, axis=1, keepdims=True)
        al = np.maximum(rough, 0.05) ** 2
        nh = np.clip((nn * half).sum(1), 0, 1)
        D = al**2 / (np.pi * (nh * nh * (al**2 - 1) + 1) ** 2)
        spec = 0.04 * D * 0.6 * np.clip(nl, 0, 1) * lit
        fres = (1 - np.clip((nn * look).sum(1), 0, 1)) ** 5 * (1 - rough) * 0.5
        through = np.clip(-nl, 0, 1) * thin * lit
        col = rgb * ((dif * lit * 2.6 + through * 2.2)[:, None] * np.array([1, 0.94, 0.82]) + amb) + (spec * 2.6 + fres * 0.5)[:, None]
        out[m] = col * ss[:, None]
    if os.environ.get("CLEAR"):
        return np.concatenate([tone(out), (idb >= 0)[..., None].astype(float)], -1)
    return tone(out)


def maps_of(folder, parts):
    maps = {}
    names = {p[-1] for p in parts}
    names |= {"+" + n for n in names if "." in n}
    for mat in sorted(names):
        f = MAPS.get(mat, mat)
        q = mat.strip("+").split(".")
        if q[0] in LAYERS:
            f = f"layer_{LAYERS.index(q[1] if mat[0] == '+' else q[0])}"
        if mat in maps or not os.path.exists(f"{folder}/{f}_a.png"):
            continue
        A = np.asarray(Image.open(f"{folder}/{f}_a.png").convert("RGBA"), F) / 255
        B = np.asarray(Image.open(f"{folder}/{f}_b.png").convert("RGBA"), F) / 255
        A = np.concatenate([srgb_in(A[..., :3]), A[..., 3:]], -1).astype(F)
        maps[mat] = (A, B, mat.startswith("lea"))
    return maps


if __name__ == "__main__":
    a = sys.argv[1:] + [""] * 6
    parts = gather(a[0], a[4], a[5])
    maps = maps_of(a[1], parts)
    W, H = int(os.environ.get("W", 700)), int(os.environ.get("H", 700))
    at = [float(x) for x in os.environ["AT"].split(",")] if "AT" in os.environ else None
    shots = []
    for s in (a[3] or "30,10,1;90,5,1").split(";"):
        q = [float(x) for x in s.split(",")]
        big = view(parts, maps, q[0], q[1], q[2] if len(q) > 2 else 1, q[3:6] if len(q) > 5 else at, W, H)
        shots.append(big)
    im = np.concatenate(shots, 1)
    Image.fromarray((im * 255 + 0.5).astype(np.uint8)).save(a[2])
    print(sum(len(p[4]) for p in parts), "triangles")

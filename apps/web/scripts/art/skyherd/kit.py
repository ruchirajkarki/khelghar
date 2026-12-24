"""Shared tools for Skyherd's models: noise, soft shapes melted together, light
game meshes cut from them, textures baked from the shapes themselves, and a
small .glb writer.

Everything is metres, x to the right, y up, z towards the tail (the game looks
along -z). Lights in textures are linear until they are saved.
"""

import json
import struct

import fast_simplification
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt
from skimage.measure import marching_cubes

F = np.float32


def V(*a):
    return np.array(a, F)


def unit(v):
    v = np.asarray(v, F)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b, t = np.asarray(a, F), np.asarray(b, F), np.asarray(t, F)
    if t.ndim and (a.ndim > t.ndim or b.ndim > t.ndim or (a.ndim == 1 and b.ndim == 1)):
        t = t[..., None]
    return a * (1 - t) + b * t


def lin(h):
    """A linear colour from '#rrggbb'."""
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-8) ** (1 / 2.4) - 0.055)


# --- Noise ---------------------------------------------------------------------


def _hash(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + seed * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    n = ((n ^ (n >> 15)) * 2246822519) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) / 2147483648.0 - 1.0).astype(F)


def noise(p, scale=1.0, seed=0):
    q = np.asarray(p, F) * np.asarray(scale, F)
    f = np.floor(q)
    i = f.astype(np.int64)
    t = q - f
    t = t * t * (3 - 2 * t)
    out = 0
    for c in range(8):
        d = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        w = np.prod(np.where(d, t, 1 - t), axis=1)
        out = out + w * _hash(i[:, 0] + d[0], i[:, 1] + d[1], i[:, 2] + d[2], seed)
    return out


def fbm(p, scale=1.0, octaves=4, seed=0, gain=0.5):
    out, a, s = 0, 1.0, np.asarray(scale, F)
    for o in range(octaves):
        out = out + a * noise(p, s, seed + o * 17)
        a *= gain
        s = s * 2.03
    return out


# --- Shapes: distance to a surface, below 0 inside -------------------------------


def egg(c, r, turn=None):
    c, r = V(*c), V(*r)
    m = None if turn is None else rot(*turn).T.astype(F)

    def f(p):
        q = p - c
        if m is not None:
            q = q @ m.T
        a = np.linalg.norm(q / r, axis=1)
        b = np.linalg.norm(q / (r * r), axis=1)
        return a * (a - 1) / np.maximum(b, 1e-6)

    return f


def limb(points, radii, flat=(1, 1, 1)):
    P = np.asarray(points, F)
    R = np.broadcast_to(np.asarray(radii, F), len(P))
    s = 1 / V(*flat)

    def f(p):
        best = np.full(len(p), 1e3, F)
        for a, b, ra, rb in zip(P, P[1:], R, R[1:]):
            ab = b - a
            t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
            q = (p - (a + t[:, None] * ab)) * s
            best = np.minimum(best, np.linalg.norm(q, axis=1) - (ra + (rb - ra) * t))
        return best

    return f


def rot(axis, deg):
    a = np.deg2rad(deg)
    x, y, z = unit(V(*axis))
    c, s = np.cos(a), np.sin(a)
    return np.array(
        [
            [c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
            [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
            [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)],
        ],
        F,
    )


class Body:
    """Shapes melted together, each belonging to a bone."""

    def __init__(self, detail=None):
        self.parts, self.cuts, self.detail = [], [], detail

    def add(self, shape, bone="", melt=0.04, both=False):
        self.parts.append((shape, bone, melt, both))
        return self

    def cut(self, shape, melt=0.01, both=False):
        self.cuts.append((shape, melt, both))
        return self

    @staticmethod
    def _pair(shape, both):
        return (lambda p: shape(np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1))) if both else shape

    def base(self, p):
        d = None
        for shape, _, k, both in self.parts:
            e = self._pair(shape, both)(p)
            if d is None:
                d = e
                continue
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.minimum(d, e) - h * h * k * 0.25
        for shape, k, both in self.cuts:
            e = -self._pair(shape, both)(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.maximum(d, e) + h * h * k * 0.25
        return d

    def field(self, p):
        d = self.base(p)
        return d - self.detail(p) if self.detail else d

    def weights(self, p, bones, spread):
        w = np.zeros((len(p), len(bones)), F)
        for shape, bone, _, both in self.parts:
            d = self._pair(shape, both)(p)
            k = np.exp(-np.maximum(d, 0) / spread) * (1 + np.clip(-d / spread, 0, 4))
            if both and bone + ".r" in bones:
                right = smooth(-0.02, 0.02, p[:, 0])
                w[:, bones.index(bone + ".r")] += k * right
                w[:, bones.index(bone + ".l")] += k * (1 - right)
            else:
                w[:, bones.index(bone)] += k
        return w


def chunks(f, p, n=300_000):
    return np.concatenate([f(p[i : i + n]) for i in range(0, len(p), n)])


def gradient(f, p, e):
    g = np.stack([f(p + d) - f(p - d) for d in np.eye(3, dtype=F) * e], 1)
    return unit(g)


def mesh_field(f, lo, hi, step, faces):
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    ax = [lo[i] + np.arange(n[i], dtype=F) * step for i in range(3)]
    d = np.empty(n, F)
    for i, x in enumerate(ax[0]):
        y, z = np.meshgrid(ax[1], ax[2], indexing="ij")
        d[i] = f(np.stack([np.full(y.size, x, F), y.ravel(), z.ravel()], 1)).reshape(y.shape)
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(step,) * 3)
    v = (v + lo).astype(F)
    if len(t) > faces:
        v, t = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - faces / len(t), agg=4)
        v = v.astype(F)
    for _ in range(2):
        v = v - gradient(f, v, step * 0.4) * np.clip(f(v), -step, step)[:, None]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (np.einsum("ij,ij->i", fn, gradient(f, v[t].mean(1), step * 0.4)) > 0).mean() < 0.5:
        t = t[:, ::-1]
    return v, t.astype(np.int64)


# --- Meshes ----------------------------------------------------------------------


def normals(v, t):
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    return unit(n)


class Mesh:
    """uv has v down, as in the picture. c: rgba 0..1. w: one weight per bone."""

    def __init__(self, v, t, uv=None, n=None, c=None, w=None):
        self.v = np.asarray(v, F)
        self.t = np.asarray(t, np.int64)
        self.n = normals(self.v, self.t) if n is None else np.asarray(n, F)
        self.uv = np.zeros((len(self.v), 2), F) if uv is None else np.asarray(uv, F)
        self.c = np.ones((len(self.v), 4), F) if c is None else np.broadcast_to(np.asarray(c, F), (len(self.v), 4)).copy()
        self.w = w

    def moved(self, m=None, at=(0, 0, 0), scale=1.0):
        m = np.eye(3, dtype=F) if m is None else np.asarray(m, F)
        s = np.broadcast_to(np.asarray(scale, F), 3)
        t = self.t if np.prod(s) * np.linalg.det(m) > 0 else self.t[:, ::-1]
        return Mesh((self.v * s) @ m.T + np.asarray(at, F), t, self.uv, unit((self.n / s) @ m.T), self.c, self.w)

    def bent(self, f):
        """Push every point through f, and work the normals out again."""
        v = f(self.v)
        e = 2e-3
        a = unit(np.cross(self.n, np.where(np.abs(self.n[:, :1]) < 0.8, V(1, 0, 0), V(0, 1, 0))))
        b = np.cross(self.n, a)
        da, db = f(self.v + a * e) - v, f(self.v + b * e) - v
        return Mesh(v, self.t, self.uv, unit(np.cross(da, db)), self.c, self.w)

    def bone(self, names, name):
        self.w = np.tile(np.eye(len(names), dtype=F)[names.index(name)], (len(self.v), 1))
        return self

    def painted(self, c):
        self.c = np.broadcast_to(np.asarray(c, F), (len(self.v), 4)).copy()
        return self


def join(ms):
    ms = list(ms)
    base = np.cumsum([0] + [len(m.v) for m in ms])
    cat = lambda k: np.concatenate([getattr(m, k) for m in ms])
    t = np.concatenate([m.t + b for m, b in zip(ms, base)])
    return Mesh(cat("v"), t, cat("uv"), cat("n"), cat("c"), None if ms[0].w is None else cat("w"))


def unwrap(v, t, size, pad=3):
    a = xatlas.Atlas()
    a.add_mesh(v.astype(F), t.astype(np.uint32))
    po = xatlas.PackOptions()
    po.resolution, po.padding, po.bilinear = size, pad, True
    a.generate(xatlas.ChartOptions(), po)
    vm, idx, uv = a[0]
    return vm.astype(int), idx.astype(np.int64), uv.astype(F)


def raster(uv, t, size):
    """Which triangle covers each texel, and where in it."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), F)
    p = uv * size - 0.5
    for k, (a, b, c) in enumerate(p[t]):
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, size - 1)
        if (hi < lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
        w1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
        w = np.stack([w0, w1, 1 - w0 - w1], -1)
        ok = (w > -0.03).all(-1)
        tri[y[ok], x[ok]] = k
        bary[y[ok], x[ok]] = w[ok]
    return tri, bary


def bleed(img, mask):
    idx = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return img[tuple(idx)]


def tangent_frame(m, tri, n0):
    v, uv, t = m.v, m.uv * V(1, -1), m.t
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    d1, d2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-12, 1e-12, r)[:, None]
    T = ((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / r)[tri]
    B = ((e2 * d1[:, :1] - e1 * d2[:, :1]) / r)[tri]
    T = unit(T - n0 * (T * n0).sum(1, keepdims=True))
    hand = np.sign((np.cross(n0, T) * B).sum(1, keepdims=True))
    return T, np.cross(n0, T) * np.where(hand == 0, 1, hand)


class Atlas:
    """Two pictures shared by everything on one model: colour, and normal x, y, roughness."""

    def __init__(self, size):
        self.size = size
        self.a = np.zeros((size, size, 3), F)
        self.b = np.tile(V(0.5, 0.5, 0.8), (size, size, 1))
        self.done = np.zeros((size, size), bool)

    def put(self, rect, a, b, mask=None):
        """rect: x0, y0, x1, y1 in 0..1. a, b: pictures of any size."""
        x0, y0, x1, y1 = [int(round(r * self.size)) for r in rect]
        fit = lambda im: np.stack([np.asarray(Image.fromarray(im[..., k].astype(F)).resize((x1 - x0, y1 - y0), Image.LANCZOS)) for k in range(3)], -1)
        self.a[y0:y1, x0:x1], self.b[y0:y1, x0:x1] = np.maximum(fit(a), 0), fit(b)
        self.done[y0:y1, x0:x1] = True

    def bake(self, m, rect, field, paint, eps=0.004, reach=0.2, flatten=1.0):
        """Bake a shape's own relief and shade onto mesh m (uv in 0..1), into rect."""
        size = int(round((rect[2] - rect[0]) * self.size))
        tri, bary = raster(m.uv, m.t, size)
        mask = tri >= 0
        T = m.t[tri[mask]]
        W = bary[mask][..., None]
        p = (m.v[T] * W).sum(1).astype(F)
        n0 = unit((m.n[T] * W).sum(1))
        for _ in range(3):
            p = p - n0 * np.clip(chunks(field, p), -0.03, 0.03)[:, None]
        n = chunks(lambda q: gradient(field, q, eps), p)
        n = np.where((n * n0).sum(1, keepdims=True) < 0.15, n0, n)
        tt, bt = tangent_frame(m, tri[mask], n0)
        shade = np.zeros(len(p), F)
        for h, w in ((0.15, 0.5), (0.4, 0.3), (1.0, 0.3)):
            shade += np.clip(h * reach - chunks(field, p + n * h * reach), 0, None) / (h * reach) * w
        shade = np.clip(1 - shade * flatten, 0.25, 1)
        rgb, rough = paint(p, n)
        a, b = np.zeros((size, size, 3), F), np.zeros((size, size, 3), F)
        a[mask] = np.broadcast_to(rgb, (len(p), 3)) * shade[:, None]
        b[mask] = np.stack([(n * tt).sum(1) * 0.5 + 0.5, (n * bt).sum(1) * 0.5 + 0.5, np.broadcast_to(rough, len(p))], 1)
        self.put(rect, bleed(a, mask), bleed(b, mask))
        m.uv = V(rect[0], rect[1]) + m.uv * (V(rect[2], rect[3]) - V(rect[0], rect[1]))
        return m

    def save(self, path, size=None):
        a, b = bleed(self.a, self.done), bleed(self.b, self.done)
        for tag, im in (("colour", srgb(a)), ("relief", np.clip(b, 0, 1))):
            p = Image.fromarray((im * 255 + 0.5).astype(np.uint8))
            p.save(f"{path}-{tag}.png")


# --- Files --------------------------------------------------------------------------


def top4(w):
    k = np.argsort(-w, 1)[:, :4]
    x = np.take_along_axis(w, k, 1)
    if x.shape[1] < 4:
        k = np.pad(k, ((0, 0), (0, 4 - k.shape[1])))
        x = np.pad(x, ((0, 0), (0, 4 - x.shape[1])))
    x = np.where(x < 0.03 * x.max(1, keepdims=True), 0, x)
    return np.where(x > 0, k, 0).astype(np.uint8), (x / np.maximum(x.sum(1, keepdims=True), 1e-9)).astype(F)


class Glb:
    def __init__(self):
        self.j = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "skins": [], "accessors": [], "bufferViews": [], "buffers": [{}], "materials": [{"name": "plain", "doubleSided": True}]}
        self.b = bytearray()

    def acc(self, a, kind, target=None, bounds=False, norm=False):
        a = np.ascontiguousarray(a)
        self.b += b"\0" * (-len(self.b) % 4)
        view = {"buffer": 0, "byteOffset": len(self.b), "byteLength": a.nbytes}
        if target:
            view["target"] = target
        self.b += a.tobytes()
        self.j["bufferViews"].append(view)
        ct = {"float32": 5126, "uint32": 5125, "uint8": 5121}[a.dtype.name]
        c = {"bufferView": len(self.j["bufferViews"]) - 1, "componentType": ct, "count": a.size if kind == "SCALAR" else len(a), "type": kind}
        if norm:
            c["normalized"] = True
        if bounds:
            c["min"], c["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.j["accessors"].append(c)
        return len(self.j["accessors"]) - 1

    def add(self, name, m, bones=None):
        """bones: [(name, parent, head point)], in the order of m.w's columns."""
        assert np.isfinite(m.v).all() and np.isfinite(m.uv).all(), name
        m.n = np.nan_to_num(m.n)
        at = {
            "POSITION": self.acc(m.v, "VEC3", 34962, True),
            "NORMAL": self.acc(m.n, "VEC3", 34962),
            "TEXCOORD_0": self.acc(m.uv, "VEC2", 34962),
            "COLOR_0": self.acc((np.clip(m.c, 0, 1) * 255 + 0.5).astype(np.uint8), "VEC4", 34962, norm=True),
        }
        if bones:
            k, w = top4(m.w)
            at["JOINTS_0"], at["WEIGHTS_0"] = self.acc(k, "VEC4", 34962), self.acc(w, "VEC4", 34962)
        idx = self.acc(m.t.astype(np.uint32).ravel(), "SCALAR", 34963)
        self.j["meshes"].append({"name": name, "primitives": [{"attributes": at, "indices": idx, "material": 0}]})
        node = {"name": name, "mesh": len(self.j["meshes"]) - 1}
        if bones:
            start = len(self.j["nodes"])
            index = {b[0]: start + i for i, b in enumerate(bones)}
            head = {b[0]: V(*b[2]) for b in bones}
            for b, parent, _ in bones:
                self.j["nodes"].append({"name": b, "translation": [float(x) for x in head[b] - (head[parent] if parent else 0)]})
            for b, parent, _ in bones:
                (self.j["nodes"][index[parent]].setdefault("children", []) if parent else self.j["scenes"][0]["nodes"]).append(index[b])
            inv = np.tile(np.eye(4, dtype=F), (len(bones), 1, 1))
            for i, b in enumerate(bones):
                inv[i, 3, :3] = -head[b[0]]
            node["skin"] = len(self.j["skins"])
            self.j["skins"].append({"joints": [index[b[0]] for b in bones], "inverseBindMatrices": self.acc(inv.reshape(-1, 16), "MAT4")})
        self.j["nodes"].append(node)
        self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)
        print(f"  {name}: {len(m.t)} triangles, {len(m.v)} points")

    def save(self, path):
        if not self.j["skins"]:
            del self.j["skins"]
        self.b += b"\0" * (-len(self.b) % 4)
        self.j["buffers"][0] = {"byteLength": len(self.b)}
        js = json.dumps(self.j).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(self.b)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            f.write(struct.pack("<II", len(self.b), 0x004E4942) + self.b)
        print("saved", path, len(self.b) // 1024, "KB raw")

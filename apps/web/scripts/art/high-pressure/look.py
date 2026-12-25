#!/usr/bin/env python3
"""Photographs models for judging them: real surfaces, sun, sky and shadows, ray traced.

  uv run --with numpy --with trimesh --with embreex --with pillow python look.py <file.glb> <surface folder> <out.jpg> <pixels> <columns> [name[@turn[@height of the middle@zoom]] ...]
"""

import json
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw


def load(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    blob = b[28 + n :]

    def get(i):
        a = j["accessors"][i]
        v = j["bufferViews"][a["bufferView"]]
        t = {5126: np.float32, 5125: np.uint32, 5121: np.uint8, 5123: np.uint16}[a["componentType"]]
        k = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)[a["type"]]
        o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(blob, t, a["count"] * k, o).reshape(-1, k)

    out = {}
    for q in j["nodes"]:
        if "mesh" not in q:
            continue
        p = j["meshes"][q["mesh"]]["primitives"][0]
        m = {k: get(i) for k, i in p["attributes"].items()} | dict(t=get(p["indices"]).reshape(-1, 3))
        m["COLOR_0"] = np.concatenate([(m["COLOR_0"][:, :3] * 2) ** 2, m["COLOR_0"][:, 3:]], 1)
        out[q["name"]] = m
    return out


def lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Surfaces:
    def __init__(self, folder):
        self.a, self.b, self.f = {}, {}, folder

    def get(self, i, uv, both=False):
        if i not in self.a:
            self.a[i] = np.asarray(Image.open(f"{self.f}/colour_{i:02d}.png"), float) / 255
            self.b[i] = np.asarray(Image.open(f"{self.f}/relief_{i:02d}.png"), float) / 255
        s = self.a[i].shape[0]
        x = (np.floor(uv[:, 0] * s).astype(int)) % s
        y = (np.floor(-uv[:, 1] * s).astype(int)) % s
        return self.a[i][y, x], self.b[i][y, x]


def shoot(m, surf, px, turn=0.6, tilt=0.35, zoom=1.0, tint=None, samples=2, eye_to=None, fov=0.42):
    import trimesh
    from trimesh.ray.ray_pyembree import RayMeshIntersector

    v, t = m["POSITION"].astype(float), m["t"].astype(int)
    lo, hi = v.min(0), v.max(0)
    c = (lo + hi) / 2 if eye_to is None else np.array(eye_to, float)
    R = np.linalg.norm(hi - lo) / 2
    s = 30 * R
    k = len(v)
    V = np.concatenate([v, [[-s, lo[1], -s], [s, lo[1], -s], [s, lo[1], s], [-s, lo[1], s]]])
    T = np.concatenate([t, [[k, k + 2, k + 1], [k, k + 3, k + 2]]])
    ray = RayMeshIntersector(trimesh.Trimesh(V, T, process=False))
    f = np.array([-np.sin(turn) * np.cos(tilt), -np.sin(tilt), -np.cos(turn) * np.cos(tilt)])
    right = np.cross(f, [0, 1, 0])
    right /= np.linalg.norm(right)
    up = np.cross(right, f)
    dist = R / np.tan(fov / 2) * 1.05 / zoom
    eye = c - f * dist
    n = px * samples
    x, y = np.meshgrid((np.arange(n) + 0.5) / n * 2 - 1, 1 - (np.arange(n) + 0.5) / n * 2)
    d = f + np.tan(fov / 2) * (x[..., None] * right + y[..., None] * up)
    d = d.reshape(-1, 3)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    sky = lambda q: np.array([0.55, 0.62, 0.72]) * (0.55 + 0.45 * np.clip(q[:, 1:2] + 0.2, 0, 1)) + np.array([0.2, 0.16, 0.1]) * np.clip(-q[:, 1:2], 0, 1)
    img = np.tile(np.array([0.30, 0.33, 0.37]), (len(d), 1))
    sun = np.array([0.55, 0.75, 0.45])
    sun = sun[0] * right - f * 0.45 + np.array([0, 0.85, 0])
    sun /= np.linalg.norm(sun)
    o = np.tile(eye, (len(d), 1))
    P, ir, it = ray.intersects_location(o, d, multiple_hits=False)
    A, B, C = (V[T[it][:, i]] for i in range(3))
    vv0, vv1, vv2 = B - A, C - A, P - A
    d00, d01, d11 = (vv0 * vv0).sum(1), (vv0 * vv1).sum(1), (vv1 * vv1).sum(1)
    d20, d21 = (vv2 * vv0).sum(1), (vv2 * vv1).sum(1)
    den = d00 * d11 - d01 * d01 + 1e-20
    b1 = (d11 * d20 - d01 * d21) / den
    b2 = (d00 * d21 - d01 * d20) / den
    W = np.stack([1 - b1 - b2, b1, b2], 1)
    ground = it >= len(t)
    col = np.full((len(P), 3), 0.34)
    N = np.tile(np.array([0.0, 1, 0]), (len(P), 1))
    rough = np.full(len(P), 0.9)
    metal = np.zeros(len(P))
    glow = np.zeros(len(P))
    ao = np.ones(len(P))
    g = ~ground
    ti = t[it[g]]
    w = W[g][..., None]
    pick = lambda name: (m[name][ti].astype(float) * w).sum(1)
    N[g] = pick("NORMAL")
    uv = pick("TEXCOORD_0")
    code = m["TEXCOORD_1"][ti[:, 0]]
    cc = pick("COLOR_0")
    base = np.zeros((g.sum(), 3))
    rr = np.zeros(g.sum())
    E1 = V[ti[:, 1]] - V[ti[:, 0]]
    E2 = V[ti[:, 2]] - V[ti[:, 0]]
    U1 = m["TEXCOORD_0"][ti[:, 1]] - m["TEXCOORD_0"][ti[:, 0]]
    U2 = m["TEXCOORD_0"][ti[:, 2]] - m["TEXCOORD_0"][ti[:, 0]]
    det = U1[:, 0] * U2[:, 1] - U2[:, 0] * U1[:, 1]
    det = np.where(np.abs(det) < 1e-9, 1e-9, det)
    Tn = (E1 * U2[:, 1:] - E2 * U1[:, 1:]) / det[:, None]
    ng = N[g] / (np.linalg.norm(N[g], axis=1, keepdims=True) + 1e-9)
    Tn -= ng * (Tn * ng).sum(1, keepdims=True)
    Tn /= np.linalg.norm(Tn, axis=1, keepdims=True) + 1e-9
    Bn = np.cross(ng, Tn) * np.sign(det)[:, None]
    for layer in np.unique(code[:, 0]):
        q = code[:, 0] == layer
        a, b = surf.get(int(layer), uv[q])
        base[q] = lin(a[:, :3])
        rr[q] = b[:, 2]
        nx, ny = b[:, 0] * 2 - 1, b[:, 1] * 2 - 1
        nn = ng[q] * np.sqrt(np.clip(1 - nx**2 - ny**2, 0, 1))[:, None] + Tn[q] * nx[:, None] + Bn[q] * ny[:, None]
        ng[q] = nn / np.linalg.norm(nn, axis=1, keepdims=True)
    N[g] = ng
    base = base * 1.55 * cc[:, :3]
    if tint is not None:
        base = np.where((code[:, 1].astype(int) & 2 > 0)[:, None], base * tint, base)
    col[g], rough[g] = base, rr
    metal[g] = code[:, 1].astype(int) & 1
    glow[g] = (code[:, 1].astype(int) & 4) > 0
    ao[g] = cc[:, 3]
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    D = d[ir]
    lit = ~ray.intersects_any(P + N * 0.004 * max(R, 0.3), np.tile(sun, (len(P), 1)))
    sh = np.zeros(len(P))
    rng = np.random.default_rng(0)
    for _ in range(6):
        q = rng.normal(size=(len(P), 3))
        q = q / np.linalg.norm(q, axis=1, keepdims=True) + N * 1.01
        sh += ~ray.intersects_any(P + N * 0.004 * max(R, 0.3), q)
    sh /= 6
    nl = np.clip(N @ sun, 0, 1) * lit
    H = sun - D
    H /= np.linalg.norm(H, axis=1, keepdims=True)
    a2 = np.clip(rough, 0.12, 1) ** 4
    nh = np.clip((N * H).sum(1), 0, 1)
    spec = a2 / (np.pi * (nh**2 * (a2 - 1) + 1) ** 2) * 0.25
    F0 = np.where(metal[:, None] > 0, col, 0.04)
    Rf = D - 2 * (D * N).sum(1, keepdims=True) * N
    fres = F0 + (1 - F0) * (1 - np.clip(-(D * N).sum(1, keepdims=True), 0, 1)) ** 5 * (1 - rough[:, None])
    c_ = col * (1 - metal[:, None]) * (nl[:, None] * np.array([2.6, 2.35, 2.0]) + sky(N) * (sh * ao)[:, None])
    c_ += fres * sky(Rf) * (0.3 + 0.7 * sh[:, None]) + F0 * (spec * nl)[:, None] * 3 + col * glow[:, None] * 2
    img[ir] = c_
    img = img * (2.51 * img + 0.03) / (img * (2.43 * img + 0.59) + 0.14)
    img = np.clip(img, 0, 1) ** (1 / 2.2)
    return (img.reshape(px, samples, px, samples, 3).mean((1, 3)) * 255).astype(np.uint8)


if __name__ == "__main__":
    glb, folder, out, px, cols = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    ms = load(glb)
    want = sys.argv[6:] or list(ms)
    s = Surfaces(folder)
    rows = -(-len(want) // cols)
    sheet = Image.new("RGB", (cols * px, rows * px))
    dr = ImageDraw.Draw(sheet)
    for i, w in enumerate(want):
        name, *a = w.split("@")
        more = dict(eye_to=(0, float(a[1]), 0), zoom=float(a[2]), tilt=0.08) if len(a) > 2 else {}
        im = shoot(ms[name], s, px, float(a[0]) if a else 0.6, **more, tint=np.array([0.75, 0.25, 0.2]) if name in ("awning", "stall", "lantern", "curtain", "seats", "chair", "armchair", "drape", "bed", "vat", "ball", "funnel", "door") else None)
        sheet.paste(Image.fromarray(im), (i % cols * px, i // cols * px))
        dr.text((i % cols * px + 6, i // cols * px + 4), name, fill="white")
    sheet.save(out, quality=88)

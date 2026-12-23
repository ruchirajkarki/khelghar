"""Look at a model: python look.py <layers> <out.jpg> <size> <az,el[,zoom]> name[:variant] ...  (house:w1, church, lighthouse, or any prop)

More than one name makes a contact sheet. Names starting with file: load a character's mesh.
"""

import json
import os
import sys

import numpy as np
from kit import *
from PIL import Image, ImageDraw
from trace import Tree, picture

CACHE = {}


def layer(folder, i):
    if i not in CACHE:
        CACHE[i] = [np.stack([np.asarray(c.resize((512, 512), Image.BOX), np.float32) for c in Image.open(f"{folder}/{i}_{k}.png").split()], -1) / 255 for k in "ab"]
    return CACHE[i]


def tap(tex, uv):
    s = tex.shape[0]
    x = uv[:, 0] % 1 * s - 0.5
    y = (-uv[:, 1]) % 1 * s - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    g = lambda a, b: tex[b % s, a % s]
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy


def shader(m, folder):
    """Colours a hit the way the game's one material does."""
    e1, e2 = m.v[m.t[:, 1]] - m.v[m.t[:, 0]], m.v[m.t[:, 2]] - m.v[m.t[:, 0]]
    d1, d2 = m.uv[m.t[:, 1]] - m.uv[m.t[:, 0]], m.uv[m.t[:, 2]] - m.uv[m.t[:, 0]]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    q = np.where(np.abs(det) < 1e-14, 0, 1 / np.where(det == 0, 1, det))[:, None]
    T = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * q
    B = (e2 * d1[:, :1] - e1 * d2[:, :1]) * q

    def f(k, b, p, n):
        uv = np.einsum("ij,ijk->ik", b, m.uv[m.t[k]])
        col = np.einsum("ij,ijk->ik", b, m.col[m.t[k]])
        mx = np.einsum("ij,ij->i", b, m.mx[m.t[k]])
        la, lb = m.lay[m.t[k, 0]], m.lb[m.t[k, 0]]
        A, C = np.zeros((len(k), 4), F), np.zeros((len(k), 4), F)

        def read(L, uv):
            a, c = np.zeros((len(k), 4), F), np.zeros((len(k), 4), F)
            for i in np.unique(L):
                q = L == i
                x, y = layer(folder, int(i))
                a[q], c[q] = tap(x, uv[q]), tap(y, uv[q])
            return a, c

        A, C = read(la, uv)
        A[:, :3] = A[:, :3] ** 2.2 * col * 2
        if (mx > 0.02).any():
            A2, C2 = read(lb, uv * np.array([1.0, 1.0]))
            t = np.clip((mx - 0.5 + (A2[:, 3] - A[:, 3]) * 0.6) * 3 + 0.5, 0, 1) * (mx > 0.02)
            A2[:, :3] = A2[:, :3] ** 2.2
            A = A * (1 - t[:, None]) + A2 * t[:, None]
            C = C * (1 - t[:, None]) + C2 * t[:, None]
        t_, b_ = T[k], B[k]
        t_ = t_ - n * (t_ * n).sum(1, keepdims=True)
        b_ = b_ - n * (b_ * n).sum(1, keepdims=True)
        t_ /= np.maximum(np.linalg.norm(t_, axis=1, keepdims=True), 1e-9)
        b_ /= np.maximum(np.linalg.norm(b_, axis=1, keepdims=True), 1e-9)
        x, y = C[:, 0] * 2 - 1, C[:, 1] * 2 - 1
        z = np.sqrt(np.clip(1 - x * x - y * y, 0.05, 1))
        nn = t_ * x[:, None] + b_ * y[:, None] + n * z[:, None]
        nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
        A[la == 27, :3] *= 0.7
        return A[:, :3] * (0.4 + 0.6 * C[:, 3:]), nn, C[:, 2]

    return f


def get(name):
    import houses
    import props

    n, _, c = name.partition(":")
    if n == "house":
        lay = json.load(open(os.environ["LAYOUT"]))
        c, _, l = c.partition("@")
        return houses.house(next(h for h in lay["houses"] if h["id"] == c), int(l or 0))
    if n in ("church", "lighthouse"):
        return getattr(houses, n)(int(c or 0))
    f = props.PROPS[n]
    return f(int(c)) if c else f()


def shot(m, folder, az, el, zoom, size, floor=True, at=None, rays=10):
    lo, hi = m.v.min(0), m.v.max(0)
    mid = (lo + hi) / 2 if at is None else np.array(at)
    R = np.linalg.norm(hi - lo)
    if floor:
        g = R * 1.6
        q = paint(M([(mid[0] - g, lo[1], mid[2] - g), (mid[0] + g, lo[1], mid[2] - g), (mid[0] + g, lo[1], mid[2] + g), (mid[0] - g, lo[1], mid[2] + g)], [(0, 2, 1), (0, 3, 2)], [(0, 1, 0)] * 4), "smooth", "#8d9296", R * 0.7)
        m = m + q
    a, e = np.radians(az), np.radians(el)
    d = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
    w, h = size
    return picture(Tree(m.v, m.t), m.v, m.n, m.t, shader(m, folder), mid + d * R * 1.95 / zoom, mid, w, h, 32, rays=rays)


if __name__ == "__main__":
    folder, out, size, view = sys.argv[1:5]
    names = sys.argv[5:]
    size = int(size)
    views = [[float(x) for x in v.split(",")] for v in view.split(";")]
    tiles = []
    for n in names:
        m = get(n)
        for v in views:
            im = shot(m, folder, v[0], v[1], v[2] if len(v) > 2 else 1, (size, int(size * 0.8)))
            ImageDraw.Draw(im).text((4, 2), f"{n}  {len(m.t)}", fill="white")
            tiles.append(im)
    c = min(len(tiles), int(np.ceil(np.sqrt(len(tiles) * 1.3))))
    sheet_ = Image.new("RGB", (c * size, -(-len(tiles) // c) * int(size * 0.8)))
    for i, t in enumerate(tiles):
        sheet_.paste(t, (i % c * size, i // c * int(size * 0.8)))
    sheet_.save(out, quality=88)
    print(out, len(tiles))

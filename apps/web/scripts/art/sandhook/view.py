"""A quick look at a model without Blender: a small software renderer with a
sun, a shadow map, sky light, and the baked relief. Used to judge each asset large.

  from view import shoot;  shoot(mesh, colour_png, relief_png, out_png, [(azimuth, height, zoom, lookx, looky, lookz)])
"""

import numba as nb
import numpy as np
from PIL import Image

F = np.float32


@nb.njit(cache=True)
def _fill(P, T, W, H, depth, tri, bar):
    for k in range(len(T)):
        a, b, c = P[T[k, 0]], P[T[k, 1]], P[T[k, 2]]
        if a[2] <= 0.05 or b[2] <= 0.05 or c[2] <= 0.05:
            continue
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        x0, x1 = max(int(min(a[0], b[0], c[0])), 0), min(int(max(a[0], b[0], c[0])) + 1, W - 1)
        y0, y1 = max(int(min(a[1], b[1], c[1])), 0), min(int(max(a[1], b[1], c[1])) + 1, H - 1)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
                v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
                w = 1 - u - v
                if u < 0 or v < 0 or w < 0:
                    continue
                iz = u / a[2] + v / b[2] + w / c[2]
                if iz > depth[y, x]:
                    depth[y, x] = iz
                    tri[y, x] = k
                    bar[y, x, 0], bar[y, x, 1], bar[y, x, 2] = u / a[2] / iz, v / b[2] / iz, w / c[2] / iz


def _raster(P, T, W, H):
    d, t, b = np.zeros((H, W), F), np.full((H, W), -1, np.int32), np.zeros((H, W, 3), F)
    _fill(P.astype(np.float64), T, W, H, d, t, b)
    return d, t, b


def _norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def shoot(m, a_png, b_png, out, views, size=(900, 640), clear=False, sun=(0.45, 0.62, 0.55), fov=26):
    A_ = np.asarray(Image.open(a_png).convert("RGBA"), F) / 255
    B_ = np.asarray(Image.open(b_png).convert("RGBA"), F) / 255
    A_[..., :3] = np.where(A_[..., :3] <= 0.04045, A_[..., :3] / 12.92, ((A_[..., :3] + 0.055) / 1.055) ** 2.4)
    S = A_.shape[0]
    v, t = m.v, m.t
    lo, hi = v.min(0), v.max(0)
    mid, big = (lo + hi) / 2, np.linalg.norm(hi - lo)
    sun = _norm(np.array(sun, F))
    # The sun's own view, for shadows.
    sx = _norm(np.cross(sun, [0, 1, 0]))
    sy = np.cross(sx, sun)
    q = v - mid
    N = 1600
    k = N / big / 1.02
    SP = np.stack([q @ sx * k + N / 2, N / 2 - q @ sy * k, 1 / np.maximum(1e-3, (q @ sun) / big + 2)], 1)
    SP[:, 2] = 1 / SP[:, 2]
    SP[:, 2] = big * 4 - (q @ sun)
    sd, _, _ = _raster(SP, t, N, N)
    W, H = size
    shots = []
    for view in views:
        az, el = np.radians(view[0]), np.radians(view[1])
        zoom = view[2] if len(view) > 2 else 1
        at = np.array(view[3:6], F) if len(view) > 5 else mid
        d = np.array([np.cos(az) * np.cos(el), np.sin(el), np.sin(az) * np.cos(el)], F)
        far = big / 2 / np.tan(np.radians(fov / 2)) / zoom * 0.95
        eye = at + d * far
        fwd = -d
        right = _norm(np.cross(fwd, [0, 1, 0]))
        up = np.cross(right, fwd)
        e = v - eye
        z = e @ fwd
        f = H / 2 / np.tan(np.radians(fov / 2))
        P = np.stack([W / 2 + e @ right / np.maximum(z, 0.05) * f, H / 2 - e @ up / np.maximum(z, 0.05) * f, z], 1)
        _, tri, bar = _raster(P, t, W, H)
        ys = np.linspace(0, 1, H)[:, None, None]
        img = np.broadcast_to(np.array([0.36, 0.47, 0.62]) * (1 - ys) + np.array([0.78, 0.66, 0.5]) * ys, (H, W, 3)).copy() * 0.55
        ok = tri >= 0
        if ok.any():
            T = t[tri[ok]]
            B = bar[ok][..., None]
            p = (v[T] * B).sum(1)
            n0 = _norm((m.n[T] * B).sum(1))
            uv = (m.uv[T] * B).sum(1)
            sh = (m.shade[T] * B).sum(1)
            iu = np.clip((uv[:, 0] * S).astype(int), 0, S - 1)
            iv = np.clip(((1 - uv[:, 1]) * S).astype(int), 0, S - 1)
            c, r = A_[iv, iu], B_[iv, iu]
            e1, e2 = v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]
            d1, d2 = m.uv[T[:, 1]] - m.uv[T[:, 0]], m.uv[T[:, 2]] - m.uv[T[:, 0]]
            den = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
            den = np.where(np.abs(den) < 1e-12, 1e-12, den)
            tt = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / den[:, None]
            bb = (e2 * d1[:, :1] - e1 * d2[:, :1]) / den[:, None]
            tt = _norm(tt - n0 * (tt * n0).sum(1, keepdims=True))
            hand = np.sign((np.cross(n0, tt) * bb).sum(1, keepdims=True))
            bt = np.cross(n0, tt) * np.where(hand == 0, 1, hand)
            nx, ny = r[:, 0:1] * 2 - 1, r[:, 1:2] * 2 - 1
            nz = np.sqrt(np.clip(1 - nx**2 - ny**2, 0.02, 1))
            n = _norm(tt * nx + bt * ny + n0 * nz)
            toeye = _norm(eye - p)
            n = np.where((n0 * toeye).sum(1, keepdims=True) < 0, -n, n)
            ndl = np.clip(n @ sun, 0, 1)
            s = p + n0 * big * 0.003 - mid
            u = np.clip((s @ sx * k + N / 2).astype(int), 0, N - 1)
            w = np.clip((N / 2 - s @ sy * k).astype(int), 0, N - 1)
            mine = 1 / (big * 4 - s @ sun)
            lit = 0
            for ox in (-1, 0, 1):
                for oy in (-1, 0, 1):
                    lit = lit + (mine >= sd[np.clip(w + oy, 0, N - 1), np.clip(u + ox, 0, N - 1)] - 2e-7 * 40 / big)
            lit = lit / 9
            rough = np.clip(c[:, 3], 0.05, 1)
            h = _norm(sun + toeye)
            ndh = np.clip((n * h).sum(1), 0, 1)
            a2 = rough**4
            spec = a2 / (np.pi * (ndh**2 * (a2 - 1) + 1) ** 2) * 0.04 / np.maximum(4 * (h @ sun) ** 2 * (rough + 0.5) / 4, 0.05) * 0.25
            fres = (1 - np.clip((n * toeye).sum(1), 0, 1)) ** 5
            sky = np.array([0.42, 0.55, 0.75]) * (n[:, 1:2] * 0.5 + 0.5) + np.array([0.52, 0.38, 0.24]) * (0.5 - n[:, 1:2] * 0.5)
            ao = r[:, 2:3]
            base = c[:, :3] * sh[:, :3]
            col = base * (np.array([3.1, 2.75, 2.25]) * (ndl * lit)[:, None] + sky * ao) + (spec * ndl * lit)[:, None] * 3 + sky * ao * (fres * (1 - rough) * 0.7 + 0.03)[:, None]
            img[ok] = col
        img = img * 0.8
        img = np.clip(img * (2.51 * img + 0.03) / (img * (2.43 * img + 0.59) + 0.14), 0, 1) ** (1 / 2.2)
        if clear:
            img = np.concatenate([img, ok[..., None].astype(img.dtype)], -1)
        shots.append((img * 255).astype(np.uint8))
    rows = []
    cols = 2 if len(shots) > 1 else 1
    for i in range(0, len(shots), cols):
        r = shots[i : i + cols]
        while len(r) < cols:
            r.append(np.zeros_like(shots[0]))
        rows.append(np.concatenate(r, 1))
    Image.fromarray(np.concatenate(rows, 0)).save(out)

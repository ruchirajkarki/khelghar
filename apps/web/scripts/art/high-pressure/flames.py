#!/usr/bin/env python3
"""Flame, smoke, steam and splash flipbooks for High Pressure, from our own simulation.

  uv run --with numpy --with scipy --with pillow python flames.py <out folder> [flame|flame2|smoke|splash|water]

A small 3D gas solver (hot gas rises, burns off, curls) is run in a box and
filmed from the side. Flames are stored as two numbers a texel (how hot, how
much), so the game can colour them; smoke as how much light reaches it from
above, from below and from the side, so a fire can glow inside it.
"""

import pathlib
import sys

import numpy as np
from PIL import Image
from scipy.fft import fftfreq, irfftn, rfftfreq, rfftn
from scipy.ndimage import gaussian_filter, map_coordinates, zoom

F = np.float32
OUT = pathlib.Path(sys.argv[1])
WHAT = sys.argv[2:] or ["flame", "flame2", "smoke", "splash", "water"]
OUT.mkdir(parents=True, exist_ok=True)


class Gas:
    """x and z wrap; y is up, with a soft lid."""

    def __init__(self, nx, ny, nz, seed):
        self.n = (nx, ny, nz)
        self.rng = np.random.default_rng(seed)
        self.v = np.zeros((3, nx, ny, nz), F)
        self.heat = np.zeros(self.n, F)
        self.soot = np.zeros(self.n, F)
        kx, ky, kz = np.meshgrid(fftfreq(nx), fftfreq(ny), rfftfreq(nz), indexing="ij")
        self.k = np.stack([kx, ky, kz]).astype(F)
        k2 = (self.k**2).sum(0)
        k2[0, 0, 0] = 1
        self.k2 = k2
        self.g = np.stack(np.meshgrid(*[np.arange(m, dtype=F) for m in self.n], indexing="ij"))
        y = np.arange(ny) / ny
        self.lid = np.clip((1 - y) / 0.12, 0, 1)[None, :, None].astype(F)

    def pull(self, f, at):
        return map_coordinates(f, at, order=1, mode="grid-wrap").astype(F)

    def carry(self, f, dt):
        """MacCormack: carry it, carry it back, and fix what was smeared."""
        a = self.g - self.v * dt
        one = self.pull(f, a)
        back = self.pull(one, self.g + self.v * dt)
        q = one + 0.5 * (f - back)
        lo, hi = one * 0.7, one * 1.3 + 0.01
        return np.clip(q, np.minimum(lo, hi), np.maximum(lo, hi))

    def curl(self, strength):
        d = lambda f, ax: (np.roll(f, -1, ax) - np.roll(f, 1, ax)) * 0.5
        u, v, w = self.v
        c = np.stack([d(w, 1) - d(v, 2), d(u, 2) - d(w, 0), d(v, 0) - d(u, 1)])
        m = np.sqrt((c**2).sum(0))
        g = np.stack([d(m, 0), d(m, 1), d(m, 2)])
        g /= np.sqrt((g**2).sum(0)) + 1e-4
        self.v += strength * np.cross(g, c, axis=0).astype(F)

    def project(self):
        h = rfftn(self.v, axes=(1, 2, 3), workers=2)
        dot = (self.k * h).sum(0) / self.k2
        h -= self.k * dot
        self.v = irfftn(h, s=self.n, axes=(1, 2, 3), workers=2).astype(F)

    def step(self, dt, rise, cool, fade, swirl):
        self.v[1] += dt * rise * self.heat
        self.curl(swirl)
        self.project()
        nv = np.stack([self.carry(c, dt) for c in self.v])
        self.heat = np.clip(self.carry(self.heat, dt), 0, None)
        self.soot = np.clip(self.carry(self.soot, dt), 0, None)
        self.v = nv * self.lid * 0.999
        # Hot gas loses heat fast at first, then slowly.
        self.heat = np.maximum(0, self.heat - dt * cool * (0.25 + self.heat**2)) * self.lid
        self.soot = self.soot * (1 - dt * fade) * self.lid


def film(frames, name, cols):
    h, w, c = frames[0].shape
    rows = len(frames) // cols
    sheet = np.zeros((rows * h, cols * w, c), F)
    for i, f in enumerate(frames[: rows * cols]):
        sheet[(i // cols) * h : (i // cols + 1) * h, (i % cols) * w : (i % cols + 1) * w] = f
    Image.fromarray((np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / f"{name}.png")
    print(name, sheet.shape, flush=True)


def edge(w, h, side=0.1, top=0.06):
    x = np.linspace(0, 1, w)
    y = np.linspace(0, 1, h)[:, None]
    f = np.clip(np.minimum(x, 1 - x) / side, 0, 1) * np.clip(y / top, 0, 1)
    return f * f * (3 - 2 * f)


def flame(name, seed, wide, w=128, h=192, count=32, cols=8):
    """A fire that loops."""
    nx, ny, nz = 60, 88, 32
    g = Gas(nx, ny, nz, seed)
    x, y, z = g.g
    cx, cz = nx / 2, nz / 2
    out = []
    every, warm = 3, 60
    total = count + 12
    phase = g.rng.uniform(0, 6.28, (7, 3))
    for i in range(warm + total * every):
        t = i * 0.16
        # Several tongues that wander and pulse.
        src = 0
        for j, (a, b, c) in enumerate(phase):
            px = cx + (j / 6 - 0.5) * wide * nx * 0.62 + np.sin(t * 0.7 + a) * 2.6
            pz = cz + np.sin(t * 0.5 + b) * nz * 0.16
            r = (4.0 + 1.7 * np.sin(t * 1.9 + c)) * (1.15 - abs(j / 6 - 0.5) * 0.9)
            src = np.maximum(src, np.exp(-(((x - px) / r) ** 2 + ((y - 5) / 3.4) ** 2 + ((z - pz) / r) ** 2)))
        g.heat = np.maximum(g.heat, src.astype(F) * 1.35)
        # Air is drawn in from the sides, and there is no wind.
        g.v[0] -= g.v[0].mean((0, 2), keepdims=True)
        g.v[2] -= g.v[2].mean((0, 2), keepdims=True)
        out_x, out_z = (x - cx) / cx, (z - cz) / cz
        g.v[0] -= (out_x * 0.05 * (g.heat > 0.03)).astype(F)
        rim = np.clip((1 - np.maximum(np.abs(out_x), np.abs(out_z))) / 0.18, 0, 1).astype(F)
        g.heat *= 0.8 + 0.2 * rim
        if i % 5 == 0:
            n = gaussian_filter(g.rng.normal(0, 1, (3, nx // 4, ny // 4, nz // 4)).astype(F), (0, 1.2, 1.2, 1.2), mode="wrap")
            g.v += zoom(n, (1, 4, 4, 4), order=1) * 1.6 * (g.heat > 0.05)
        g.step(0.5, 1.05, 0.043, 0.05, 0.34)
        if i >= warm and (i - warm) % every == 0:
            hot = np.clip(g.heat, 0, 1.4)
            glow = (hot**2).sum(2) / 5.2
            core = (hot**3).sum(2) / np.maximum((hot**2).sum(2), 1e-3)
            much = 1 - np.exp(-glow * 2.1)
            im = np.stack([np.clip(core, 0, 1) * np.clip(much * 1.6, 0, 1), much, much * 0], -1)
            im = zoom(im[:, 3:87], (w / nx, h / 84, 1), order=3)
            out.append(np.clip(im.transpose(1, 0, 2)[::-1], 0, 1) * edge(w, h)[..., None])
        if i % 60 == 0:
            print(name, i, float(g.heat.max()), float(np.abs(g.v).max()), flush=True)
    # Melt the end into the start.
    k = total - count
    for i in range(k):
        t = (i + 1) / (k + 1)
        out[i] = out[i] * t + out[count + i] * (1 - t)
    film(out[:count], name, cols)


def smoke(name="smoke", seed=4, w=128, count=36, cols=6):
    """One puff from birth to nothing. Red: lit from above. Green: from below. Blue: from the left. Alpha."""
    nx, ny, nz = 64, 64, 52
    g = Gas(nx, ny, nz, seed)
    x, y, z = g.g
    d = np.sqrt(((x - nx / 2) / 11) ** 2 + ((y - 22) / 9) ** 2 + ((z - nz / 2) / 11) ** 2)
    n = gaussian_filter(g.rng.normal(0, 1, g.n).astype(F), 2.6, mode="wrap")
    n /= n.std()
    d = d + n * 0.2
    ball = np.clip(1.6 - 1.3 * d, 0, 1).astype(F)
    g.heat = ball * 0.62
    g.soot = ball * 1.1
    frames = []
    for i in range(count * 4):
        if i % 6 == 0 and i < 90:
            q = gaussian_filter(g.rng.normal(0, 1, (3, nx // 4, ny // 4, nz // 4)).astype(F), (0, 1.1, 1.1, 1.1), mode="wrap")
            g.v += zoom(q, (1, 4, 4, 4), order=1) * 0.7 * (g.soot > 0.02)
        g.step(0.6, 0.5, 0.05, 0.004, 0.3)
        # Follow it up.
        my = (g.soot * y).sum() / max(1e-3, g.soot.sum())
        shift = my - ny * 0.47
        if shift > 1:
            s = int(shift)
            for f in (g.soot, g.heat, *g.v):
                f[:] = np.roll(f, -s, 1)
        if i % 4 == 3:
            rho = g.soot * 0.46
            a = 1 - np.exp(-rho.sum(2))
            T = np.exp(-np.cumsum(rho[:, :, ::-1], 2)[:, :, ::-1])  # towards the camera at +z
            see = rho * T
            total = see.sum(2) + 1e-4
            light = lambda ax, rev: np.exp(
                -0.75 * (np.flip(np.cumsum(np.flip(rho, ax), ax), ax) if rev else np.cumsum(rho, ax))
            )
            up = (see * light(1, True)).sum(2) / total
            down = (see * light(1, False)).sum(2) / total
            left = (see * light(0, False)).sum(2) / total
            life = (i + 1) / (count * 4)
            a = a * (1 - np.clip((life - 0.55) / 0.45, 0, 1) ** 1.5)
            im = np.stack([up, down, left, a], -1)
            im = zoom(im, (w / nx, w / ny, 1), order=3).transpose(1, 0, 2)[::-1]
            im = np.clip(im, 0, 1)
            im[..., 3] *= edge(w, w, 0.12, 0.12) * edge(w, w, 0.12, 0.12)[::-1]
            frames.append(im)
    film(frames, name, cols)


def splash(name="splash", seed=9, w=128, count=16, cols=4):
    """Water hitting a wall: a sheet that breaks into drops. Red: brightness, alpha."""
    rng = np.random.default_rng(seed)
    n = 5200
    a = rng.uniform(0, 2 * np.pi, n)
    up = rng.uniform(0.0, 1.0, n) ** 0.7
    speed = (0.5 + 1.1 * rng.beta(2, 3, n)) * (1 + 0.35 * np.sin(a * 7 + 1) + 0.25 * np.sin(a * 13))
    vel = np.stack([np.cos(a) * speed, up * speed * 1.1 + 0.12, np.sin(a) * speed], 1)
    size = rng.gamma(2.0, 0.55, n) + 0.35
    size[: n // 12] *= 1.9
    S = 4
    W = w * S
    out = []
    for f in range(count):
        t = 0.03 + f * 0.052
        p = vel * t + np.array([0, -1.05, 0]) * t * t
        p *= 1 / (1 + 0.5 * t)
        p += rng.normal(0, 0.004, p.shape)
        px = (0.5 + p[:, 0] * 0.42) * W
        py = (0.86 - p[:, 1] * 0.72) * W
        hit = np.histogram2d(py, px, bins=W, range=[[0, W], [0, W]], weights=size)[0]
        fine = gaussian_filter(hit, 1.3) * 7
        mass = gaussian_filter(hit, 4.5 * (1 - f / count) + 1.5) * 16 * (1 - f / count)
        q = np.clip(1 - np.exp(-(fine + mass)), 0, 1) * (1 - (f / count) ** 2.5)
        # Light catches the edges of the drops.
        gy, gx = np.gradient(gaussian_filter(q, 1.5))
        lit = np.clip(0.62 + (gy - gx * 0.4) * 7, 0, 1)
        im = np.stack([lit, lit, lit, q], -1)
        im = im.reshape(w, S, w, S, 4).mean((1, 3))
        im[..., 3] *= edge(w, w, 0.06, 0.06)
        out.append(im)
    film(out, name, cols)


def tiling(rng, h, w, sy, sx):
    q = gaussian_filter(rng.normal(0, 1, (h, w)), (sy, sx), mode="wrap")
    return q / q.std()


def water(name="water", seed=3):
    """The jet close to: ropes and beads pulled long, wrapping both ways. Red: shade, green: gaps."""
    rng = np.random.default_rng(seed)
    h, w = 512, 128
    q = tiling(rng, h, w, 46, 3.2) * 0.8 + tiling(rng, h, w, 20, 1.6) * 0.55 + tiling(rng, h, w, 7, 1.0) * 0.4
    beads = tiling(rng, h, w, 5, 2.4)
    lit = 1 / (1 + np.exp(-q * 1.4))
    gap = 1 / (1 + np.exp(-(q * 0.9 + beads * 0.8) * 1.6))
    im = np.stack([lit, gap, 1 / (1 + np.exp(-beads * 2.2))], -1)
    film([im], name, 1)


if "flame" in WHAT:
    flame("flame", 1, 0.62)
if "flame2" in WHAT:
    flame("flame2", 5, 0.95)
if "smoke" in WHAT:
    smoke()
if "splash" in WHAT:
    splash()
if "water" in WHAT:
    water()

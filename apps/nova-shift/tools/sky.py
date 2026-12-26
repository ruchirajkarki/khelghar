"""The far light behind each world, painted once here so that a phone only has to look it up.
One picture goes a third of the way round, and its left edge meets its right.

    python3 tools/sky.py        writes art/sky/*.webp (needs numpy and Pillow)
"""

import pathlib

import numpy as np
from PIL import Image

WIDE, TALL = 1024, 512
OUT = pathlib.Path(__file__).parent.parent / "art" / "sky"


def clouds(rng, fall, low=1, stretch=1.0):
    fy = np.fft.fftfreq(TALL)[:, None] * TALL * 2
    fx = np.fft.fftfreq(WIDE)[None, :] * WIDE * stretch
    radius = np.hypot(fx, fy)
    shape = np.where(radius >= low, 1 / np.maximum(radius, 1) ** fall, 0)
    noise = np.fft.ifft2(np.fft.fft2(rng.standard_normal((TALL, WIDE))) * shape).real
    return (noise - noise.mean()) / noise.std()


def bend(field, dx, dy):
    """Pulls a field along by two others, which is what makes smoke of it."""
    y, x = np.mgrid[0:TALL, 0:WIDE].astype(float)
    x = (x + dx) % WIDE
    y = np.clip(y + dy, 0, TALL - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = x - x0, y - y0
    x1, y1 = (x0 + 1) % WIDE, np.minimum(y0 + 1, TALL - 1)
    a = field[y0, x0] * (1 - fx) + field[y0, x1] * fx
    b = field[y1, x0] * (1 - fx) + field[y1, x1] * fx
    return a * (1 - fy) + b * fy


def soft(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def paint(name, seed, dark, deep, mid, bright, band, tilt=0.0):
    rng = np.random.default_rng(seed)
    dx, dy = clouds(rng, 2.1) * 46, clouds(rng, 2.1) * 34
    big = bend(clouds(rng, 2.0), dx, dy)
    fine = bend(clouds(rng, 1.55, 3), dx * 1.3, dy * 1.3)
    dust = bend(clouds(rng, 1.7, 3, 0.7), dx, dy)
    y, x = np.mgrid[0:TALL, 0:WIDE] / np.array([TALL, WIDE])[:, None, None]
    # A long river of light across the middle, thinner and thicker as it goes.
    river = y - 0.5 + tilt * np.sin(x * 2 * np.pi) * 0.5 + big * 0.06
    glow = np.exp(-((river / band) ** 2))
    gas = soft(big * 0.55 + fine * 0.45, -0.7, 1.7) * (0.25 + 0.95 * glow)
    hot = soft(fine * 0.6 + big * 0.5, 0.5, 2.1) * glow
    lanes = soft(dust, 0.2, 1.5) * glow * 0.8
    c = np.array(dark)[None, None] * (1 - gas[..., None])
    c = c + np.array(deep) * gas[..., None]
    c = c + (np.array(mid) - c) * (gas * glow * 0.75)[..., None]
    c = c + np.array(bright) * (hot**1.4)[..., None] * 0.75
    c = c * (1 - 0.72 * lanes[..., None])
    # Dim suns too far off to count.
    stars = np.zeros((TALL, WIDE))
    n = 900
    stars[rng.integers(2, TALL - 2, n), rng.integers(0, WIDE, n)] = rng.random(n) ** 6
    halo = sum(np.roll(stars, s, a) for s, a in [(1, 0), (-1, 0), (1, 1), (-1, 1)]) * 0.25
    c = c + (stars + halo)[..., None] * np.array([0.95, 0.92, 0.85]) * (1 - lanes[..., None])
    c = np.clip(c, 0, 1) ** (1 / 2.2)
    c += (rng.random(c.shape) - 0.5) / 255
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(c, 0, 1) * 255).round().astype(np.uint8)).save(OUT / f"{name}.webp", quality=92)


def rgb(text):
    return (np.array([int(text[i : i + 2], 16) for i in (0, 2, 4)]) / 255) ** 2.2


if __name__ == "__main__":
    paint("line", 3, rgb("060507"), rgb("1c120f"), rgb("4a2616"), rgb("a35526"), 0.16)
    paint("flat", 8, rgb("0a111c"), rgb("16283d"), rgb("2f5470"), rgb("8fb4bd"), 0.42, 0.1)
    paint("deep", 21, rgb("04100f"), rgb("0a2b2a"), rgb("1f665c"), rgb("9bd9b8"), 0.3, 0.16)
    paint("open", 34, rgb("070b17"), rgb("16223f"), rgb("5b5a63"), rgb("f0c98a"), 0.26, 0.2)

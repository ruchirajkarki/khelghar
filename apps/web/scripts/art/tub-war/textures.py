"""Water textures worked out here, and the six rooms cut from CC0 panoramas.

  uv run --with numpy --with scipy --with pillow --with imageio python -I \
    textures.py <folder of panoramas, <name>_1k.hdr> <out folder>

ripple.png  small waves: slope x, slope z, and the net of light they throw on
            the bottom (light traced down through the same waves). Tiles.
foam.webp   foam: bubbles of many sizes, packed. Tiles.
<place>.webp  the room or garden, a little out of focus, as seen from the water.
<place>.hdr   the same, very small, as light.
"""

import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

SRC, OUT = sys.argv[1:3]
rng = np.random.default_rng(5)

# --- Ripples --------------------------------------------------------------------
N = 256
y, x = np.mgrid[0:N, 0:N] / N
h = np.zeros((N, N))
for _ in range(90):
    kx, ky = rng.integers(-11, 12, 2)
    k = np.hypot(kx, ky)
    if k < 1.5 or k > 11:
        continue
    h += np.sin(2 * np.pi * (kx * x + ky * y) + rng.uniform(0, 6.28)) / k**1.45
h /= h.std()
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2
g = np.hypot(gx, gy).std() * 3.2
# Light: a fine sheet of rays bent by the slopes, counted where it lands.
M = N * 6
yy, xx = np.mgrid[0:M, 0:M] / M
at = [yy * N, xx * N]
sx = map_coordinates(gx, at, order=1, mode="wrap")
sy = map_coordinates(gy, at, order=1, mode="wrap")
deep = 0.0021
lx, ly = (xx - sx * deep) % 1, (yy - sy * deep) % 1
c, _, _ = np.histogram2d(ly.ravel(), lx.ravel(), bins=N, range=[[0, 1], [0, 1]])
c = gaussian_filter(c / c.mean(), 0.8, mode="wrap")
c = np.clip(c / 4.5, 0, 1) ** 0.85
Image.fromarray((np.clip(np.stack([gx / g * 0.5 + 0.5, gy / g * 0.5 + 0.5, c], -1), 0, 1) * 255).astype(np.uint8)).save(f"{OUT}/ripple.png", optimize=True)

# --- Foam -----------------------------------------------------------------------
N = 512
y, x = np.mgrid[0:N, 0:N] / N
foam = np.zeros((N, N))
for count, weight in ((90, 1.0), (420, 0.85), (1700, 0.6)):
    # One bubble in each square of a loose grid, so none stretch into slivers.
    q = int(np.sqrt(count))
    p = (np.stack(np.meshgrid(np.arange(q), np.arange(q)), -1).reshape(-1, 2) + rng.uniform(0.02, 0.98, (q * q, 2))) / q
    p = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    d, _ = cKDTree(p).query(np.stack([x.ravel(), y.ravel()], -1), k=2)
    d = d * np.sqrt(count)
    film = np.exp(-((d[:, 1] - d[:, 0]) / 0.13) ** 2).reshape(N, N)
    foam = np.maximum(foam, film * weight)
lump = np.zeros((N, N))
for _ in range(60):
    kx, ky = rng.integers(-7, 8, 2)
    k = np.hypot(kx, ky)
    if k > 0:
        lump += np.sin(2 * np.pi * (kx * x + ky * y) + rng.uniform(0, 6.28)) / k
lump = (lump - lump.min()) / np.ptp(lump)
foam = np.clip(foam * (0.35 + 0.9 * lump) + 0.35 * lump, 0, 1)
Image.fromarray((foam * 255).astype(np.uint8)).save(f"{OUT}/foam.webp", quality=82)

# --- Rooms ----------------------------------------------------------------------
ROOMS = dict(  # panorama, brightness, softness, warmth, which part is straight ahead
    bath=("bathroom", 1.0, 1.6, (1, 1, 1), 0.25),
    sink=("kiara_interior", 1.25, 2.2, (1.04, 1, 0.94), 0.66),
    pool=("suburban_garden", 0.95, 1.4, (1, 1, 1), 0.33),
    barrel=("residential_garden", 0.8, 1.8, (0.94, 1, 1.04), 0.12),
    fountain=("ladybrand_heritage_house", 1.6, 1.3, (0.62, 0.86, 1.75), 0.345),
    sea=("umhlanga_sunrise", 1.0, 0.8, (1, 1, 1), 0.595),
)


def read_hdr(path):
    with open(path, "rb") as f:
        while f.readline().strip():
            pass
        dims = f.readline().split()
        hh, ww = int(dims[1]), int(dims[3])
        data = np.frombuffer(f.read(), np.uint8)
    out = np.empty((hh, ww, 4), np.uint8)
    i = 0
    for r in range(hh):
        i += 4
        for ch in range(4):
            k = 0
            while k < ww:
                n = int(data[i])
                if n > 128:
                    out[r, k : k + n - 128, ch] = data[i + 1]
                    i += 2
                    k += n - 128
                else:
                    out[r, k : k + n, ch] = data[i + 1 : i + 1 + n]
                    i += 1 + n
                    k += n
    e = np.ldexp(1.0, out[..., 3].astype(int) - 136)
    return out[..., :3] * e[..., None]


def write_hdr(path, a):
    m = a.max(-1)
    e = np.where(m > 1e-9, np.ceil(np.log2(np.maximum(m, 1e-9))), -128).astype(int)
    k = np.where(m > 1e-9, np.ldexp(256.0, -e), 0)
    rgb = np.clip(a * k[..., None], 0, 255).astype(np.uint8)
    b = np.concatenate([rgb, np.where(m > 1e-9, e + 128, 0).astype(np.uint8)[..., None]], -1)
    with open(path, "wb") as f:
        f.write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n" % a.shape[:2])
        f.write(b.tobytes())


for place, (name, gain, soft, warm, ahead) in ROOMS.items():
    a = read_hdr(f"{SRC}/{name}_1k.hdr") * gain * np.array(warm)
    # Straight ahead is a quarter of the way across.
    a = np.roll(a, round((0.25 - ahead) * a.shape[1]), axis=1)
    # Exposure from the middle of the picture, not its lamps.
    lum = a.mean(-1)
    a = a * 0.42 / np.percentile(lum, 62) if place != "fountain" else a * 0.2 / np.percentile(lum, 75)
    b = gaussian_filter(a, (soft, soft, 0), mode=("nearest", "wrap", "nearest"))
    t = b / (1 + np.maximum(b - 0.72, 0) * 0.9)
    s = np.clip(t, 0, 1)
    s = np.where(s <= 0.0031308, s * 12.92, 1.055 * s ** (1 / 2.4) - 0.055)
    Image.fromarray((s * 255).astype(np.uint8)).save(f"{OUT}/{place}.webp", quality=80)
    small = a.reshape(64, 8, 128, 8, 3).mean((1, 3))
    write_hdr(f"{OUT}/{place}.hdr", small)
    i = np.unravel_index(np.argmax(gaussian_filter(small.mean(-1), 1)), small.shape[:2])
    print(place, "brightest at turn %.2f height %.0f deg" % (i[1] / 128, 90 - 180 * i[0] / 64), "mean", small.mean((0, 1)).round(2))

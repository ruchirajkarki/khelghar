"""Half a Coaster's surfaces and skies, from CC0 scans.

  python textures.py <downloads> <out> [layers to redo]

Downloads (Poly Haven, 1K jpg): tex/<name>_{Diffuse,nor_gl,Rough,AO,Displacement}.jpg
and sky/<name>.hdr (2K). Writes c_<n>.png (colour, with roughness as the
fourth channel) and n_<n>.png (the two halves of the relief, kept apart), one
pair per layer, and sky-<place>.webp. Colour is stored with its broad light and
dark taken out and its mean pinned, so the model's own tint sets the colour.
"""

import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SRC, OUT = sys.argv[1:3]
SIZE = 512
# name, how much of the scan's own colour to keep, contrast, relief
LAYERS = [
    ("white_rough_plaster", 0.4, 0.42, 0.7),
    ("red_brick_03", 0.9, 1.0, 1.0),
    ("roof_slates_02", 0.6, 1.0, 1.1),
    ("clay_roof_tiles_02", 0.7, 1.0, 1.1),
    ("weathered_plank_siding", 0.35, 0.8, 1.0),
    ("weathered_planks", 0.6, 1.0, 1.0),
    ("blue_metal_plate", 0.15, 0.8, 0.7),
    ("rusty_metal_02", 0.45, 0.85, 1.0),
    ("corrugated_iron_02", 0.5, 0.9, 1.2),
    ("concrete_wall_008", 0.7, 1.0, 1.0),
    ("cobblestone_floor_08", 0.6, 1.0, 1.2),
    ("coast_sand_01", 0.8, 1.0, 1.0),
    ("sparse_grass", 1.0, 1.0, 1.0),
    ("rock_face_03", 0.8, 1.1, 1.2),
    ("seaside_rock", 0.7, 1.1, 1.2),
    ("snow_02", 0.5, 1.0, 1.2),
    ("rough_linen", 0.4, 0.7, 0.8),
    ("metal_plate", 0.3, 0.8, 1.0),
    ("asphalt_02", 0.6, 1.0, 0.8),
    ("dry_ground_rocks", 0.9, 1.0, 1.2),
    ("gravel_floor", 0.8, 1.0, 1.2),
    ("medieval_blocks_05", 0.7, 1.0, 1.1),
    ("smooth", 0, 0, 0),
    ("glass", 0, 0, 0),
]
MEAN = 0.22


def load(p, mode="RGB"):
    im = Image.open(p)
    if im.mode.startswith("I"):
        im = Image.fromarray((np.asarray(im, np.float32) / 257).astype(np.uint8))
    return np.asarray(im.convert(mode).resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
save = lambda a, p: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(p)


def ours(name):
    """Paint with faint brush marks and scuffs, and glass with a little grime."""
    rng = np.random.default_rng(4)
    n = lambda s: (lambda x: x / x.std())(gaussian_filter(rng.standard_normal((SIZE, SIZE)), s, mode="wrap"))
    marks = n((0.6, 14)) * 0.5 + n(1.1) * 0.3 + n(24) * 0.6
    if name == "glass":
        c = MEAN * (1 + 0.05 * n(30))
        r = 0.06 + 0.05 * np.clip(n(18), 0, 2) + 0.03 * np.clip(n(3), 0, 2)
        h = n(60) * 1.6
    else:
        c = MEAN * (1 + 0.045 * marks)
        r = 0.42 + 0.05 * marks
        h = n((0.7, 10)) * 0.02 + n(20) * 0.35
    gy, gx = np.gradient(h)
    return np.repeat(c[..., None], 3, -1), r, np.stack([-gx, gy], -1)


ONLY = set(map(int, sys.argv[3].split(','))) if len(sys.argv) > 3 else None
for i, (name, keep, contrast, relief) in enumerate(LAYERS):
    if ONLY is not None and i not in ONLY:
        continue
    if contrast == 0:
        c, r, n = ours(name)
    else:
        f = lambda k: f"{SRC}/tex/{name}_{k}.jpg"
        c = lin(load(f("Diffuse")))
        lum = c.mean(-1)
        wide = gaussian_filter(lum, SIZE / 7, mode="wrap")
        c = c * (0.75 * wide.mean() / np.maximum(wide, 1e-3) + 0.25)[..., None]
        lum = c.mean(-1, keepdims=True)
        hue = c / np.maximum(c.mean((0, 1)), 1e-3) * lum.mean()
        c = lum * (1 - keep) + hue * keep
        ao = load(f("AO"), "L")[..., None]
        c = c / c.mean() * (0.35 + 0.65 * ao / ao.mean())
        c = np.clip((1 + (c / c.mean() - 1) * contrast) * MEAN, 0.004, 1)
        r = load(f("Rough"), "L")
        n = (load(f("nor_gl"))[..., :2] * 2 - 1) * relief
    save(np.concatenate([srgb(c), np.clip(r, 0.03, 1)[..., None]], -1), f"{OUT}/c_{i:02}.png")
    x, y = (n[..., k] * 0.5 + 0.5 for k in (0, 1))
    save(np.stack([x, x, x, y], -1), f"{OUT}/n_{i:02}.png")
    print(i, name, flush=True)


# --- Skies ----------------------------------------------------------------------


def hdr(path):
    """A Radiance .hdr as floats."""
    f = open(path, "rb").read()
    at = f.index(b"\n\n") + 2
    end = f.index(b"\n", at)
    _, h, _, w = f[at:end].split()
    h, w = int(h), int(w)
    b = np.frombuffer(f, np.uint8, offset=end + 1)
    out = np.zeros((h, w, 4), np.uint8)
    p = 0
    for y in range(h):
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                k = int(b[p])
                if k > 128:
                    out[y, x : x + k - 128, c] = b[p + 1]
                    x += k - 128
                    p += 2
                else:
                    out[y, x : x + k, c] = b[p + 1 : p + 1 + k]
                    x += k
                    p += 1 + k
    e = np.ldexp(1.0, out[..., 3].astype(int) - 136)
    return out[..., :3] * e[..., None]


SKIES = {
    "seaside": ("kloofendal_48d_partly_cloudy_puresky", 1.0),
    "factory": ("kloofendal_misty_morning_puresky", 1.0),
    "canyon": ("qwantani_afternoon_puresky", 0.95),
    "storm": ("kloofendal_overcast_puresky", 0.5),
    "clouds": ("belfast_sunset_puresky", 1.0),
    "launchpad": ("qwantani_dusk_2_puresky", 0.8),
    "homecoming": ("qwantani_night_puresky", 0.8),
}
for place, (name, level) in SKIES.items() if ONLY is None else ():
    a = hdr(f"{SRC}/sky/{name}.hdr").astype(np.float32)
    h, w, _ = a.shape
    lum = a.mean(-1)
    y, x = np.unravel_index(gaussian_filter(np.minimum(lum, np.percentile(lum, 99.995)), 3).argmax(), lum.shape)
    # Where the sun or moon is, as the game counts headings.
    print(place, name, "sun u", round(x / w, 3), "height", round(90 - 180 * y / h, 1), "median", np.median(lum[: h // 2]).round(3))
    top = a[: h // 2 + 24]
    top = top * level * 0.42 / np.median(top.mean(-1))
    # A soft shoulder keeps the glow round the sun.
    t = np.where(top < 0.6, top, 0.6 + 0.4 * (1 - np.exp(-(top - 0.6) / 0.55)))
    Image.fromarray((srgb(t) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/sky-{place}.webp", quality=82, method=6)

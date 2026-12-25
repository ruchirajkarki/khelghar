"""The building's surfaces: photographed, tiling, CC0 materials cut into the
sixteen layers that both the rooms and the octopus's skin are painted with.

  python textures.py <output folder> <folder for downloads>

surf_<n>_a.png: colour, roughness. surf_<n>_b.png: normal x, normal y, height.
means.json: the average colour of each, for the light bake.
"""

import io
import json
import pathlib
import sys
import urllib.request
import zipfile

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

OUT, DL = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
SIZE = 1024
# Source, brightness, how much of its own colour to keep, contrast, relief.
LAYERS = [
    ("ph:painted_plaster_wall", 0.62, 0.25, 0.7, 0.9),
    ("ph:large_grey_tiles", 0.42, 0.4, 0.95, 1.0),
    ("ph:long_white_tiles", 0.68, 0.3, 0.9, 1.0),
    ("acg:Metal009", 0.55, 0.1, 0.6, 0.6),
    ("ph:blue_metal_plate", 0.58, 0.12, 0.55, 0.7),
    ("ph:plank_flooring_02", 0.5, 0.45, 0.9, 1.0),
    ("ph:concrete_floor_worn_001", 0.52, 0.35, 0.9, 1.0),
    ("ph:rock_face_03", 0.46, 0.5, 1.0, 1.2),
    ("ph:coast_sand_01", 0.6, 0.6, 0.9, 1.1),
    ("ph:terry_cloth", 0.6, 0.1, 0.9, 1.2),
    ("acg:Plastic010", 0.62, 0.05, 0.4, 0.5),
    ("acg:Metal032", 0.5, 0.15, 0.7, 0.7),
    ("ph:snow_02", 0.78, 0.4, 0.8, 1.0),
    ("ph:asphalt_02", 0.3, 0.4, 0.9, 1.0),
    ("acg:Cardboard004", 0.62, 0.2, 0.6, 0.6),
    ("ph:coral_ground_02", 0.55, 0.25, 0.8, 1.2),
]


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=120).read()


def fetch(src):
    kind, name = src.split(":")
    d = DL / name
    if not (d / "c.jpg").exists():
        d.mkdir(parents=True, exist_ok=True)
        if kind == "ph":
            files = json.loads(get(f"https://api.polyhaven.com/files/{name}"))
            for tag, key in (("c", "Diffuse"), ("n", "nor_gl"), ("r", "Rough"), ("h", "Displacement"), ("o", "AO")):
                if key in files:
                    (d / f"{tag}.jpg").write_bytes(get(files[key]["1k"]["jpg"]["url"]))
        else:
            z = zipfile.ZipFile(io.BytesIO(get(f"https://ambientcg.com/get?file={name}_1K-JPG.zip")))
            for tag, key in (("n", "NormalGL"), ("r", "Roughness"), ("h", "Displacement"), ("o", "AmbientOcclusion"), ("c", "Color")):
                f = [q for q in z.namelist() if q.endswith(f"{key}.jpg")]
                if f:
                    (d / f"{tag}.jpg").write_bytes(z.read(f[0]))
        print("fetched", name, flush=True)
    return d


def load(p, mode="RGB"):
    if not p.exists():
        return None
    im = Image.open(p)
    if im.mode.startswith("I"):
        return np.asarray(Image.fromarray(np.asarray(im, np.float32) / 65535).resize((SIZE, SIZE), Image.LANCZOS))
    return np.asarray(im.convert(mode).resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255


means = []
for i, (src, level, keep, contrast, relief) in enumerate(LAYERS):
    d = fetch(src)
    c = load(d / "c.jpg")
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    # Take out broad light and dark, which is what shows as a repeat.
    lum = c.mean(-1)
    wide = gaussian_filter(lum, SIZE / 7, mode="wrap")
    c = c * (0.7 * wide.mean() / np.maximum(wide, 1e-3) + 0.3)[..., None]
    lum = c.mean(-1, keepdims=True)
    c = (lum * (1 - keep) + c * keep) / c.mean()
    ao = load(d / "o.jpg", "L")
    c = np.maximum(1 + (c - 1) * contrast, 0.02)
    if ao is not None:
        c = c * (0.35 + 0.65 * ao / max(np.percentile(ao, 90), 0.1))[..., None]
    # Levels are how light it looks; light is linear.
    c = np.clip(c / c.mean() * level**2.2, 0.002, 1)
    h = load(d / "h.jpg", "L")
    h = lum[..., 0] if h is None else h
    lo, hi = np.percentile(h, (1, 99))
    h = np.clip((h - lo) / max(hi - lo, 1e-3), 0, 1)
    n = load(d / "n.jpg")
    n = np.full((SIZE, SIZE, 3), 0.5, np.float32) if n is None else n
    n = np.clip((n[..., :2] * 2 - 1) * relief, -1, 1) * 0.5 + 0.5
    r = load(d / "r.jpg", "L")
    r = np.full((SIZE, SIZE), 0.5) if r is None else r
    a = np.concatenate([np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055), r[..., None]], -1)
    b = np.concatenate([n, h[..., None]], -1)
    for tag, m in (("a", a), ("b", b)):
        Image.fromarray((np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / f"surf_{i}_{tag}.png")
    means.append([float(q) for q in c.mean((0, 1))])
    print(i, src, "mean", np.round(means[-1], 3), "rough", round(float(r.mean()), 2), flush=True)
(OUT / "means.json").write_text(json.dumps(means))

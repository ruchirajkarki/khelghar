#!/usr/bin/env python3
"""Surfaces for High Pressure: 24 CC0 scans from Poly Haven, made to match.

  uv run --with numpy --with pillow python surfaces.py <download folder> <out folder>

Writes colour_NN.png (rgb, height) and relief_NN.png (normal x, normal y,
roughness, shade), 512 px each. Surfaces marked `tint` are pulled towards grey
and to the same brightness, so that the game can paint them any colour.
pack.sh puts them into two texture arrays. The order is SURFACES in
apps/web/src/app/high-pressure/surfaces.ts.
"""

import json
import pathlib
import sys
import urllib.request

import numpy as np
from PIL import Image

SIZE = 512
# our name, Poly Haven name, how much of its own colour to keep, brightness (linear)
SURFACES = [
    ("brick", "factory_brick", 0.85, 0.26),
    ("stone", "japanese_stone_wall", 0.5, 0.5),
    ("plaster", "plastered_wall", 0.15, 0.72),
    ("cobble", "cobblestone_floor_08", 0.8, 0.26),
    ("asphalt", "asphalt_02", 0.6, 0.12),
    ("paving", "rectangular_paving", 0.5, 0.34),
    ("planks", "wood_floor_worn", 0.75, 0.3),
    ("parquet", "herringbone_parquet", 0.9, 0.3),
    ("painted", "white_planks_clean", 0.1, 0.72),
    ("crate", "raw_plank_wall", 0.8, 0.34),
    ("tiles", "long_white_tiles", 0.2, 0.7),
    ("slate", "grey_roof_tiles_02", 0.3, 0.6),
    ("steel", "blue_metal_plate", 0.0, 0.7),
    ("rust", "rusty_metal_04", 0.9, 0.3),
    ("tin", "corrugated_iron", 0.1, 0.65),
    ("concrete", "concrete_wall_008", 0.3, 0.55),
    ("velvet", "velour_velvet", 0.0, 0.6),
    ("canvas", "poly_wool_herringbone", 0.0, 0.62),
    ("marble", "marble_01", 0.4, 0.72),
    ("forest", "leaves_forest_ground", 1.0, 0.14),
    ("gravel", "gravel_floor", 0.8, 0.3),
    ("bark", "pine_bark", 0.9, 0.16),
    ("checker", "floor_tiles_06", 0.4, 0.4),
    ("leather", "fabric_leather_02", 0.0, 0.55),
]


def fetch(url, to):
    if not to.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "asset-fetch"})
        to.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    return Image.open(to)


def lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def main():
    raw, out = map(pathlib.Path, sys.argv[1:3])
    raw.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    for i, (name, src, keep, bright) in enumerate(SURFACES):
        files = raw / f"{src}.json"
        if not files.exists():
            req = urllib.request.Request(f"https://api.polyhaven.com/files/{src}", headers={"User-Agent": "asset-fetch"})
            files.write_bytes(urllib.request.urlopen(req, timeout=60).read())
        d = json.loads(files.read_text())

        def get(kind):
            k = next(k for k in d if k.lower() == kind.lower())
            return fetch(d[k]["1k"]["jpg"]["url"], raw / f"{src}_{kind}.jpg")

        small = lambda im, mode="RGB": np.asarray(im.convert(mode).resize((SIZE, SIZE), Image.LANCZOS), float) / 255
        c = lin(small(get("Diffuse")))
        n = small(get("nor_gl"))
        arm = small(get("arm"))
        try:
            h = small(get("Displacement"), "L")
        except StopIteration:
            h = np.full((SIZE, SIZE), 0.5)
        grey = c @ [0.2126, 0.7152, 0.0722]
        c = grey[..., None] * (1 - keep) + c * keep
        # Even out big light and dark patches, which show as repeats.
        c *= bright / (c @ [0.2126, 0.7152, 0.0722]).mean()
        h = (h - h.min()) / max(1e-6, h.max() - h.min())
        a = np.concatenate([srgb(c), h[..., None]], -1)
        b = np.stack([n[..., 0], n[..., 1], arm[..., 1], arm[..., 0]], -1)
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out / f"colour_{i:02d}.png")
        Image.fromarray((np.clip(b, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out / f"relief_{i:02d}.png")
        print(i, name, src, d.keys() and "ok", flush=True)


main()

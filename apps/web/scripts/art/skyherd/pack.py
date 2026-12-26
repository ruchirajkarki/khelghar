#!/usr/bin/env python3
"""Squeeze what the other scripts made into what the game loads.

  python pack.py <raw folder> <public/models/skyherd folder>      (needs npx for gltfpack)
"""

import subprocess
import sys

from PIL import Image

RAW, OUT = sys.argv[1:3]


def webp(name, to, size=None, quality=86):
    im = Image.open(f"{RAW}/{name}.png")
    if size:
        im = im.resize((size, im.height * size // im.width), Image.LANCZOS)
    im.save(f"{OUT}/{to}.webp", quality=quality, method=6)


for t, q in (("colour", 84), ("relief", 82)):
    webp(f"bird-{t}", f"bird-{t}-2k", None, q)
    webp(f"bird-{t}", f"bird-{t}", 1024, q)
    webp(f"ground-{t}", f"tiles-{t}", None, q - 8)
Image.open(f"{RAW}/leaves.png").save(f"{OUT}/leaves.webp", quality=88, alpha_quality=90, method=6)
for g in ("bird", "props", "plants", "folk"):
    subprocess.run(
        ["npx", "--yes", "gltfpack@1", "-i", f"{RAW}/{g}.glb", "-o", f"{OUT}/{g}.glb", "-kn", "-km", "-ke", "-kv", "-cc", "-vp", "15", "-vt", "14", "-vn", "10", "-vc", "8"],
        check=True, stdout=subprocess.DEVNULL,
    )

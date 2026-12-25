#!/usr/bin/env python3
"""Five CC0 skies from Poly Haven, small enough for a phone.

  uv run --with pillow python skies.py <download folder> <public/textures/high-pressure>
"""

import pathlib
import sys
import urllib.request

from PIL import Image

SKIES = dict(
    day="kloofendal_48d_partly_cloudy_puresky",
    storm="kloofendal_overcast_puresky",
    dawn="qwantani_dusk_2_puresky",
    dusk="qwantani_sunset_puresky",
    night="qwantani_moonrise_puresky",
)
raw, out = map(pathlib.Path, sys.argv[1:3])
raw.mkdir(parents=True, exist_ok=True)
for name, src in SKIES.items():
    f = raw / f"{name}.png"
    if not f.exists():
        req = urllib.request.Request(f"https://cdn.polyhaven.com/asset_img/primary/{src}.png?height=1024", headers={"User-Agent": "asset-fetch"})
        f.write_bytes(urllib.request.urlopen(req, timeout=90).read())
    im = Image.open(f).convert("RGB").resize((2048, 1024), Image.LANCZOS)
    im.save(out / f"sky-{name}.webp", quality=84, method=6)
    c = im.resize((1, 64), Image.BOX)
    print(name, src, (out / f"sky-{name}.webp").stat().st_size, [c.getpixel((0, y)) for y in (4, 20, 30)], "sun x", max(range(2048), key=lambda x: sum(im.getpixel((x, 470)))) / 2048)

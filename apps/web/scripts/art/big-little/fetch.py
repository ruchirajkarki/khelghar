"""Fetch Big Little's scanned surfaces and skies. All CC0, from polyhaven.com.

  python fetch.py <download folder>
"""

import json
import os
import subprocess
import sys

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
SURFACES = """cobblestone_floor_08 seaworn_sandstone_brick brick_wall_006 white_rough_plaster stone_wall
white_planks_clean weathered_planks oak_wood_planks roof_slates_02 clay_roof_tiles_02 leafy_grass coast_sand_01
rock_face_03 rust_coarse_01 rough_linen low_tide_rocks knitted_fleece dry_decay_leaves thatch_roof_angled
sparse_grass marble_01 rough_wood brown_leather plaster_grey_04""".split()
SKIES = ["kloofendal_48d_partly_cloudy_puresky", "kloppenheim_06_puresky", "belfast_sunset_puresky", "qwantani_night_puresky"]


def get(url, path):
    if not os.path.exists(path) or os.path.getsize(path) < 1000:
        subprocess.run(["curl", "-sf", "-A", "asset-fetch/1.0", url, "-o", path], check=False)


for n in SURFACES + SKIES:
    get(f"https://api.polyhaven.com/files/{n}", f"{OUT}/{n}.json")
    d = json.load(open(f"{OUT}/{n}.json"))
    if n in SKIES:
        get(d["hdri"]["1k"]["hdr"]["url"], f"{OUT}/{n}.hdr")
        continue
    for key, tag in (("Diffuse", "c"), ("nor_gl", "n"), ("Rough", "r"), ("AO", "o"), ("Displacement", "h")):
        if key in d:
            get(d[key]["1k"]["jpg"]["url"], f"{OUT}/{n}_{tag}.jpg")
        else:
            print(n, "has no", key)

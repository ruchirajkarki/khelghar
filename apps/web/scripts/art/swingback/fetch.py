"""Download the CC0 photographs, scans and skies Swingback's materials are made from.

  python fetch.py <folder>

Poly Haven (polyhaven.com, CC0) and ambientCG (ambientcg.com, CC0).
"""

import io
import json
import pathlib
import sys
import urllib.request
import zipfile

OUT = pathlib.Path(sys.argv[1])
PH = ["bark_brown_02", "bark_willow", "forrest_ground_01", "brown_mud_03", "mossy_rock", "palm_tree_bark"]
SKIES = ["kloppenheim_06_puresky", "kloofendal_48d_partly_cloudy_puresky", "table_mountain_1_puresky",
         "kloofendal_overcast_puresky", "qwantani_dusk_2_puresky", "wasteland_clouds_puresky"]
ACG = ["Moss002", "LeafSet022", "LeafSet023", "LeafSet024", "LeafSet025", "LeafSet015", "Leaf001", "Leaf003", "Foliage001"]


def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "asset-fetch"}), timeout=120).read()


for a in PH:
    d = OUT / a
    if d.exists():
        continue
    f = json.loads(get(f"https://api.polyhaven.com/files/{a}"))
    d.mkdir(parents=True)
    for k in ("Diffuse", "nor_gl", "Rough", "AO", "Displacement"):
        if k in f:
            r = f[k]["1k"]
            (d / f"{k}.jpg").write_bytes(get((r.get("jpg") or r.get("png"))["url"]))
for a in SKIES:
    p = OUT / f"{a}.hdr"
    if not p.exists():
        p.write_bytes(get(json.loads(get(f"https://api.polyhaven.com/files/{a}"))["hdri"]["2k"]["hdr"]["url"]))
for a in ACG:
    d = OUT / a
    if d.exists():
        continue
    z = zipfile.ZipFile(io.BytesIO(get(f"https://ambientcg.com/get?file={a}_1K-PNG.zip")))
    d.mkdir(parents=True)
    for n in z.namelist():
        # Only the pictures, by bare name.
        if n.endswith(".png") and "/" not in n:
            (d / n.split("PNG_")[-1]).write_bytes(z.read(n))
print("done")

"""Puts each baked room together: one light .glb and one light map.

  python finish.py <raw folder> <out folder> [area ...]
"""

import sys

from kit import *

RAW, OUT = sys.argv[1:3]
RANGE = 1.5
# Rooms with less in them get by with less light map.
SIZE = dict(kitchen=768, vents=384, penguins=512, shop=768, plant=768)


def encode(l):
    return np.sqrt(np.clip(l / RANGE, 0, 1))


def calm(im, mask):
    """Even out bake noise without smearing light across the seams."""
    from scipy.ndimage import gaussian_filter, median_filter

    im = np.stack([median_filter(im[..., k], 3) for k in range(3)], -1)
    w = gaussian_filter(mask.astype(F), 0.9)
    return np.stack([gaussian_filter(im[..., k] * mask, 0.9) / np.maximum(w, 1e-4) for k in range(3)], -1)


for area in sys.argv[3:] or ["hall", "kitchen", "vents", "penguins", "shop", "plant", "tank", "roof"]:
    d = np.load(f"{RAW}/area_{area}.npz")
    l = np.load(f"{RAW}/light_{area}.npz")
    m = l["map"].astype(F)
    mask = m.sum(-1) > 0
    m = fill(calm(m, mask), mask)
    size = SIZE.get(area, m.shape[0])
    Image.fromarray((encode(m) * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(f"{OUT}/{area}.webp", quality=88, method=6)
    g = Glb()
    walls = Mesh(d["wv"], d["wt"], d["wuv"], d["wn"], None, d["wc"])
    prims = [(walls, "walls")]
    det = Mesh(d["dv"], d["dt"], None, d["dn"], None, d["dc"])
    # Light at the corners rides in the uvs and is unpacked by the shader: r and g, and b with the layer.
    e = encode(l["detail"].astype(F))
    det.light = e
    prims.append((det, "detail"))
    for tag, name in (("g", "glow"), ("s", "signs"), ("c", "glass")):
        if f"{tag}v" in d:
            prims.append((Mesh(d[f"{tag}v"], d[f"{tag}t"], d[f"{tag}uv"], d[f"{tag}n"], None, d[f"{tag}c"]), name))
    for q, name in prims:
        g.mesh(name, [(q, name)])
        if hasattr(q, "light"):
            c = np.concatenate([q.light, np.ones((len(q.v), 1))], 1)
            g.j["meshes"][-1]["primitives"][0]["attributes"]["COLOR_1"] = g.acc((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8), "VEC4", 34962, normalized=True)
            del g.j["meshes"][-1]["primitives"][0]["attributes"]["TEXCOORD_0"]
    g.save(f"{OUT}/{area}.glb")

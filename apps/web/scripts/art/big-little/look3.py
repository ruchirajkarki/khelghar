"""Look at finished pieces: python look3.py <raw> <layers> <out.jpg> <size> <az,el,zoom[,x,y,z];...> name ... Poses: name~bone=x,y,z+bone=..."""

import json
import os
import sys

import numpy as np
from kit import *
from look import shot
from PIL import Image, ImageDraw
from scipy.spatial.transform import Rotation


def load(raw, spec):
    name, _, pose = spec.partition("~")
    z = np.load(f"{raw}/{name}.npz")
    m = M(z["v"], z["t"].astype(np.int64), z["n"], z["uv"], z["col"] * (0.35 + 0.65 * z["ao"][:, None]), z["lay"], z["lb"], z["mx"])
    if pose:
        rig = json.load(open(f"{raw}/{name}.rig.json"))
        k = np.load(f"{raw}/{name}.skin.npz")
        turn = {a: [float(x) for x in b.split(",")] for a, b in (q.split("=") for q in pose.split("+"))}
        G = []
        for b in rig:
            R = Rotation.from_euler("xyz", turn.get(b["name"], [0, 0, 0]), degrees=True).as_matrix()
            h = np.array(b["head"])
            L = np.eye(4)
            L[:3, :3], L[:3, 3] = R, h - R @ h
            G.append(L if b["parent"] < 0 else G[b["parent"]] @ L)
        G = np.array(G)
        A = np.einsum("ij,ijkl->ikl", k["w"], G[k["j"]])
        m.v = (np.einsum("ikl,il->ik", A[:, :3, :3], m.v) + A[:, :3, 3]).astype(F)
        m.n = np.einsum("ikl,il->ik", A[:, :3, :3], m.n).astype(F)
    return m


if __name__ == "__main__":
    raw, layers, out, size, view = sys.argv[1:6]
    size = int(size)
    tiles = []
    for n in sys.argv[6:]:
        m = join([load(raw, q) for q in n.split("&")])
        for v in view.split(";"):
            v = [float(x) for x in v.split(",")]
            im = shot(m, layers, v[0], v[1], v[2], (size, size), not n.startswith(("room", "land", "str")), v[3:6] if len(v) > 5 else None)
            ImageDraw.Draw(im).text((4, 2), f"{n[:40]} {len(m.t)}", fill="white")
            tiles.append(im)
    c = int(os.environ.get("COLS", max(1, min(len(tiles), int(np.ceil(np.sqrt(len(tiles) * 1.4)))))))
    s = Image.new("RGB", (c * size, -(-len(tiles) // c) * size))
    for i, t in enumerate(tiles):
        s.paste(t, (i % c * size, i // c * size))
    s.save(out, quality=88)

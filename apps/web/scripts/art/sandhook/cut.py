"""One baked picture, resized and laid out for compression: cut.py colour|relief <raw name> <out.png> <size>

colour: rgb with the baked shade in it, roughness in alpha.
relief: how far the surface leans, x in rgb and y in alpha, so neither smears the other."""

import sys

import numpy as np
from PIL import Image

kind, name, out, size = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
im = Image.open(f"{name}_{'a' if kind == 'colour' else 'b'}.png").convert("RGBA")
bands = [np.asarray(c.resize((size, size), Image.LANCZOS)) for c in im.split()]
if kind == "relief":
    bands = [bands[0], bands[0], bands[0], bands[1]]
Image.fromarray(np.stack(bands, -1)).save(out)

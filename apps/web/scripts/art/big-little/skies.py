"""Skies: a picture for the dome and a small light for everything else. python skies.py <downloads> <public textures folder>"""

import sys

import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1:3]
NAMES = dict(clear="kloofendal_48d_partly_cloudy_puresky", cloud="kloppenheim_06_puresky", sunset="belfast_sunset_puresky", night="qwantani_night_puresky")


def read(path):
    """A Radiance picture."""
    b = open(path, "rb").read()
    i = b.index(b"\n\n") + 2
    j = b.index(b"\n", i)
    _, h, _, w = b[i:j].split()
    h, w = int(h), int(w)
    d = np.frombuffer(b, np.uint8, offset=j + 1)
    out = np.empty((h, 4, w), np.uint8)
    p = 0
    for y in range(h):
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[p])
                if n > 128:
                    out[y, c, x : x + n - 128] = d[p + 1]
                    x += n - 128
                    p += 2
                else:
                    out[y, c, x : x + n] = d[p + 1 : p + 1 + n]
                    x += n
                    p += 1 + n
    o = out.transpose(0, 2, 1).astype(np.float32)
    return o[..., :3] * np.exp2(o[..., 3:] - 136)


def write(path, a):
    h, w, _ = a.shape
    m = a.max(-1)
    e = np.where(m > 1e-32, np.ceil(np.log2(np.maximum(m, 1e-32))), -128)
    e = np.where(m >= np.exp2(e), e + 1, e)
    k = np.where(m > 1e-32, 256 / np.exp2(e), 0)
    px = np.concatenate([np.clip(a * k[..., None], 0, 255), np.where(m > 1e-32, e + 128, 0)[..., None]], -1).astype(np.uint8)
    with open(path, "wb") as f:
        f.write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n" % (h, w))
        f.write(px.tobytes())


for name, src in NAMES.items():
    a = read(f"{SRC}/{src}.hdr")
    h, w, _ = a.shape
    # The sun itself is our own lamp; keep its glow, not its glare.
    s = a[: h // 8 * 8, : w // 8 * 8].reshape(h // 8, 8, w // 8, 8, 3).mean((1, 3))
    lum = np.median(s.mean(-1))
    s = s * (0.42 if name != "night" else 0.09) / lum
    write(f"{OUT}/light-{name}.hdr", np.minimum(s, 9))
    # The dome: only what's above the sea and a little below.
    t = a * (0.6 if name != "night" else 0.22) / np.median(a[: h // 2].mean(-1))
    t = np.clip((t * (2.51 * t + 0.03)) / (t * (2.43 * t + 0.59) + 0.14), 0, 1) ** (1 / 2.2)
    im = Image.fromarray((t * 255 + 0.5).astype(np.uint8)).resize((2048, 1024), Image.LANCZOS)
    im.save(f"{OUT}/sky-{name}.webp", quality=82)
    print(name, a.max())

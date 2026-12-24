"""Swingback's materials: tiling surfaces, a sheet of leaves, skies.

  python textures.py <output folder> <folder of downloads from fetch.py> [what,...]

Surfaces (layer_<n>_a.png colour + height, _b.png normal x, y, roughness, shade):
0 hide (ours: folded skin), 1 moss, 2 forest floor, 3 mud, 4 mossy rock,
5 bark, 6 vine, 7 bone (ours, over palm bark's fibres).
leaves_a.png: sprigs, ferns and vines pressed together from scanned leaves.
sky_<n>.png and env_<n>.hdr: the top half of each sky, and its light.
"""

import sys

import numpy as np
from kit import cells, fbm, lin, mix, noise, ridged, smooth, srgb
from PIL import Image
from scipy.ndimage import gaussian_filter, label, map_coordinates

OUT, SRC = sys.argv[1:3]
WHAT = sys.argv[3].split(",") if len(sys.argv) > 3 else ["surfaces", "leaves", "skies"]
N = 1024
F = np.float32


def read(p, mode="RGB", size=N):
    im = Image.open(p)
    if im.mode.startswith("I"):
        return np.asarray(Image.fromarray(np.asarray(im, F) / 65535).resize((size, size), Image.LANCZOS))
    return np.asarray(im.convert(mode).resize((size, size), Image.LANCZOS), F) / 255


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def even(c, k):
    """Take out broad light and dark, which is what shows as a repeat."""
    lum = c.mean(-1)
    wide = gaussian_filter(lum, N / 7, mode="wrap")
    return c * (1 + k * (lum.mean() / np.maximum(wide, 1e-4) - 1))[..., None]


def save(i, c, h, n, r, o):
    a = np.concatenate([srgb(c), np.clip(h, 0, 1)[..., None]], -1)
    b = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, r, o], -1)
    for tag, m in (("a", a), ("b", b)):
        Image.fromarray((np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/layer_{i}_{tag}.png")
    print(i, "mean", c.mean((0, 1)).round(3))


def relief(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k * N / 512
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k * N / 512
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def tiled(f, over=0.2):
    """A tiling picture of a function of the plane, by fading its edges into each other."""
    m = int(N * (1 + over))
    y, x = np.mgrid[0:m, 0:m].astype(F) / N
    p = np.stack([x.ravel(), y.ravel(), np.zeros(m * m, F)], 1)
    v = np.concatenate([f(p[i : i + 200_000]) for i in range(0, len(p), 200_000)]).reshape(m, m)
    k = m - N
    w = smooth(0, 1, np.linspace(0, 1, k))
    a = v[:, :N].copy()
    a[:, :k] = v[:, N:] * (1 - w) + v[:, :k] * w
    b = a[:N].copy()
    b[:k] = a[N:] * (1 - w)[:, None] + a[:k] * w[:, None]
    return b


def photo(i, name, keep=1.0, level=None, tint=None, flat=0.7, rel=1.0, contrast=1.0):
    d = f"{SRC}/{name}/"
    ph = (name != "Moss002")
    c = linear(read(d + ("Diffuse.jpg" if ph else "Color.png")))
    c = even(c, flat)
    g = c.mean(-1, keepdims=True)
    c = g + (c - g) * keep
    if tint is not None:
        c = c * np.asarray(tint)
    m = c.mean()
    c = m * (np.maximum(c, 1e-5) / m) ** contrast
    if level:
        c = c * level / c.mean()
    n = read(d + ("nor_gl.jpg" if ph else "NormalGL.png")) * 2 - 1
    n[..., :2] *= rel
    h = read(d + ("Displacement.jpg" if ph else "Displacement.png"), "L")
    h = (h - np.percentile(h, 1)) / (np.percentile(h, 99) - np.percentile(h, 1))
    save(i, c, h, n, read(d + ("Rough.jpg" if ph else "Roughness.png"), "L"), read(d + ("AO.jpg" if ph else "AmbientOcclusion.png"), "L"))


def surfaces():
    # Old, folded, pebbled skin: big creases that run across, finer ones between, small bumps.
    def hide(p):
        q = p + np.stack([noise(p, 3, 2), noise(p, 3, 5), 0 * p[:, 0]], 1) * 0.05
        a, b = cells(q * (1.0, 1.7, 1), 7, 3)
        big = smooth(0.0, 0.32, b - a)
        a, b = cells(q * (1.0, 1.3, 1) + 0.03 * noise(p, 9, 8)[:, None], 21, 5)
        mid = smooth(0.0, 0.4, b - a)
        a, b = cells(q, 62, 9)
        small = smooth(0.0, 0.5, b - a)
        return 0.44 * big + 0.3 * mid * (0.6 + 0.4 * big) + 0.13 * small + 0.12 * fbm(p, 6, 3, 4) + 0.1

    h = tiled(hide)
    h = (h - h.min()) / (h.max() - h.min())
    stain = tiled(lambda p: fbm(p, 4, 4, 31) * 0.5 + 0.5)
    fine = tiled(lambda p: fbm(p, 40, 2, 11))
    c = mix(lin("#4e463c"), lin("#8d8272"), np.clip(h * 1.1 - 0.1, 0, 1).ravel()).reshape(N, N, 3)
    c = c * (0.8 + 0.4 * stain + 0.1 * fine)[..., None]
    c = c * (1 - 0.18 * (stain > 0.62))[..., None] if False else c
    low = gaussian_filter(h, 7, mode="wrap") - h
    save(0, c, h, relief(h, 5.0), np.clip(0.78 - 0.2 * h + 0.06 * fine, 0, 1), np.clip(1 - np.maximum(low, 0) * 3.2, 0.2, 1))
    photo(1, "Moss002", keep=0.62, level=0.075, tint=(1.08, 1.05, 0.62))
    photo(2, "forrest_ground_01", keep=1.0, level=0.12, tint=(1.0, 1.0, 0.85))
    photo(3, "brown_mud_03", keep=1.1, level=0.1, tint=(1.12, 1.0, 0.86))
    photo(4, "mossy_rock", keep=0.9, level=0.17)
    photo(5, "bark_brown_02", keep=1.0, level=0.13, tint=(1.05, 1.0, 0.86), rel=1.25)
    photo(6, "bark_willow", keep=0.9, level=0.12, tint=(1.1, 1.0, 0.82), rel=1.1)
    # Bone: long fibres, pits, brown worked into the cracks.
    d = f"{SRC}/palm_tree_bark/"
    fib = read(d + "Displacement.jpg", "L")
    fib = (fib - fib.min()) / (fib.max() - fib.min())
    long = tiled(lambda p: ridged(p * (26, 2.2, 1), 1.0, 3, 4))
    long = (long - long.min()) / (long.max() - long.min())
    pits = tiled(lambda p: smooth(0.1, 0.24, cells(p * (1, 0.6, 1), 26, 2)[0]))
    h = 0.45 * long + 0.3 * fib + 0.25 * pits
    age = tiled(lambda p: fbm(p * (1, 0.5, 1), 5, 4, 3) * 0.5 + 0.5)
    t = np.clip(h * 1.5 - 0.35 + (age - 0.5) * 0.5, 0, 1)
    c = mix(lin("#6e5638"), lin("#d8c6a0"), t.ravel()).reshape(N, N, 3) * (0.82 + 0.3 * age)[..., None]
    save(7, c, h, relief(gaussian_filter(h, 0.8, mode="wrap"), 3.0), np.clip(0.62 - 0.2 * t, 0, 1), np.clip(0.55 + 0.5 * h, 0, 1))


# --- Leaves -----------------------------------------------------------------------

UP = {"LeafSet022": 0, "LeafSet024": 0, "LeafSet023": 90, "LeafSet025": 0, "LeafSet015": 0, "Leaf001": 0, "Leaf003": 0, "Foliage001": 0}
got = {}


def leaves_of(name):
    """Each scanned leaf by itself, tip up: colour (linear), opacity, height shading."""
    if name in got:
        return got[name]
    d = f"{SRC}/{name}/"
    c = linear(np.asarray(Image.open(d + "Color.png").convert("RGB"), F) / 255)
    a = np.asarray(Image.open(d + "Opacity.png").convert("L"), F) / 255
    n = np.asarray(Image.open(d + "NormalGL.png").convert("RGB"), F) / 255 * 2 - 1
    lit = np.clip(0.8 + 0.55 * (n[..., 1] * 0.8 - n[..., 0] * 0.5), 0.35, 1.6)
    c = c * lit[..., None]
    lab, k = label(a > 0.4)
    out = []
    for i in range(1, k + 1):
        ys, xs = np.nonzero(lab == i)
        if len(ys) < 0.004 * a.size:
            continue
        s = np.s_[max(0, ys.min() - 3) : ys.max() + 4, max(0, xs.min() - 3) : xs.max() + 4]
        rgba = np.concatenate([c[s], (a[s] * (gaussian_filter((lab[s] == i).astype(F), 1) > 0.2))[..., None]], -1)
        rgba = np.rot90(rgba, UP[name] // 90)
        out.append(rgba.copy())
    got[name] = out
    return out


class Sheet:
    def __init__(self, w, h):
        self.c = np.zeros((h, w, 3), F)
        self.a = np.zeros((h, w), F)

    def stamp(self, leaf, at, size, turn, squash=1.0, shade=1.0, tint=(1, 1, 1), shadow=0.45, foot=0.98):
        """Put a leaf down with its stalk at `at`, `size` long, turned from straight up."""
        lh, lw = leaf.shape[:2]
        k = lh / size
        r = int(size * 1.15) + 3
        x0, y0 = int(at[0]) - r, int(at[1]) - r
        ys, xs = np.mgrid[y0 : y0 + 2 * r, x0 : x0 + 2 * r]
        ok = (ys >= 0) & (ys < self.a.shape[0]) & (xs >= 0) & (xs < self.a.shape[1])
        ys, xs = ys[ok], xs[ok]
        dx, dy = xs - at[0], ys - at[1]
        co, si = np.cos(turn), np.sin(turn)
        u = (dx * co + dy * si) / squash
        v = -dx * si + dy * co
        px, py = u * k + lw / 2, v * k + lh * foot
        inside = (px >= 0) & (px < lw - 1) & (py >= 0) & (py < lh - 1)
        ys, xs, px, py = ys[inside], xs[inside], px[inside], py[inside]
        if not len(ys):
            return
        # Average the scan down first, so small leaves aren't speckled.
        s = max(k * 0.45, 0.01)
        src = getattr(self, "_c", {})
        key = (id(leaf), round(s, 1))
        if key not in src:
            al = gaussian_filter(leaf[..., 3], s)
            src[key] = np.stack([gaussian_filter(leaf[..., q] * leaf[..., 3], s) / np.maximum(al, 1e-3) for q in range(3)] + [al], -1)
            self._c = src
        im = src[key]
        f = np.stack([map_coordinates(im[..., q], [py, px], order=1) for q in range(4)], -1)
        al = np.clip((f[:, 3] - 0.3) * 2.5, 0, 1)
        # A soft shadow on whatever lies under it.
        m = np.zeros_like(self.a)
        m[ys, xs] = al
        b = np.s_[max(0, ys.min() - 14) : ys.max() + 15, max(0, xs.min() - 14) : xs.max() + 15]
        drop = gaussian_filter(np.roll(m[b], (int(size * 0.03) + 2, 1), (0, 1)), size * 0.035 + 1)
        self.c[b] *= (1 - shadow * drop * (1 - m[b]))[..., None]
        run = np.clip(v[inside] / -size, 0, 1)
        col = f[:, :3] * np.asarray(tint) * (shade * (0.72 + 0.36 * run))[:, None]
        self.c[ys, xs] = self.c[ys, xs] * (1 - al[:, None]) + col * al[:, None]
        self.a[ys, xs] = np.maximum(self.a[ys, xs], al)

    def stem(self, pts, w0, w1, col):
        im = Image.new("L", (self.a.shape[1] * 2, self.a.shape[0] * 2))
        from PIL import ImageDraw

        d = ImageDraw.Draw(im)
        n = len(pts) - 1
        for i in range(n):
            w = w0 + (w1 - w0) * i / n
            d.line([tuple(np.array(pts[i]) * 2), tuple(np.array(pts[i + 1]) * 2)], fill=255, width=max(1, int(w * 2)))
            q = np.array(pts[i + 1]) * 2
            d.ellipse([*(q - w), *(q + w)], fill=255)
        m = np.asarray(im.resize((self.a.shape[1], self.a.shape[0]), Image.LANCZOS), F) / 255
        edge = np.clip(gaussian_filter(m, 1.5) * 1.3, 0.4, 1)
        self.c = self.c * (1 - m[..., None]) + np.asarray(col) * edge[..., None] * m[..., None]
        self.a = np.maximum(self.a, m)


def bend(a, b, sag, n=16):
    a, b = np.array(a, float), np.array(b, float)
    t = np.linspace(0, 1, n)[:, None]
    side = np.array([-(b - a)[1], (b - a)[0]])
    return a + (b - a) * t + side * sag * np.sin(np.pi * t)


def leaves():
    rng = np.random.default_rng(5)
    S = 1024
    page = np.zeros((S, S, 4), F)

    def put(sh, x, y):
        h, w = sh.a.shape
        page[y : y + h, x : x + w] = np.concatenate([sh.c, sh.a[..., None]], -1)

    def sprig(sh, a, b, name, size, n, sag=0.1, tint=(1, 1, 1), dark=(0.5, 1.0), w=5, green=("#4a4a22"), spread=1.0):
        P = bend(a, b, sag)
        sh.stem(P, w, w * 0.35, lin(green))
        L = leaves_of(name)
        way = np.arctan2(*(P[-1] - P[0])[[0, 1]] * (1, -1))
        for i in range(n):
            t = 0.1 + 0.88 * i / max(1, n - 1)
            q = P[int(t * (len(P) - 1))]
            last = i == n - 1
            turn = way + (0 if last else (1 if i % 2 else -1) * (1.05 - 0.45 * t) * spread) + rng.normal(0, 0.12)
            sh.stamp(L[rng.integers(len(L))], q, size * (0.75 + 0.35 * np.sin(np.pi * (0.25 + 0.6 * t))) * rng.uniform(0.85, 1.12), turn,
                     rng.uniform(0.6, 1.0), dark[0] + (dark[1] - dark[0]) * rng.random() ** 0.7, np.asarray(tint) * rng.uniform(0.9, 1.1, 3) ** 0.5)

    # A: a dense spray of broad leaves, for the canopy (0,0 512).
    s = Sheet(512, 512)
    for ring, (r, m, d) in enumerate(((235, 11, (0.28, 0.5)), (190, 10, (0.45, 0.8)), (130, 7, (0.7, 1.1)))):
        for k in range(m):
            a = 2 * np.pi * (k + rng.random() * 0.6) / m + ring
            sprig(s, (256, 256), (256 + np.cos(a) * r, 256 + np.sin(a) * r), "LeafSet024" if k % 3 else "LeafSet022", 78, 7, rng.uniform(-0.15, 0.15), (0.82, 0.95, 0.55), d)
    put(s, 0, 0)
    # B: one long leafy branch end, stalk at the bottom (512,0 256x512).
    s = Sheet(256, 512)
    sprig(s, (128, 508), (110, 70), "LeafSet022", 118, 15, 0.05, (0.85, 1.0, 0.55), (0.55, 1.15), 7)
    sprig(s, (124, 330), (215, 190), "LeafSet022", 88, 7, 0.1, (0.9, 1.0, 0.55), (0.6, 1.15), 4)
    put(s, 512, 0)
    # C: heart-leaved creeper, hanging: stalk at the top (768,0 256x512).
    s = Sheet(256, 512)
    for x, y, d in ((70, 470, (0.35, 0.7)), (190, 430, (0.4, 0.8)), (128, 500, (0.7, 1.15))):
        P = bend((128, 4), (x, y), rng.uniform(-0.08, 0.08), 30)
        s.stem(P, 5, 2, lin("#3f3a1a"))
        L = leaves_of("LeafSet023")
        for i in range(17):
            q = P[int((0.03 + 0.94 * i / 16) * 29)]
            s.stamp(L[rng.integers(len(L))], q, rng.uniform(52, 78) * (1 - 0.3 * i / 16), np.pi + (1 if i % 2 else -1) * rng.uniform(0.5, 1.15), rng.uniform(0.65, 1), rng.uniform(*d), (0.62, 0.8, 0.5))
    put(s, 768, 0)
    # D: a fern frond, stalk at the bottom (0,512 256x512).
    s = Sheet(256, 512)
    P = bend((128, 508), (128, 14), 0.03, 40)
    L = leaves_of("LeafSet022")
    for i in range(38):
        t = i / 37
        q = P[int((0.1 + 0.9 * t) * 39)]
        size = 112 * np.sin(np.pi * (0.16 + 0.84 * t)) ** 0.8 + 6
        for side in (-1, 1):
            # Each leaflet is itself toothed: small leaves along it.
            a = side * (1.25 - 0.5 * t)
            tip = q + np.array([np.sin(a), -np.cos(a)]) * size
            Q = bend(q, tip, 0.06 * side, 12)
            m = max(3, int(size / 9))
            for j in range(m):
                u = (j + 0.6) / m
                r = Q[int(u * 11)]
                for e in (-1, 1):
                    s.stamp(L[j % len(L)], r, 15 * (1.15 - 0.75 * u) + 3, a + e * 1.0, 0.8, 0.62 + 0.5 * rng.random(), (0.72, 1.0, 0.42), 0.2)
            s.stem(Q, 1.6, 0.8, lin("#3c4a1c"))
    s.stem(P, 5, 1.5, lin("#4c3d1e"))
    put(s, 0, 512)
    # E: a broad leaf, stalk at the bottom (256,512 256x384).
    s = Sheet(256, 384)
    s.stamp(leaves_of("Leaf001")[0], (128, 382), 378, 0, 1.0, 0.95, (0.8, 1.0, 0.55), 0)
    put(s, 256, 512)
    # F: grasses, rooted at the bottom (512,512 256x256).
    s = Sheet(256, 256)
    L = leaves_of("Foliage001")
    for k in range(34):
        x = 128 + rng.normal(0, 26)
        s.stamp(L[rng.integers(len(L))], (x, 254), rng.uniform(130, 245), (x - 128) / 90 + rng.normal(0, 0.1), rng.uniform(0.7, 1.6), 0.5 + 0.6 * k / 34, (0.95, 1.0, 0.6))
    put(s, 512, 512)
    # G: beard moss, hanging from the top (768,512 128x512).
    s = Sheet(128, 512)
    for k in range(60):
        x = rng.uniform(26, 102)
        l = rng.uniform(150, 490) * (1 - abs(x - 64) / 90)
        P = bend((x, 0), (x + rng.normal(0, 9), l), rng.normal(0, 0.05), 24) + np.stack([np.cumsum(rng.normal(0, 0.8, 24)), np.zeros(24)], 1)
        s.stem(P, 2.4, 0.9, mix(lin("#4d5a2c"), lin("#a3ad72"), rng.random()) * (0.5 + 0.6 * k / 60))
    put(s, 768, 512)
    # H: hand-shaped leaves of a small climber (512,768 256x256).
    s = Sheet(256, 256)
    L = leaves_of("LeafSet025")
    for k in range(13):
        a = k * 2.4
        r = 78 * np.sqrt((13 - k) / 13)
        s.stamp(L[k % len(L)], (128 + np.cos(a) * r * 0.5, 128 + np.sin(a) * r * 0.5), rng.uniform(88, 112), a + np.pi / 2, rng.uniform(0.75, 1), 0.45 + 0.6 * k / 13, (0.6, 0.85, 0.42))
    put(s, 512, 768)
    # I: a red rosette that grows on boughs (896,512 128x128... drawn 2x).
    s = Sheet(128, 256)
    L = leaves_of("LeafSet022")
    for k in range(15):
        a = (k - 7) / 7 * 1.25 * (-1 if k % 2 else 1)
        c = mix(np.array([2.6, 0.55, 0.35]), np.array([1.0, 1.1, 0.5]), rng.random() * 0.7)
        s.stamp(L[k % len(L)], (64, 250), rng.uniform(80, 165) * (1 - 0.45 * abs(a)), a * 0.8, 0.6, 0.6 + 0.5 * rng.random(), c)
    put(s, 896, 512)
    # J: small pale flowers, an orchid spray (896,768 128x256).
    s = Sheet(128, 256)
    P = bend((60, 252), (84, 24), -0.2, 24)
    s.stem(P, 3, 1.2, lin("#5b6a2a"))
    for i in range(7):
        q = P[int((0.35 + 0.64 * i / 6) * 23)] + rng.normal(0, 6, 2)
        for k in range(5):
            s.stamp(L[k % len(L)], q, 25, k * 2 * np.pi / 5 + i, 0.75, 1, (5.2, 3.4, 5.6), 0.25)
        s.stamp(L[0], q, 11, np.pi, 1.2, 1, (6, 4.5, 0.5), 0.3)
    put(s, 896, 768)
    # K: fallen leaves in the air: single leaves for drifting (256,896 256x128).
    s = Sheet(256, 128)
    for k, (nme, t) in enumerate((("LeafSet024", (0.9, 1, 0.5)), ("LeafSet015", (1, 0.9, 0.8)), ("LeafSet022", (1.6, 1.2, 0.4)), ("LeafSet024", (1.8, 1.1, 0.3)))):
        s.stamp(leaves_of(nme)[k % 3], (32 + 64 * k, 122), 112, 0, 0.8, 1.1, t, 0)
    put(s, 256, 896)
    # Bleed colour out past the edges, so mipmaps don't go black.
    from scipy.ndimage import distance_transform_edt

    idx = distance_transform_edt(page[..., 3] < 0.35, return_distances=False, return_indices=True)
    rgb = page[..., :3][tuple(idx)]
    im = np.concatenate([srgb(rgb), page[..., 3:]], -1)
    Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/leaves_a.png")
    b = np.zeros((8, 8, 4), F) + (0.5, 0.5, 0.62, 1)
    Image.fromarray((b * 255).astype(np.uint8)).save(f"{OUT}/leaves_b.png")
    print("leaves", (page[..., 3] > 0.5).mean().round(2))


# --- Skies ----------------------------------------------------------------------------

SKY = {
    "dawn": ("kloppenheim_06_puresky", 1.5, (0.24, 0.27, 0.12)),
    "noon": ("kloofendal_48d_partly_cloudy_puresky", 0.9, (0.3, 0.24, 0.16)),
    "sea": ("table_mountain_1_puresky", 1.0, (0.12, 0.2, 0.22)),
    "storm": ("kloofendal_overcast_puresky", 0.75, (0.12, 0.12, 0.13)),
    "dusk": ("qwantani_dusk_2_puresky", 1.0, (0.12, 0.09, 0.09)),
    "gold": ("wasteland_clouds_puresky", 1.5, (0.3, 0.24, 0.1)),
}


def rgbe(path):
    b = open(path, "rb").read()
    k = b.index(b"\n\n") + 2
    e = b.index(b"\n", k)
    dims = b[k:e].split()
    h, w = int(dims[1]), int(dims[3])
    d = np.frombuffer(b, np.uint8, offset=e + 1)
    out = np.zeros((h, w, 4), np.uint8)
    i = 0
    for y in range(h):
        i += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[i])
                if n > 128:
                    out[y, x : x + n - 128, c] = d[i + 1]
                    x += n - 128
                    i += 2
                else:
                    out[y, x : x + n, c] = d[i + 1 : i + 1 + n]
                    x += n
                    i += n + 1
    f = out.astype(F)
    return f[..., :3] * np.exp2(f[..., 3:] - 136)


def write_hdr(path, im):
    h, w = im.shape[:2]
    m = im.max(-1)
    e = np.where(m > 1e-9, np.floor(np.log2(np.maximum(m, 1e-9))) + 1, -128)
    s = np.exp2(-e) * 256
    q = np.concatenate([np.clip(im * s[..., None], 0, 255), (e + 128)[..., None]], -1).astype(np.uint8)
    open(path, "wb").write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n" % (h, w) + q.tobytes())


def skies():
    for name, (src, gain, ground) in SKY.items():
        im = rgbe(f"{SRC}/{src}.hdr") * gain
        h, w = im.shape[:2]
        lum = im.mean(-1)
        blur = gaussian_filter(np.minimum(lum, 200), 6, mode=("nearest", "wrap"))[: h // 2]
        y, x = np.unravel_index(blur.argmax(), blur.shape)
        print(name, "sun at azimuth", round(x / w * 360, 1), "height", round(90 - y / h * 180, 1), "level", np.median(im[: h // 2], (0, 1)).round(3))
        top = np.asarray(Image.fromarray((np.clip(srgb(im[: h // 2 + 8] / (1 + im[: h // 2 + 8] * 0.32)), 0, 1) * 255).astype(np.uint8)).resize((2048, 512), Image.LANCZOS))
        Image.fromarray(top).save(f"{OUT}/sky_{name}.png")
        # Its light, with what lies below replaced by the forest's own colour, and the sun left to the sun lamp.
        small = np.stack([np.asarray(Image.fromarray(np.minimum(im[..., c], 12)).resize((64, 32), Image.BOX)) for c in range(3)], -1)
        up = small[:16].mean((0, 1)).mean()
        small[16:] = np.asarray(ground) * up * 1.5
        small[15:17] = (small[14] + small[17]) / 2
        write_hdr(f"{OUT}/env_{name}.hdr", small)


for w in WHAT:
    globals()[w]()

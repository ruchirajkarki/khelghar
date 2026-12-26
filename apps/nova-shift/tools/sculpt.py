"""Soft bodies melted together from simple shapes, written as .obj files into art/bodies.

    python3 tools/sculpt.py        (needs numpy)
"""

import pathlib

import numpy as np

OUT = pathlib.Path(__file__).parent.parent / "art" / "bodies"


def ball(x, y, z, rx, ry=None, rz=None):
    ry, rz = ry or rx, rz or rx
    r = min(rx, ry, rz)
    return lambda p: (np.sqrt(((p - (x, y, z)) / (rx, ry, rz)) ** 2 @ np.ones(3)) - 1) * r


def limb(a, b, ra, rb):
    """Thick at one end, thin at the other."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a

    def field(p):
        q = p - a
        k = np.clip(q @ d / (d @ d), 0, 1)
        return np.sqrt(((q - k[..., None] * d) ** 2).sum(-1)) - (ra + (rb - ra) * k)

    return field


def block(x, y, z, w, h, d, r):
    """A box with round edges."""

    def field(p):
        q = np.abs(p - (x, y, z)) - (w - r, h - r, d - r)
        out = np.sqrt((np.maximum(q, 0) ** 2).sum(-1))
        return out + np.minimum(q.max(-1), 0) - r

    return field


def melt(k, *fields):
    def field(p):
        d = fields[0](p)
        for f in fields[1:]:
            e = f(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.minimum(d, e) - h * h * k / 4
        return d

    return field


def carve(field, *holes, k=0.06):
    def out(p):
        d = field(p)
        for hole in holes:
            e = -hole(p)
            h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.maximum(d, e) + h * h * k / 4
        return d

    return out


def sculpt(field, low, high, cell):
    """Turns a field into a smooth skin (surface nets), with normals from the field."""
    low = np.array(low, float)
    size = np.ceil((np.array(high) - low) / cell).astype(int) + 1
    grid = np.stack(np.meshgrid(*[np.arange(n) for n in size], indexing="ij"), -1)
    v = field(low + grid * cell)
    inside = v < 0
    total = np.zeros((*(size - 1), 3))
    count = np.zeros(size - 1)
    for axis in range(3):
        for e in range(4):
            a = np.zeros(3, int)
            a[(axis + 1) % 3], a[(axis + 2) % 3] = e & 1, e >> 1
            b = a.copy()
            b[axis] = 1
            cut = lambda o: v[o[0] : size[0] - 1 + o[0], o[1] : size[1] - 1 + o[1], o[2] : size[2] - 1 + o[2]]
            va, vb = cut(a), cut(b)
            cross = (va < 0) != (vb < 0)
            f = np.where(cross, va / np.where(cross, va - vb, 1), 0)
            total += np.where(cross[..., None], a + (b - a) * f[..., None], 0)
            count += cross
    has = count > 0
    number = np.full(size - 1, -1)
    number[has] = np.arange(has.sum())
    points = low + (np.argwhere(has) + total[has] / count[has][:, None]) * cell
    faces = []
    for axis in range(3):
        step = np.zeros(3, int)
        step[axis] = 1
        u, w = np.zeros(3, int), np.zeros(3, int)
        u[(axis + 1) % 3] = 1
        w[(axis + 2) % 3] = 1
        hi = size - 1
        core = tuple(slice(1, n) for n in hi)
        ahead = tuple(slice(1 + s, n + s) for n, s in zip(hi, step))
        for at in np.argwhere(inside[core] != inside[ahead]) + 1:
            if (at + step >= size).any():
                continue
            q = [number[tuple(at)], number[tuple(at - u)], number[tuple(at - u - w)], number[tuple(at - w)]]
            # Godot winds its front faces clockwise, .obj files the other way round.
            faces.append(q if inside[tuple(at)] else q[::-1])
    h = cell * 0.5
    normal = np.stack(
        [field(points + np.eye(3)[i] * h) - field(points - np.eye(3)[i] * h) for i in range(3)], -1
    )
    normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-9)
    return points, normal, faces


def save(name, field, low, high, cell):
    points, normal, faces = sculpt(field, low, high, cell)
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / f"{name}.obj", "w") as f:
        f.write(f"o {name}\n")
        for p in points:
            f.write("v %.4f %.4f %.4f\n" % tuple(p))
        for n in normal:
            f.write("vn %.3f %.3f %.3f\n" % tuple(n))
        for q in faces:
            f.write("f " + " ".join(f"{i + 1}//{i + 1}" for i in q) + "\n")
    print(f"{name}: {len(points)} points, {len(faces)} faces")


def nova():
    return melt(
        0.34,
        ball(0, -0.62, 0, 0.56, 0.62, 0.52),
        ball(0, 0.22, 0.02, 0.74, 0.68, 0.68),
        # Two soft horns of flame, one a little longer.
        limb([0.34, 0.66, -0.04], [0.52, 1.2, -0.2], 0.24, 0.05),
        limb([-0.32, 0.66, -0.04], [-0.42, 1.32, -0.26], 0.24, 0.05),
        limb([0.46, -0.44, 0.1], [0.74, -0.72, 0.24], 0.16, 0.11),
        limb([-0.46, -0.44, 0.1], [-0.74, -0.72, 0.24], 0.16, 0.11),
    )


def locksmith():
    return melt(
        0.3,
        limb([0, -1.2, 0], [0, 0.4, 0], 0.62, 0.36),
        ball(0, 0.62, 0.02, 0.46, 0.5, 0.42),
        limb([0.3, 0.1, 0.1], [0.72, 0.16, 0.46], 0.17, 0.1),
    )


def builder():
    """Tall and stooped, with long arms and careful hands."""
    return melt(
        0.34,
        limb([0, -2.6, -0.1], [0, 0.7, 0], 0.98, 0.42),
        ball(0, 1.02, 0.1, 0.44, 0.62, 0.42),
        limb([-0.38, 0.62, 0], [-1.02, -0.3, 0.42], 0.27, 0.15),
        limb([-1.02, -0.3, 0.42], [-0.46, -0.62, 1.02], 0.15, 0.1),
        limb([0.38, 0.62, 0], [1.02, -0.3, 0.42], 0.27, 0.15),
        limb([1.02, -0.3, 0.42], [0.46, -0.62, 1.02], 0.15, 0.1),
        ball(-0.4, -0.64, 1.08, 0.17, 0.11, 0.2),
        ball(0.4, -0.64, 1.08, 0.17, 0.11, 0.2),
    )


def flat_one():
    """Somebody cut out of card, with a pointed hat."""
    body = melt(
        0.18,
        limb([0, -0.86, 0], [0, 0.0, 0], 0.5, 0.28),
        ball(0, 0.26, 0, 0.36),
        limb([0.04, 0.5, 0], [0.16, 1.1, 0], 0.26, 0.03),
        limb([0.3, -0.1, 0], [0.62, 0.1, 0], 0.1, 0.07),
    )
    page = block(0, 0, 0, 2, 2, 0.1, 0.05)
    return lambda p: np.maximum(body(p), page(p))


def deep_one():
    """Two stones and a third for a head, proud of every side."""
    return melt(
        0.1,
        block(0, -0.6, 0, 0.5, 0.42, 0.44, 0.12),
        block(0.02, 0.08, 0, 0.4, 0.3, 0.36, 0.1),
        block(-0.02, 0.62, 0.02, 0.3, 0.26, 0.28, 0.09),
        limb([0.4, 0.1, 0], [0.66, -0.36, 0.1], 0.11, 0.13),
        limb([-0.4, 0.1, 0], [-0.66, -0.36, 0.1], 0.11, 0.13),
    )


if __name__ == "__main__":
    save("builder", builder(), [-1.5, -3.8, -1.3], [1.5, 1.9, 1.5], 0.085)
    save("flat", flat_one(), [-0.7, -1.5, -0.3], [0.9, 1.3, 0.3], 0.05)
    save("deep", deep_one(), [-1, -1.2, -0.6], [1, 1, 0.6], 0.055)
    save("nova", nova(), [-1.1, -1.4, -1], [1.1, 1.55, 1], 0.055)
    save("locksmith", locksmith(), [-1, -2, -0.9], [1.1, 1.4, 0.9], 0.07)

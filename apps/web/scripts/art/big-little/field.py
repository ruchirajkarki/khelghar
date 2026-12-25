"""Noise."""

import numba as nb
import numpy as np


@nb.njit(cache=True)
def _h(i, j, k, s):
    n = np.uint32(i * 374761393 + j * 668265263 + k * 1440662683 + s * 1274126177)
    n = np.uint32((n ^ (n >> np.uint32(13))) * np.uint32(1103515245))
    n = np.uint32((n ^ (n >> np.uint32(15))) * np.uint32(2246822519))
    return (n ^ (n >> np.uint32(16))) / 2147483648.0 - 1.0


@nb.njit(cache=True)
def _fbm(P, oct_, seed, gain, ridge):
    out = np.zeros(len(P), np.float32)
    for q in range(len(P)):
        x, y, z = P[q, 0], P[q, 1], P[q, 2]
        a, s, f = 1.0, 0.0, 1.0
        for o in range(oct_):
            fx, fy, fz = np.floor(x * f), np.floor(y * f), np.floor(z * f)
            i, j, k = int(fx), int(fy), int(fz)
            u, v, w = x * f - fx, y * f - fy, z * f - fz
            u, v, w = u * u * (3 - 2 * u), v * v * (3 - 2 * v), w * w * (3 - 2 * w)
            n = 0.0
            for dx in range(2):
                for dy in range(2):
                    for dz in range(2):
                        n += (u if dx else 1 - u) * (v if dy else 1 - v) * (w if dz else 1 - w) * _h(i + dx, j + dy, k + dz, seed + o * 17)
            s += a * (1 - 2 * abs(n) if ridge else n)
            a *= gain
            f *= 2.03
        out[q] = s
    return out


def fbm(p, octaves=4, seed=0, gain=0.5, ridge=False):
    return _fbm(np.asarray(p, np.float64), octaves, seed, gain, ridge)


@nb.njit(cache=True)
def _cells(P, seed):
    out = np.empty((len(P), 2), np.float32)
    for q in range(len(P)):
        i, j, k = int(np.floor(P[q, 0])), int(np.floor(P[q, 1])), int(np.floor(P[q, 2]))
        a = b = 9.0
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    X, Y, Z = i + dx, j + dy, k + dz
                    ox = X + _h(X, Y, Z, seed + 1) * 0.5 + 0.5 - P[q, 0]
                    oy = Y + _h(X, Y, Z, seed + 2) * 0.5 + 0.5 - P[q, 1]
                    oz = Z + _h(X, Y, Z, seed + 3) * 0.5 + 0.5 - P[q, 2]
                    d = np.sqrt(ox * ox + oy * oy + oz * oz)
                    if d < a:
                        a, b = d, a
                    elif d < b:
                        b = d
        out[q, 0], out[q, 1] = a, b
    return out


def cells(p, seed=0):
    r = _cells(np.asarray(p, np.float64), seed)
    return r[:, 0], r[:, 1]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

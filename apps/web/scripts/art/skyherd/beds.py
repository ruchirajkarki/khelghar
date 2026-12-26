#!/usr/bin/env python3
"""The six background sounds that sounds.py didn't get to save, and sprite.ts.

  python beds.py <apps/web/public/audio> <sprite.ts> [preview folder]

Birds, storm, engine and night are cut from recordings other games here already
use (CC0, see lib/credits.ts). The flock's bells are the game's own bell rung
small and scattered. The hum is made here from nothing.

effects.mp3 came out of sounds.py whole, but the list of where each take lies was
lost. Every take's length follows from the numbers in sounds.py; only the cheer was
shorter than asked, because its recording ends. TAKES below is that list, and this
script stops if the tape isn't silent between any two takes.
"""

import json
import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

AUDIO, SPRITE = map(pathlib.Path, sys.argv[1:3])
SHOW = pathlib.Path(sys.argv[3]) if len(sys.argv) > 3 else None
R = 44100
rng = np.random.default_rng(11)

TAKES = {
    "beat": [[0.06, 0.8611], [0.9811, 0.8611], [1.9022, 0.8611], [2.8233, 0.8611], [3.7444, 0.8611]],
    "clap": [[4.6656, 1.7742], [6.4997, 1.6176], [8.1774, 1.8965]],
    "tuck": [[10.1339, 1.0], [11.1939, 1.0]],
    "lamb": [[12.2539, 0.8], [13.1139, 0.7111], [13.885, 0.8649], [14.8099, 0.6667], [15.5365, 0.7619]],
    "fleece": [[16.3584, 1.3913], [17.8097, 1.2307], [19.1005, 1.5238], [20.6843, 1.3115], [22.0558, 1.1594]],
    "grey": [[23.2752, 2.6], [25.9352, 2.3214], [28.3166, 2.8889], [31.2655, 2.4762]],
    "enter": [[33.8017, 1.5], [35.3617, 1.5], [36.9217, 1.5]],
    "splash": [[38.4817, 0.5], [39.0417, 0.5], [39.6017, 0.5], [40.1617, 0.5], [40.7217, 1.0]],
    "bolt": [[41.7817, 3.6], [45.4417, 4.0], [49.5017, 4.0]],
    "far": [[53.5617, 5.7143], [59.3359, 5.7143]],
    "bell": [[65.1102, 8.871]],
    "chime": [[74.0412, 3.0]],
    "cut": [[77.1012, 0.75], [77.9112, 0.75]],
    "net": [[78.7211, 0.88], [79.6611, 0.88]],
    "creak": [[80.6011, 1.1], [81.7611, 1.1], [82.9211, 1.1]],
    "hiss": [[84.0811, 1.6], [85.7411, 1.6], [87.4011, 1.6]],
    "freeze": [[89.0611, 1.4], [90.5211, 1.4], [91.981, 1.4]],
    "bump": [[93.441, 1.2222], [94.7232, 1.2222]],
    "cheer": [[96.0055, 3.5162]],
    "goat": [[99.5817, 1.0], [100.6417, 1.0], [101.7017, 1.0]],
    "cry": [[102.7617, 1.8], [104.6217, 1.8]],
    "tap": [[106.4817, 0.16], [106.7017, 0.16]],
}


def plain(name):
    x, r = sf.read(AUDIO / f"{name}.mp3", always_2d=True)
    return resample_poly(x, R, r, axis=0) if r != R else x


def read(name):
    x = plain(name)
    # A second side from a moment later.
    return np.concatenate([x, np.roll(x, int(0.37 * R), 0)], 1) if x.shape[1] == 1 else x


def band(x, low, high):
    x = sosfiltfilt(butter(3, low, "highpass", fs=R, output="sos"), x, axis=0)
    return sosfiltfilt(butter(3, high, "lowpass", fs=R, output="sos"), x, axis=0)


def speed(x, k):
    t = np.arange(int(len(x) / k)) * k
    i = np.minimum(t.astype(int), len(x) - 2)
    f = (t - i).reshape(-1, *([1] * (x.ndim - 1)))
    return x[i] * (1 - f) + x[i + 1] * f


def loop(x, long):
    """Fold the end over the beginning, so it goes round."""
    n = int(long * R)
    f = min(len(x) - n, int(1.4 * R))
    assert f > 0.3 * R, "too short to fold"
    k = np.linspace(0, np.pi / 2, f)[:, None]
    y = x[:n].copy()
    y[:f] = x[:f] * np.sin(k) + x[n : n + f] * np.cos(k)
    return y


def loudest(x):
    n = int(0.25 * R)
    return np.sqrt(np.convolve(x.mean(1) ** 2, np.ones(n) / n, "same").max())


def loud(x, db):
    x = x * 10 ** (db / 20) / loudest(x)
    p, top = np.abs(x).max(), 10 ** (-1.2 / 20)
    return np.tanh(x / top) * top if p > top else x


def cut(name, long, low, high, rate=1.0):
    x = speed(read(name)[int(0.3 * R) : -int(0.3 * R)], rate)
    return loop(band(x, low, high), long)


def bells(long):
    """A flock moving: one bell, many sizes, never on a beat, over the seam as well."""
    tape = plain("skyherd/effects")
    at, n = TAKES["chime"][0]
    ring = tape[int(at * R) : int((at + n) * R)].mean(1)
    y = np.zeros((int(long * R), 2))
    for t in np.sort(rng.uniform(0, long, 40)):
        # Five sheep, each with its own bell.
        size, side = [(1.5, -0.6), (1.78, 0.5), (2.0, -0.1), (2.36, 0.8), (2.67, -0.8)][rng.integers(5)]
        x = speed(ring, size * rng.uniform(0.995, 1.005))[: int(0.9 * R)]
        x = x * np.exp(-np.arange(len(x)) / R * 5) * rng.uniform(0.25, 1)
        i = (int(t * R) + np.arange(len(x))) % len(y)
        y[i, 0] += x * np.sqrt((1 - side) / 2)
        y[i, 1] += x * np.sqrt((1 + side) / 2)
    return band(np.concatenate([y, y, y]), 300, 9000)[len(y) : 2 * len(y)]


def hum(long):
    """People humming low together: whole numbers of waves, so it goes round by itself."""
    t = np.arange(int(long * R)) / R
    y = np.zeros((len(t), 2))
    whole = lambda f: round(f * long) / long
    for note, g in ((110, 1), (164.8, 0.8), (220, 0.7), (246.9, 0.35), (329.6, 0.3)):
        for _ in range(5):
            f, side = whole(note * 2 ** (rng.normal(0, 7) / 1200)), rng.uniform(0.2, 0.8)
            wobble = 0.004 * f / whole(5) * np.sin(2 * np.pi * whole(rng.uniform(4.4, 5.6)) * t + rng.uniform(0, 6))
            swell = 0.7 + 0.3 * np.sin(2 * np.pi * rng.integers(1, 3) / long * t + rng.uniform(0, 6))
            p, v = 2 * np.pi * f * t + wobble + rng.uniform(0, 6), np.zeros(len(t))
            for h in range(1, 9):
                # Closed lips: strong at the bottom, a little nose near 1 kHz.
                v += np.sin(h * p) * (1 / h**1.9 + 0.05 * np.exp(-(((h * f - 1000) / 260) ** 2)))
            y += (g * swell * v)[:, None] * np.sqrt([side, 1 - side])
    return y


# Name: seconds. The first five were saved by sounds.py.
BEDS = {"wind": 16, "rush": 11, "rain": 12, "fire": 12, "stream": 12}
for name, long in BEDS.items():
    real = len(plain(f"skyherd/{name}")) / R
    assert abs(real - long - 0.2) < 0.06, f"{name} is {real:.2f} s"
tape = np.abs(plain("skyherd/effects").mean(1))
flat = [t for takes in TAKES.values() for t in takes]
for (a, n), (b, _) in zip(flat, flat[1:]):
    assert abs(a + n + 0.06 - b) < 0.001
    assert tape[int((a + n + 0.015) * R) : int((b - 0.012) * R)].max() < 1e-3, f"no gap before {b}"

MADE = {
    "birds": (cut("foldlands/day", 12, 500, 11000), -30),
    "storm": (cut("sandhook/storm", 14, 60, 7000, 0.9), -22),
    "bells": (bells(18), -28),
    "engine": (cut("burrowbound/engine", 4.5, 70, 4000, 1.2), -25),
    "night": (cut("foldlands/night", 12, 300, 9000), -31),
    "hum": (hum(15), -25),
}
for name, (x, db) in MADE.items():
    x = loud(x, db)
    BEDS[name] = round(len(x) / R, 4)
    # A little of both ends again, so the loop points fall inside clean sound.
    p = int(0.1 * R)
    sf.write(AUDIO / "skyherd" / f"{name}.mp3", np.concatenate([x[-p:], x, x[:p]]), R, format="MP3", bitrate_mode="VARIABLE", compression_level=0.55)
    seam = np.abs(x[0] - x[-1]).max() / np.abs(np.diff(x, axis=0)).max()
    print(f"{name:7}{len(x) / R:6.2f}s peak {20 * np.log10(np.abs(x).max()):6.1f} loud {20 * np.log10(loudest(x)):6.1f} step at the seam {seam:.2f} of the biggest inside")
    if SHOW:
        SHOW.mkdir(parents=True, exist_ok=True)
        sf.write(SHOW / f"{name}.wav", np.concatenate([x, x]), R)

takes = ",\n".join(f"  {n}: {json.dumps(v)}" for n, v in TAKES.items())
beds = ",\n".join(f"  {n}: {v}" for n, v in BEDS.items())
SPRITE.write_text(
    "/** Made by scripts/art/skyherd/beds.py: where each take lies in effects.mp3, and how long each bed is. */\n"
    f"export const TAKES = {{\n{takes},\n}} satisfies Record<string, [number, number][]>;\n\nexport const BEDS = {{\n{beds},\n}};\n"
)

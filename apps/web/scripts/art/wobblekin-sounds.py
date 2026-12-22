#!/usr/bin/env python3
"""Make Wobblekin's island sounds.

Sea, brook, gulls, splashes, wood and thuds are cut from the public-domain
recordings listed below. Grass, sand, stone, straw, eggshell and wind are built
from the physics of small things knocking together: hundreds of tiny impacts,
each a damped ring, spread out the way a foot or a shell spreads them. The
creatures' voices are not here: the game works each one out from its body
(apps/web/src/app/wobblekin/voice.ts).

Put the recordings in one folder, spaces as underscores, then:
  uv run --with av --with numpy --with scipy --with soundfile \
    apps/web/scripts/art/wobblekin-sounds.py <folder> [output folder]

All from https://commons.wikimedia.org/wiki/File:<name>
  Water over rocks as tide recedes.ogg  earthcalling, public domain
  Swale.ogg                             Ksd5, CC0
  Gull 1.ogg, Gull 2.ogg                avphillips, public domain
  Bathtub water splashes.ogg            gradha, public domain
  Hitting wooden pole.ogg               stephan, public domain
  Dull thud.ogg                         gregoryweir, public domain

Prints the table for BITS in sounds.ts: keep the two the same.
"""

import pathlib
import sys

import av
import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfiltfilt

RATE = 22050
FROM = pathlib.Path(sys.argv[1])
OUT = (
    pathlib.Path(sys.argv[2])
    if len(sys.argv) > 2
    else pathlib.Path(__file__).resolve().parents[2] / "public/audio/wobblekin"
)
rng = np.random.default_rng(36)


def recording(name):
    with av.open(str(FROM / name)) as box:
        stream = box.streams.audio[0]
        chunks = []
        for frame in box.decode(stream):
            a = frame.to_ndarray().astype(np.float64)
            if frame.format.name.startswith("s16"):
                a /= 32768
            if not frame.format.is_planar:
                a = a.reshape(-1, len(frame.layout.channels)).T
            chunks.append(a.mean(axis=0))
        rate = stream.codec_context.sample_rate
    x = np.concatenate(chunks)
    return resample_poly(x, RATE, rate)


def band(x, lo, hi, order=2):
    if lo and hi:
        sos = butter(order, [lo, min(hi, RATE / 2 - 200)], "bandpass", fs=RATE, output="sos")
    elif lo:
        sos = butter(order, lo, "highpass", fs=RATE, output="sos")
    else:
        sos = butter(order, hi, "lowpass", fs=RATE, output="sos")
    return sosfiltfilt(sos, x)


def level(x, peak):
    return x * peak / max(1e-9, np.abs(x).max())


def cut(x, a, b, fade=0.012, tail=0.06):
    y = x[int(a * RATE) : int(b * RATE)].copy()
    n, m = int(fade * RATE), int(tail * RATE)
    y[:n] *= np.linspace(0, 1, n) ** 2
    y[-m:] *= np.linspace(1, 0, m) ** 2
    return y


def loop(x, seconds, cross=1.5):
    """Fold the end over the beginning so it goes round without a seam."""
    n, c = int(seconds * RATE), int(cross * RATE)
    y = x[: n + c].copy()
    t = np.linspace(0, np.pi / 2, c)
    y[:c] = y[:c] * np.sin(t) + y[n : n + c] * np.cos(t)
    return y[:n]


def even(x, window=1.2, strength=0.6):
    """Bring quiet and loud stretches of a loop closer together."""
    n = int(window * RATE)
    env = np.sqrt(np.maximum(0, fftconvolve(x**2, np.hanning(n) / np.hanning(n).sum(), "same"))) + 1e-4
    return x * (env.mean() / env) ** strength


def grains(seconds, count, when, low, high, ring, gain=lambda n: rng.lognormal(0, 0.7, n)):
    """Many tiny knocks. `when` spreads them in time; each rings at its own pitch and dies at once."""
    n = int(seconds * RATE)
    out = np.zeros(n + RATE // 4)
    at = (when(count) * RATE).astype(int)
    pitch = np.exp(rng.uniform(np.log(low), np.log(high), count))
    for t, f, g in zip(at, pitch, gain(count)):
        if not 0 <= t < n:
            continue
        q = ring * rng.uniform(0.5, 1.6)
        m = int(q * 6 * RATE)
        k = np.arange(m) / RATE
        # A knock is a click of contact noise, then the thing itself ringing.
        body = np.sin(2 * np.pi * f * k + rng.uniform(0, 6)) * np.exp(-k / q)
        click = rng.normal(0, 0.5, m) * np.exp(-k / (q * 0.35))
        out[t : t + m] += g * (body + click)
    return out[:n]


def footfall(count, low, high, ring, heavy, long=0.11):
    """Heel then roll: most grains at contact, a thinner spray as the weight comes on."""
    spread = lambda n: np.where(rng.random(n) < 0.55, rng.gamma(2, long * 0.08, n), long * 0.25 + rng.gamma(3, long * 0.16, n))
    x = grains(long * 2.4, count, spread, low, high, ring)
    x = level(band(x, low * 0.6, None), 1)
    thump = np.zeros_like(x)
    d = level(band(THUD, 50, 420), 1)[: len(x)]
    thump[: len(d)] = d
    return x * (1 - heavy) + thump * heavy


tide = recording("Water_over_rocks_as_tide_recedes.ogg")
swale = recording("Swale.ogg")
gull1 = recording("Gull_1.ogg")
gull2 = recording("Gull_2.ogg")
bath = recording("Bathtub_water_splashes.ogg")
pole = recording("Hitting_wooden_pole.ogg")
THUD = recording("Dull_thud.ogg")

bits = {}
for i in range(4):
    bits[f"grass{i}"] = level(footfall(90 + 20 * i, 1500, 7500, 0.0016, 0.42), 0.55)
    bits[f"sand{i}"] = level(band(footfall(420, 900, 5200, 0.0009, 0.3, 0.15), 120, 5600), 0.5)
    bits[f"stone{i}"] = level(footfall(16, 1700, 5200, 0.0035, 0.5, 0.05), 0.55)
for i, at in enumerate((0.58, 1.17, 1.57, 2.97)):
    # Start right at the knock.
    seg = pole[int(at * RATE) : int((at + 0.24) * RATE)]
    k = max(0, int(np.argmax(np.abs(seg) > 0.25 * np.abs(seg).max())) - 40)
    w = seg[k:].copy()
    w[-900:] *= np.linspace(1, 0, 900) ** 2
    d = level(band(THUD, 60, 500), 0.5)[: len(w)]
    w = level(band(w, 90, 4500), 0.5)
    w[: len(d)] += d
    bits[f"wood{i}"] = level(w, 0.6)
for i, (a, b) in enumerate(((3.38, 4.3), (6.55, 7.5), (19.35, 20.1), (24.0, 24.9))):
    bits[f"water{i}"] = level(cut(band(bath, 120, None), a, b, tail=0.25), 0.6)
for i in range(2):
    # Eggshell: a few hard cracks, each followed by flakes letting go.
    knocks = np.sort(rng.uniform(0.0, 0.32, 5 + i))
    x = np.zeros(int(0.62 * RATE))
    for j, t in enumerate(knocks):
        n = 26 + 30 * (j == len(knocks) - 1)
        g = grains(0.62, n, lambda c, t=t: t + rng.gamma(1.3, 0.011, c), 2300, 8800, 0.0011)
        x += g * (0.5 + 0.8 * j / len(knocks))
    bits[f"crack{i}"] = level(band(x, 700, None), 0.6)
straw = grains(0.75, 520, lambda c: rng.beta(2, 2.6, c) * 0.7, 1400, 8000, 0.0009)
bits["straw"] = level(band(straw, 900, None), 0.42)
bits["gull0"] = level(cut(gull1, 8.35, 9.75, 0.04, 0.4), 0.5)
bits["gull1"] = level(cut(gull1, 12.75, 14.2, 0.04, 0.4), 0.5)
bits["gull2"] = level(cut(gull2, 0.1, 2.3, 0.05, 0.7), 0.5)

gap = np.zeros(int(0.05 * RATE))
sheet, table, at = [gap], {}, len(gap)
for name, x in bits.items():
    table[name] = (round(at / RATE, 4), round(len(x) / RATE, 4))
    sheet += [x, gap]
    at += len(x) + len(gap)

# Wind over a ridge: air noise through a hollow that opens and closes with the gusts.
n = int(11 * RATE)
air = np.cumsum(rng.normal(0, 1, n))
air = band(air - air.mean(), 60, None)
air = level(air, 1) + 0.25 * rng.normal(0, 0.3, n)
slow = band(rng.normal(0, 1, n), None, 0.5, 1)
slow = (slow - slow.min()) / (slow.max() - slow.min())
wind = np.zeros(n)
for lo, hi, centre in ((90, 260, 0.15), (240, 620, 0.5), (560, 1400, 0.85)):
    wind += level(band(air, lo, hi), 1) * np.exp(-(((slow - centre) / 0.3) ** 2)) * (0.45 + 0.55 * slow)

OUT.mkdir(parents=True, exist_ok=True)
sf.write(OUT / "bits.wav", np.concatenate(sheet).clip(-1, 1), RATE, subtype="PCM_16")
for name, x in {
    "tide": level(loop(even(band(tide, 70, None)), 24, 2.5), 0.6),
    "brook": level(loop(band(swale, 90, None), 12), 0.5),
    "wind": level(loop(wind, 9), 0.6),
}.items():
    sf.write(OUT / f"{name}.mp3", x.clip(-1, 1), RATE, format="MP3", bitrate_mode="CONSTANT", compression_level=0.86)
for f in sorted(OUT.iterdir()):
    print(f.name, f.stat().st_size // 1024, "kB")
print("export const BITS = {")
for name, (a, d) in table.items():
    print(f"  {name}: [{a}, {d}],")
print("} as const;")

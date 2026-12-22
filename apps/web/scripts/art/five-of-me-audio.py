#!/usr/bin/env python3
"""Cut and clean the sounds of Five of Me from CC0 recordings.

All recordings are real ones, from opengameart.org (each page says CC0):
  metal/  "100 CC0 metal and wood SFX" by rubberduck   /content/100-cc0-metal-and-wood-sfx
  rpg/    "50 RPG sound effects" by Kenney             /content/50-rpg-sound-effects
  wind/   "Clock wind sounds" by Brian MacIntosh       /content/clock-wind-sounds
  ticks/  "Ticking clock" by bart                      /content/ticking-clock  (ticks.zip)
The tower bell has no recording behind it: it is modelled, as the sum of a
bronze bell's own out-of-tune partials, each dying away at its own speed,
with a short clapper strike on top.

Put the recordings in one folder with those four subfolders, then:
  uv run --with numpy --with scipy --with soundfile \
    apps/web/scripts/art/five-of-me-audio.py <that folder> [output folder]
"""

import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RATE = 44100
SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(
    sys.argv[2]
    if len(sys.argv) > 2
    else pathlib.Path(__file__).resolve().parents[2] / "public/audio/five-of-me"
)

# name: (file, loudness, pitch, longest seconds, low cut Hz, high cut Hz)
CUTS = {
    # The movement inside each of you.
    "tick1": ("ticks/ticking clock - tick1.wav", 0.10, 1.0, 0.16, 150, 9000),
    "tick2": ("ticks/ticking clock - tick2.wav", 0.10, 1.0, 0.16, 150, 9000),
    "tick3": ("ticks/ticking clock - tick3.wav", 0.10, 1.0, 0.16, 150, 9000),
    "tick4": ("ticks/ticking clock - tick4.wav", 0.10, 1.0, 0.16, 150, 9000),
    "wind1": ("wind/multiwind1.wav", 0.13, 1.0, 1.0, 120, 12000),
    "wind2": ("wind/multiwind2.wav", 0.13, 1.0, 1.0, 120, 12000),
    "click": ("wind/singlewind1.wav", 0.12, 1.0, 0.16, 120, 12000),
    # Tin feet on boards.
    "step1": ("rpg/footstep00.ogg", 0.10, 1.25, 0.2, 90, 7000),
    "step2": ("rpg/footstep01.ogg", 0.10, 1.25, 0.2, 90, 7000),
    "step3": ("rpg/footstep03.ogg", 0.10, 1.25, 0.2, 90, 7000),
    "step4": ("rpg/footstep07.ogg", 0.10, 1.25, 0.2, 90, 7000),
    "hop": ("metal/metal_spring_02.ogg", 0.05, 0.8, 0.3, 200, 5000),
    "land": ("metal/wood_hit_07.ogg", 0.14, 1.1, 0.25, 60, 6000),
    "tin": ("metal/metal_hit_03.ogg", 0.10, 1.15, 0.4, 150, 8000),
    "bump": ("metal/metal_sheet_05.ogg", 0.10, 1.1, 0.25, 150, 6000),
    "lost": ("metal/metal_spring_01.ogg", 0.12, 0.75, 0.6, 100, 7000),
    "crash": ("metal/metal_falling_01.ogg", 0.12, 0.85, 1.6, 80, 9000),
    # Hands and cogs.
    "take": ("rpg/metalClick.ogg", 0.13, 1.0, 0.35, 150, 10000),
    "catch": ("metal/metal_hit_04.ogg", 0.13, 1.1, 0.3, 120, 9000),
    "throw": ("rpg/cloth2.ogg", 0.07, 1.4, 0.3, 200, 8000),
    "clank1": ("metal/metal_hit_01.ogg", 0.12, 0.85, 0.3, 120, 9000),
    "clank2": ("metal/metal_hit_05.ogg", 0.12, 0.85, 0.3, 120, 9000),
    "clank3": ("metal/metal_sheet_01.ogg", 0.12, 0.9, 0.4, 120, 9000),
    # The room's machinery.
    "plate": ("metal/metal_close_01.ogg", 0.14, 0.9, 0.35, 60, 7000),
    "plateoff": ("metal/wood_hit_03.ogg", 0.09, 1.0, 0.3, 80, 7000),
    "lever": ("metal/lock_open_01.ogg", 0.14, 0.9, 0.7, 80, 9000),
    "gateup": ("metal/misc_01.ogg", 0.10, 0.9, 0.9, 80, 8000),
    "gatedown": ("metal/metal_slam_01.ogg", 0.14, 0.85, 0.5, 50, 7000),
    "socket": ("metal/tools_09.ogg", 0.15, 0.85, 0.6, 80, 9000),
    "crack": ("metal/wood_cracking_03.ogg", 0.14, 0.8, 0.3, 100, 9000),
    "fall": ("metal/wood_breaking_02.ogg", 0.15, 0.8, 0.6, 60, 9000),
    "creak": ("rpg/creak2.ogg", 0.09, 0.85, 0.9, 100, 6000),
    "door": ("rpg/doorOpen_2.ogg", 0.14, 1.0, 1.4, 60, 8000),
}


def load(name):
    x, rate = sf.read(SRC / name, always_2d=True)
    x = x.mean(1)
    return resample_poly(x, RATE, rate) if rate != RATE else x


def trim(x, longest):
    loud = np.flatnonzero(np.abs(x) > 0.06 * np.abs(x).max())
    start = max(0, loud[0] - int(0.004 * RATE))
    x = x[start : start + int(longest * RATE)]
    fade = min(len(x) // 3, int(0.06 * RATE))
    x[-fade:] *= np.linspace(1, 0, fade) ** 2
    x[:60] *= np.linspace(0, 1, 60)
    return x


def level(x, loudness):
    """Same loudness for the loudest 50 ms, and never clipped."""
    n = int(0.05 * RATE)
    rms = np.sqrt(np.convolve(x**2, np.ones(n) / n, "same").max())
    x = x * loudness / rms
    return x * min(1, 0.95 / np.abs(x).max())


def bell(strike=146.8, seconds=7.0):
    """A tower bell. Partials (times the strike note), loudness and decay follow
    a minor-third church bell: hum, prime, tierce, quint, nominal and above."""
    t = np.arange(int(seconds * RATE)) / RATE
    partials = [
        (0.5, 0.55, 6.5), (1.0, 0.8, 4.2), (1.19, 0.7, 3.6), (1.5, 0.35, 2.2), (2.0, 1.0, 2.6),
        (2.52, 0.4, 1.5), (3.01, 0.5, 1.2), (4.17, 0.35, 0.8), (5.43, 0.24, 0.5), (6.8, 0.15, 0.35),
        (8.2, 0.1, 0.22),
    ]  # fmt: skip
    rng = np.random.default_rng(5)
    x = np.zeros_like(t)
    for ratio, loud, decay in partials:
        # No bell is perfectly round: each partial is two that beat slowly.
        for side in (-1, 1):
            f = strike * ratio * (1 + side * 0.0009 * rng.uniform(0.5, 1.5))
            x += 0.5 * loud * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / decay * 2.2)
    x *= 1 - np.exp(-t / 0.0015)
    clapper = rng.normal(size=len(t)) * np.exp(-t / 0.012)
    x += 0.5 * sosfiltfilt(butter(2, [900, 5000], "band", fs=RATE, output="sos"), clapper)
    x[-RATE:] *= np.linspace(1, 0, RATE) ** 2
    return x


OUT.mkdir(parents=True, exist_ok=True)
total = 0
for name, (file, loud, pitch, longest, low, high) in CUTS.items():
    x = load(file)
    if pitch != 1:
        x = resample_poly(x, 1000, int(1000 * pitch))
    pad = np.zeros(2000)
    x = sosfiltfilt(butter(2, [low, high], "band", fs=RATE, output="sos"), np.concatenate([pad, x, pad]))
    x = level(trim(x, longest), loud)
    sf.write(OUT / f"{name}.mp3", x, RATE, format="MP3", bitrate_mode="VARIABLE", compression_level=0.6)
    total += (OUT / f"{name}.mp3").stat().st_size
sf.write(OUT / "bell.mp3", level(bell(), 0.2), RATE, format="MP3", bitrate_mode="VARIABLE", compression_level=0.5)
total += (OUT / "bell.mp3").stat().st_size
print(f"{len(CUTS) + 1} sounds, {total / 1024:.0f} KB")

#!/usr/bin/env python3
"""Echolight's two ambience tracks, cut from CC0 recordings on freesound.org.

  uv run --with numpy --with scipy --with soundfile python \
    ambience.py <folder of <sound id>.mp3> <output folder>

  804853 Cave Ambience, Vieng Xai, Laos         marc.om
  806574 Bat Sounds, Lod Cave, Thailand         marc.om

The owner likes these as they are: leave them alone. Effects are in sounds.py.
"""

import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RAW = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(sys.argv[2])
R = 32000


def cut(name, start, end, rate=1.0, low=None, high=None):
    """A piece of a recording, played `rate` times as fast."""
    x, r = sf.read(RAW / f"{name}.mp3", always_2d=True)
    x = x.mean(1)[int(start * r) : int(end * r)]
    x = resample_poly(x, R, int(r * rate))
    if low:
        x = sosfiltfilt(butter(4, low, "highpass", fs=R, output="sos"), x)
    if high:
        x = sosfiltfilt(butter(4, high, "lowpass", fs=R, output="sos"), x)
    return x


def shape(x, fade_in=0.003, fade_out=0.05):
    a, b = int(fade_in * R), int(min(fade_out * R, len(x) * 0.8))
    x = x.copy()
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b) ** 1.5
    return x


def save(name, x, peak=0.8):
    # Round off lone spikes, so quiet clicks and drips can be turned up.
    top = 9 * np.sqrt((x**2).mean())
    x = np.tanh(x / top)
    x = x / (np.abs(x).max() + 1e-9) * peak
    sf.write(OUT / f"{name}.mp3", x.astype(np.float32), R, format="MP3", bitrate_mode="VARIABLE", compression_level=0.6)
    print(f"{name:10} {len(x) / R:5.2f}s {(OUT / f'{name}.mp3').stat().st_size // 1024:4} KB  rms {np.sqrt((x**2).mean()):.3f}")


def loop(x, cross):
    """Fold the end into the start so it repeats without a seam."""
    n = int(cross * R)
    k = np.sqrt(np.linspace(0, 1, n))
    body = x[: len(x) - n].copy()
    body[:n] = body[:n] * k + x[-n:] * k[::-1]
    return body


save("cave", loop(cut("804853", 24, 41, 1.0, 50, 5000), 2.0), 0.5)
save("colony", shape(cut("806574", 10, 18, 0.8, 600), 0.8, 2.5), 0.5)

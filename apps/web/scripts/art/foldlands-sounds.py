"""Cut Foldlands' sounds out of real recordings of paper, a stamp, a bell and an oar.

Usage: blender -b --factory-startup -P foldlands-sounds.py -- <folder> [output folder]
(Blender only for its Python: numpy and an mp3 codec.) The script downloads the
recordings into <folder> first. All are CC0 on freesound.org; see credits.ts.
"""

import pathlib
import sys
import urllib.request

import aud
import numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
RAW = pathlib.Path(args[0])
OUT = (
    pathlib.Path(args[1])
    if len(args) > 1
    else pathlib.Path(__file__).resolve().parents[2] / "public/audio/foldlands"
)
RATE = 44100
OUT.mkdir(parents=True, exist_ok=True)


def recording(name):
    """A freesound preview (sound id _ owner id), as mono at RATE."""
    file = RAW / f"{name}-hq.mp3"
    if not file.exists():
        url = f"https://cdn.freesound.org/previews/{name.split('_')[0][:-3]}/{name}-hq.mp3"
        file.write_bytes(urllib.request.urlopen(url).read())
    sound = aud.Sound.file(str(file))
    data, rate = sound.data().mean(axis=1), sound.specs[0]
    n = int(len(data) * RATE / rate)
    return np.interp(np.arange(n) * rate / RATE, np.arange(len(data)), data)


def band(a, low, high):
    """Soft-edged band-pass, so rumble and hiss stay out."""
    f = np.fft.rfftfreq(len(a), 1 / RATE)
    gain = 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4)
    return np.fft.irfft(np.fft.rfft(a) * gain, len(a))


def cut(a, start, length, fade_in=0.004, fade_out=0.08):
    a = a[int(start * RATE) : int((start + length) * RATE)].copy()
    i, o = int(fade_in * RATE), int(fade_out * RATE)
    a[:i] *= np.linspace(0, 1, i)
    a[-o:] *= np.linspace(1, 0, o) ** 2
    return a


def from_onset(a, start, length, **fades):
    """Cut from the first loud moment after `start`, so the sound answers at once."""
    s = int(start * RATE)
    w = abs(a[s : s + int(length * RATE * 1.5)])
    first = np.argmax(w > 0.22 * w.max())
    return cut(a, start + max(0, first / RATE - 0.004), length, **fades)


def bend(a, rate):
    """Play faster (higher and shorter) or slower."""
    n = int(len(a) / rate)
    return np.interp(np.arange(n) * rate, np.arange(len(a)), a)


def loop(a, start, length, cross):
    """A stretch that repeats without a seam: its tail is folded into its head."""
    n, c = int(length * RATE), int(cross * RATE)
    s = int(start * RATE)
    part = a[s : s + n + c].copy()
    up = np.sqrt(np.linspace(0, 1, c))
    part[:c] = part[:c] * up + part[n : n + c] * up[::-1]
    return part[:n]


def even(a, window=0.12, amount=0.7):
    """Level out loud and quiet moments, so a loop can be ridden by the hand's speed."""
    w = int(window * RATE)
    kernel = np.hanning(w) / np.hanning(w).sum()
    env = np.sqrt(np.convolve(np.pad(a**2, w, mode="wrap"), kernel, "same")[w:-w]) + 1e-4
    return a * (env.mean() / env) ** amount


def save(name, a, loud, bitrate=80000):
    """`loud` is the level of the loudest 50 ms, so the sounds sit together."""
    w = int(0.05 * RATE)
    n = max(1, len(a) // w)
    peak = np.sqrt((a[: n * w].reshape(n, -1) ** 2).mean(axis=1)).max()
    a = np.tanh(a * loud / peak * 1.2) / 1.2
    file = OUT / f"{name}.mp3"
    aud.Sound.buffer(a.astype(np.float32).reshape(-1, 1), RATE).write(
        str(file), RATE, 1, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, bitrate
    )
    print(f"SAVED {name} {len(a) / RATE:.2f}s {file.stat().st_size}")


folding = band(recording("398896_5923045"), 180, 11000)
quick = band(recording("851276_17802412"), 200, 11000)
creasing = band(recording("118606_1269383"), 200, 11000)

# The sheet bending under your finger; its volume follows how fast you pull.
save("bend", even(loop(folding, 4.9, 2.6, 0.5)), 0.2)
# A thumbnail run along the crease.
for i, at in enumerate((0.0, 0.8, 1.6)):
    save(f"crease{i + 1}", from_onset(quick, at, 0.32), 0.3)
# The flap coming down on the map.
for i, name in enumerate(("181053_1068580", "181054_1068580", "181055_1068580")):
    save(f"land{i + 1}", from_onset(band(recording(name), 120, 9000), 0, 0.75, fade_out=0.3), 0.26)
# The whole map shaken open, and the sheet turned to look at the back.
save("open", from_onset(band(recording("447931_9159316"), 120, 11000), 0, 1.3, fade_out=0.25), 0.28)
save("turn", from_onset(band(recording("464302_775844"), 150, 9000), 0.1, 1.3, fade_in=0.05, fade_out=0.3), 0.2)
# Pop-ups standing up, and a rock being pressed flat.
save("pop", bend(from_onset(quick, 2.3, 0.3), 1.35), 0.17)
save("press", bend(from_onset(creasing, 1.7, 1.0, fade_out=0.4), 0.8), 0.32)
# Small feet on paper.
for i, at in enumerate((0.45, 1.25, 1.95, 2.75)):
    save(f"step{i + 1}", band(bend(from_onset(quick, at, 0.12, fade_out=0.07), 0.7), 150, 2600), 0.1)
# A letter through the door, the postmark, one pull on the oars.
save("bell", from_onset(band(recording("452379_1844073"), 300, 12000), 0, 1.7, fade_out=0.8), 0.13)
save("stamp", from_onset(band(recording("470710_9906084"), 60, 9000), 0.4, 0.6, fade_out=0.25), 0.34)
save("oar", cut(band(recording("478973_6607652"), 120, 7000), 2.3, 1.25, 0.15, 0.4), 0.16)
# What you hear past the window: birds on the day side, crickets on the night side.
save("day", loop(band(recording("798842_17200815"), 500, 9000), 1, 14, 2), 0.05, 56000)
save("night", loop(band(recording("482118_9250976"), 300, 9000), 1, 14, 2), 0.05, 56000)

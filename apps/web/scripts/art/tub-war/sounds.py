"""Cut, shape, balance and measure every sound in Tin Tide.

  uv run --with numpy --with scipy --with soundfile python -I sounds.py \
    <folder of <sound id>.mp3> <public folder> <sprite.ts> [preview folder]

Everything starts from CC0 recordings on freesound.org (SOURCES; credited on
/credits). Short ones go end to end into effects.mp3, and sprite.ts says where
each take is. Air and running water are loops of their own.
"""

import json
import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RAW, PUBLIC, SPRITE = map(pathlib.Path, sys.argv[1:4])
PREVIEW = pathlib.Path(sys.argv[4]) if len(sys.argv) > 4 else None
R = 44100
cache = {}


def raw(i):
    if i not in cache:
        x, r = sf.read(RAW / f"{i}.mp3", always_2d=True)
        x = x.mean(1)
        cache[i] = resample_poly(x, R, r) if r != R else x
    return cache[i]


def band(x, low=None, high=None):
    pad = np.concatenate([np.zeros(800), x, np.zeros(800)])
    if low:
        pad = sosfiltfilt(butter(2, low, "highpass", fs=R, output="sos"), pad)
    if high:
        pad = sosfiltfilt(butter(2, high, "lowpass", fs=R, output="sos"), pad)
    return pad[800:-800]


def env(x, a=0.003, r=0.08):
    x = x.copy()
    n = max(2, int(a * R))
    x[:n] *= np.linspace(0, 1, n)
    m = max(2, min(int(r * R), int(len(x) * 0.8)))
    x[-m:] *= np.linspace(1, 0, m) ** 1.5
    return x


def smooth(x, n):
    """A moving average."""
    c = np.cumsum(np.concatenate([np.zeros(n // 2 + 1), x, np.zeros(n - n // 2)]))
    return np.maximum((c[n:] - c[:-n])[: len(x)] / n, 0)


def level(x, peak, loud):
    """As loud as `loud` (rms of its busiest tenth of a second) but never over `peak`."""
    n = R // 10
    y = smooth(x**2, n)
    x = x * loud / (np.sqrt(y.max()) + 1e-9)
    # A soft knee, so sharp starts keep their bite without spikes.
    return np.tanh(x / peak) * peak


def onsets(i, gap):
    x = band(raw(i), 150)
    n = int(0.01 * R)
    e = np.sqrt(smooth(x**2, n))[::n]
    rise = np.maximum(e[1:] - e[:-1], 0)
    out = []
    for k in np.argsort(-rise):
        if all(abs(k - o) * 0.01 > gap for o in out):
            out.append(int(k))
        if len(out) > 14:
            break
    return [o * 0.01 for o in out]


def hits(i, n, long, gap=0.35, rate=1.0, low=80, high=None, rel=None, pre=0.012, a=0.002):
    """The n clearest hits in a recording."""
    x = raw(i)
    out = []
    for t in onsets(i, gap):
        s = max(0, int((t - pre) * R))
        y = x[s : s + int(long * rate * R)]
        if len(y) < 0.4 * long * rate * R:
            continue
        if rate != 1:
            y = resample_poly(y, 1000, int(1000 * rate))
        out.append(env(band(y, low, high), a, rel or long * 0.45))
        if len(out) == n:
            break
    return out


def cut(i, start, long, rate=1.0, low=60, high=None, a=0.02, rel=0.25):
    x = raw(i)[int(start * R) : int((start + long * rate) * R)]
    if rate != 1:
        x = resample_poly(x, 1000, int(1000 * rate))
    return env(band(x, low, high), a, rel)


def loudest(i, long):
    """Where the busiest stretch of a recording starts."""
    x = raw(i)
    n = int(long * R)
    if len(x) <= n:
        return 0
    c = np.cumsum(x**2)
    return int(np.argmax(c[n:] - c[:-n])) / R


def layer(*xs):
    n = max(len(x) for x in xs)
    out = np.zeros(n)
    for x in xs:
        out[: len(x)] += x / (np.abs(x).max() + 1e-9)
    return out


L = loudest
TAKES = {
    # Your hand
    "sweep": (hits(249707, 5, 0.8, 0.9, a=0.05) + [cut(637956, L(637956, 0.9), 0.9, a=0.08)], 0.5, 0.13),
    "splash": (hits(637974, 5, 0.9, 0.8) + hits(382649, 2, 0.8, 0.8), 0.7, 0.2),
    "slap": (hits(637974, 3, 0.5, 0.8, rate=0.8), 0.75, 0.22),
    "big": (hits(442773, 1, 1.9) + hits(320330, 1, 1.6, 2) + hits(442773, 1, 2.2, rate=0.78), 0.85, 0.28),
    "small": (hits(390391, 6, 0.45, 0.6), 0.45, 0.1),
    "plop": (hits(683102, 1, 0.5) + hits(451126, 1, 0.5) + hits(853279, 1, 0.3) + hits(683102, 1, 0.5, rate=1.3), 0.5, 0.13),
    "glug": ([cut(674985, t, 1.3) for t in (0.6, 3.2, 6.0)] + [cut(529300, 0.1, 1.8)], 0.6, 0.17),
    "bubbles": ([cut(588468, t, 1.2, low=200) for t in (0.5, 3, 6)], 0.4, 0.09),
    # Guns
    "pop": (hits(882264, 1, 0.35) + hits(622150, 1, 0.3) + hits(757257, 1, 0.3) + hits(882264, 1, 0.35, rate=0.85), 0.85, 0.24),
    "pea": (hits(396422, 1, 0.16, rate=1.5) + hits(757257, 1, 0.14, rate=1.9, low=300) + hits(622150, 1, 0.14, rate=2.0, low=300), 0.5, 0.12),
    "fuse": ([cut(483320, 3, 1.5, low=500, a=0.06)], 0.32, 0.075),
    "fizz": ([cut(124288, 4, 1.4, low=700, a=0.05, rel=0.4)], 0.35, 0.08),
    "boom": ([layer(cut(877023, 0, 2.2, a=0.003, rel=1.2), 0.8 * hits(442773, 1, 1.9)[0], 0.6 * hits(882264, 1, 0.5, rate=0.5)[0])], 0.95, 0.34),
    # What gets hit
    "tin": (hits(860898, 3, 0.5, 0.5) + hits(881064, 3, 0.45, 0.4) + hits(827016, 2, 0.45, 0.5), 0.65, 0.17),
    "crash": ([layer(hits(827016, 1, 0.8, rate=0.7)[0], 0.8 * hits(624489, 1, 0.8)[0]), layer(hits(827016, 2, 0.8, rate=0.62)[-1], hits(860898, 1, 0.8, rate=0.7)[0])], 0.85, 0.26),
    "wood": (hits(667280, 3, 0.25, 0.2, rate=0.9), 0.6, 0.16),
    "ice": (hits(377995, 3, 0.4, 0.25, low=300), 0.5, 0.13),
    # Clockwork
    "wind": ([cut(376195, L(376195, 1.2), 1.2, low=200)], 0.4, 0.1),
    "creak": ([cut(878048, L(878048, 2.2), 2.2, rate=0.8), cut(625616, L(625616, 1.8), 1.8, rate=0.75)], 0.55, 0.15),
    "groan": ([layer(cut(171945, L(171945, 3), 3, rate=0.85, a=0.2, rel=0.8), 0.35 * cut(878048, 1, 3, rate=0.6, a=0.2, rel=0.8))], 0.7, 0.2),
    # Voices
    "duck": (hits(403507, 3, 0.55, 0.8, low=200), 0.5, 0.13),
    "bark": (hits(827323, 1, 0.25, rate=0.9), 0.7, 0.19),
    "lap": ([cut(499001, L(499001, 2.4), 2.4, low=120)], 0.5, 0.13),
    "shake": ([cut(559961, 0, 1.9, low=100)], 0.6, 0.17),
    "pant": ([cut(511319, 0.3, 2.2, low=200, a=0.2, rel=0.4)], 0.22, 0.05),
    # The game speaking
    "bell": ([cut(353233, 0, 2.6, a=0.002, rel=1.4)], 0.5, 0.13),
    "bells": ([cut(353232, 0, 2.6, a=0.002, rel=1.2)], 0.55, 0.14),
    "toot": (([cut(162817, L(162817, 1.0), 1.1, low=200, a=0.03, rel=0.35)] if (RAW / "162817.mp3").exists() else []), 0.45, 0.12),
}
LOOPS = {  # recording, start, length, loudness, band
    "lapping": (717838, 20, 24, 0.05, (70, None)),
    "tap": (382639, 20, 8, 0.075, (120, None)),
    "drain": (637961, 30, 9, 0.075, (80, None)),
    "rain": (860745, 12, 20, 0.05, (120, None)),
    "garden": (509936, 8, 22, 0.032, (250, None)),
    "night": (502907, 8, 14, 0.025, (300, None)),
    "fountain": (824853, 15, 12, 0.05, (120, None)),
    "waves": (732958, 6, 26, 0.07, (50, None)),
    "gale": (460540, 12, 7, 0.06, (120, 5000)),
    "tick": (828866, 4, 6, 0.03, (400, None)),
}


def loop(x, fade=1.2):
    """Cross the end into the start so it goes round without a seam."""
    n = int(fade * R)
    t = np.linspace(0, np.pi / 2, n)
    head = x[:n] * np.sin(t) + x[-n:] * np.cos(t)
    return np.concatenate([head, x[n:-n]])


out = PUBLIC / "audio/tub-war"
out.mkdir(parents=True, exist_ok=True)
parts, where, at = [], {}, 0.05
parts.append(np.zeros(int(0.05 * R)))
for name, (takes, peak, loud) in TAKES.items():
    where[name] = []
    for t in takes:
        y = level(t, peak, loud)
        where[name].append([round(at, 4), round(len(y) / R, 4)])
        pad = np.zeros(int(0.06 * R))
        parts += [y, pad]
        at += (len(y) + len(pad)) / R
        f = np.abs(np.fft.rfft(y))
        hz = np.fft.rfftfreq(len(y), 1 / R)
        mid = (f[(hz > 350)] ** 2).sum() / (f**2).sum()
        print(f"{name:8s} {len(y)/R:5.2f}s peak {np.abs(y).max():.2f} rms {np.sqrt((y**2).mean()):.3f} centre {int((f*hz).sum()/f.sum()):5d}Hz phone {mid:.0%}")
all_ = np.concatenate(parts)
sf.write(out / "effects.mp3", all_, R, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="VARIABLE", compression_level=0.45)
for name, (i, start, long, loud, (lo, hi)) in LOOPS.items():
    x = raw(i)
    start = min(start, max(0, len(x) / R - long - 1.3))
    y = loop(band(x[int(start * R) : int((start + long + 1.2) * R)], lo, hi))
    y = np.tanh(y * loud / np.sqrt((y**2).mean()) * 2) / 2
    # A little of the start again after the end: MP3 trims don't land exactly.
    y = np.concatenate([y[-int(0.1 * R) :], y, y[: int(0.1 * R)]])
    sf.write(out / f"{name}.mp3", y, R, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="VARIABLE", compression_level=0.6)
    print(f"loop {name:8s} {len(y)/R:5.1f}s rms {np.sqrt((y**2).mean()):.3f}")
SPRITE.write_text("/** Where each take is in effects.mp3: start and length. Written by scripts/art/tub-war/sounds.py. */\nexport const SPRITE = " + json.dumps(where, indent=2) + " as const;\n")
if PREVIEW:
    PREVIEW.mkdir(parents=True, exist_ok=True)
    for name, (takes, peak, loud) in TAKES.items():
        if takes:
            sf.write(PREVIEW / f"{name}.mp3", np.concatenate([np.concatenate([level(t, peak, loud), np.zeros(R // 4)]) for t in takes]), R, format="MP3")

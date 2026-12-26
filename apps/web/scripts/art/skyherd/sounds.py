#!/usr/bin/env python3
"""Cut, shape, balance and measure every sound in Skyherd.

  python sounds.py <folder for recordings> <public/audio/skyherd> <sprite.ts> [preview folder]

All recordings are CC0 from freesound.org: each page is checked for that before
its sound is fetched. One-shots lie end to end in effects.mp3 (sprite.ts says
where); beds are separate files that loop without a seam.
"""

import json
import pathlib
import re
import sys
import time
import urllib.request

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RAW, OUT, SPRITE = map(pathlib.Path, sys.argv[1:4])
SHOW = pathlib.Path(sys.argv[4]) if len(sys.argv) > 4 else None
R = 44100
rng = np.random.default_rng(5)
for d in (RAW, OUT, SHOW):
    if d:
        d.mkdir(parents=True, exist_ok=True)


def get(url):
    for go in range(5):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=90).read()
        except OSError:
            time.sleep(2 + 4 * go)
    raise SystemExit(f"could not fetch {url}")


who = {}


def raw(i):
    f = RAW / f"{i}.mp3"
    note = RAW / f"{i}.json"
    if not f.exists():
        page = get(f"https://freesound.org/s/{i}/").decode("utf8", "ignore")
        if "creativecommons.org/publicdomain/zero" not in page:
            raise SystemExit(f"{i} is not CC0")
        url = re.search(r'data-mp3="(.*?)"', page).group(1).replace("-lq", "-hq")
        title = re.search(r'property="og:title" content="(.*?)"', page).group(1)
        by = re.search(r'/people/([^/"]+)/', page).group(1)
        f.write_bytes(get(url))
        note.write_text(json.dumps({"id": i, "title": title, "by": by}))
    who[i] = json.loads(note.read_text())
    x, r = sf.read(f, always_2d=True)
    return resample_poly(x, R, r, axis=0) if r != R else x


def band(x, low=None, high=None):
    if low:
        x = sosfiltfilt(butter(3, low, "highpass", fs=R, output="sos"), x, axis=0)
    if high:
        x = sosfiltfilt(butter(3, high, "lowpass", fs=R, output="sos"), x, axis=0)
    return x


def speed(x, k):
    """k times as fast, and as high."""
    n = int(len(x) / k)
    t = np.arange(n) * k
    i = np.minimum(t.astype(int), len(x) - 2)
    f = (t - i).reshape(-1, *([1] * (x.ndim - 1)))
    return x[i] * (1 - f) + x[i + 1] * f


def level(x, win):
    e = np.convolve(x**2, np.ones(win) / win, "same")
    return np.sqrt(np.maximum(e, 1e-12))


def hits(i, n, long, lead=0.02, gap=None, low=60, high=None):
    """The n clearest moments of a recording, loudest first."""
    x = band(raw(i).mean(1), low, high)
    e = level(x, int(0.02 * R))
    out, busy = [], np.zeros(len(e), bool)
    gap = gap or long * 0.7
    for _ in range(n):
        k = int(np.where(busy, 0, e).argmax())
        # Back to where it starts to rise.
        j = k
        while j > 0 and k - j < 0.25 * R and e[j] > e[k] * 0.12:
            j -= 64
        a = max(0, j - int(lead * R))
        out.append(x[a : a + int(long * R)].copy())
        busy[max(0, k - int(gap * R)) : k + int(gap * R)] = True
        if busy.all():
            break
    return out


def steady(i, long, low=60, high=None, skip=0.0):
    """The evenest stretch of a recording, both sides."""
    x = raw(i)
    x = band(x[int(skip * R) :][: 400 * R], low, high)
    if x.shape[1] == 1:
        # A second side from a moment later.
        x = np.concatenate([x, np.roll(x, int(0.37 * R), 0)], 1)
    need = int((long + 1.5) * R)
    if len(x) <= need:
        return x
    e = level(x.mean(1), int(0.4 * R))[:: R // 4]
    w = need // (R // 4)
    best = min(range(0, len(e) - w), key=lambda a: e[a : a + w].std() / e[a : a + w].mean() + 2 * (e[a : a + w].max() / e[a : a + w].mean() > 2.4))
    a = best * (R // 4)
    return x[a : a + need]


def loop(x, long):
    """Fold the end over the beginning, so it goes round."""
    n = int(long * R)
    n = min(n, len(x) - int(1.2 * R))
    f = len(x) - n
    f = min(f, int(1.4 * R))
    k = np.linspace(0, np.pi / 2, f)[:, None]
    y = x[:n].copy()
    y[:f] = x[:f] * np.sin(k) + x[n : n + f] * np.cos(k)
    return y


def ends(x, a=0.004, b=0.12):
    x = x.copy()
    p, q = max(2, int(a * R)), max(2, min(int(b * R), len(x) // 2))
    x[:p] *= np.linspace(0, 1, p)
    x[-q:] *= np.linspace(1, 0, q) ** 1.5
    return x


def tame(x, k=7.0):
    top = k * np.sqrt((x**2).mean()) + 1e-9
    return np.tanh(x / top) * top


def lay(*parts):
    n = max(int(d * R) + len(x) for x, _, d in parts)
    y = np.zeros(n)
    for x, g, d in parts:
        a = int(d * R)
        y[a : a + len(x)] += g * x / (np.abs(x).max() + 1e-9)
    return y


def presence(x, k=0.6):
    """Low sounds need some middle to be heard on a phone."""
    x = x / (np.abs(x).max() + 1e-9)
    return x + k * band(np.tanh(x * 5), 280, 2400)


def loud(x, db):
    """Set how loud its loudest quarter second is, with no peak over -1.2 dB."""
    e = level(x if x.ndim == 1 else x.mean(1), int(0.25 * R)).max()
    x = x * 10 ** (db / 20) / e
    p = np.abs(x).max()
    top = 10 ** (-1.2 / 20)
    return np.tanh(x / top) * top if p > top else x


FX = {}


def fx(name, takes, db, tail=0.12):
    FX[name] = [loud(ends(tame(t), 0.004, tail), db) for t in takes]


# Wings: a real eagle passing over, slowed, with the flutter of a big bird's feathers.
eagle = hits(568810, 5, 0.62, 0.05, 0.3, 90)
flutter = hits(651753, 4, 0.4, 0.03, 0.25, 180)
fx("beat", [lay((speed(e, 0.72), 1, 0), (speed(flutter[k % len(flutter)], 0.8), 0.35, 0.03)) for k, e in enumerate(eagle)], -23)
whoosh = hits(391448, 4, 0.55, 0.05, 0.4, 120)
drum = hits(345636, 1, 1.1)[0]
fx("clap", [lay((presence(speed(drum, r)), 0.9, 0.0), (speed(w, 0.8), 0.85, 0)) for w, r in zip(whoosh, (0.62, 0.68, 0.58))], -14)
fx("tuck", [speed(w, 0.55) for w in whoosh[:2]], -24, 0.3)
# The clouds' own voices: whales, brought up out of the sea.
song = hits(684188, 5, 1.6, 0.08, 0.9, 120, 5000)
deep = hits(171945, 4, 2.6, 0.1, 1.6, 60, 4000)
air = band(rng.normal(0, 1, 2 * R), 700, 2600)


def breath(x, k):
    """Air over the top of a voice, following it."""
    e = level(x, int(0.05 * R))
    return x / np.abs(x).max() + k * np.resize(air, len(x)) * e / e.max()


fx("lamb", [breath(speed(s, r), 0.10) for s, r in zip(song, (2.0, 2.25, 1.85, 2.4, 2.1))], -25, 0.4)
fx("fleece", [breath(speed(s, r), 0.12) for s, r in zip(song, (1.15, 1.3, 1.05, 1.22, 1.38))], -24, 0.5)
fx("grey", [presence(breath(speed(s, r), 0.10), 0.5) for s, r in zip(deep, (1.0, 1.12, 0.9, 1.05))], -22, 0.7)
drops = hits(390391, 6, 0.5, 0.01, 0.3, 200)
soft = hits(877979, 2, 0.9, 0.05, 0.5, 150, 5000)
fx("enter", [lay((speed(soft[k % len(soft)], 0.6), 1, 0), (drops[k], 0.35, 0.12)) for k in range(3)], -21, 0.4)
fx("splash", [lay((d, 1, 0)) for d in drops[:4]] + [t for t in hits(398039, 1, 1.0)], -23, 0.2)
crack = [hits(840628, 1, 3.6, 0.01)[0], hits(567945, 1, 4.0, 0.01)[0], hits(616992, 1, 4.0, 0.01)[0]]
fx("bolt", [presence(c, 0.35) for c in crack], -12, 1.4)
fx("far", [band(speed(c, 0.7), 50, 700) for c in crack[1:]], -24, 1.8)
bell = hits(857938, 1, 5.5, 0.005)[0]
fx("bell", [speed(bell, 0.62)], -19, 2.4)
fx("chime", [speed(bell, 1.0)[: 3 * R]], -23, 1.6)
snap = hits(885624, 1, 0.3, 0.004) + hits(529925, 1, 0.45, 0.004)
rope = hits(690708, 3, 0.7, 0.03, 0.5, 150)
fx("cut", [lay((snap[k % len(snap)], 1, 0), (rope[k], 0.7, 0.05)) for k in range(2)], -16, 0.3)
fx("net", [lay((speed(whoosh[k], 1.1), 1, 0), (rope[k], 0.8, 0.18)) for k in range(2)], -19, 0.3)
fx("creak", hits(397620, 3, 1.1, 0.03, 0.8, 120), -25, 0.3)
fx("hiss", hits(870180, 3, 1.6, 0.03, 1.0, 300), -20, 0.8)
fx("freeze", hits(369982, 3, 1.4, 0.02, 0.8, 200), -21, 0.5)
fx("bump", [lay((speed(drum, 0.9), 0.7, 0), (t, 0.8, 0)) for t in hits(802692, 2, 0.6, 0.02, 0.5, 150)], -18, 0.2)
fx("cheer", hits(863035, 1, 4.2, 0.1), -21, 1.6)
fx("goat", hits(352600, 3, 1.0, 0.04, 0.9, 200), -26, 0.3)
fx("cry", hits(583615, 2, 1.8, 0.05, 1.2, 400), -23, 0.5)
fx("tap", hits(878238, 2, 0.16, 0.004, 0.2), -24, 0.05)

BEDS = {
    # name: recording, seconds, low cut, high cut, loudness
    "wind": (156414, 16, 80, 6000, -30),
    "rush": (361487, 11, 140, 9000, -24),
    "rain": (872734, 12, 160, 11000, -25),
    "fire": (868895, 12, 90, 10000, -25),
    "stream": (454155, 12, 140, 9000, -26),
    "birds": (413849, 20, 500, 11000, -30),
    "storm": (557188, 14, 60, 7000, -22),
    "bells": (725351, 18, 300, 9000, -28),
    "engine": (329615, 9, 70, 4000, -25),
    "night": (522299, 16, 300, 9000, -31),
    "hum": (685680, 15, 90, 7000, -25),
}


def report(name, x, end=""):
    m = x if x.ndim == 1 else x.mean(1)
    phone = band(m, 300)
    print(f"{name:10} {len(m) / R:5.2f}s peak {20 * np.log10(np.abs(x).max()):6.1f} loud {20 * np.log10(level(m, int(0.25 * R)).max()):6.1f} on a phone {20 * np.log10(level(phone, int(0.25 * R)).max()):6.1f}{end}")


gap = np.zeros(int(0.06 * R))
tape, at, map_ = [gap], len(gap), {}
for name, takes in FX.items():
    map_[name] = []
    for t in takes:
        map_[name].append([round(at / R, 4), round(len(t) / R, 4)])
        tape += [t, gap]
        at += len(t) + len(gap)
        report(name, t)
sf.write(OUT / "effects.mp3", np.concatenate(tape), R, format="MP3", bitrate_mode="VARIABLE", compression_level=0.35)
for name, (i, long, lo, hi, db) in BEDS.items():
    x = loud(loop(steady(i, long, lo, hi), long), db)
    report(name, x, "  bed")
    # A little of both ends again, so the loop points fall inside clean sound.
    p = int(0.1 * R)
    y = np.concatenate([x[-p:], x, x[:p]])
    sf.write(OUT / f"{name}.mp3", y, R, format="MP3", bitrate_mode="VARIABLE", compression_level=0.55)
    BEDS[name] = round(len(x) / R, 4)
lines = ",\n".join(f"  {n}: {json.dumps(v)}" for n, v in map_.items())
beds = ",\n".join(f"  {n}: {v}" for n, v in BEDS.items())
SPRITE.write_text(f"/** Made by scripts/art/skyherd/sounds.py: where each take lies in effects.mp3, and how long each bed is. */\nexport const TAKES = {{\n{lines},\n}} satisfies Record<string, [number, number][]>;\n\nexport const BEDS = {{\n{beds},\n}};\n")
if SHOW:
    for name, takes in FX.items():
        sf.write(SHOW / f"{name}.mp3", np.concatenate([np.concatenate([t, np.zeros(R // 3)]) for t in takes]), R, format="MP3")
for i, w in sorted(who.items()):
    print(i, w["title"], "|", w["by"])

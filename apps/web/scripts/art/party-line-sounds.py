#!/usr/bin/env python3
"""Cut Party Line's sounds out of recordings of the real things.

Every recording is CC0 (Freesound) or public domain (LibriVox); all are listed
on /credits. Run it with a folder for the downloads:

  uv run --with numpy --with scipy --with soundfile \
    apps/web/scripts/art/party-line-sounds.py <download folder> [output folder]

The townspeople's voices are four people reading aloud, cut into pieces
shorter than a word, shuffled, and pushed through a wall, so what is left is
somebody talking and nothing they said.
"""

import pathlib
import sys
import urllib.request

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RATE = 32000
HERE = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else pathlib.Path(__file__).resolve().parents[2] / "public/audio/party-line")
FREESOUND = {
    "relays": "859/859577_17280947",  # ortseng
    "plug-out": "170/170378_1038806",  # unfa
    "plug-in": "170/170379_1038806",  # unfa
    "ring": "332/332073_5832939",  # meisterleise
    "wind": "840/840120_6089768",  # JORDI77RS
    "stove": "624/624429_13582756",  # wwstudioswastaken
    "receiver": "634/634525_12463739",  # DexD73
    "switch": "183/183994_71257",  # qubodup
    "steel": "844/844544_7602203",  # SoundsofTheMachine
    "bell": "378/378799_7025952",  # kgeshev
    "paper": "627/627059_1181959",  # puppetmaster685719
    "soil": "426/426174_7704891",  # NeoSpica
}
LIBRIVOX = "https://www.archive.org/download/short_ghohor_001_librivox/ghohor001_"
READERS = {
    "low": "masque_poe_gmh",  # Glen Hallstrom
    "man": "boardedwindow_bierce_jrl",  # Joseph Langley
    "woman": "castingrunes_mrjames_km",  # Kat Matfield
    "old": "strangegoldfield_guyboothby_nb",  # Naf
}


def fetch(name, url, part=None):
    file = HERE / f"{name}.mp3"
    if not file.exists():
        headers = {"User-Agent": "Mozilla/5.0"} | ({"Range": part} if part else {})
        file.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90).read())
    x, rate = sf.read(file)
    x = x if x.ndim == 1 else x.mean(1)
    g = np.gcd(rate, RATE)
    return resample_poly(x, RATE // g, rate // g)


def band(x, low=None, high=None, order=3):
    if low:
        x = sosfiltfilt(butter(order, low, "highpass", fs=RATE, output="sos"), x)
    if high:
        x = sosfiltfilt(butter(order, high, "lowpass", fs=RATE, output="sos"), x)
    return x


def cut(x, start, length, fade_in=0.002, fade_out=0.05):
    y = x[int(start * RATE) : int((start + length) * RATE)].copy()
    a, b = int(fade_in * RATE), int(fade_out * RATE)
    y[:a] *= np.linspace(0, 1, a)
    y[-b:] *= np.linspace(1, 0, b) ** 2
    return y


def loop(x, seconds, seam=1.5):
    """Fold the end over the start, so it can play for ever."""
    n, s = int(seconds * RATE), int(seam * RATE)
    y = x[: n + s].copy()
    t = np.linspace(0, np.pi / 2, s)
    y[:s] = y[:s] * np.sin(t) + y[n : n + s] * np.cos(t)
    return y[:n]


def save(name, x, peak):
    OUT.mkdir(parents=True, exist_ok=True)
    x = x / max(1e-9, np.abs(x).max()) * peak
    sf.write(OUT / f"{name}.mp3", x, RATE, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="VARIABLE", compression_level=0.72)
    print(f"{name:10} {len(x) / RATE:5.2f} s {(OUT / f'{name}.mp3').stat().st_size / 1024:6.1f} KB")


def murmur(x, seed):
    """Speech with the words taken out: shuffled syllables behind a wall."""
    rng = np.random.default_rng(seed)
    step = int(0.01 * RATE)
    loud = np.sqrt(np.convolve(x**2, np.ones(step * 3) / (step * 3), "same")[::step])
    floor = np.percentile(loud, 60) * 0.35
    # Syllables sit between dips in loudness.
    dips = [i for i in range(2, len(loud) - 2) if loud[i] == loud[i - 2 : i + 3].min()]
    bits = [(a, b) for a, b in zip(dips, dips[1:]) if 9 <= b - a <= 26 and loud[a:b].mean() > floor]
    rng.shuffle(bits)
    out = np.zeros(int(9 * RATE))
    at, fade = 0, int(0.018 * RATE)
    for n, (a, b) in enumerate(bits):
        y = x[a * step - fade : b * step + fade].copy()
        if a * step < fade or at + len(y) > len(out):
            break
        ramp = np.sin(np.linspace(0, np.pi / 2, fade * 2))
        y[: fade * 2] *= ramp
        y[-fade * 2 :] *= ramp[::-1]
        y *= 0.08 / (np.sqrt((y**2).mean()) + 1e-6)
        # Phrases rise and settle, seven or so syllables at a time.
        y *= 0.75 + 0.35 * np.sin(np.pi * ((n % 7) + 0.5) / 7)
        out[at : at + len(y)] += y
        at += len(y) - fade * 2
    out = out[:at]
    muffled = band(out, 130, 620, 4) + 0.22 * band(out, 700, 1500, 2)
    return loop(muffled, len(muffled) / RATE - 0.3, 0.25)


HERE.mkdir(parents=True, exist_ok=True)
raw = {k: fetch(k, f"https://cdn.freesound.org/previews/{v}-hq.mp3") for k, v in FREESOUND.items()}

save("plug", band(cut(raw["plug-in"], 0.19, 0.5), 240), 0.8)
save("unplug", band(cut(raw["plug-out"], 0.51, 0.42), 260), 0.75)
save("key", cut(raw["switch"], 1.42, 0.3), 0.6)
save("lid", band(cut(raw["steel"], 18.28, 0.7, fade_out=0.4), 200, 9000), 0.55)
save("click", band(cut(raw["switch"], 3.875, 0.16), 500, 3200), 0.9)
save("ring", band(cut(raw["ring"], 0.02, 1.5, fade_out=0.5), 350, 2600), 0.5)
save("pickup", band(cut(raw["receiver"], 0.06, 0.55, fade_out=0.2), 160, 3400), 0.6)
save("hangup", band(cut(raw["receiver"], 1.33, 0.6, fade_out=0.25), 120, 3400), 0.7)
save("paper", band(cut(raw["paper"], 1.2, 0.9, fade_out=0.3), 300), 0.35)
save("bell", cut(raw["bell"], 0.12, 4.3, fade_out=1.5), 0.7)
# The mountain: sliding soil, four times slower and four times bigger.
soil = np.interp(np.arange(0, len(raw["soil"]) * 4) / 4, np.arange(len(raw["soil"])), raw["soil"])
fall = band(cut(soil, 1.4, 6, 0.01, 4), 28, 420)
# Phone speakers can't play the bottom of it, so keep the grit as well.
grit = band(cut(soil, 1.4, 6, 0.01, 4), 180, 1400)
fall = fall / np.abs(fall).max() + 0.7 * grit / np.abs(grit).max()
fall *= np.minimum(1, np.exp(-np.linspace(0, 6, len(fall)) * 0.55) * 1.2)
save("thump", np.tanh(fall / np.abs(fall).max() * 3), 0.95)

save("relays", loop(band(raw["relays"][RATE * 12 :], 150), 12), 0.4)
save("wind", loop(band(raw["wind"][RATE * 14 :], 60, 5000), 22, 3), 0.6)
stove = band(raw["stove"][RATE * 4 :], 90, 9000)
save("stove", loop(np.tanh(stove * 2.5 / np.abs(stove).max()), 14), 0.45)
# An open line: mains hum leaking into a long wire, and the wire's own hiss and crackle.
rng = np.random.default_rng(5)
t = np.arange(int(5.5 * RATE)) / RATE
line = sum(a * np.sin(2 * np.pi * 50 * k * t + k) for k, a in ((2, 0.5), (3, 0.3), (4, 0.42), (6, 0.2), (9, 0.08)))
line *= 1 + 0.12 * band(rng.normal(size=len(t)), None, 3) * 40
line += band(rng.normal(size=len(t)), 300, 3000) * 0.5
for at in rng.integers(0, len(t) - 400, 14):
    line[at : at + 300] += rng.normal(size=300) * np.exp(-np.arange(300) / 40) * rng.uniform(0.5, 2)
save("line", loop(line, 4.5, 0.8), 0.4)

for i, (name, part) in enumerate(READERS.items()):
    voice = fetch(f"voice-{name}", f"{LIBRIVOX}{part}_64kb.mp3", "bytes=900000-1500000")
    save(f"voice-{name}", murmur(voice, i), 0.7)

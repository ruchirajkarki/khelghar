"""Cuts Slipaway's sounds out of recordings of the real things. Every one is
CC0 on freesound.org (checked on its own page) and listed on /credits.

  python sounds.py <download folder> <output folder> [preview folder]

bits.mp3 holds every short sound in a row, after a click that tells the game
exactly where the row begins, whatever a browser's decoder adds in front.
"""

import json
import pathlib
import sys
import urllib.request

import numpy as np
import soundfile as sf
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, resample_poly, sosfiltfilt

RATE = 32000
DL, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
PREVIEW = pathlib.Path(sys.argv[3]) if len(sys.argv) > 3 else None
SOURCES = {
    "suction": "444/444791_8282800",  # ross_sinc, Suction Cups Popping
    "squish": "216/216882_2103700",  # Eneasz, squishes
    "slap": "450/450830_612689",  # kyles, fish slap
    "splash": "50/50623_333536",  # vibe_crc, water_splash_10shots
    "bubbles": "539/539823_6205597",  # ristooooo1, Bubbles 001
    "deep": "393/393819_2247456",  # Kinoton, Underwater Ambience
    "aquarium": "463/463477_9736382",  # vquera, Aquarium water pump
    "drops": "543/543649_10485775",  # Legnalegna55, Water Droplets
    "fridge": "338/338115_1480854",  # SpliceSound, kitchen roomtone
    "duct": "615/615447_12396721",  # Raining-0n-Satrn, Whistling Ventilation Ducts
    "tin": "336/336356_1772601",  # Ev-Dawg, Heater Vent Hit
    "rain": "518/518863_3490256",  # idomusics, Rain
    "harbour": "561/561815_2247456",  # Kinoton, General Harbour Ambience
    "gulls": "328/328807_3474310",  # ivolipa, Harbour Seagulls Day 2
    "pumps": "658/658155_1224849",  # courter, Pool Equipment
    "keys": "235/235614_4028838",  # vmgraw, Keys Jingling
    "hmoh": "170/170778_377731",  # esperar, hmm oh
    "hmq": "170/170777_377731",  # esperar, hmmm question 2
    "hmyes": "519/519112_8351379",  # trimono, approving hm
    "yawn": "482/482788_2524442",  # craigsmith, Man Yawns
    "snore": "114/114609_1858592",  # Daxter31, snoring
    "hum": "646/646179_7981764",  # MayaTakeda, Woman Humming Softly
    "penguins": "150/150873_1257975",  # al.barbosa, Pinguin Colony at Gourdin Island
    "sealion": "884/884928_16878885",  # _Evile, Sealion Barking
    "valve": "870/870874_18412227",  # CHallSmith, Shower Valves Squeak
    "lever": "835/835550_18079032",  # Autobot8299, Industrial Lever
    "clank": "94/94127_1554918",  # BMacZero, Clank1
    "glass": "221/221528_1038806",  # unfa, Glass Break
    "bell": "743/743963_9246581",  # cryptidcat, Twin Bell Alarm Clock
    "steam": "457/457294_300738",  # brunoboselli, pressure release
    "coins": "363/363090_6612464",  # TheWoodlandNomad, Coins Being Dropped
    "duck": "403/403507_3012788",  # LamaMakesMusic, Rubber-Duck Squeezes
    "pans": "571/571066_97550",  # TRP, Banging dropping pots pans
    "boots": "456/456428_1505134",  # Frigus_XIII, footsteps in boots
    "whale": "82/82325_1299633",  # KEVOY, Diving with whales
}


def fetch(name):
    f = DL / f"{name}.mp3"
    if not f.exists():
        DL.mkdir(parents=True, exist_ok=True)
        url = f"https://cdn.freesound.org/previews/{SOURCES[name]}-hq.mp3"
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=120).read())
    x, r = sf.read(f)
    x = x if x.ndim == 1 else x.mean(1)
    g = np.gcd(r, RATE)
    return resample_poly(x, RATE // g, r // g).astype(np.float64)


def band(x, low=None, high=None, order=2):
    if low:
        x = sosfiltfilt(butter(order, low, "highpass", fs=RATE, output="sos"), x)
    if high:
        x = sosfiltfilt(butter(order, high, "lowpass", fs=RATE, output="sos"), x)
    return x


def events(x, n, long, gap=0.12, before=0.012, low=120):
    """The n clearest separate sounds in a recording, in order."""
    y = band(x, low)
    w = int(0.01 * RATE)
    e = np.sqrt(np.maximum(uniform_filter1d(y**2, w), 0))
    rise = e[w:] - e[:-w]
    out = []
    r = rise.copy()
    for _ in range(n):
        i = int(r.argmax())
        if r[i] <= 0:
            break
        out.append(i + w // 2)
        a, b = max(0, i - int((gap + long * 0.6) * RATE)), i + int((gap + long) * RATE)
        r[a:b] = -1
    return [cut(x, i / RATE - before, long) for i in sorted(out)]


def cut(x, at, long, fade_in=0.003, fade_out=None):
    i = max(0, int(at * RATE))
    y = x[i : i + int(long * RATE)].copy()
    y = np.pad(y, (0, max(0, int(long * RATE) - len(y))))
    a, b = int(fade_in * RATE), int((fade_out or min(0.12, long * 0.4)) * RATE)
    y[:a] *= np.linspace(0, 1, a)
    y[-b:] *= np.linspace(1, 0, b) ** 2
    return y


def pitch(x, k):
    """Higher and shorter, or lower and longer."""
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), x)


def loud(x, peak, rms=None):
    x = band(x, 70)
    k = peak / max(np.abs(x).max(), 1e-6)
    if rms:
        w = int(0.05 * RATE)
        top = np.sqrt(max(uniform_filter1d(x**2, w).max(), 0))
        k = min(k, rms / max(top, 1e-6))
    return x * k


def loop(x, at, seconds, seam=1.6):
    n, s = int(seconds * RATE), int(seam * RATE)
    y = x[int(at * RATE) : int(at * RATE) + n + s].copy()
    t = np.linspace(0, np.pi / 2, s)
    y[:s] = y[:s] * np.sin(t) + y[n : n + s] * np.cos(t)
    return y[:n]


S = {k: fetch(k) for k in SOURCES}
bits = {}


def add(name, clips, peak=0.6, rms=0.2):
    for i, c in enumerate(clips):
        bits[f"{name}{i}"] = loud(c, peak, rms)


# Suckers, skin and water.
add("pop", [pitch(c, k) for c, k in zip(events(S["suction"], 6, 0.13), (1.25, 1.4, 1.15, 1.5, 1.3, 1.2))], 0.5, 0.16)
add("squish", events(S["squish"], 5, 0.38, low=200), 0.5, 0.16)
add("slap", [band(c, 90, 6500) for c in events(S["slap"], 4, 0.32)], 0.75, 0.25)
add("splash", events(S["splash"], 5, 0.95), 0.75, 0.24)
add("bubble", events(S["bubbles"], 4, 0.55), 0.55, 0.2)
add("drip", events(S["drops"], 4, 0.3), 0.4, 0.12)
jet = events(S["splash"], 5, 0.6)
add("jet", [band(pitch(c, 0.78), 240, 3200) for c in jet[:3]], 0.7, 0.26)
# Metal, glass and the rest of the building.
add("tin", [pitch(S["tin"], k) for k in (0.9, 1.05, 1.22, 0.78)], 0.55, 0.18)
add("squeak", events(S["valve"], 4, 0.6, low=500), 0.4, 0.13)
add("lever", [S["lever"][: int(0.9 * RATE)], pitch(S["lever"], 1.25)[: int(0.7 * RATE)]], 0.7, 0.22)
add("clank", [S["clank"], pitch(S["clank"], 0.6), pitch(S["clank"], 1.5)], 0.7, 0.22)
add("glass", [S["glass"][: int(1.5 * RATE)]], 0.7, 0.2)
add("bell", [cut(S["bell"], 2, 2.6, 0.01, 0.8)], 0.5, 0.16)
add("steam", [cut(c, 0, 1.3, 0.05, 0.6) for c in events(S["steam"], 2, 1.4)], 0.45, 0.14)
add("coin", events(S["coins"], 3, 0.7, low=1500), 0.55, 0.15)
add("keys", events(S["keys"], 3, 0.6, low=1500), 0.5, 0.14)
add("duck", events(S["duck"], 3, 0.5, low=500), 0.55, 0.18)
add("pan", events(S["pans"], 4, 1.0, low=400), 0.75, 0.2)
add("boot", [band(c, 230, 6500) for c in events(S["boots"], 6, 0.3)], 0.6, 0.2)
gate = np.zeros(int(3.4 * RATE))
for k, at in enumerate(np.linspace(0, 2.6, 14)):
    c = pitch(S["clank"], 0.42 + 0.03 * (k % 3)) * (0.6 + 0.4 * (k % 2))
    i = int(at * RATE)
    c = c[: len(gate) - i]
    gate[i : i + len(c)] += c
add("gate", [cut(band(gate, 60, 3000), 0, 3.4, 0.02, 0.9)], 0.8, 0.28)
# Voices.
add("hm", [cut(c, 0, 0.85) for c in events(S["hmq"], 3, 0.95, gap=0.4)], 0.55, 0.17)
add("oh", [cut(c, 0, 0.9) for c in events(S["hmoh"], 2, 1.0, gap=0.5)], 0.6, 0.18)
add("yes", [S["hmyes"]], 0.5, 0.16)
add("yawn", events(S["yawn"], 2, 1.9, gap=1.0), 0.45, 0.14)
add("snore", events(S["snore"], 3, 1.7, gap=0.8), 0.45, 0.13)
add("honk", events(S["penguins"], 4, 0.8, gap=0.3, low=500), 0.6, 0.18)
add("bark", events(S["sealion"], 4, 0.55, gap=0.2, low=250), 0.65, 0.2)
add("gull", events(S["gulls"], 3, 1.2, gap=0.5, low=1200), 0.4, 0.13)
add("whale", [cut(c, 0, 3.4, 0.3, 1.2) for c in events(S["whale"], 2, 3.5, gap=2, low=150)], 0.6, 0.2)
add("shell", [band(pitch(c, 2.3), 900) for c in events(S["suction"], 4, 0.16)], 0.45, 0.13)

row = [np.zeros(int(0.1 * RATE))]
row[0][int(0.05 * RATE)] = 0.95
at, where = 0.1, {}
for k, x in bits.items():
    gap = np.zeros(int(0.05 * RATE))
    where[k] = [round(at + 0.05, 4), round(len(x) / RATE, 3)]
    row += [gap, x]
    at += 0.05 + len(x) / RATE
row = np.concatenate(row)
OUT.mkdir(parents=True, exist_ok=True)
sf.write(OUT / "bits.mp3", row, RATE, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="CONSTANT", compression_level=0.86)
loops = {
    "aquarium": (band(loop(S["aquarium"], 8, 16), 60, 5000), 0.09),
    "deep": (band(loop(S["deep"], 40, 20), 40, 3000), 0.12),
    "fridge": (band(loop(S["fridge"], 10, 14), 50, 4000), 0.06),
    "duct": (loop(S["duct"], 12, 18), 0.07),
    "pumps": (loop(S["pumps"], 30, 14), 0.1),
    "rain": (loop(S["rain"], 8, 20), 0.09),
    "harbour": (loop(S["harbour"], 30, 22), 0.09),
    "colony": (band(loop(S["penguins"], 1, 14), 200), 0.05),
    "hum": (band(loop(S["hum"], 2, 24), 180, 5000), 0.07),
}
for k, (x, rms) in loops.items():
    x = x * rms / max(np.sqrt((x**2).mean()), 1e-6)
    x = np.tanh(x * 1.2) / 1.2
    sf.write(OUT / f"{k}.mp3", x, RATE, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="CONSTANT", compression_level=0.9)
print(json.dumps(where))
print("bits", round(len(row) / RATE, 1), "s;", {p.name: p.stat().st_size // 1024 for p in OUT.glob("*.mp3")})
# What a phone's small speaker keeps: energy above 300 Hz.
for k in ("pop0", "slap0", "jet0", "boot0", "clank1", "gate0", "hm0"):
    x = bits[k]
    print(k, "phone keeps", round(float((band(x, 300) ** 2).sum() / (x**2).sum()), 2), "peak", round(float(np.abs(x).max()), 2))
if PREVIEW:
    PREVIEW.mkdir(parents=True, exist_ok=True)
    sf.write(PREVIEW / "all-the-short-sounds.mp3", np.concatenate([np.concatenate([x, np.zeros(RATE // 3)]) for x in bits.values()]), RATE, format="MP3", subtype="MPEG_LAYER_III")
    for k in loops:
        (PREVIEW / f"air-{k}.mp3").write_bytes((OUT / f"{k}.mp3").read_bytes())

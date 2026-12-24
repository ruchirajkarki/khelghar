#!/usr/bin/env python3
"""Cut Knockdeep's sounds from recordings.

Every recording is by Joseph Sardin, from https://bigsoundbank.com (CC0 1.0).
Fetch the ones in USED into one folder, as <number>.mp3
(https://bigsoundbank.com/UPLOAD/mp3/<number>.mp3), then:

  uv run --with av --with numpy --with scipy --with soundfile \\
    apps/web/scripts/art/burrowbound/sounds.py <folder> [folder for previews]

Writes public/audio/burrowbound/*.mp3 and the table in
src/app/burrowbound/sound-bits.ts.
"""

import pathlib
import sys

import av
import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfiltfilt

USED = {
    "0967": "Big diesel engine", "0184": "Drill", "3128": "Pneumatic jackhammer", "0303": "Grinding Metal Gate",
    "2205": "Cracking ice", "2206": "Cracking ice", "2207": "Cracking ice", "2208": "Cracking ice", "3011": "Hiss of steam train",
    "0227": "Hiss of steam train", "0491": "Big broth in a pot", "0871": "Small dam", "2106": "Zombie", "2107": "Zombie", "2109": "Zombie",
    "2110": "Zombie", "2111": "Zombie", "2112": "Zombie", "1133": "Manual chain hoist, mounted", "0359": "Heavy chain", "3589": "Anvil",
    "1771": "Falling sheet steel bar", "1776": "Fall 2 sheet steel bars", "1808": "Explosion", "1806": "Explosion far away",
    "1022": "Fall of Stone", "0580": "Tombstone: Opening", "1635": "Wheelbarrow of limestone, filling", "1117": "Footsteps on gravels",
    "1519": "Splash, Big", "1520": "Splash, big", "0147": "Whistling of the Wind", "2135": "Cave", "0150": "Water bubbles",
    "0244": "Heartbeat", "3321": "Train Whistle, Foley", "1800": "Whoosh",
}
RATE = 32000
FROM = pathlib.Path(sys.argv[1])
PREVIEW = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
WEB = pathlib.Path(__file__).resolve().parents[3]
OUT = WEB / "public/audio/burrowbound"
rng = np.random.default_rng(43)
_kept = {}


def rec(n):
    if n not in _kept:
        assert n in USED, n
        with av.open(str(FROM / f"{n}.mp3")) as box:
            s = box.streams.audio[0]
            c = []
            for f in box.decode(s):
                a = f.to_ndarray().astype(np.float64)
                if f.format.name.startswith("s16"):
                    a /= 32768
                if not f.format.is_planar:
                    a = a.reshape(-1, len(f.layout.channels)).T
                c.append(a.mean(axis=0))
            _kept[n] = resample_poly(np.concatenate(c), RATE, s.codec_context.sample_rate)
    return _kept[n]


def band(x, lo=None, hi=None, order=2):
    if lo and hi:
        s = butter(order, [lo, min(hi, RATE / 2 - 300)], "bandpass", fs=RATE, output="sos")
    elif lo:
        s = butter(order, lo, "highpass", fs=RATE, output="sos")
    else:
        s = butter(order, min(hi, RATE / 2 - 300), "lowpass", fs=RATE, output="sos")
    return sosfiltfilt(s, x)


def level(x, peak=0.9):
    return x * peak / max(1e-9, np.abs(x).max())


def loud(x, rms=0.16):
    """Same loudness, with the highest peaks rounded off."""
    x = x * rms / max(1e-9, np.sqrt((x**2).mean()))
    return np.tanh(x * 1.1) / 1.1


def pitch(x, k):
    """k below 1 is lower and longer."""
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), x)


def cut(x, a, b, fade=0.006, tail=0.08):
    y = x[int(a * RATE) : int(b * RATE)].copy()
    n, m = max(1, int(fade * RATE)), min(len(y) // 2, int(tail * RATE))
    y[:n] *= np.linspace(0, 1, n)
    y[-m:] *= np.linspace(1, 0, m) ** 1.6
    return y


def hits(x, count, long, gap=0.16, before=0.008):
    """The loudest separate knocks in a recording."""
    w = int(0.01 * RATE)
    e = np.sqrt(np.maximum(0, fftconvolve(x**2, np.ones(w) / w, "same")))
    rise = np.maximum(0, e - np.roll(e, 2 * w))
    out, rise = [], rise.copy()
    for _ in range(count):
        i = int(np.argmax(rise))
        a = max(0, i - 2 * w - int(before * RATE))
        out.append((a / RATE, a / RATE + long))
        rise[max(0, i - int(max(gap, long * 0.8) * RATE)) : i + int(max(gap, long * 0.8) * RATE)] = 0
    return [cut(x, a, b, 0.002, long * 0.4) for a, b in out]


def mix(*parts):
    """(sound, gain, start seconds) laid over each other."""
    n = max(int(s * RATE) + len(x) for x, _, s in parts)
    y = np.zeros(n)
    for x, g, s in parts:
        i = int(s * RATE)
        y[i : i + len(x)] += x * g
    return y


def even(x, window=0.6, k=0.7):
    n = int(window * RATE)
    e = np.sqrt(np.maximum(0, fftconvolve(x**2, np.hanning(n) / np.hanning(n).sum(), "same"))) + 1e-4
    return x * (e.mean() / e) ** k


def loop(x, seconds, cross=0.6):
    n, c = int(seconds * RATE), int(cross * RATE)
    x = np.tile(x, int(np.ceil((n + c) / len(x)))) if len(x) < n + c else x
    y = x[: n + c].copy()
    t = np.linspace(0, np.pi / 2, c)
    y[:c] = y[:c] * np.sin(t) + y[n : n + c] * np.cos(t)
    return y[:n]


def scatter(bits, seconds, each_second, lo=0.8, hi=1.2):
    """Many small sounds thrown together, going round without a seam."""
    n = int(seconds * RATE)
    y = np.zeros(n)
    for _ in range(int(seconds * each_second)):
        b = pitch(bits[rng.integers(len(bits))], rng.uniform(lo, hi)) * rng.lognormal(-0.2, 0.5)
        i = rng.integers(n)
        idx = (i + np.arange(len(b))) % n
        np.add.at(y, idx, b)
    return y


# --- Loops -------------------------------------------------------------------
diesel = rec("0967")[4 * RATE : 40 * RATE]
gravel = hits(band(rec("1117"), 200), 40, 0.22)
lime = hits(band(rec("1635"), 90), 34, 0.5)
ices = [h for n in ("2205", "2206", "2207", "2208") for h in hits(rec(n), 4, 0.3)]
gate = rec("0303")
tomb = band(rec("0580"), 60)
jack = rec("3128")
elec = rec("0184")[2 * RATE : 11 * RATE]
grind = even(np.concatenate([tomb[int(0.2 * RATE) : int(4.2 * RATE)], tomb[int(16 * RATE) : int(19 * RATE)]]), 0.3)
loops = {
    "engine": loud(band(loop(even(diesel), 7), 45, 5200), 0.16),
    "drill": loud(band(loop(even(pitch(elec, 0.42)), 6), 80, 5200), 0.12),
    "soil": loud(mix((level(scatter(gravel, 6, 34, 0.45, 0.9)), 1, 0), (level(scatter(lime, 6, 7, 0.5, 0.8)), 0.7, 0), (level(band(loop(grind, 6), 60, 500)), 0.35, 0)), 0.17),
    "stone": loud(mix((level(loop(grind, 6)), 0.8, 0), (level(scatter(lime, 6, 13, 0.7, 1.2)), 0.8, 0), (level(band(loop(even(pitch(jack, 0.7), 0.2), 6), 100, 4200)), 0.35, 0)), 0.17),
    "ice": loud(mix((level(scatter(ices, 6, 26, 0.7, 1.25)), 1, 0), (level(band(loop(grind, 6), 300, 3000)), 0.2, 0)), 0.15),
    "metal": loud(mix((level(loop(even(np.concatenate([cut(gate, 0.05, 0.75, 0.08, 0.1)] * 3 + [cut(pitch(gate, 0.8), 0.05, 0.9, 0.08, 0.1)] * 3), 0.2, 0.9), 5)), 0.6, 0), (level(loop(even(pitch(jack, 0.9), 0.2), 5)), 0.55, 0), (level(band(loop(grind, 5), 400, 5000)), 0.3, 0)), 0.14),
    "sand": loud(band(scatter([band(g, 2200) for g in gravel], 5, 130, 0.8, 1.7), 900, 9000), 0.12),
    "water": loud(band(loop(rec("0871"), 8, 1.5), 90, 9000), 0.17),
    "lava": loud(band(mix((level(loop(even(pitch(rec("0491"), 0.5)), 9, 1)), 1, 0), (level(loop(pitch(rec("0491"), 0.33), 9, 1)), 0.7, 0)), 40, 3000), 0.17),
    "cave": loud(band(loop(even(rec("2135")), 14, 2), 60, 6000), 0.09),
    "wind": loud(band(loop(even(rec("0147")[20 * RATE :], 2), 16, 2), 90, 5000), 0.13),
    "rumble": loud(band(mix((level(loop(pitch(grind, 0.35), 8, 1)), 1, 0), (level(scatter([pitch(rec("1806"), 0.5)], 8, 3, 0.5, 0.9)), 0.8, 0)), 32, 420), 0.2),
}

# --- One at a time --------------------------------------------------------------
anvil = rec("3589")
rings = hits(anvil, 6, 0.9)
bar = [cut(rec("1771"), 0, 0.95), cut(rec("1776"), 0, 1.6)]
stones = rec("1022")
rock = hits(stones, 6, 0.9, 0.5)
bang = mix((level(rec("1808")), 1, 0), (level(pitch(rec("1806"), 0.45)), 0.9, 0.01), (level(pitch(cut(rec("1808"), 0, 0.33), 0.25)), 0.8, 0.0))
z = {n: band(rec(n), 70) for n in ("2106", "2107", "2109", "2110", "2111", "2112")}
hiss = rec("3011")


def beast(x, k, body=0.55):
    """A throat the size of a cart: the voice slowed, with an even deeper one under it."""
    return band(mix((level(pitch(x, k)), 1, 0), (level(band(pitch(x, k * body), 40, 900)), 0.7, 0.01)), 45, 5000)


bits = {}
for i in range(3):
    # A hammer on a pipe: the anvil's ring, shortened, over a dull body.
    bits[f"knock{i}"] = level(cut(mix((level(pitch(rings[i], 0.62)), 1, 0), (level(band(pitch(rock[i], 0.8), 80, 700)), 0.5, 0)), 0, 0.62, 0.001, 0.4), 0.9)
    bits[f"bump{i}"] = level(mix((level(band(pitch(rock[i], 0.7), 50, 1800)), 1, 0), (level(cut(bar[i % 2], 0, 0.4)), 0.22, 0)), 0.9)
    bits[f"stones{i}"] = level(cut(mix(*[(pitch(lime[(i * 5 + j) % len(lime)], rng.uniform(0.6, 1)), 0.9 - j * 0.08, j * 0.07 + rng.uniform(0, 0.05)) for j in range(9)]), 0, 1.0, 0.002, 0.5), 0.85)
for i in range(2):
    bits[f"bite{i}"] = level(mix((level(pitch(lime[i + 9], 0.65)), 1, 0), (level(cut(pitch(gate, 0.7), 0.1, 0.5)), 0.4, 0.01)), 0.85)
    bits[f"soft{i}"] = level(mix(*[(pitch(gravel[i * 6 + j], 0.5), 0.9 - 0.1 * j, 0.035 * j) for j in range(5)]), 0.75)
    bits[f"clang{i}"] = level(mix((level(bar[i]), 1, 0), (level(pitch(rings[3 + i], 0.5)), 0.6, 0.005)), 0.85)
    bits[f"thud{i}"] = level(mix((level(band(pitch(rock[3 + i], 0.45), 40, 1400)), 1, 0), (level(pitch(lime[i + 20], 0.5)), 0.5, 0.03)), 0.95)
    bits[f"squelch{i}"] = level(band(cut(pitch(rec("0150"), 0.55 + 0.12 * i), 6.2 + i * 5, 6.8 + i * 5, 0.02, 0.2), 70, 4500), 0.75)
    bits[f"freeze{i}"] = level(mix(*[(pitch(ices[(i * 7 + j) % len(ices)], rng.uniform(0.7, 1.2)), 0.9 - 0.08 * j, j * 0.045) for j in range(9)]), 0.8)
bits["splash0"] = level(cut(rec("1519"), 0.0, 1.5, 0.004, 0.7), 0.9)
bits["splash1"] = level(cut(rec("1520"), 0.0, 1.5, 0.004, 0.8), 0.9)
bits["vent"] = level(cut(hiss, 0.7, 2.75, 0.02, 0.9), 0.8)
bits["steam"] = level(cut(band(hiss, 700), 1.1, 1.9, 0.05, 0.5), 0.55)
bits["sizzle"] = level(cut(band(rec("0227"), 1200), 0.4, 1.3, 0.02, 0.5), 0.6)
bits["hiss"] = level(cut(hiss, 0.5, 2.0, 0.1, 0.25) * np.linspace(0.35, 1, int(1.5 * RATE)), 0.8)
bits["boom"] = level(np.tanh(cut(mix((bang, 1, 0), (level(cut(stones, 6.5, 9, 0.01, 1.4)), 0.4, 0.35)), 0, 2.8, 0.001, 1.6) * 1.5), 0.97)
bits["groan"] = level(cut(band(pitch(even(tomb[int(7 * RATE) : int(10 * RATE)]), 0.62), 45, 3200), 0, 3.0, 0.4, 0.7), 0.9)
bits["fall"] = level(np.tanh(mix((level(bang[: int(1.2 * RATE)]), 0.6, 0.0), *[(level(pitch(rock[j % 6], rng.uniform(0.4, 0.8))), rng.uniform(0.4, 0.9), rng.uniform(0, 1.5)) for j in range(14)], (bits["stones0"], 0.6, 0.9), (bits["stones1"], 0.6, 1.4), (bits["stones2"], 0.5, 1.9)) * 1.2)[: int(3.4 * RATE)], 0.95)
bits["roar_wake"] = level(cut(beast(z["2110"][: int(2.2 * RATE)], 0.62), 0, 2.6, 0.05, 0.8), 0.9)
bits["roar_hunt"] = level(cut(beast(z["2109"][int(0.1 * RATE) : int(2.6 * RATE)], 0.7), 0, 2.8, 0.03, 0.8), 0.95)
bits["roar_wind"] = level(cut(beast(z["2112"][: int(0.9 * RATE)], 0.78) * 1.0, 0, 1.1, 0.03, 0.25), 0.95)
bits["roar_hurt"] = level(cut(beast(z["2111"], 0.6), 0, 1.7, 0.01, 0.7), 0.9)
bits["sniff"] = level(cut(band(pitch(z["2107"][int(4.9 * RATE) : int(6.6 * RATE)], 0.75), 90, 3800), 0, 1.7, 0.06, 0.5), 0.7)
bits["chomp"] = level(np.tanh(mix((level(beast(z["2112"][: int(0.5 * RATE)], 0.7)), 0.7, 0), (level(bar[0]), 0.8, 0.05), (bits["bite0"], 0.8, 0.04)) * 1.2), 0.95)
whoosh = rec("1800")
bits["hookfire"] = level(mix((level(cut(whoosh, 0.3, 0.8)), 0.8, 0), (level(cut(rec("1808"), 0, 0.12)), 0.35, 0), (level(cut(rec("0359"), 1.4, 1.9)), 0.3, 0.05)), 0.8)
bits["hookhit"] = level(cut(mix((level(pitch(rings[5], 1.25)), 1, 0), (rock[1] / np.abs(rock[1]).max(), 0.5, 0)), 0, 0.5, 0.001, 0.35), 0.8)
bits["reel"] = level(cut(rec("1133"), 6, 7.1, 0.03, 0.3), 0.55)
bits["tow"] = level(cut(mix((level(cut(rec("1133"), 9, 10.8, 0.05, 0.4)), 0.7, 0.05), (level(cut(rec("0359"), 1.3, 3.2)), 0.8, 0)), 0, 1.6, 0.01, 0.5), 0.8)
bits["ping"] = level(cut(band(mix((level(pitch(rings[0], 1.9)), 0.6, 0), (level(pitch(rings[2], 0.95)), 0.5, 0)), 500, 5200), 0, 0.85, 0.004, 0.6), 0.7)
bits["glob"] = level(mix((level(cut(whoosh, 0.35, 0.7)), 0.7, 0), (level(ices[2]), 0.7, 0.02)), 0.7)
bits["bubble"] = level(cut(rec("0150"), 16.2, 16.9, 0.01, 0.3), 0.6)
bits["ember"] = level(mix((level(cut(band(hiss, 900), 0.8, 1.15, 0.01, 0.2)), 0.4, 0), (level(cut(pitch(rings[1], 1.6), 0, 0.5, 0.002, 0.35)), 0.7, 0.03)), 0.7)
bits["find"] = level(mix(*[(level(cut(pitch(rings[j], k), 0, 0.7, 0.002, 0.5)), 0.8, t) for j, k, t in ((0, 1.35, 0), (0, 1.7, 0.12), (0, 2.02, 0.25))]), 0.65)
bits["lamp"] = level(mix((level(cut(rec("0359"), 1.5, 1.75)), 0.4, 0), (level(cut(pitch(rings[4], 0.8), 0, 0.8, 0.002, 0.6)), 0.7, 0.08), (level(cut(band(hiss, 900), 0.8, 1.3, 0.05, 0.3)), 0.25, 0.1)), 0.7)
bits["hatch"] = level(mix((level(bar[1]), 0.8, 0.0), (level(pitch(rock[2], 0.8)), 0.5, 0.0), (level(cut(gate, 0.05, 0.6)), 0.3, 0.25)), 0.8)
bits["tick"] = level(cut(pitch(rings[3], 1.5), 0, 0.09, 0.001, 0.07), 0.5)
beat = level(rec("0244"))
bits["heart"] = level(np.tanh(mix((pitch(beat, 0.7), 1, 0), (level(band(pitch(rock[4], 0.4), 40, 600)), 0.4, 0.02)) * 1.3)[: int(1.1 * RATE)], 0.95)
bits["horn"] = level(cut(pitch(rec("3321"), 0.62), 0.1, 4.6, 0.05, 1.2), 0.8)

# A phone's speaker has no bottom: give the big ones something in the middle, and body to the spiky ones.
bits["boom"] = level(np.tanh(mix((bits["boom"], 1, 0), (level(band(pitch(rec("1808"), 0.6), 350, 2600)), 0.8, 0), (bits["fall"][: int(1.6 * RATE)], 0.45, 0.12))[: int(2.8 * RATE)] * 1.6), 0.97)
bits["heart"] = level(mix((bits["heart"], 1, 0), (level(band(pitch(rock[4], 0.7), 320, 1100))[: int(0.4 * RATE)], 0.3, 0.0)), 0.95)
for n, k in {"bump": 5, "thud": 4, "soft": 3, "clang": 2.5, "splash": 4, "bite": 2, "hatch": 2.5, "squelch": 2.5}.items():
    for m in [b for b in bits if b.startswith(n)]:
        bits[m] = level(np.tanh(level(bits[m], 1) * k), np.abs(bits[m]).max() * 0.92)

OUT.mkdir(parents=True, exist_ok=True)
gap = np.zeros(int(0.06 * RATE))
sheet, at, table = [np.zeros(int(0.05 * RATE))], 0.05, {}
for name, x in bits.items():
    m = int(0.004 * RATE)
    x = x.copy()
    x[-m:] *= np.linspace(1, 0, m)
    table[name] = (round(at, 3), round(len(x) / RATE, 3))
    sheet += [x, gap]
    at += (len(x) + len(gap)) / RATE


def save(path, x, q=0.6):
    sf.write(path, np.clip(x, -1, 1), RATE, format="MP3", bitrate_mode="VARIABLE", compression_level=q)


save(OUT / "bits.mp3", np.concatenate(sheet), 0.5)
for name, x in loops.items():
    save(OUT / f"{name}.mp3", x, 0.72)
ts = "/** Where each sound sits in bits.mp3: start and length in seconds. Written by scripts/art/burrowbound/sounds.py. */\nexport const BITS = {\n"
ts += "".join(f"  {n}: [{a}, {d}],\n" for n, (a, d) in table.items()) + "} as const;\n"
(WEB / "src/app/burrowbound/sound-bits.ts").write_text(ts)
total = 0
for f in sorted(OUT.iterdir()):
    total += f.stat().st_size
print("total", total // 1024, "kB", len(bits), "bits", round(at, 1), "s")
for name, x in {**loops, **bits}.items():
    # What a phone's speaker leaves of it: almost nothing below 300 Hz.
    p = band(x, 300) if len(x) > 200 else x
    print(f"{name:10} {len(x) / RATE:5.2f}s peak {np.abs(x).max():.2f} rms {np.sqrt((x**2).mean()):.3f} on a phone {np.sqrt((p**2).mean()):.3f}")
if PREVIEW:
    PREVIEW.mkdir(parents=True, exist_ok=True)
    for name, x in {**loops, **bits}.items():
        save(PREVIEW / f"{name}.mp3", x)
    # A minute as it might be played: drive, soil, stone, a break-through, water, the digger, a bang.
    L = lambda n, a, b, g: (cut(np.tile(loops[n], 12), 0, b - a, 0.25, 0.4), g, a)
    B = lambda n, t, g=1.0: (bits[n], g, t)
    show = mix(L("engine", 0, 58, 0.24), L("cave", 0, 58, 0.2), L("drill", 2, 24, 0.16), L("soil", 3, 9, 0.45), B("knock0", 0.5, 0.6), B("knock1", 0.81, 0.6), B("knock2", 1.1, 0.6), B("knock0", 1.43, 0.55), B("knock1", 1.7, 0.5),
               B("bite0", 9, 0.7), L("stone", 9.1, 17, 0.45), B("stones0", 17, 0.75), B("bump1", 18.6, 0.9), B("find", 20, 0.6), B("splash0", 23, 0.8), L("water", 23, 33, 0.6), B("vent", 30, 0.8), B("sniff", 34, 0.9), B("roar_hunt", 36.4, 1),
               L("drill", 37, 50, 0.2), L("stone", 38, 44, 0.5), B("roar_wind", 43.6, 1), B("chomp", 44.7, 1), B("groan", 46, 1), B("fall", 48.8, 1), B("hiss", 53, 0.9), B("boom", 54.6, 1))
    save(PREVIEW / "a-minute-of-play.mp3", np.tanh(show * 0.9))
    save(PREVIEW / "a-minute-of-play-on-a-phone.mp3", np.tanh(band(show, 320) * 1.2))

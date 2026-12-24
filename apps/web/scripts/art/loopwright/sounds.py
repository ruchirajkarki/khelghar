"""Half a Coaster's sounds, cut from CC0 field recordings on freesound.org.

  python sounds.py get <folder>          fetch the previews; stops if any page doesn't say CC0
  python sounds.py look <folder>         loudness of each recording, second by second
  python sounds.py cut <folder> <out>    write the loops, effects.mp3 and its table

Needs numpy, scipy, soundfile, and ffmpeg on the PATH.
"""

import json
import re
import subprocess
import sys
import time
import urllib.request

import numpy as np
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, sosfilt, sosfiltfilt

SOURCES = {
    "ratchet": 171510, "coaster": 535910, "onboard": 588642, "wheels": 438768, "park": 486175, "park2": 98181,
    "girl": 575675, "scream": 360465, "joy": 801291, "man": 557125, "woohoo": 468898, "kid": 620397, "laugh": 434108, "yawn": 447460,
    "gasp": 480774, "cheer": 480725, "clap": 738152, "carwind": 439242, "harbour": 208074, "storm": 616222, "thunder": 796529,
    "factory": 790753, "press": 866648, "desert": 675710, "steam": 470646, "whistle": 870876, "highwind": 575268, "rocket": 803852,
    "fireworks": 212671, "generator": 367176, "night": 425425, "burner": 778358, "hammer": 662889, "iron": 371353, "wrench": 349398,
    "crash": 717566, "splash": 560886, "bell": 582523, "tick": 543692,
}
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/120"}
R = 44100


def fetch(u):
    for _ in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read()
        except Exception:
            time.sleep(3)
    raise SystemExit(f"could not get {u}")


def get(folder):
    names = {}
    for k, i in SOURCES.items():
        page = fetch(f"https://freesound.org/s/{i}/").decode()
        if "creativecommons.org/publicdomain/zero" not in page:
            raise SystemExit(f"{k} {i} is not CC0")
        mp3 = re.search(r'data-mp3="([^"]+)"', page)[1].replace("-lq.mp3", "-hq.mp3")
        names[k] = [i, re.search(rf"/people/([^/\"]+)/sounds/{i}/", page)[1], re.search(r"<title>(.*?)</title>", page, re.S)[1].strip()]
        open(f"{folder}/{k}.mp3", "wb").write(fetch(mp3))
        print(k, *names[k], flush=True)
        time.sleep(1)
    json.dump(names, open(f"{folder}/names.json", "w"), indent=1)


def load(folder, k):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{folder}/{k}.mp3", "-ac", "1", "-ar", str(R), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def look(folder):
    for k in SOURCES:
        x = load(folder, k)
        n = R // 2 if len(x) < 40 * R else R * 2
        db = [20 * np.log10(np.sqrt(np.mean(x[i : i + n] ** 2)) + 1e-6) for i in range(0, len(x), n)]
        print(k, f"{len(x) / R:.1f}s", "every", n / R, " ".join(f"{d:.0f}" for d in db[:70]), flush=True)


def band(x, lo=None, hi=None):
    if lo:
        x = sosfiltfilt(butter(2, lo, "highpass", fs=R, output="sos"), x)
    if hi:
        x = sosfiltfilt(butter(2, hi, "lowpass", fs=R, output="sos"), x)
    return x.astype(np.float32)


def level(x, db, peak=0.89):
    """Bring the loud parts to a level, holding peaks back softly."""
    n = R // 20
    e = np.sqrt(np.maximum(uniform_filter1d(x.astype(np.float64) ** 2, n), 0))
    x = x * 10 ** (db / 20) / max(np.percentile(e, 92), 1e-5)
    return np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + (peak - 0.6) * np.tanh((np.abs(x) - 0.6) / (peak - 0.6))), x).astype(np.float32)


def fade(x, a=0.004, b=0.08):
    x = x.copy()
    i, j = max(1, int(a * R)), min(len(x), max(1, int(b * R)))
    x[:i] *= np.linspace(0, 1, i)
    x[-j:] *= np.linspace(1, 0, j) ** 1.5
    return x


def loop(x, over=1.2):
    """Lay the end over the beginning so it goes round without a seam."""
    k = int(over * R)
    t = np.linspace(0, np.pi / 2, k)
    out = x[:-k].copy()
    out[:k] = out[:k] * np.sin(t) + x[-k:] * np.cos(t)
    return out


def hits(x, count, gap=0.3, long=0.6):
    """The clearest single knocks in a recording, strongest first."""
    y = np.abs(band(x, 500))
    n = R // 200
    e = np.sqrt(np.maximum(uniform_filter1d(y.astype(np.float64) ** 2, n), 0))
    rise = e - np.concatenate([np.zeros(n * 3), e[: -n * 3]])
    out = []
    # One candidate for each hundredth of a second is plenty.
    w = R // 100
    m = len(rise) // w
    best = rise[: m * w].reshape(m, w).argmax(1) + np.arange(m) * w
    for i in best[np.argsort(-rise[best])]:
        if all(abs(i - j) > gap * R for j in out) and i + long * R < len(x):
            out.append(int(i))
            if len(out) == count:
                break
    return [x[max(0, i - int(0.012 * R)) : i + int(long * R)] for i in out]


def whoosh(x, long, turn, seed):
    """Wind going past: a swell that brightens, then dulls."""
    n = int(long * R)
    x = x[seed * R : seed * R + n]
    t = np.linspace(0, 1, n)
    env = np.exp(-(((t - turn) / 0.17) ** 2))
    bright = band(x, 700) * 1.6
    dull = band(x, 120, 900)
    k = np.exp(-(((t - turn) / 0.1) ** 2))
    return ((dull * (1 - k) + bright * k) * env).astype(np.float32)


def cut(folder, out):
    X = {k: load(folder, k) for k in SOURCES}
    s = lambda k, a, b: X[k][int(a * R) : int(a * R) + int(round((b - a) * R))]
    mp3 = lambda x, name, rate: subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(R), "-ac", "1", "-i", "-", "-b:a", rate, f"{out}/{name}.mp3"], input=x.astype(np.float32).tobytes(), check=True)
    roar = loop(level(band(s("onboard", 37.5, 47), 60, 5200), -17) * 0.75 + level(band(s("wheels", 26, 35.5), 45, 700), -18) * 0.8)
    beds = {
        "roar": (roar, "80k"), "clack": (loop(level(band(s("wheels", 24, 43), 180), -18)), "64k"), "wind": (loop(level(band(s("carwind", 20, 31), 160), -18)), "64k"),
        "chain": (loop(level(band(s("ratchet", 3, 15), 200), -16), 0.4), "64k"),
        "harbour": (loop(level(band(s("harbour", 78, 108), 120), -22), 2.5), "56k"), "factory": (loop(level(band(s("factory", 14, 42), 90), -21), 2.5), "56k"), "desert": (loop(level(band(s("desert", 1, 21), 110), -22), 2.5), "48k"),
        "storm": (loop(level(band(s("storm", 72, 104), 60), -20), 2.5), "56k"), "highwind": (loop(level(band(s("highwind", 8, 34), 90), -22), 2.5), "48k"), "generator": (loop(level(band(s("generator", 4, 22), 50, 5000), -23), 2), "48k"), "night": (loop(level(band(s("night", 20, 46), 200), -24), 2.5), "48k"),
    }
    for k, (x, rate) in beds.items():
        mp3(np.clip(x, -0.95, 0.95), k, rate)
        print(f"{k:10} {len(x) / R:6.1f} s  rms {20 * np.log10(np.sqrt(np.mean(x**2))):6.1f}  phone {20 * np.log10(np.sqrt(np.mean(band(x, 350) ** 2))):6.1f}")
    fx = {}
    put = lambda name, xs, db, lo=90, a=0.004, b=0.12: fx.update({f"{name}{i}": fade(level(band(x, lo), db), a, b) for i, x in enumerate(xs)})
    put("scream", [s("park", 1.4, 4.6), s("park2", 2.0, 5.2), s("park2", 9.6, 13.2), s("girl", 0, 1.9), s("scream", 0, 1.05)], -15, 250, 0.03, 0.5)
    put("whoop", [s("joy", 0, 0.94), s("man", 0, 0.75), s("woohoo", 0.05, 1.7), s("kid", 0, 1.4), s("laugh", 4.1, 6.0)], -15, 180, 0.01, 0.2)
    put("gasp", [s("gasp", 0, 2.0), s("gasp", 24.0, 25.8), s("gasp", 14.0, 16.2)], -17, 200, 0.01, 0.35)
    put("cheer", [level(s("cheer", 62, 69), -18) * 0.8 + level(s("clap", 3.2, 10.2), -18) * 0.8], -15, 150, 0.2, 2.2)
    put("clank", hits(X["iron"], 3, 0.4, 0.45) + hits(X["hammer"], 6, 1.2, 0.4) + [X["tick"]], -15, 250, 0.001, 0.12)
    put("wrench", [s("wrench", 0, 1.0), s("wrench", 2.0, 3.4)], -17, 250)
    put("crash", hits(X["crash"], 4, 5, 1.1), -13, 120, 0.001, 0.35)
    put("fire", [s("burner", 12.55, 14.4), s("burner", 14.6, 16.6)], -15, 90, 0.02, 0.7)
    put("press", [s("press", 8.8, 10.0), s("press", 18.8, 20.0)], -16, 120, 0.01, 0.4)
    put("whoosh", [whoosh(X["carwind"], 0.9, 0.45, 3), whoosh(X["carwind"], 1.1, 0.5, 9), whoosh(X["carwind"], 0.7, 0.4, 15)], -13, 90, 0.05, 0.2)
    put("splash", [s("splash", 0.95, 2.3), s("splash", 2.95, 4.1)], -15, 150, 0.003, 0.4)
    put("bell", [s("bell", 0.45, 3.6)], -17, 200, 0.002, 1.2)
    put("thunder", [x + 5 * band(x, 260, 4000) for x in (s("thunder", 33.5, 40.5), s("thunder", 47.5, 54.5), s("thunder", 117.5, 124))], -14, 45, 0.02, 2.5)
    put("boom", hits(X["fireworks"], 4, 4, 1.8), -14, 60, 0.002, 0.9)
    put("whistle", [s("whistle", 26.6, 30.4)], -18, 200, 0.05, 0.9)
    put("rocket", [s("rocket", 0.2, 14)], -12, 40, 0.6, 5)
    sheet, table, at = [np.zeros(R // 20, np.float32)], {}, 0.05
    for k, x in fx.items():
        # Room for the few hundredths an MP3 may slip.
        table[k] = [round(at, 4), round(len(x) / R, 4)]
        sheet += [x, np.zeros(R // 16, np.float32)]
        at += len(x) / R + (R // 16) / R
        peak = np.abs(x).max()
        print(f"{k:10} {len(x) / R:5.2f} s  peak {20 * np.log10(peak):5.1f}  rms {20 * np.log10(np.sqrt(np.mean(x**2))):6.1f}  phone {20 * np.log10(np.sqrt(np.mean(band(x, 350) ** 2)) + 1e-6):6.1f}")
    mp3(np.concatenate(sheet), "effects", "96k")
    with open(f"{out}/../../../src/app/loopwright/sound-table.ts", "w") as f:
        f.write("/** Where each short sound sits in effects.mp3: start and length, seconds. Written by scripts/art/loopwright/sounds.py. */\nexport const CUTS = {\n")
        f.writelines(f"  {k}: [{a}, {b}],\n" for k, (a, b) in table.items())
        f.write("} as const;\n")


if __name__ == "__main__":
    if sys.argv[1] == "cut":
        cut(*sys.argv[2:4])
    else:
        {"get": get, "look": look}[sys.argv[1]](sys.argv[2])

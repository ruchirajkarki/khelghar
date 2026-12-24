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


if __name__ == "__main__" and sys.argv[1] in ("get", "look"):
    {"get": get, "look": look}[sys.argv[1]](sys.argv[2])

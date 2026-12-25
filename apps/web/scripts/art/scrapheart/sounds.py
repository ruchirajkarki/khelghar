"""Cuts and mixes Scrapheart's sounds from real recordings of metal, wood, springs, a piano, fire, wind and sea.
    python3 sounds.py <folder of recordings> <out folder> <preview folder>
Needs numpy, and FFMPEG pointing at ffmpeg. Sources and licences: apps/web/src/lib/credits.ts.
Only the magnet's hum, the whooshes and the heart's own voice are worked out from scratch: struck-bowl
modes and shaken filings, not oscillator beeps. Prints where each clip starts, for sounds.ts."""
import glob
import os
import subprocess
import sys

import numpy as np

SRC, OUT, PREVIEW = sys.argv[1:4]
FF = os.environ.get("FFMPEG", "ffmpeg")
SR = 44100
rng = np.random.default_rng(5)
os.makedirs(OUT, exist_ok=True)
os.makedirs(PREVIEW, exist_ok=True)


def read(path):
    f = glob.glob(os.path.join(SRC, path))[0]
    r = subprocess.run([FF, "-v", "error", "-i", f, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.float32).astype(np.float64)


def write(path, x, rate="96k"):
    x = np.clip(x, -0.98, 0.98).astype(np.float32)
    subprocess.run([FF, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-b:a", rate, path], input=x.tobytes(), check=True)


def band(x, lo=None, hi=None, soft=0.25):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR) + 1e-9
    g = np.ones_like(f)
    if lo:
        g *= 1 / (1 + (lo / f) ** 4)
    if hi:
        g *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * g, len(x))


def pitch(x, k):
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), x)


def trim(x, dur, lead=0.003):
    n = 220
    e = np.sqrt(np.convolve(x * x, np.ones(n) / n, "same"))
    on = max(0, int(np.argmax(e > e.max() * 0.12)) - int(lead * SR))
    x = x[on:on + int(dur * SR)].copy()
    k = min(len(x), int(0.35 * dur * SR) + 1)
    x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    x[:60] *= np.linspace(0, 1, 60)
    return x


def mix(*layers):
    n = max(len(x) + int(at * SR) for x, _, at in layers)
    out = np.zeros(n)
    for x, g, at in layers:
        i = int(at * SR)
        out[i:i + len(x)] += x / (np.abs(x).max() + 1e-9) * g
    return out


def level(x, target=0.2, peak=0.92):
    """Same loudness for every hit, by its loudest tenth of a second."""
    n = int(0.1 * SR)
    p = np.convolve(x * x, np.ones(n) / n, "same") if len(x) > n else x * x
    x = x * target / (np.sqrt(p.max()) + 1e-9)
    # Round off peaks rather than clip them.
    return np.tanh(x / peak * 1.05) * peak


def cut(f, dur, k=1.0, lo=60, hi=None):
    return trim(band(pitch(read(f), k), lo, hi), dur)


def bowl(f0, dur, bend=0.0, wob=5.5, bright=0.5, attack=0.03):
    """A struck, singing metal bowl: slightly split modes that beat against each other."""
    t = np.arange(int(dur * SR)) / SR
    glide = f0 * (1 + bend * (1 - np.exp(-t * 7)))
    ph = 2 * np.pi * np.cumsum(glide) / SR
    x = np.zeros_like(t)
    for r, a, d in ((1, 1, 1.0), (2.71, 0.5 * bright, 0.6), (5.15, 0.28 * bright, 0.36), (8.2, 0.12 * bright, 0.2)):
        for s in (0.9985, 1.0017):
            x += a * np.sin(ph * r * s + rng.random() * 6) * np.exp(-t / (d * dur * 0.45))
    x *= 1 + 0.18 * np.sin(2 * np.pi * wob * t)
    x *= np.minimum(1, t / attack)
    # A little breath of filings on top.
    n = band(rng.standard_normal(len(t)), 2500, 7000) * (np.abs(rng.standard_normal(len(t))) > 2.2)
    x += 0.35 * n * np.exp(-t * 9)
    return trim(x, dur)


def whoosh(dur, lo, hi, grit=0.0):
    t = np.linspace(0, 1, int(dur * SR))
    n = rng.standard_normal(len(t))
    env = np.sin(np.pi * t ** 0.7) ** 2
    k = 6
    out = np.zeros(len(t))
    for i in range(k):
        c = lo * (hi / lo) ** (i / (k - 1))
        w = np.exp(-((np.log(c / lo) / np.log(hi / lo) - np.sin(np.pi * t)) ** 2) * 9)
        out += band(n, c * 0.8, c * 1.25) * w
    out *= env
    if grit:
        g = read("m27/*/metal_grit_01*")
        g = g[: len(out)] if len(g) >= len(out) else np.pad(g, (0, len(out) - len(g)))
        out = out / np.abs(out).max() + grit * band(g, 900, 8000) / (np.abs(g).max() + 1e-9) * env
    return out


THUD = lambda k=1.0: cut("sfx100/slam_04.ogg", 0.3, k, 35)
bits = {}


def add(name, x, target=0.2):
    bits[name] = level(x, target)


# ---- What each kind of junk sounds like when it's hit
for i, (a, k) in enumerate((("wm/metal_sheet_01.ogg", 1), ("wm/metal_sheet_02.ogg", 0.95), ("wm/metal_sheet_04.ogg", 0.9), ("wm/metal_sheet_05.ogg", 1), ("m27/*/dull_metal_collision_03*", 1))):
    add(f"sheet{i}", mix((cut(a, 0.55, k, 90), 1, 0), (THUD(0.9 + 0.08 * i), 0.75, 0)))
for i, (a, k) in enumerate((("10", 0.8), ("16", 0.75), ("2", 0.8), ("25", 0.7), ("33", 0.62))):
    add(f"iron{i}", mix((cut(f"pans/*#{a}.wav", 0.8, k, 80), 1, 0), (cut("sfx100/metal_09.ogg", 0.4, 0.85 + 0.06 * i, 60), 0.6, 0), (THUD(0.8), 0.7, 0)))
for i, a in enumerate(("sfx100/metal_10.ogg", "sfx100/metal_05.ogg", "sfx100/gong_02.ogg")):
    add(f"hollow{i}", mix((cut(a, 0.6, 0.9, 80), 1, 0), (THUD(1.05), 0.5, 0)))
for i, a in enumerate(("wood_hit_01", "wood_hit_03", "wood_hit_05", "wood_hit_08")):
    add(f"wood{i}", mix((cut(f"wm/{a}.ogg", 0.45, 0.9, 70), 1, 0), (THUD(1.1), 0.5, 0)))
for i, a in enumerate(("sfx100/hit_03.ogg", "sfx100/other_07.ogg")):
    add(f"rubber{i}", mix((cut(a, 0.35, 0.85, 45, 1800), 1, 0), (THUD(0.75), 0.8, 0)))
for i, a in enumerate(("wm/metal_spring_01.ogg", "sfx100/spring_07.ogg", "sfx100/spring_02.ogg")):
    add(f"spring{i}", mix((cut(a, 0.7, 0.9, 80), 1, 0), (THUD(1), 0.4, 0)))
for i, a in enumerate(("sfx100/glass_04.ogg", "sfx100/glass_05.ogg")):
    add(f"glass{i}", mix((cut(a, 0.7, 0.9, 200), 1, 0), (cut("wm/metal_sheet_03.ogg", 0.4, 1, 90), 0.6, 0), (THUD(1), 0.4, 0)))
for i, k in enumerate((0.62, 0.74)):
    add(f"bell{i}", mix((cut("sfx100/gong_01.ogg", 1.5, k, 80), 1, 0), (cut("pans/*#32.wav", 0.6, 0.6, 80), 0.6, 0)))

# ---- Things that happen
for i, a in enumerate(("wm/metal_close_01.ogg", "wm/hammer_02.ogg", "mi/*/metal_button_press2.wav", "wm/lock_open_01.ogg")):
    add(f"clamp{i}", mix((cut(a, 0.35, 0.95, 80), 1, 0.012), (cut("pans/*#24.wav", 0.25, 0.9 + 0.1 * i, 150), 0.5, 0), (THUD(1.25), 0.45, 0.01)), 0.17)
for i, (a, c) in enumerate((("m27/*/metal_grit_01*", "wm/metal_open_01.ogg"), ("m27/*/metal_grit_02*", "wm/metal_slam_01.ogg"), ("m27/*/wobble_04*", "wm/metal_falling_01.ogg"))):
    add(f"tear{i}", mix((cut(a, 0.6, 1.05, 150), 0.8, 0), (cut(c, 0.6, 0.95, 90), 1, 0.03), (THUD(0.85), 0.7, 0.02)), 0.22)
add("crack", mix((cut("wm/wood_breaking_01.ogg", 0.7, 0.9, 80), 1, 0), (cut("wm/wood_cracking_02.ogg", 0.4, 1, 100), 0.6, 0.02)))
add("shatter", mix((cut("sfx100/glass_05.ogg", 0.8, 0.8, 200), 0.7, 0), (cut("wm/metal_falling_02.ogg", 0.9, 1, 90), 1, 0.02)))
for i, a in enumerate(("wm/metal_falling_01.ogg", "sfx100/metal_01.ogg", "m27/*/dull_metal_collision_08*", "wm/metal_hit_03.ogg")):
    add(f"land{i}", cut(a, 0.5, 0.95, 80), 0.13)
for i, a in enumerate(("sfx100/metal_03.ogg", "sfx100/metal_06.ogg", "sfx100/metal_08.ogg", "sfx100/metal_07.ogg")):
    add(f"step{i}", cut(a, 0.24, 1.0 + 0.04 * i, 60), 0.12)
boom = mix((cut("sfx100/explosion.ogg", 1.1, 0.7, 28, 900), 1, 0), (cut("sfx100/slam_02.ogg", 0.5, 0.7, 30), 0.8, 0))
add("stomp", mix((boom, 1, 0), (cut("m27/*/dull_metal_collision_11*", 0.6, 0.6, 60), 0.5, 0)), 0.26)
add("press", mix((boom, 1, 0), (cut("wm/metal_slam_01.ogg", 0.9, 0.6, 50), 0.9, 0), (cut("m27/*/rapid_clangs_01*", 0.9, 0.7, 80), 0.6, 0.05)), 0.3)
add("wall", mix((boom, 0.8, 0), (cut("m27/*/dull_metal_collision_05*", 0.8, 0.75, 60), 1, 0), (cut("wm/metal_sheet_06.ogg", 0.7, 0.8, 80), 0.6, 0.04)), 0.28)
for i, (lo, hi, d) in enumerate(((220, 900, 0.3), (180, 700, 0.36), (140, 520, 0.46))):
    add(f"whoosh{i}", whoosh(d, lo, hi, 0.1 * i), 0.1)
add("dash", whoosh(0.28, 400, 1700, 0.25), 0.11)
add("pulse", mix((band(boom, 40, 700), 1, 0), (cut("m27/*/wobble_07*", 0.7, 1.3, 200), 0.7, 0), (whoosh(0.4, 300, 2400), 0.6, 0)), 0.2)
add("parry", mix((cut("pans/*#27.wav", 1.3, 1.15, 300), 1, 0), (cut("sfx100/gong_01.ogg", 1.3, 1.5, 200), 0.7, 0), (THUD(0.8), 0.6, 0)), 0.24)
rise = trim(read("pans/*#33.wav"), 1.1)[::-1]
add("surge", mix((rise, 0.5, 0), (boom, 1, 1.0), (bowl(330, 1.6, 0.5, 6, 0.9), 0.8, 0.9), (cut("sfx100/gong_01.ogg", 1.4, 0.75), 0.6, 1.0)), 0.24)
add("throw", mix((whoosh(0.4, 250, 1100), 1, 0), (cut("wm/metal_spring_02.ogg", 0.4, 1.1, 120), 0.5, 0)), 0.14)
add("pop", mix((cut("sfx100/spring_04.ogg", 0.4, 1, 200), 1, 0), (cut("sfx100/switch_01.ogg", 0.2, 1, 200), 0.8, 0)), 0.15)
add("ding", cut("sfx100/bell_02.ogg", 0.5, 0.8, 300), 0.12)
add("horn", mix(*[(bowl(f, 1.3, 0.02, 3, 0.7, 0.08), g, 0) for f, g in ((233, 1), (277, 0.8), (349, 0.6))]), 0.14)
add("splash", mix((cut("sfx100/splash_01.ogg", 0.7, 0.8, 80), 1, 0), (cut("sfx100/splash_02.ogg", 0.7, 0.7, 80), 0.8, 0.1)), 0.18)
add("steam", band(rng.standard_normal(int(0.9 * SR)), 1500, 8000) * np.exp(-np.linspace(0, 5, int(0.9 * SR))), 0.1)
for i in range(3):
    add(f"roar{i}", mix((cut("m27/*/wobble_0%d*" % (2 + i), 1.1, 0.5, 45), 1, 0), (cut("wm/wood_squeak_01.ogg", 0.8, 0.35, 45), 0.8, 0), (cut("loops/machine_02.ogg", 0.6, 0.6, 40), 0.6, 0)), 0.2)
add("tick", cut("wm/tools_03.ogg", 0.16, 1, 200), 0.1)

# ---- The heart: beat and voice
beat = band(cut("sfx100/slam_04.ogg", 0.3, 0.55, 30), 30, 380)
add("beat", mix((beat, 1, 0), (beat, 0.7, 0.19)), 0.16)
add("wake", mix((bowl(392, 1.0, 0.33), 1, 0), (bowl(587, 1.2, 0.12), 0.8, 0.22)), 0.13)
add("glad", mix((bowl(523, 0.6, 0.2), 1, 0), (bowl(784, 0.9, 0.1), 0.9, 0.13)), 0.12)
add("hurt", bowl(466, 0.55, -0.32, 11, 0.8, 0.008), 0.14)
add("alone", mix((bowl(349, 0.9, -0.2, 7), 1, 0), (bowl(294, 1.3, -0.12, 4), 0.8, 0.35)), 0.13)
add("out", mix((bowl(330, 1.2, -0.4, 5), 1, 0), (bowl(220, 1.8, -0.3, 3), 0.8, 0.4)), 0.14)
add("warm", mix(*[(bowl(f, 2.6, 0.02, 4.5), g, at) for f, g, at in ((262, 1, 0), (392, 0.8, 0.18), (523, 0.7, 0.36), (659, 0.6, 0.54))]), 0.14)
add("found", mix(*[(bowl(f, 1.4, 0.03, 5, 0.4), 1, at) for f, at in ((587, 0), (740, 0.16), (880, 0.32), (1175, 0.5))]), 0.12)

# ---- The piano, a little out of tune with itself
for n, f in (("C2", "C2"), ("C3", "C3"), ("C4", "C4"), ("C5", "C5"), ("G5", "G5")):
    x = trim(read(f"piano-{f}.aiff"), 1.9)
    y = pitch(x, 1.0065)
    m = min(len(x), len(y))
    add(f"piano{n}", x[:m] + 0.7 * y[:m], 0.17)

# ---- One file of clips
at, parts, where = 0.05, [np.zeros(int(0.05 * SR))], {}
for name, x in bits.items():
    where[name] = (round(at, 4), round(len(x) / SR, 3))
    parts += [x, np.zeros(int(0.06 * SR))]
    at += len(x) / SR + 0.06
    write(os.path.join(PREVIEW, f"{name}.mp3"), np.concatenate([x, np.zeros(2000)]))
write(os.path.join(OUT, "bits.mp3"), np.concatenate(parts), "88k")
print("export const BITS = {")
for k, (a, b) in where.items():
    print(f"  {k}: [{a}, {b}],")
print("} as const;")


# ---- The air in each place, and the magnet's hum: loops
def loop(x, dur, fade=0.8):
    n, f = int(dur * SR), int(fade * SR)
    while len(x) < n + f:
        x = np.concatenate([x[: -f], x[-f:] * np.linspace(1, 0, f) + x[:f] * np.linspace(0, 1, f), x[f:]])
    y = x[:n].copy()
    w = np.sin(np.linspace(0, np.pi / 2, f))
    y[:f] = y[:f] * w + x[n:n + f] * w[::-1]
    return y


def rms(x, r):
    return x * r / np.sqrt(np.mean(x * x))


wind = rms(loop(read("wind.ogg"), 11.5), 0.06)
sea = read("sea.ogg")
sea = rms(loop(band(sea[int(4 * SR):int(34 * SR)], 110, 9000), 14), 0.075)
fire = rms(loop(band(read("fire.wav")[: 14 * SR], 60), 11), 0.07)
mach = rms(loop(band(np.tile(read("loops/machine_11.ogg"), 2), 60), 9), 0.05)
clank = cut("sfx100/metal_08.ogg", 0.25, 1, 60)
chain = cut("m27/*/rapid_clangs_01*", 0.5, 1.2, 200)
for i in range(18):
    p = int((i * 0.5) * SR)
    s = clank if i % 4 else chain
    e = min(len(mach), p + len(s))
    mach[p:e] += (0.12 if i % 4 else 0.05) * s[: e - p] / np.abs(s).max()
n = rng.standard_normal(11 * SR + SR)
rumble = band(n, 45, 240) * (1 + 0.3 * np.sin(np.arange(len(n)) / SR * 2 * np.pi * 1.6))
train = rms(loop(rumble, 10.24), 0.07) + rms(loop(band(np.tile(read("loops/rolling.ogg"), 14), 100, 4000), 10.24), 0.02)
c0, c1 = cut("sfx100/metal_03.ogg", 0.2, 0.9, 60), cut("sfx100/metal_06.ogg", 0.2, 0.85, 60)
for i in range(16):
    for q, s in ((0, c0), (0.11, c1), (0.3, c0), (0.41, c1)):
        p = int((i * 0.64 + q) * SR)
        e = min(len(train), p + len(s))
        train[p:e] += 0.16 * s[: e - p] / np.abs(s).max() * (1 if q < 0.2 else 0.55)
low = rms(loop(pitch(read("wind.ogg"), 0.62), 13), 0.06)
t = np.arange(int(2.0 * SR)) / SR
hum = sum(np.sin(2 * np.pi * 50 * k * t + k) * a for k, a in ((2, 1), (4, 0.8), (6, 0.55), (8, 0.3), (12, 0.25), (18, 0.12)))
shake = band(rng.standard_normal(len(t)), 2200, 7500) * (0.4 + 0.6 * (np.sin(2 * np.pi * 25 * t) > 0.2))
shake *= np.convolve(rng.random(len(t)) > 0.9965, np.exp(-np.arange(900) / 180), "same")[: len(t)]
hum = rms(hum, 0.05) + rms(shake, 0.03)
for name, x in (("wind", wind), ("sea", sea), ("fire", fire), ("mill", mach), ("train", train), ("low", low), ("hum", hum)):
    write(os.path.join(OUT, f"{name}.mp3"), x, "64k")
    write(os.path.join(PREVIEW, f"air-{name}.mp3"), x, "64k")
# What's left on a small phone speaker, which has hardly anything under 300 Hz.
print("\nclip: loudest 0.1 s, peak, share of that loudness left on a phone speaker")
for k, x in bits.items():
    y = band(x, 330)
    q = lambda z: np.sqrt(np.convolve(z * z, np.ones(4410) / 4410, "same").max()) if len(z) > 4410 else np.sqrt(np.mean(z * z))
    print(f"  {k:9s} {q(x):.3f} {np.abs(x).max():.2f} {q(y) / q(x):.2f}")

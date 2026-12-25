"""Big Little's sounds.

Sea, gulls, splashes, wood, thuds, a cat and a steam engine are cut from the
public-domain and CC0 recordings below. The rest is worked out from the physics
of the thing: a pea rattling in a whistle, a bell's own partials, a tin body
struck, rubber squeezed, a fairground organ's pipes and their breath.

  python sounds.py <folder of recordings> <out folder> [preview folder]

All from https://commons.wikimedia.org/wiki/File:<name>
  Water over rocks as tide recedes.ogg       earthcalling, public domain
  Gull 1.ogg, Gull 2.ogg                     avphillips, public domain
  Bathtub water splashes.ogg                 gradha, public domain
  Hitting wooden pole.ogg                    stephan, public domain
  Dull thud.ogg                              gregoryweir, public domain
  Maullido de gata hembra joven.ogg          George Miquilena, CC0
  Meow of a Siamese cat - freemaster2.wav    freemaster2, CC0
  Whiskers' purr edit.ogg                    Adam Cuerden, public domain
  Cat hissing - Zabuhailo.wav                Zabuhailo, CC0
  South Australian Railways Garratt 406 starts off.ogg   SCHolar44, CC0
  Swale.ogg                                  Ksd5, CC0
"""

import json
import pathlib
import sys

import av
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, resample_poly, sosfiltfilt

R = 32000
SRC, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(44)
T = lambda s: np.arange(int(s * R)) / R


def rec(name):
    with av.open(str(SRC / name)) as box:
        st = box.streams.audio[0]
        out = []
        for f in box.decode(st):
            a = f.to_ndarray().astype(np.float64)
            if f.format.name.startswith("s16"):
                a /= 32768
            elif f.format.name.startswith("s32"):
                a /= 2**31
            if not f.format.is_planar:
                a = a.reshape(-1, len(f.layout.channels)).T
            out.append(a.mean(0))
        rate = st.codec_context.sample_rate
    g = np.gcd(R, rate)
    return resample_poly(np.concatenate(out), R // g, rate // g)


def band(x, lo=None, hi=None, order=3):
    if lo:
        x = sosfiltfilt(butter(order, lo / (R / 2), "high", output="sos"), x)
    if hi and hi < R / 2 * 0.98:
        x = sosfiltfilt(butter(order, hi / (R / 2), "low", output="sos"), x)
    return x


def env(x, a=0.004, r=0.05):
    n, m = int(a * R), int(r * R)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m) ** 1.5
    return x


def level(x, db=-16, peak=0.9):
    """Even loudness, measured where ears and phone speakers are keenest."""
    y = band(x, 300, 6000, 2)
    k = int(0.05 * R)
    e = np.sqrt(np.convolve(y**2, np.ones(k) / k, "same").max() + 1e-12)
    x = x * 10 ** (db / 20) / e
    p = np.abs(x).max()
    return x * min(1, peak / p) if p > 0 else x


def pitch(x, k):
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), x)


def ringing(f, d, a, dur, hit=0.0008):
    """Partials left ringing after a knock: frequencies, decay times, loudness."""
    t = T(dur)
    out = np.zeros_like(t)
    for q, e, g in zip(f, d, a):
        out += g * np.exp(-t / e) * np.sin(2 * np.pi * q * t + rng.uniform(0, 6.28))
    n = int(hit * R * 6)
    out[:n] += rng.normal(0, 0.5, n) * np.exp(-np.arange(n) / (hit * R)) * np.abs(out).max()
    return out


def noise(dur, lo, hi):
    return band(rng.normal(0, 1, int(dur * R)), lo, hi, 2)


def hall(x, size=0.5, wet=0.2):
    n = int(size * R)
    ir = rng.normal(0, 1, n) * np.exp(-np.arange(n) / (n * 0.22))
    ir = band(ir, 200, 5000)
    y = fftconvolve(x, ir)
    y *= np.abs(x).max() / (np.abs(y).max() + 1e-9)
    return np.pad(x, (0, n - 1)) * (1 - wet) + y * wet


# --- The whistle: air over an edge, chopped by a pea going round ------------------------


def pea(f0, f1, dur, seed):
    r = np.random.default_rng(seed)
    t = T(dur)
    k = np.clip(t / dur, 0, 1)
    f = f0 * (f1 / f0) ** (k**1.2)
    # The pea passes the slot some forty times a second, less evenly as it tires.
    rate = 44 * (1 - 0.35 * k) + band(r.normal(0, 1, len(t)), None, 14, 2) * 60
    turn = np.cumsum(rate) / R
    chop = 0.5 + 0.5 * np.tanh(3 * np.cos(2 * np.pi * turn) + 0.7)
    fm = f * (1 + 0.035 * np.cos(2 * np.pi * turn + 0.6))
    ph = 2 * np.pi * np.cumsum(fm) / R
    tone = np.sin(ph) + 0.28 * np.sin(2 * ph) + 0.1 * np.sin(3.01 * ph)
    breath = r.normal(0, 1, len(t))
    b = band(breath, f0 * 0.6, min(14000, f0 * 2.6), 2)
    x = (tone * 0.75 + b * 0.75) * (0.3 + 0.7 * chop)
    return hall(env(x, 0.012, dur * 0.35), 0.35, 0.16)


def body(x):
    """A thud a phone can still make: the weight's overtones, folded up out of the bass."""
    low = band(x, None, 240, 2)
    up = band(np.tanh(7 * low / (np.abs(low).max() + 1e-9)), 300, 1500, 2)
    return (x - 0.72 * low) + up * np.abs(low).max() * 0.85


E = {}


def put(name, takes, db=-16):
    if name in ("land", "stomp", "slam", "bounce", "pop"):
        takes = [body(x) for x in takes]
    E[name] = [level(band(x, 60), db) for x in takes]


put("grow", [pea(2500, 1500, 0.42, s) for s in (1, 2, 3)], -17)
put("shrink", [pea(1900, 3300, 0.36, s) for s in (4, 5, 6)], -18)
put("nogo", [np.concatenate([pea(2300, 2200, 0.09, 7), pea(1800, 1500, 0.16, 8)])], -19)
# Swelling and dwindling: cloth, air and a stretch.
for name, a, b in (("swell", 90, 300), ("dwindle", 700, 160)):
    t = T(0.34)
    k = t / t[-1]
    f = a * (b / a) ** k
    air = noise(0.34, 200, 3500) * np.sin(np.pi * k) ** 1.5
    rub = np.sin(2 * np.pi * np.cumsum(f) / R + 1.6 * np.sin(2 * np.pi * np.cumsum(f * 0.5) / R)) * np.sin(np.pi * k) ** 0.7
    put(name, [env(air * 0.5 + rub * 0.5)], -20)

# --- Feet ----------------------------------------------------------------------------------

pole = rec("Hitting_wooden_pole.ogg")
thud = rec("Dull_thud.ogg")
splash = rec("Bathtub_water_splashes.ogg")


def hits(x, gap=0.18, floor=0.12):
    """Where a recording is struck."""
    e = np.convolve(np.abs(x), np.ones(160) / 160, "same")
    e /= e.max()
    out, last = [], -R
    for i in np.where(e > floor)[0]:
        if i - last > gap * R:
            out.append(i)
            last = i
        elif e[i] > 0.6 * floor:
            last = max(last, i - int(gap * R * 0.8))
    return out


def grit(dur, n, lo, hi, decay, seed):
    r = np.random.default_rng(seed)
    x = np.zeros(int(dur * R))
    for _ in range(n):
        at = int(min(dur * 0.8, r.exponential(decay)) * R)
        f = np.exp(r.uniform(np.log(lo), np.log(hi)))
        L = min(len(x) - at, int(0.012 * R))
        if L > 20:
            t = np.arange(L) / R
            x[at : at + L] += r.uniform(0.2, 1) * np.sin(2 * np.pi * f * t + r.uniform(0, 6)) * np.exp(-t * f / 9)
    return x


put("stone", [env(grit(0.14, 26, 900, 6000, 0.012, s) * 0.5 + ringing([210 + s * 14, 430, 950], [0.018, 0.012, 0.007], [1, 0.6, 0.4], 0.14), 0.001, 0.05) for s in range(5)], -22)
ps = hits(pole)
put("wood", [env(pole[i - 60 : i - 60 + int(0.17 * R)], 0.001, 0.08) for i in ps[:5]], -20)
put("grass", [env(grit(0.22, 120, 1800, 9000, 0.05, 20 + s), 0.004, 0.09) for s in range(4)], -24)
put("sand", [env(grit(0.24, 260, 1200, 6500, 0.06, 30 + s), 0.006, 0.1) for s in range(4)], -23)
put("cloth", [env(noise(0.2, 900, 5200) * np.abs(noise(0.2, 6, 40)) * np.hanning(int(0.2 * R)), 0.01, 0.08) for s in range(3)], -25)
sp = hits(splash, 0.5, 0.2)
put("splash", [env(splash[i - 900 : i - 900 + int(0.8 * R)], 0.004, 0.35) for i in sp[1:5]], -17)
put("wade", [env(band(splash[i - 400 : i - 400 + int(0.4 * R)], 200, 5000), 0.01, 0.2) for i in sp[5:9]], -22)
put("land", [env(np.pad(thud, (0, 2000))[: int(0.3 * R)] * 1.0 + ringing([95 + 9 * s, 180, 330], [0.05, 0.03, 0.02], [1, 0.6, 0.3], 0.3)[: int(0.3 * R)], 0.001, 0.14) for s in range(3)], -18)
# A giant's foot: the ground, then everything on it that rattles.
boom = []
for s in range(3):
    t = T(0.9)
    b = np.sin(2 * np.pi * np.cumsum(70 * np.exp(-t * 5) + 38) / R) * np.exp(-t * 6)
    b2 = band(np.tanh(b * 3), 90, 900)
    rattle = grit(0.9, 90, 700, 4200, 0.16, 50 + s)
    boom.append(env(b * 0.8 + b2 * 0.8 + rattle * 0.25 + np.pad(thud, (0, R))[: len(t)] * 0.7, 0.002, 0.4))
put("stomp", boom, -15)
put("slam", [env(np.concatenate([x, np.zeros(R // 4)]) + np.pad(noise(0.7, 150, 2400) * np.exp(-T(0.7) * 7), (0, len(x) + R // 4 - int(0.7 * R))) * 0.35, 0.001, 0.4) for x in boom[:2]], -14)

# --- Tin, brass, rubber, paper -----------------------------------------------------------------


def tin(f, dur, seed):
    r = np.random.default_rng(seed)
    p = np.array([1, 1.58, 2.24, 2.87, 3.46, 4.71, 5.9, 7.3])
    return ringing(f * p * r.uniform(0.98, 1.02, 8), dur * r.uniform(0.12, 0.4, 8) / p**0.4, 1 / p**0.6, dur)


put("clang", [env(tin(f, 0.9, i), 0.001, 0.4) for i, f in enumerate((310, 350, 280))], -16)
put("tick", [env(tin(1400 + 170 * i, 0.07, 9 + i), 0.0006, 0.03) for i in range(4)], -24)
put("knock", [hall(env(tin(230, 0.5, 21) + np.pad(thud, (0, R))[: int(0.5 * R)], 0.001, 0.25), 0.3, 0.15)], -15)
n = 14
wind = np.zeros(int(0.74 * R))
for i in range(n):
    a = int((0.02 + 0.72 * (i / n) ** 0.8) * R)
    c = tin(900 + 40 * i, 0.05, i)
    wind[a : a + len(c)] += c[: len(wind) - a] * (0.5 + 0.5 * i / n)
put("windup", [env(wind, 0.002, 0.05)], -20)
put("button", [ringing(np.array([2100, 3350, 5200, 6900]) * k, [0.16, 0.11, 0.07, 0.05], [1, 0.7, 0.5, 0.25], 0.4) + np.pad(ringing(np.array([2800, 4400, 6100]) * k, [0.2, 0.12, 0.07], [0.9, 0.6, 0.3], 0.33), (int(0.07 * R), 0))[: int(0.4 * R)] for k in (1, 1.06, 0.95)], -20)
put("hoop", [ringing(np.array([1240, 2480, 3730, 5010]) * k, [0.4, 0.25, 0.14, 0.09], [1, 0.4, 0.3, 0.15], 0.8) for k in (1, 1.122, 1.26, 1.335, 1.5)], -21)
bell = ringing(np.array([0.5, 1, 1.183, 1.506, 2, 2.514, 2.662, 3.011, 4.166, 5.43]) * 392, np.array([4.2, 3.0, 2.4, 1.8, 1.7, 1.1, 1.0, 0.8, 0.5, 0.3]), [0.6, 0.7, 0.6, 0.35, 1, 0.35, 0.3, 0.45, 0.35, 0.2], 4.2, 0.0015)
put("bell", [hall(env(bell, 0.001, 1.4), 0.9, 0.2)], -14)
put("key", [np.concatenate([tin(1900, 0.09, 1), tin(2300, 0.12, 2), tin(1700, 0.3, 3)])], -20)
q = T(0.5)
sq = np.sin(2 * np.pi * np.cumsum(620 + 520 * np.sin(np.pi * np.clip(q / 0.24, 0, 1)) - 260 * (q > 0.27)) / R)
reed = np.tanh(4 * sq + 1.2) - np.tanh(1.2)
quack = lambda k: env(pitch(band(reed * (np.sin(np.pi * np.clip(q / 0.24, 0, 1)) + 0.7 * np.sin(np.pi * np.clip((q - 0.29) / 0.18, 0, 1))) + noise(0.5, 1500, 6000) * 0.12, 350, 7000), k), 0.004, 0.06)
put("squeak", [quack(k) for k in (1, 1.15, 0.85)], -17)
put("bigquack", [hall(quack(k), 0.7, 0.25) for k in (0.42, 0.36)], -14)
put("bounce", [env(np.sin(2 * np.pi * np.cumsum(150 + 260 * T(0.24) / 0.24) / R) * np.exp(-T(0.24) * 9) + noise(0.24, 400, 2500) * np.exp(-T(0.24) * 40) * 0.4, 0.001, 0.08)], -19)
put("paper", [env(grit(0.3, 160, 1500, 9000, 0.09, 70 + s), 0.002, 0.12) for s in range(2)], -22)
put("whoosh", [env(noise(0.5, 250 * k, 2600 * k) * np.sin(np.pi * T(0.5) / 0.5) ** 2.2, 0.02, 0.15) for k in (1, 1.3, 0.75)], -20)
put("pop", [env(ringing([240 * k, 520 * k], [0.03, 0.02], [1, 0.5], 0.14) + noise(0.14, 700, 5000) * np.exp(-T(0.14) * 60) * 0.6, 0.0008, 0.05) for k in (1, 1.3)], -18)
put("tumble", [env(sum(np.roll(np.pad(pole[i - 40 : i + int(0.1 * R)], (0, int(0.4 * R))), int(o * R)) for i, o in zip(ps[:4], (0, 0.09, 0.2, 0.33))), 0.002, 0.1)], -18)
put("creak", [env(np.tanh(3 * np.sin(2 * np.pi * np.cumsum(70 + 50 * T(0.7) + 18 * noise(0.7, 2, 9)) / R)) * noise(0.7, 500, 2600) * 0.6, 0.03, 0.2)], -21)
put("tap", [env(pole[ps[k] - 40 : ps[k] + int(0.06 * R)], 0.001, 0.03) for k in (1, 2)], -24)

# --- Creatures ----------------------------------------------------------------------------------

siam, young = rec("Meow_of_a_Siamese_cat_-_freemaster2.wav"), rec("Maullido_de_gata_hembra_joven.ogg")
put("meow", [env(siam, 0.01, 0.1), env(young, 0.01, 0.1), env(pitch(siam, 1.12), 0.01, 0.1)], -18)
hiss = rec("Cat_hissing_-_Zabuhailo.wav")
i = int(np.argmax(np.convolve(np.abs(hiss), np.ones(R // 5), "same")))
put("hiss", [env(hiss[max(0, i - R // 3) : i + R // 2], 0.02, 0.2)], -18)
purr = rec("Whiskers'_purr_edit.ogg")
put("purr", [env(purr[R : 4 * R], 0.1, 0.4)], -22)
for k, f in enumerate(("Gull_1.ogg", "Gull_2.ogg")):
    g = band(rec(f), 500)
    h = hits(g, 0.5, 0.25)
    put(f"gull{k}", [env(g[max(0, i - 2000) : i + int(1.1 * R)], 0.02, 0.3) for i in h[:2]], -21)
crow = T(0.9)
fc = 520 + 420 * np.sin(np.pi * np.clip((crow - 0.1) / 0.55, 0, 1)) - 200 * (crow > 0.66)
put("crow", [env(np.tanh(2.5 * np.sin(2 * np.pi * np.cumsum(fc) / R + 2.2 * np.sin(2 * np.pi * np.cumsum(fc * 1.5) / R))) * (1 - 0.8 * ((crow > 0.13) & (crow < 0.17))) * 0.5 + 0.25 * tin(700, 0.9, 5), 0.01, 0.15)], -18)
put("hoof", [env(pitch(pole[i - 40 : i + int(0.12 * R)], k), 0.001, 0.05) for i, k in zip(ps[:4], (0.72, 0.8, 0.66, 0.76))], -20)
loco = rec("South_Australian_Railways_Garratt_406_starts_off.ogg")
put("toot", [hall(env(sum(np.sin(2 * np.pi * f * T(0.9) + 0.004 * f * np.sin(38 * T(0.9))) + 0.3 * np.sin(4 * np.pi * f * T(0.9)) for f in (523, 659, 784)) + noise(0.9, 400, 4000) * 0.9, 0.05, 0.2), 0.6, 0.2)], -17)


# Voices without words: a small hum through two formants.
def mumble(f, beats, rough, seed):
    r = np.random.default_rng(seed)
    out = []
    for b in range(beats):
        d = r.uniform(0.09, 0.17)
        t = T(d)
        g = f * r.uniform(0.86, 1.22) * (1 - 0.12 * b / beats)
        ph = np.cumsum(g * (1 + 0.02 * np.sin(2 * np.pi * 6 * t)) + r.normal(0, rough, len(t))) / R
        src = 2 * (ph % 1) - 1
        o = np.zeros_like(t)
        a1, a2 = r.uniform(380, 760), r.uniform(950, 2100)
        for q, w in ((a1, 90), (a2, 140), (2700, 260)):
            z = np.exp(-np.pi * w / R)
            o += lfilter([1 - z], [1, -2 * z * np.cos(2 * np.pi * q / R), z * z], src) * (1 if q < 900 else 0.7)
        out += [o * np.hanning(len(t)) ** 0.6, np.zeros(int(r.uniform(0.01, 0.05) * R))]
    return np.concatenate(out)


for who, f, rough in (("mimms", 150, 3), ("constable", 112, 6), ("nan", 205, 14), ("baker", 235, 3), ("juno", 300, 2)):
    put(f"say_{who}", [mumble(f, 6 + i * 2, rough, 100 + i + int(f)) for i in range(3)], -19)
put("oh", [env(mumble(f, 1, 3, s), 0.01, 0.05) for f, s in ((330, 5), (270, 6), (190, 7))], -19)

# --- One file of effects, and where each is in it --------------------------------------------------


def mp3(path, x, rate="64k"):
    x = np.clip(x, -1, 1).astype(np.float32)
    with av.open(str(path), "w", format="mp3") as box:
        st = box.add_stream("libmp3lame", rate=R)
        st.codec_context.layout = "mono"
        st.codec_context.bit_rate = int(rate[:-1]) * 1000
        for i in range(0, len(x), 1152):
            f = av.AudioFrame.from_ndarray(x[None, i : i + 1152], format="fltp", layout="mono")
            f.sample_rate = R
            f.pts = i
            for p in st.encode(f):
                box.mux(p)
        for p in st.encode(None):
            box.mux(p)


at, sheet, table = 0.1, [np.zeros(int(0.1 * R))], {}
for name, takes in E.items():
    table[name] = []
    for x in takes:
        table[name].append([round(at, 4), round(len(x) / R, 4)])
        sheet += [x, np.zeros(int(0.09 * R))]
        at += len(x) / R + int(0.09 * R) / R
effects = np.concatenate(sheet)
mp3(OUT / "effects.mp3", effects)

# --- Air: loops that join without a seam ----------------------------------------------------------


def loop(x, fade=1.5):
    n = int(fade * R)
    k = np.linspace(0, 1, n)
    y = x[:-n].copy()
    y[:n] = x[:n] * np.sqrt(k) + x[-n:] * np.sqrt(1 - k)
    return y


sea = rec("Water_over_rocks_as_tide_recedes.ogg")
sea = band(sea[2 * R : 26 * R], 120, 6500)
g1, g2 = band(rec("Gull_1.ogg"), 600), band(rec("Gull_2.ogg"), 600)
far = np.zeros(len(sea))
for k, (g, a) in enumerate(((g1, 3), (g2, 10.5), (g1, 17))):
    i = int(a * R)
    s = g[: len(far) - i][: int(2.5 * R)]
    far[i : i + len(s)] += env(s, 0.05, 0.5) * 0.35 / np.abs(g).max()
far = hall(far, 0.9, 0.6)[: len(sea)]
A = dict(
    harbour=level(sea, -24) + far * 0.22,
    gutter=level(band(rec("Swale.ogg")[4 * R : 20 * R], 260, 7500), -22),
)
t = T(18)
gust = 0.4 + 0.6 * (0.5 + 0.5 * np.sin(2 * np.pi * t / 6 + np.sin(2 * np.pi * t / 9)))
A["wind"] = level(noise(18, 140, 900) * gust + noise(18, 700, 2600) * gust**3 * 0.22, -25)
crackle = np.zeros(int(16 * R))
for _ in range(210):
    i = int(rng.uniform(0, 15.8) * R)
    c = grit(0.05, int(rng.integers(1, 7)), 900, 6000, 0.006, int(rng.integers(1e6)))
    crackle[i : i + len(c)] += c * rng.uniform(0.1, 1) ** 2
A["hearth"] = level(crackle + noise(16, 90, 420) * 0.35, -26)
works = np.zeros(int(8 * R))
for i in range(16):
    c = hall(tin(620 if i % 2 else 760, 0.16, i % 2), 0.5, 0.25) + np.pad(pole[ps[i % 2] - 40 : ps[i % 2] + int(0.1 * R)] * 0.6, (0, R))[: int(0.16 * R) + int(0.5 * R) - 1]
    a = int(i * 0.5 * R)
    works[a : a + len(c)] += c[: len(works) - a]
A["works"] = level(works, -21)

# The carousel's organ: our own waltz, on pipes that need a moment to speak.
def pipe(f, d, loud, seed):
    r = np.random.default_rng(seed)
    t = T(d + 0.12)
    a = np.clip(t / 0.045, 0, 1) * np.clip((d + 0.12 - t) / 0.1, 0, 1)
    trem = 1 + 0.05 * np.sin(2 * np.pi * 5.6 * t)
    v = 2 * np.pi * np.cumsum(f * (1 + 0.004 * np.sin(2 * np.pi * 5.6 * t) + 0.02 * np.exp(-t * 45))) / R
    x = sum(g * np.sin(k * v + r.uniform(0, 6)) for k, g in ((1, 1), (2, 0.42), (3, 0.3), (4, 0.12), (5, 0.1)))
    chiff = band(r.normal(0, 1, len(t)), f * 1.5, min(9000, f * 6), 2) * (0.5 * np.exp(-t * 30) + 0.045)
    return (x + chiff * 2) * a * trem * loud


hz = lambda n: 440 * 2 ** ((n - 69) / 12)
beat = 60 / 168
tune = [(76, 2), (74, 1), (72, 2), (67, 1), (69, 1), (72, 1), (76, 1), (74, 3), (77, 2), (76, 1), (74, 2), (69, 1), (71, 1), (74, 1), (77, 1), (76, 3),
        (79, 2), (77, 1), (76, 2), (72, 1), (81, 1), (79, 1), (77, 1), (76, 2), (72, 1), (74, 1), (76, 1), (77, 1), (76, 2), (71, 1), (72, 3), (72, 3)]
chord = [(48, (64, 67)), (48, (64, 67)), (53, (65, 69)), (55, (62, 65)), (50, (65, 69)), (50, (65, 69)), (55, (62, 65)), (48, (64, 67)),
         (48, (64, 67)), (45, (64, 69)), (53, (65, 69)), (48, (64, 67)), (50, (65, 69)), (55, (62, 65)), (48, (64, 67)), (48, (64, 67))]
org = np.zeros(int(48 * beat * R) + R)
at_ = 0.0
for i, (n_, b) in enumerate(tune):
    p = pipe(hz(n_), b * beat * 0.9, 0.5, i) + pipe(hz(n_ + 12), b * beat * 0.9, 0.16, i + 50)
    s = int(at_ * R)
    org[s : s + len(p)] += p[: len(org) - s]
    at_ += b * beat
for i, (root, pair) in enumerate(chord):
    for b in range(3):
        s = int((i * 3 + b) * beat * R)
        for n_ in ((root,) if b == 0 else pair):
            p = pipe(hz(n_), beat * (0.7 if b == 0 else 0.35), 0.42 if b == 0 else 0.2, i * 3 + b)
            org[s : s + len(p)] += p[: len(org) - s]
        c = tin(2600, 0.1, b) * (0.05 if b else 0.0) + (np.pad(thud, (0, R))[: int(0.1 * R)] * 0.3 if b == 0 else 0)
        org[s : s + len(c)] += c[: len(org) - s]
w = int(48 * beat * R)
org[: len(org) - w] += org[w:]
organ = level(hall(org[:w], 0.6, 0.12)[:w], -19)
puff = band(loco[60 * R : 78 * R], 120, 6000)
A["engine"] = level(puff, -20)
for k, x in A.items():
    mp3(OUT / f"{k}.mp3", loop(x) if k not in ("works",) else x, "56k")
mp3(OUT / "organ.mp3", organ, "72k")

ts = "/** Where each take of each effect is in effects.mp3: [start, length] in seconds. Written by scripts/art/big-little/sounds.py. */\nexport const SPRITE = " + json.dumps(table) + " satisfies Record<string, [number, number][]>;\n"
(pathlib.Path(__file__).resolve().parents[3] / "src/app/big-little/sprite.ts").write_text(ts)

# --- Measure, and leave something to listen to --------------------------------------------------------
if len(sys.argv) > 3:
    P = pathlib.Path(sys.argv[3])
    P.mkdir(parents=True, exist_ok=True)
    mp3(P / "all-effects.mp3", effects, "96k")
    mp3(P / "organ.mp3", organ, "96k")
    mix = np.tile(A["harbour"], 3)[: 40 * R] * 0.8
    r = np.random.default_rng(3)
    a = 1.0
    for n_ in ["stone"] * 6 + ["cloth", "land", "shrink", "dwindle"] + ["stone"] * 5 + ["button", "grow", "swell", "stomp", "stomp", "stomp", "slam", "clang", "windup", "whoosh", "ouch" if "ouch" in E else "tumble", "bell", "meow", "purr", "splash", "squeak", "bigquack", "toot", "hoof", "hoof", "hoof", "say_mimms", "say_constable"]:
        x = E[n_][r.integers(len(E[n_]))]
        s = int(a * R)
        mix[s : s + len(x)] += x[: len(mix) - s]
        a += 0.32 if n_ in ("stone", "hoof") else max(0.5, len(x) / R * 0.8)
    mp3(P / "a-minute-of-play.mp3", mix, "96k")
for k, takes in E.items():
    x = takes[0]
    sp_ = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / R)
    print(f"{k:13s} {len(takes)} takes {len(x) / R:4.2f}s peak {20 * np.log10(np.abs(x).max()):6.1f} dB, on a phone {100 * sp_[f > 300].sum() / sp_.sum():3.0f}%")
print("effects", round(len(effects) / R, 1), "s;", {k: round(len(x) / R, 1) for k, x in A.items()})

#!/usr/bin/env python3
"""Cut, shape, balance and measure every sound in Swingback.

  python sounds.py <folder of <sound id>.mp3> <public folder> <sprite.ts> [preview folder]

All raw sounds are CC0 recordings from freesound.org (SOURCES). Short sounds get
several takes and a set loudness, and enough middle to be heard on a phone.
They're laid end to end in effects.mp3; sprite.ts says where each take is. Each
place has its own air, a loop that joins up with itself.
"""

import json
import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt

RAW, PUBLIC, SPRITE = map(pathlib.Path, sys.argv[1:4])
PREVIEW = pathlib.Path(sys.argv[4]) if len(sys.argv) > 4 else None
R = 44100
rng = np.random.default_rng(7)

SOURCES = """
437955 G12-23-Gibbons Hooting            craigsmith        | the calls: yours and the family's
675432 S27-24 Gibbon squeals             craigsmith        | the little one
654009 jungle_ambience                   zatar             | air of the tail and crown
676675 Forest atmosphere in the morning  felix.blume       | air of the crown
524918 Rainforest Insects 1              Evil_Ear_Recordings | air of rib canyon
490340 OCEAN_NEAR                        muse88            | the sea
463265 Waterfall 01 - Medium             Julien_Matthey    | the wet flank
457190 Stormy rainy ambience             neilraouf         | the spine
207357 wind bura                         sinewave1kHz      | the spine; air rushing past
580149 Beach Coast Cave Scape Atmosphere szegvari          | the ear caves
794234 Giant - Cavernous Breath          Vrymaa            | the giant breathing
811403 Land Whale Bellow                 Krongoji758       | the giant's voice
721601 Giant step                        DasWaff           | footfalls
770586 Giant Stepping                    The_Mind_of_Sound_Official | footfalls
622737 GiantStompFootsteps               RobHorror240      | footfalls, landing
445788 Rustling foliage                  DDT197            | leaves
770112 Plants or ferns                   Vrymaa            | leaves, landing in ferns
787456 hand_on_table                     nottooloud_1      | the slap of a hand
569495 Punch Wood Table                  Blazewasbored     | the slap of a hand
797993 tree_creak_3                      Comradar          | boughs giving
797994 tree_creak_4                      Comradar          | boughs giving
231438 hamp rope creaks                  6polnic           | vines
683793 Twigs Breaking                    Elements-Library  | twigs
460246 wood break small 2                TheHiraHira       | dead wood
623709 soft_swoosh                       mediatheksuche    | letting go
701104 Whoosh stereo light               xkeril            | letting go
547446 squelching                        tiddles451        | mud
507091 Fish Jumping Splash 2             paulprit          | water
614850 Various Water Splashes            NichelleMedia     | water
718593 Crispy bite                       JoMungus          | figs
370368 Eating Apple                      devilqube         | figs
651753 Large bird wing flutter           anebulafont       | wings
705861 Storks bill-clapping              Breviceps         | the bird's bill
403653 Wood_Sliding_Various-Objects      LamaMakesMusic    | sliding down trunks
319204 Foot Drag Dirt 4                  worthahep88       | feet on hide
529224 Footsteps - Gritty Soil           UnplugTheFridge   | feet on hide
844390 Cloth flaps                       Maraboop          | a broad leaf opening
667283 Stone Scrape 2                    alegemaate        | the claw
438743 Treble-Heavy Thunder Crack        craigsmith        | thunder
878238 UI Click Wooden                   Qvantor           | buttons
"""

cache = {}


def raw(i):
    if i not in cache:
        x, r = sf.read(RAW / f"{i}.mp3", always_2d=True)
        cache[i] = (x.mean(1), r)
    return cache[i]


def band(x, low=None, high=None, order=3):
    pad = np.concatenate([np.zeros(600), x, np.zeros(600)])
    if low:
        pad = sosfiltfilt(butter(order, low, "highpass", fs=R, output="sos"), pad)
    if high:
        pad = sosfiltfilt(butter(order, min(high, R / 2.1), "lowpass", fs=R, output="sos"), pad)
    return pad[600:-600]


def cut(i, a, b, rate=1.0, low=None, high=None):
    x, r = raw(i)
    x = x[int(a * r) : int(b * r)]
    k = int(r * rate)
    g = np.gcd(R, k)
    if max(R, k) // g > 3000:
        k = int(round(k / 100) * 100)
    return band(resample_poly(x, R, k), low, high)


peak = lambda x: np.abs(x).max() + 1e-9


def env(x, a=0.002, r=0.05):
    x = x.copy()
    n, m = max(2, int(a * R)), max(2, min(int(r * R), int(len(x) * 0.9)))
    x[:n] *= np.linspace(0, 1, n) ** 0.7
    x[-m:] *= np.linspace(1, 0, m) ** 1.6
    return x


decay = lambda x, t: x * np.exp(-np.arange(len(x)) / R / t)


def warm(x, k):
    """Adds the overtones a small speaker needs to suggest a low note."""
    x = x / peak(x)
    return np.tanh(x * k) / np.tanh(k)


def lay(*parts):
    n = max(int(d * R) + len(x) for x, _, d in parts)
    out = np.zeros(n)
    for x, g, d in parts:
        k = int(d * R)
        out[k : k + len(x)] += g * x / peak(x)
    return out


def tame(x, ratio=8.0):
    top = ratio * np.sqrt((x**2).mean()) + 1e-9
    return np.tanh(x / top) * top


def k_weight(x):
    hs = butter(2, 1500, "highpass", fs=R, output="sos")
    return sosfilt(butter(2, 38, "highpass", fs=R, output="sos"), x + 0.58 * sosfilt(hs, x))


def loud(x):
    """Loudness of its loudest tenth of a second, in dB."""
    y = k_weight(np.concatenate([x, np.zeros(R // 10)]))
    n = R // 10
    c = np.cumsum(np.concatenate([[0], y**2]))
    return 10 * np.log10(((c[n:] - c[:-n]) / n).max() + 1e-12) - 0.69


def phone(x):
    y = np.concatenate([np.zeros(500), x, np.zeros(500)])
    y = sosfilt(butter(4, 420, "highpass", fs=R, output="sos"), y)
    return sosfilt(butter(2, 11000, "lowpass", fs=R, output="sos"), y)[500:-500]


def set_loud(x, target, ceiling=0.89):
    for _ in range(4):
        x = x * 10 ** ((target - loud(x)) / 20)
        if peak(x) > ceiling:
            x = np.tanh(x / ceiling * 1.02) * ceiling
    return x


E = {}


def effect(name, target, *takes):
    E[name] = [set_loud(tame(t), target) for t in takes]


# --- Hands -----------------------------------------------------------------------------
slap = lambda r: decay(cut(787456, 0.045, 0.3, r, 160), 0.07)
thud = lambda r: decay(cut(569495, 0, 0.18, r, 90), 0.06)
leaf_at = [12.0, 13.85, 14.6, 15.2, 16.05, 17.25, 19.65, 21.4, 22.6, 24.1]
leaf = lambda k, r=1.0, long=0.3: cut(770112, leaf_at[k % 10] - 0.03, leaf_at[k % 10] + long, r, 700, 11000)
# Taking a bough: skin on wood, the wood's answer, the leaves after.
effect("grab_wood", -13, *[env(lay((slap(r), 1, 0), (thud(r * 0.9), 0.9, 0.002), (leaf(k, 0.8), 0.5, 0.03)), 0.001, 0.12) for k, r in enumerate((1.0, 1.12, 0.92, 1.05, 0.86))])
effect("grab_vine", -15, *[env(lay((slap(r * 0.8), 0.8, 0), (cut(231438, a, a + 0.5, 1.2, 300, 7000), 0.8, 0.02), (leaf(k + 3, 0.9), 0.5, 0.02)), 0.001, 0.2) for k, (r, a) in enumerate(((1, 12.0), (1.1, 29.9), (0.92, 33.6)))])
effect("grab_bone", -13, *[env(lay((slap(r * 1.25), 1, 0), (decay(cut(460246, 0.27, 0.45, 0.55, 260, 5000), 0.05), 0.55, 0.002), (thud(r * 1.4), 0.8, 0)), 0.001, 0.08) for r in (1.0, 1.14, 0.9)])
effect("grab_fur", -16, *[env(lay((slap(r * 0.7), 0.7, 0), (cut(770112, a, a + 0.25, 0.55, 300, 5000), 0.8, 0.0)), 0.004, 0.14) for r, a in ((1, 13.84), (1.1, 19.64), (0.9, 22.6))])
# The bough takes the weight.
effect("creak", -22, *[env(cut(i, a, b, r, 180, 5000), 0.03, 0.12) for i, a, b, r in ((797993, 0.82, 1.45, 1.15), (797994, 0.68, 1.62, 1.25), (797993, 0.82, 1.45, 0.95), (797994, 1.0, 1.65, 1.0))])
effect("let_go", -20, *[env(lay((cut(623709, 0, 0.42, r, 350), 0.8, 0.02), (leaf(k + 5, 1.0), 0.55, 0), (cut(701104, 0.25, 0.75, 1.1 * r, 500), 0.6, 0.02)), 0.004, 0.2) for k, r in enumerate((1.0, 1.15, 0.9, 1.06))])
effect("thrown", -14, *[env(lay((cut(701104, 0.2, 1.1, r, 300), 1, 0.03), (warm(cut(207357, 20, 21.1, 1.4, 180, 3000), 1.5) * np.hanning(int(1.1 * R / 1.4) + 0)[: len(cut(207357, 20, 21.1, 1.4))], 0.8, 0), (leaf(1), 0.5, 0), (leaf(6), 0.4, 0.08)), 0.02, 0.35) for r in (0.72, 0.8)])
effect("snap", -9, *[env(lay((cut(460246, a, a + 0.16, 0.8, 150), 1, 0), (cut(683793, 0.84, 1.08, 0.7, 500), 0.5, 0.03), (thud(0.7), 0.5, 0)), 0.0008, 0.12) for a in (3.54, 0.26, 1.69)])

# --- Falling and getting back --------------------------------------------------------------
ferns = lambda r: lay(*[(leaf(k, r, 0.35), 1 - 0.13 * j, 0.07 * j) for j, k in enumerate((0, 2, 5, 7))])
effect("land_moss", -11, *[env(lay((warm(decay(cut(622737, a, a + 0.6, 1.3, 70, 2500), 0.12), 2.6), 1, 0), (ferns(0.75), 0.7, 0.01)), 0.001, 0.25) for a in (2.46, 8.91)])
effect("land_mud", -11, *[env(lay((cut(547446, a, b, 0.75, 120), 1, 0), (warm(decay(cut(622737, 5.26, 5.8, 1.4, 80, 1500), 0.1), 2), 0.7, 0)), 0.002, 0.18) for a, b in ((3.45, 3.95), (0.55, 1.1))])
effect("land_water", -9, *[env(lay((cut(507091, a, a + 0.75, 0.82, 110), 1, 0), (cut(614850, 77.4, 77.9, 0.8, 500), 0.4, 0.12)), 0.002, 0.35) for a in (1.02, 2.17)])
effect("land_fluff", -13, *[env(lay((warm(decay(cut(622737, 11.71, 12.3, 1.1, 60, 900), 0.14), 2.2), 1, 0), (cut(844390, 0.05, 0.4, 0.7, 200, 4000), 0.5, 0.02)), 0.004, 0.25)])
effect("toss", -11, *[env(lay((warm(decay(cut(622737, a, a + 0.7, 1.7, 90, 2500), 0.14), 3), 1, 0), (cut(701104, 0.25, 0.9, 0.85, 300), 0.75, 0.06), (cut(319204, 7.7, 7.9, 0.8, 300), 0.4, 0)), 0.002, 0.25) for a in (15.36, 18.11)])

# --- Running, sliding, leaves, figs -----------------------------------------------------------
effect("foot", -19, *[env(cut(529224, a, a + 0.14, 0.95, 200, 7000), 0.002, 0.06) for a in (25.0, 27.2, 33.3, 14.63, 36.12, 38.16)])
effect("leaf", -14, *[env(lay((cut(844390, a, a + 0.32, 1.15, 220), 1, 0), (leaf(3, 0.7), 0.5, 0.03)), 0.002, 0.15) for a in (1.33, 2.83, 4.78)])
effect("fig", -16, *[env(lay((cut(718593, 0.14, 0.42, r, 350, 9000), 1, 0), (cut(370368, 0.7, 0.86, r, 400), 0.5, 0.02)), 0.001, 0.07) for r in (1.25, 1.4, 1.12)])

# --- Voices ----------------------------------------------------------------------------------------
# Whole hoots from the recording: the low, steady ones and the ones that climb.
low = [(8.78, 9.5), (22.38, 23.08), (28.93, 29.6), (38.97, 39.65)]
rise = [(18.8, 19.2), (32.4, 32.8), (49.0, 49.35)]
hoot = lambda ab, r=1.0: env(cut(437955, *ab, r, 380, 6500), 0.03, 0.12)
effect("you", -12, *[env(lay((hoot(low[a], 1.32), 0.8, 0), (hoot(rise[b], 1.22), 1, 0.42), (hoot(rise[(b + 1) % 3], 1.36), 0.9, 0.78)), 0.02, 0.2) for a, b in ((0, 0), (1, 1), (2, 2))])


def song(seed, n=9):
    """A duet the way pairs sing it: slow hoots, quicker and higher, then the two over each other."""
    r = np.random.default_rng(seed)
    t, parts = 0.0, []
    for k in range(n):
        up = k / (n - 1)
        parts.append((hoot(low[r.integers(4)] if up < 0.45 else rise[r.integers(3)], (0.86 + 0.24 * up) * r.uniform(0.98, 1.02)), 0.6 + 0.4 * up, t))
        if up > 0.4:
            parts.append((hoot(low[r.integers(4)], 0.72 + 0.1 * up), 0.5, t + 0.17))
        t += 0.62 - 0.3 * up + r.uniform(-0.03, 0.03)
    return lay(*parts)


effect("family", -15, *[env(song(s), 0.05, 0.6) for s in (1, 5, 9)])
effect("little", -16, *[env(cut(675432, a, b, 1.0, 900, 9000), 0.02, 0.1) for a, b in ((3.58, 4.2), (13.5, 14.1), (22.4, 23.1))])
effect("bill", -18, *[env(cut(705861, a, a + 0.75, 0.8, 500, 8000), 0.01, 0.15) for a in (1.12, 1.9, 2.55)])
effect("wing", -20, *[env(cut(651753, a, a + 0.24, 0.8, 150, 5000), 0.02, 0.1) for a in (1.2, 1.55, 1.95, 2.4)])

# --- The giant ------------------------------------------------------------------------------------------
# A footfall: the blow, the body of it with overtones a phone can manage, earth and leaves shaken after.
effect("step", -9, *[
    env(lay((warm(cut(721601, 0.62, 1.45, 0.62, 28, 1400), 3.2), 1, 0), (warm(decay(cut(622737, a, a + 1.6, 0.6, 45, 900), 0.5), 2.6), 0.8, 0.01), (cut(445788, b, b + 1.5, 0.8, 500, 8000) * np.linspace(1, 0, len(cut(445788, b, b + 1.5, 0.8))), 0.13, 0.16)), 0.002, 0.8)
    for a, b in ((2.46, 1.2), (8.91, 5.8), (15.36, 17.6))
])
effect("shudder", -12, *[env(lay((warm(cut(811403, a, a + 1.6, 1.0, 60, 2600), 2.2), 1, 0), (warm(cut(811403, a, a + 3.2, 2.6, 380, 4500), 3), 0.55, 0.03), (cut(445788, 17.6, 19.2, 0.9, 500), 0.3, 0.1)), 0.15, 0.5) for a in (20.4, 41.3)])
effect("moan", -13, *[env(lay((warm(cut(811403, a, a + d, r, 70, 3200), 1.8), 1, 0), (warm(cut(811403, a, a + d * 2.2, r * 2.4, 380, 3600), 2.6), 0.5, 0.05)), 0.5, 1.4) for a, d, r in ((3.6, 5.0, 0.95), (100.0, 5.2, 0.85))])
effect("rake", -12, *[env(lay((cut(667283, 0.45, 1.1, 0.5, 200), 0.8, 0), (cut(403653, 20, 21.4, 0.7, 150, 6000), 0.6, 0.05), (warm(cut(811403, 6.0, 7.2, 1.2, 80, 1200), 2), 0.25, 0)), 0.05, 0.4)])
effect("thunder", -8, *[env(lay((cut(438743, a, a + 3.4, 1.0, 60), 1, 0)), 0.004, 1.6) for a in (26.3, 42.85, 59.6)])
effect("splash", -15, *[env(lay((cut(507091, a, a + 0.5, 1.1, 250), 1, 0), (cut(614850, 9.0, 9.3, 1.0, 400), 0.4, 0.05)), 0.003, 0.25) for a in (3.57, 2.17)])
effect("tap", -21, *[env(cut(878238, 0, 0.09, r, 250), 0.0008, 0.04) for r in (0.8, 0.9)])

# --- One file, a map of it, and the measurements -----------------------------------------------------------
out = PUBLIC / "audio/swingback"
out.mkdir(parents=True, exist_ok=True)
gap = np.zeros(int(0.09 * R))
at, sheet, where, report = 0.09, [gap], {}, []
for name, takes in E.items():
    where[name] = []
    for t in takes:
        where[name].append([round(at, 4), round(len(t) / R, 4)])
        sheet += [t, gap]
        at += (len(t) + len(gap)) / R
    full, small = [loud(t) for t in takes], [loud(phone(t)) for t in takes]
    y = np.concatenate(takes)
    p = np.abs(np.fft.rfft(y)) ** 2
    f = np.fft.rfftfreq(len(y), 1 / R)
    mid = f[np.searchsorted(np.cumsum(p), p.sum() / 2)]
    report.append(f"{name:11} {len(takes):5} {np.mean([len(t) for t in takes]) / R:5.2f} {np.mean(full):8.1f} {max(20 * np.log10(peak(t)) for t in takes):8.1f} {np.mean(small) - np.mean(full):+11.1f} {mid:10.0f}")
sheet = np.concatenate(sheet)
mp3 = lambda p, x, q: sf.write(p, np.clip(x, -0.98, 0.98).astype(np.float32), R, format="MP3", bitrate_mode="VARIABLE", compression_level=q)
mp3(out / "effects.mp3", sheet, 0.5)
SPRITE.write_text(
    "/** Where each take of each sound is in effects.mp3: [start, length] in seconds. Made by scripts/art/swingback/sounds.py. */\n"
    f"export const SPRITE = {json.dumps(where)} satisfies Record<string, [number, number][]>;\n"
)


def loop(parts, seconds, target, high=None):
    """Recordings over each other, end folded into beginning."""
    fade = int(2.5 * R)
    n = int(seconds * R)
    x = np.zeros(n)
    for i, a, g, lo, hi in parts:
        y = cut(i, a, a + seconds + 2.6, 1.0, lo, hi)[: n + fade]
        # Even out swells, so the join isn't heard.
        s = np.sqrt(uniform_filter1d(y**2, R // 2)) + 1e-4
        y = y * (np.median(s) / s) ** 0.5
        w = np.sqrt(np.linspace(0, 1, fade))
        z = y[:n].copy()
        z[:fade] = z[:fade] * w + y[n : n + fade] * w[::-1]
        x += g * z / np.sqrt((z**2).mean())
    x *= 10 ** ((target - 10 * np.log10((k_weight(x) ** 2).mean())) / 20)
    return np.tanh(x / 0.9) * 0.9


LOOPS = {
    "tail": loop([(654009, 2, 1, 180, 12000), (676675, 20, 0.5, 250, 11000)], 24, -27),
    "ribs": loop([(524918, 5, 0.8, 300, 9000), (207357, 30, 0.7, 90, 2500)], 20, -28),
    "flank": loop([(490340, 4, 1, 90, 9000), (463265, 5, 0.7, 150, 9000)], 24, -26),
    "spine": loop([(457190, 10, 1, 120, 10000), (207357, 8, 0.8, 80, 4000)], 22, -25),
    "ears": loop([(580149, 6, 0.8, 70, 5000), (794234, 15, 0.9, 60, 3000)], 26, -28),
    "crown": loop([(676675, 40, 1, 220, 12000), (654009, 28, 0.4, 250, 11000)], 24, -27),
    # Air going past your ears, turned up and brightened with speed.
    "rush": loop([(207357, 34, 1, 160, 9000)], 9, -20),
    "slide": loop([(403653, 30, 0.6, 200, 7000), (319204, 5.5, 0.5, 250, 6000)], 5, -20),
}
for n, x in LOOPS.items():
    mp3(out / f"{n}.mp3", x, 0.72)
size = sum(p.stat().st_size for p in out.glob("*.mp3")) // 1024
lines = [f"{'effect':11} takes  secs  loud dB  peak dB  on a phone  middle Hz", *report, f"loops: {', '.join(f'{n} {10 * np.log10((k_weight(x) ** 2).mean()):.0f} dB' for n, x in LOOPS.items())}", f"all files {size} KB, effects {len(sheet) / R:.0f} s"]
print("\n".join(lines))

if PREVIEW:
    PREVIEW.mkdir(parents=True, exist_ok=True)
    (PREVIEW / "measurements.txt").write_text("\n".join(lines) + "\n")
    for n, takes in E.items():
        mp3(PREVIEW / f"{n}.mp3", np.concatenate([np.concatenate([t, np.zeros(R // 4)]) for t in takes]), 0.4)
    # A minute of play on the tail: a step every 3.6 s, a catch and a letting go in between.
    n = 60 * R
    mix = np.tile(LOOPS["tail"], 3)[:n] * 0.9
    speed = 0.35 + 0.35 * np.sin(np.arange(n) / R * 2 * np.pi / 1.8) ** 2
    mix = mix + np.tile(LOOPS["rush"], 8)[:n] * speed * 0.5
    put = lambda name, t, g=1.0: mix.__setitem__(slice(int(t * R), int(t * R) + len(x := E[name][rng.integers(len(E[name]))][: n - int(t * R)])), mix[int(t * R) : int(t * R) + len(x)] + x * g)
    for t in np.arange(1, 58, 3.6):
        put("step", t, 0.8)
    for k, t in enumerate(np.arange(0.6, 56, 1.8)):
        put(("grab_wood", "grab_wood", "grab_vine")[k % 3], t)
        put("creak", t + 0.1, 0.8)
        put("thrown" if k % 2 else "let_go", t + 0.95)
        if k % 4 == 1:
            put("fig", t + 1.3)
    put("family", 14)
    put("you", 19)
    put("snap", 33.2)
    put("land_moss", 41)
    put("toss", 41.6)
    mix = np.tanh(mix * 0.8) * 0.95
    mp3(PREVIEW / "a-minute-of-play.mp3", mix, 0.4)
    mp3(PREVIEW / "a-minute-of-play-on-a-phone.mp3", phone(mix) * 1.4, 0.4)

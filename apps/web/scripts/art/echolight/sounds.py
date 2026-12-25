#!/usr/bin/env python3
"""Cut, shape, balance and measure every sound effect in Echolight.

  python sounds.py <folder of <sound id>.mp3> <public folder> <sprite.ts> [preview folder]

All the raw sounds are CC0 recordings from freesound.org (listed in SOURCES).
Each effect gets several takes, a set loudness, and enough middle to be heard
on a phone, whose speaker has almost nothing below 300 Hz. Everything is laid
end to end in one file, effects.mp3; sprite.ts says where each take is.

The cave's ambience (cave.mp3) and the colony (colony.mp3) are not touched here.
"""

import json
import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt

RAW, PUBLIC, SPRITE = map(pathlib.Path, sys.argv[1:4])
PREVIEW = pathlib.Path(sys.argv[4]) if len(sys.argv) > 4 else None
R = 44100
rng = np.random.default_rng(7)

SOURCES = """
755272 bat echolocation at 0.07 times speed  Garuda1982      | chirp, call, their echoes
455593 Bat chirp (close-up)                  coelhoigor      | chirp, call: the edge
826677 Baby Chick, Peep                      TheKingOfGeeks360 | pups
569564 Mouse                                 Smokey9977      | pups, frightened
78449  wingflap_fast-2                       philberts       | wings
546823 Bat wings                             Gammelsmurfen778 | wings: the skin of them
131339 Flying moth 1                         nahmandub       | moths
272239 nut crunch chomp                      spanrucker      | eating
457475 Open Mouth Chomp                      princessemilu   | snap
841350 Dog Teeth Clattering Clicking         qubodup         | snap
540162 Snake hissing                         schreibsel      | snag
553374 Snake Hiss                            xoiziox         | snag
547826 Dragon Sounds Heavy Breathing         Karma-Ron       | snag, breath
684865 Creature noise crawly                 FairCashew      | stalker
417299 Insect chittering                     guitar_paul1    | stalker
761559 crab walking                          stuniverso      | stalker's steps
473526 bones                                 Kneeling        | stalker's steps
478722 Water Swirl 1_4                       Joao_Janz       | eel
539823 Bubbles 001                           ristooooo1      | eel
507091 Fish Jumping Splash 2                 paulprit        | eel, splashes
545823 Water Splosh                          benj500         | splashes
614850 Various Water Splashes                NichelleMedia   | splashes, drips
402929 Drops in the small cave               Selector        | drips
177958 Water Dripping in Cave                Sclolex         | drips
549899 small wine glass                      Tairblenn       | crystal
677716 Breaking icicles 2                    AugustSandberg  | crystal, cracks
513694 impact-stone-heavy                    kasparsj        | stone
268055 two large cobblestone blocks          jobel0092       | stone, bumps
738786 Rocks Skittering                      CheatinSloth    | stone, perch
398698 Slow Pebble Tumble                    bbrocer         | stone
475287 Peeble_On_Peeble                      Kragnour        | bumps
667283 Stone Scrape 2                        alegemaate      | cracks
878238 UI Click Wooden                       Qvantor         | buttons
"""

cache = {}


def raw(i):
    if i not in cache:
        x, r = sf.read(RAW / f"{i}.mp3", always_2d=True)
        cache[i] = (x.mean(1), r)
    return cache[i]


def cut(i, start, end, rate=1.0, low=None, high=None):
    """A piece of a recording, `rate` times as fast."""
    x, r = raw(i)
    x = x[int(start * r) : int(end * r)]
    x = resample_poly(x, R, int(r * rate))
    return band(x, low, high)


def band(x, low=None, high=None, order=3):
    pad = np.concatenate([np.zeros(400), x, np.zeros(400)])
    if low:
        pad = sosfiltfilt(butter(order, low, "highpass", fs=R, output="sos"), pad)
    if high:
        pad = sosfiltfilt(butter(order, min(high, R / 2.1), "lowpass", fs=R, output="sos"), pad)
    return pad[400:-400]


def peak(x):
    return np.abs(x).max() + 1e-9


def env(x, a=0.002, r=0.05, hold=None):
    """Soften the ends so nothing clicks."""
    x = x.copy()
    n = max(2, int(a * R))
    x[:n] *= np.linspace(0, 1, n) ** 0.7
    m = max(2, min(int(r * R), int(len(x) * 0.9)))
    x[-m:] *= np.linspace(1, 0, m) ** 1.6
    return x


def decay(x, t):
    return x * np.exp(-np.arange(len(x)) / R / t)


def warm(x, drive):
    """Push it a little: adds the overtones small speakers need to suggest a low note."""
    x = x / peak(x)
    return np.tanh(x * drive) / np.tanh(drive)


def lay(*parts):
    """(sound, loudness, delay) over each other."""
    n = max(int(d * R) + len(x) for x, _, d in parts)
    out = np.zeros(n)
    for x, g, d in parts:
        k = int(d * R)
        out[k : k + len(x)] += g * x / peak(x)
    return out


def tame(x, ratio=8.0):
    """Round off lone spikes, so clicks and drips can be turned up."""
    top = ratio * np.sqrt((x**2).mean()) + 1e-9
    return np.tanh(x / top) * top


def ring(tones, seconds, damp):
    """Struck glass goes on ringing at its own strongest tones."""
    t = np.arange(int(seconds * R)) / R
    out = np.zeros_like(t)
    for f, a in tones:
        for d in (1.0, 1.0013):
            out += a * np.sin(2 * np.pi * f * d * t + rng.uniform(0, 6)) * np.exp(-t * (damp + f / 2400))
    return out * np.minimum(1, t / 0.004)


def tones_of(x, n=9):
    p = np.abs(np.fft.rfft(x * np.hanning(len(x))))
    f = np.fft.rfftfreq(len(x), 1 / R)
    out = []
    for _ in range(n):
        k = int(p.argmax())
        out.append((f[k], p[k] ** 0.7))
        p[(f > f[k] * 0.94) & (f < f[k] * 1.06)] = 0
    top = max(a for _, a in out)
    return [(f_, a / top) for f_, a in out if f_ > 200]


# --- Loudness --------------------------------------------------------------------


def k_weight(x):
    """What the ear makes of it (the filter broadcast loudness uses)."""
    hs = butter(2, 1500, "highpass", fs=R, output="sos")
    return sosfilt(butter(2, 38, "highpass", fs=R, output="sos"), x + 0.58 * sosfilt(hs, x))


def loud(x):
    """Loudness of its loudest tenth of a second, in dB."""
    y = k_weight(np.concatenate([x, np.zeros(R // 10)]))
    n = R // 10
    c = np.cumsum(np.concatenate([[0], y**2]))
    return 10 * np.log10(((c[n:] - c[:-n]) / n).max() + 1e-12) - 0.69


def phone(x):
    """A phone's small speaker: nothing low, little at the very top."""
    y = np.concatenate([np.zeros(500), x, np.zeros(500)])
    y = sosfilt(butter(4, 420, "highpass", fs=R, output="sos"), y)
    return sosfilt(butter(2, 11000, "lowpass", fs=R, output="sos"), y)[500:-500]


def set_loud(x, target, ceiling=0.89):
    """Bring it to a loudness, rounding peaks rather than clipping them."""
    for _ in range(4):
        x = x * 10 ** ((target - loud(x)) / 20)
        if peak(x) > ceiling:
            x = np.tanh(x / ceiling * 1.02) * ceiling
    return x


# --- The effects -------------------------------------------------------------------

E = {}


def effect(name, target, *takes):
    E[name] = [set_loud(tame(t), target) for t in takes]


# Your voice: a real bat's call, slowed until people can hear it, with the crisp edge of a close recording on the front.
edge = [cut(455593, a, a + 0.05, 0.5, 2500) for a in (25.47, 23.93, 26.24, 24.74)]
low_a, low_b = (5.19, 5.95), (0.37, 0.95)
effect("chirp", -15, *[
    env(lay((cut(755272, *s, r, 700), 1, 0.004), (cut(755272, *s, r * 0.5, 450), 0.3, 0.004), (env(e, 0.001, 0.03), 0.3, 0)), 0.002, 0.14)
    for s, r, e in ((low_b, 1.86, edge[0]), (low_a, 1.98, edge[1]), (low_b, 1.74, edge[2]), (low_a, 1.88, edge[3]))
])
effect("call", -11, *[
    env(lay((cut(755272, 5.12, 6.7, r, 300), 1, 0), (cut(755272, 0.36, 1.2, r * 1.99, 900), 0.4, 0.012), (warm(cut(755272, 5.12, 6.5, r * 0.52, 180, 2600), 2.5), 0.4, 0.0), (edge[k], 0.2, 0)), 0.003, 0.5)
    for k, r in enumerate((1.3, 1.36, 1.24))
])


def bounced(x, times, high, low=300):
    ir = np.zeros(int(0.32 * R))
    for t, g in times:
        ir[int(t * R)] += g
    return band(fftconvolve(x, ir), low, high)


chirps = E["chirp"]
# Stone hands it back hard and quick; water wavers and swallows the top; crystal rings (below).
effect("echo_stone", -19, *[env(bounced(c, ((0, 1), (0.011, 0.5), (0.024, 0.32), (0.041, 0.16)), 9000, 1100), 0.001, 0.1) for c in chirps[:3]])
slow = lambda x: resample_poly(x, 5, 4)
wob = lambda x: np.interp(np.arange(len(x)) + 26 * np.sin(np.arange(len(x)) / R * 2 * np.pi * 7), np.arange(len(x)), x)
effect("echo_water", -20, *[env(bounced(wob(slow(c)), ((0, 1), (0.05, 0.7), (0.108, 0.45), (0.17, 0.25)), 2300, 350), 0.012, 0.2) for c in chirps[:3]])

# Wings: the push of air, and the slap of skin.
flaps = [2.74, 9.13, 4.3, 5.29, 12.78]
effect("wing", -23, *[
    env(lay((band(cut(78449, a, a + 0.24, 1.25, 260, 5200), 300), 1, 0), (cut(78449, a + 0.02, a + 0.16, 1.9, 1200, 7500), 0.42, 0.01), (cut(546823, 6.9 + a * 0.1, 7.05 + a * 0.1, 1.0, 900, 7000), 0.25, 0.0)), 0.012, 0.13) for a in flaps
])

# Pups: small, high, and asking.
peeps = [(6.02, 6.2), (6.27, 6.48), (6.66, 6.78), (4.58, 4.74), (1.78, 1.92)]
effect("pup", -16, *[env(cut(826677, a, b, 0.92 + 0.045 * k, 1800, 12000), 0.005, 0.05) for k, (a, b) in enumerate(peeps)])
effect("pup_afraid", -15, *[
    env(lay((cut(569564, a, b, 0.86, 1800), 1, 0), (cut(569564, c, c + 0.1, 0.95, 1800), 0.8, 0.13)), 0.004, 0.06) for a, b, c in ((0.8, 0.97, 2.19), (5.42, 5.56, 1.65), (1.12, 1.24, 2.73))
])
effect("pup_found", -14, *[
    env(lay((cut(826677, *peeps[a], 0.95, 1800), 0.85, 0), (cut(826677, *peeps[b], 1.07, 1800), 1, 0.15), (cut(826677, *peeps[c], 1.2, 1800), 0.8, 0.29)), 0.004, 0.06) for a, b, c in ((0, 1, 2), (1, 0, 3))
])

effect("moth", -24, *[env(cut(131339, a, a + 0.32, 1.5, 260, 8000), 0.03, 0.12) for a in (0.5, 1.45, 1.66, 2.23)])
effect("eat", -17, *[env(lay((cut(272239, a, a + 0.16, 1.5, 500), 1, 0), (cut(272239, b, b + 0.1, 1.9, 900), 0.6, 0.1)), 0.002, 0.06) for a, b in ((2.26, 0.3), (0.28, 2.3), (2.3, 0.34))])
effect("breath_back", -26, *[env(cut(547826, a, a + 0.42, 2.2, 700, 6500), 0.06, 0.08) for a in (9.53, 5.95)])
effect("breath_out", -20, *[env(lay((cut(547826, a, a + 0.36, 2.0, 600, 7000), 1, 0), (cut(755272, 0.42, 0.7, 1.7, 700, 2600), 0.14, 0.02)), 0.02, 0.08) for a in (11.5, 9.55)])

# Bumps: a small soft body against stone.
effect("bump", -19, *[
    env(lay((warm(decay(cut(268055, a, a + 0.14, 1.5, 110, 1800), 0.05), 3), 1, 0), (cut(475287, b, b + 0.07, 0.8, 700, 6000), 0.3, 0.004)), 0.001, 0.06) for a, b in ((4.2, 1.836), (5.4, 2.585), (14.54, 2.855))
])

# Drips: the plink, and the cave after it.
drops = [(402929, 72.035, 72.55, 1.0), (402929, 13.405, 13.85, 1.0), (402929, 74.285, 74.7, 0.95), (402929, 153.965, 154.4, 1.0), (177958, 34.865, 35.6, 1.12), (177958, 25.14, 25.6, 1.15)]
effect("drip", -19, *[env(band(cut(i, a, b, r, 320), 320), 0.001, 0.25) for i, a, b, r in drops])
effect("splash", -14, *[
    env(lay((cut(507091, a, a + 0.62, r, 130), 1, 0), (cut(614850, b, b + 0.3, 1.1, 900), 0.45, 0.05)), 0.003, 0.3) for a, b, r in ((1.06, 171.6, 1.0), (2.23, 157.8, 1.06), (3.62, 159.8, 0.96))
])
effect("plunge", -11, *[
    env(lay((warm(cut(545823, 0.15, 1.5, r, 200), 2.2), 1, 0), (cut(507091, a, a + 0.6, 0.95, 420), 1.0, 0.03)), 0.003, 0.5) for a, r in ((2.23, 0.95), (3.62, 1.04))
])

glass = cut(549899, 0, 0.868, 0.62)
tone = tones_of(glass)
effect("crystal", -16, *[
    env(lay((band(cut(549899, 0, 0.5, 0.62 * r), 300, 9000), 0.7, 0), (ring([(f * r, a * rng.uniform(0.6, 1.2)) for f, a in tone], 3.0, 1.0), 1, 0), (cut(677716, k, k + 0.2, 1.6, 2500), 0.12, 0)), 0.001, 0.9)
    for r, k in ((1.0, 10.55), (0.84, 12.77), (1.125, 6.53), (0.75, 14.13))
])

# Stone: the crack that lets it go, the blow, and the pieces after.
effect("crack", -15, *[
    env(lay((cut(677716, a, a + 0.14, 0.62, 350), 1, 0), (cut(667283, 0.5, 1.05, 0.9, 250), 0.6, 0.05), (cut(738786, b, b + 0.3, 1.2, 500), 0.4, 0.16)), 0.001, 0.2) for a, b in ((10.55, 68.3), (6.53, 58.5))
])
effect("stone", -9, *[
    env(lay((warm(cut(513694, 0.1, 0.42, r, 70, 6000), 2.6), 1, 0), (warm(cut(268055, a, a + 0.12, 0.7, 90), 2), 0.6, 0.012), (cut(738786, b, b + 0.5, 1.0, 350), 0.5, 0.09), (cut(398698, 0.04, 0.95, 1.05, 300), 0.42, 0.3)), 0.001, 0.35)
    for a, b, r in ((12.86, 63.4, 0.8), (10.15, 72.38, 0.74), (15.99, 64.6, 0.86))
])

# --- Three dangers, three voices.
# The stalker: dry. Taps, and a chitter like a drawer of bones.
effect("step", -15, *[
    env(lay((tame(cut(761559, a, a + 0.09, 0.92, 900), 5), 1, 0), (tame(cut(473526, b, b + 0.05, 1.25, 700), 5), 0.8, 0.004), (tame(cut(761559, a + 0.03, a + 0.1, 1.2, 1500), 5), 0.6, 0.055)), 0.001, 0.03)
    for a, b in ((2.5, 1.42), (1.9, 1.62), (1.3, 1.95), (0.46, 2.2), (1.07, 2.42), (2.28, 2.7))
])
chitter = lambda a, r: env(cut(417299, a, a + 0.75, r, 600, 9000), 0.02, 0.2)
effect("wake_stalker", -13, *[
    env(lay((tame(cut(473526, a, a + 0.6, 1.1, 500), 6), 1, 0), (cut(684865, 0.2, 0.75, 1.15, 350), 0.7, 0.05), (chitter(1.0 + k, 1.0), 0.35, 0.1)), 0.004, 0.2) for k, a in enumerate((1.36, 2.1))
])
effect("hunt_stalker", -15, *[env(lay((cut(684865, 0.2, 0.75, r, 400), 1, 0), (chitter(2 + r, 1.3), 0.5, 0)), 0.01, 0.15) for r in (1.35, 1.5)])
# The snag: wet. A long breath in through its teeth.
hiss = cut(540162, 0.95, 2.25, 1.0, 900, 12000)
effect("hiss", -11, *[
    env(lay((hiss[int(k * R) : int((k + 0.62) * R)] * np.linspace(0.35, 1, int(0.62 * R)) ** 1.2, 1, 0), (warm(cut(547826, a, a + 0.5, 0.95, 260, 3200), 2.2), 0.6, 0)), 0.03, 0.07) for k, a in ((0.1, 9.52), (0.45, 5.94))
])
effect("wake_snag", -14, *[
    env(lay((warm(cut(547826, a, a + 0.62, 0.8, 170, 2600), 3), 1, 0), (cut(478722, 0.05, 0.7, 0.8, 400, 5000), 0.45, 0.05)), 0.05, 0.25) for a in (16.12, 14.0)
])
effect("snap", -8, *[
    env(lay((tame(cut(841350, a, a + 0.12, 0.8, 200), 4), 1, 0), (warm(cut(457475, 0.8, 1.08, 0.95, 180), 2.5), 0.7, 0.002), (cut(272239, 2.26, 2.4, 0.8, 300), 0.35, 0.01)), 0.0008, 0.1) for a in (0.655, 1.125, 1.98)
])
# The eel: under water, until it isn't.
effect("wake_eel", -14, *[env(lay((warm(cut(478722, 0.03, 0.85, r, 160, 3500), 2.4), 1, 0), (cut(539823, 1.3, 1.9, 0.75, 250, 3000), 0.45, 0.1)), 0.05, 0.3) for r in (0.62, 0.72)])
effect("bubbles", -13, *[env(warm(cut(539823, a, a + 0.75, r, 260, 6000), 1.8), 0.03, 0.12) for a, r in ((1.32, 1.05), (1.95, 0.95))])

# Caught: teeth, a flurry, and the dark. No cry.
effect("caught", -9, *[
    env(lay((E["snap"][0], 1, 0), *[(E["wing"][k % 5], 0.55 - 0.06 * k, 0.07 + 0.075 * k) for k in range(6)], (warm(cut(268055, 12.86, 12.98, 0.6, 90, 1500), 3), 0.5, 0.52)), 0.001, 0.3)
])
effect("perch", -19, *[env(lay((cut(738786, a, a + 0.12, 1.7, 900), 0.7, 0), (E["wing"][0], 0.6, 0.05), (E["wing"][2], 0.4, 0.17)), 0.002, 0.12) for a in (63.45, 33.2)])
effect("home", -13, *[
    env(lay(*[(cut(826677, *peeps[k % 5], 0.86 + 0.06 * k, 1700), 0.9 - 0.08 * k, t) for k, t in enumerate((0, 0.13, 0.31, 0.4, 0.62, 0.78, 1.05))], *[(E["wing"][k % 5], 0.35, 0.1 * k) for k in range(12)]), 0.004, 0.25)
])
effect("tap", -21, *[env(cut(878238, 0, 0.09, r, 250), 0.0008, 0.04) for r in (0.8, 0.86, 0.92)])

# --- One file, a map of it, and the measurements ---------------------------------------

gap = np.zeros(int(0.09 * R))
at, sheet, where = 0.09, [gap], {}
report = []
for name, takes in E.items():
    where[name] = []
    for t in takes:
        where[name].append([round(at, 4), round(len(t) / R, 4)])
        sheet += [t, gap]
        at += len(t) / R + len(gap) / R
    full = [loud(t) for t in takes]
    small = [loud(phone(t)) for t in takes]
    y = np.concatenate(takes)
    p = np.abs(np.fft.rfft(y)) ** 2
    f = np.fft.rfftfreq(len(y), 1 / R)
    mid = f[np.searchsorted(np.cumsum(p), p.sum() / 2)]
    harsh = 10 * np.log10(p[(f > 2500) & (f < 5500)].sum() / p.sum() + 1e-9)
    report.append((name, len(takes), np.mean([len(t) for t in takes]) / R, np.mean(full), max(20 * np.log10(peak(t)) for t in takes), np.mean(small) - np.mean(full), mid, harsh))
out = PUBLIC / "audio/echolight"
out.mkdir(parents=True, exist_ok=True)
sheet = np.concatenate(sheet)
sf.write(out / "effects.mp3", sheet.astype(np.float32), R, format="MP3", bitrate_mode="VARIABLE", compression_level=0.42)
SPRITE.write_text(
    "/** Where each take of each effect is in effects.mp3: [start, length] in seconds. Made by scripts/art/echolight/sounds.py. */\n"
    f"export const SPRITE = {json.dumps(where)} satisfies Record<string, [number, number][]>;\n"
)

amb, r = sf.read(PUBLIC / "audio/echolight/cave.mp3", always_2d=True)
amb = resample_poly(amb.mean(1), R, r) * 0.34 * 0.9
bed = max(loud(amb[i : i + R]) for i in range(0, len(amb) - R, R))
lines = [f"{'effect':13} takes  secs  loud dB  peak dB  on a phone  middle Hz  2.5-5.5k dB  above ambience"]
for n, k, s, l, pk, ph, m, h in report:
    lines.append(f"{n:13} {k:5} {s:5.2f} {l:8.1f} {pk:8.1f} {ph:+11.1f} {m:10.0f} {h:12.1f} {l - 0.9 - bed:15.1f}")
lines.append(f"ambience as played: {bed:.1f} dB. File: {(out / 'effects.mp3').stat().st_size // 1024} KB, {len(sheet) / R:.0f} s")
print("\n".join(lines))

if PREVIEW:
    PREVIEW.mkdir(parents=True, exist_ok=True)
    (PREVIEW / "measurements.txt").write_text("\n".join(lines) + "\n")
    # The cave's echo, as the game makes it.
    n = int(2.6 * R)
    t = np.arange(n) / R
    ir = np.zeros(n)
    low = 0.0
    noise = rng.uniform(-1, 1, n)
    for i in range(n):
        low += (noise[i] - low) * (0.75 * np.exp(-t[i] * 2.6) + 0.05)
        ir[i] = low * np.exp(-t[i] * 2.3) * min(1, t[i] / 0.02) * 0.5
    room = lambda x, wet: np.concatenate([x, np.zeros(n)]) + wet * 0.05 * fftconvolve(np.concatenate([x, np.zeros(n - 1)]), ir)[: len(x) + n]
    mp3 = lambda p, x: sf.write(p, np.clip(x, -0.98, 0.98).astype(np.float32), R, format="MP3", bitrate_mode="VARIABLE", compression_level=0.3)
    for name, takes in E.items():
        mp3(PREVIEW / f"{name}.mp3", np.concatenate([room(t, 0.6) for t in takes]))
    # A minute of play: what you'd hear crossing a stalker's cave, then an eel's.
    mix = np.zeros(int(64 * R))
    dip = np.ones(len(mix))
    amb2 = np.tile(amb, int(np.ceil(len(mix) / len(amb))))[: len(mix)]

    def put(name, at_, gain=1.0, wet=0.5, duck=0.0):
        x = room(E[name][rng.integers(len(E[name]))], wet) * gain * 0.9
        k = int(at_ * R)
        x = x[: len(mix) - k]
        mix[k : k + len(x)] += x
        if duck:
            m = int(0.7 * R)
            dip[k : k + m] = np.minimum(dip[k : k + m], 1 - duck * np.linspace(1, 0, m)[: len(dip[k : k + m])])

    for q in np.arange(0.4, 62, 0.42):
        put("wing", q + rng.uniform(-0.03, 0.03), 0.7, 0.2)
    script = [("chirp", 2), ("echo_stone", 2.6), ("drip", 3.4), ("call", 5), ("echo_stone", 5.9), ("crystal", 6.3), ("pup", 7.2), ("drip", 8), ("moth", 9), ("moth", 9.4), ("eat", 10.2), ("breath_back", 10.5), ("chirp", 12), ("wake_stalker", 12.9), ("hunt_stalker", 14)]
    script += [("step", 14.2 + 0.17 * k) for k in range(14)] + [("bump", 16), ("crack", 18), ("stone", 18.8)] + [("step", 19.6 + 0.2 * k) for k in range(9)]
    script += [("chirp", 23), ("pup", 24), ("pup_found", 25.5), ("drip", 27), ("pup_afraid", 29), ("chirp", 30), ("wake_snag", 32), ("chirp", 34), ("hiss", 34.5), ("snap", 35.2), ("breath_out", 38), ("call", 40), ("echo_water", 41), ("wake_eel", 42), ("bubbles", 43.4), ("plunge", 44.1), ("snap", 44.5), ("splash", 45.2), ("caught", 48), ("perch", 51), ("drip", 52.5), ("chirp", 54), ("pup", 55), ("home", 58)]
    big = {"call", "stone", "hiss", "snap", "wake_snag", "wake_stalker", "wake_eel", "bubbles", "plunge", "caught", "pup"}
    for name, at_ in script:
        put(name, at_, 0.75 if name == "step" else 1.0, 0.6, 0.55 if name in big else 0)
    mix = mix + amb2 * dip
    # The game's own limiter does this job.
    mix = np.tanh(mix * 0.8) * 0.95
    mp3(PREVIEW / "a-minute-of-play.mp3", mix)
    mp3(PREVIEW / "a-minute-of-play-on-a-phone.mp3", phone(mix) * 1.4)
    print("mixed play: peak", round(20 * np.log10(peak(mix)), 1), "dB")

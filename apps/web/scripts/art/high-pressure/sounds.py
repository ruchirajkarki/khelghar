#!/usr/bin/env python3
"""Cuts, shapes and balances every sound in High Pressure.

  uv run --with numpy --with scipy --with soundfile python sounds.py <folder of <id>.mp3> <public folder> <sprite.ts> [preview folder]

All raw sounds are CC0 recordings from freesound.org (SOURCES). One-shots go end
to end into effects.mp3 (sprite.ts says where); loops are folded over their own
ends so they run on without a seam. It prints loudness, peak and how much is
left on a phone speaker, which has almost nothing under 300 Hz.
"""

import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RAW, PUBLIC, SPRITE = map(pathlib.Path, sys.argv[1:4])
PREVIEW = pathlib.Path(sys.argv[4]) if len(sys.argv) > 4 else None
R = 44100
cache = {}


def raw(i):
    if i not in cache:
        x, r = sf.read(RAW / f"{i}.mp3", always_2d=True)
        cache[i] = (x.mean(1), r)
    return cache[i]


def band(x, lo=None, hi=None):
    if lo:
        x = sosfiltfilt(butter(2, lo, "high", fs=R, output="sos"), x)
    if hi:
        x = sosfiltfilt(butter(2, hi, "low", fs=R, output="sos"), x)
    return x


def cut(i, a=0.0, b=None, rate=1.0, lo=None, hi=None):
    x, r = raw(i)
    x = x[int(a * r) : None if b is None else int(b * r)]
    x = resample_poly(x, R, int(r * rate))
    return band(x, lo, hi)


def onset(x, k=0.06):
    """Start just before it gets going."""
    e = np.abs(x)
    p = np.flatnonzero(e > e.max() * k)
    return x[max(0, p[0] - 200) :] if len(p) else x


def fade(x, a=0.004, b=0.08):
    x = x.copy()
    n, m = int(a * R), min(len(x) // 2, int(b * R))
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m) ** 1.5
    return x


def first(x, s):
    return x[: int(s * R)]


def mix(*xs):
    n = max(len(x) for x in xs)
    o = np.zeros(n)
    for x in xs:
        o[: len(x)] += x
    return o


def rms(x):
    n = int(0.05 * R)
    k = len(x) // n
    e = np.sqrt((x[: k * n].reshape(k, n) ** 2).mean(1)) if k else np.array([np.sqrt((x**2).mean())])
    return np.sqrt((e[e > e.max() * 0.2] ** 2).mean())


def level(x, db, peak=0.93):
    x = x * 10 ** (db / 20) / (rms(x) + 1e-9)
    p = np.abs(x).max()
    if p > peak:
        x = np.tanh(x / peak * 1.0) * peak if p < peak * 2.5 else np.tanh(x / p * 2.2) * peak
    return x


def tame(x, k=5.0):
    """Hold back pops that stick out far above the rest."""
    r = rms(x)
    return np.tanh(x / (r * k)) * r * k


def loop(x, over=0.9):
    """Fold the end over the start."""
    n = int(over * R)
    t = np.linspace(0, 1, n)
    body = x[:-n].copy()
    body[:n] = body[:n] * np.sqrt(t) + x[-n:] * np.sqrt(1 - t)
    return body


SOURCES = """
508110  fire ambience, flames, crackles, pops, burning (ahriik)
563764  bonfire flames sizzling (florianreichelt)
494827  Seamless Rocket Booster Roar & Crackle (NickTimesAudio)
852533  Spraying Noise (Seth_Makes_Sounds)
371715  F6_hose.mp3 (Iamgiorgio)
698306  Ambiance_Waterfall_Small_Close_Loop_02_Stereo (Nox_Sound)
170235  Stove Water Sizzle (roachpowder)
862443  Hot Water Spilling out while Boiling Eggs (bassimat)
235597  Water_Sizzle_TwoDrops.wav (tcrocker68)
540451  Breaking Glass 2 (Za-Games)
805170  Glass Crash (mrspivey)
648134  Window break.wav (5plus5equalspatata)
788380  Wood Sticks Throwing (Zeinel-2-and-Hope-sounds-3)
553886  Smash Sound Effect | Smash/knock wood (sukondi)
711656  Brick crash (discofield)
487128  R16-01-Structure Falling.wav (craigsmith)
537737  Closet Door Close 01.wav (steeltowngaming)
695848  TableDoorBang.wav (davidnagel)
448018  female cat short meoow (Lupsi)
877612  tiny meow 2 (Ineedfreesoundeffectspls)
757186  Cat waking up (HenKonen)
396551  Bell ringing & dropping.wav (Techienanna)
329962  Topf 2.wav (soundjoao)
816649  Closing the metal drawer 003 (AudioPapkin)
750683  Firework Explosion (LukaCafuka)
543540  Multi-Shot Firework (magnuswaker)
455547  Firework Single Rocket #2 (Kinoton)
140723  whistlingrocket_2.wav (j1987)
675769  S22-09 Fuse burning.wav (craigsmith)
540276  trampoline bounce.wav (zepurple)
391945  cloth flap (ssierra1202)
479511  R03-02-Helicopter Flying in Place.wav (craigsmith)
803178  Steamtrain rolling past 1 (geoffvt)
71778   Steam Whistle.mp3 (Bidone)
692542  Water_Lapping_Windy_Day_Gore_Creek_2.wav (DangerLaef)
699979  Seagull (henner1964)
409403  Storm from indoors.wav (Monkey Pants)
237732  Rain and Thunder 3 (FlatHill)
826247  classical piano-sketch (waltz) (MieliTietty)
521590  Hiking Boot Footsteps on Stone (Fission9)
564873  Ouch.wav (Lottjonn)
710650  SFX — Pained Yelp (measly_whelp)
751702  Cartoony Scream - Character Knocked Out (3 of 3) (el_boss)
861827  Creaking Metal Wire of Wooden Gate (qubodup)
505061  squeak.mp3 (Rvgerxini)
636075  Ship Horn - Fog Horn - Cruise Ship Grand Princess (coalcon)
752709  Voice_Crowd_Small_Expression_Applause_Cheer_Stereo (Nox_Sound)
858309  Small Crowd Applause (miuziqa)
367329  160170_Wind Blowing.WAV (CarloVan19)
701327  Walkie Talkie power on (SEF7)
701326  Walkie Talkie famous beep (SEF7)
425140  Small Splash (field recording walk with daughter - rec 3).wav (gis_sweden)
763619  Rock splash (KalanaJ)
509524  Cat Purr (msalvado)
802593  Creaking Floorboards 11 (qubodup)
802595  Creaking Floorboards 13 Long Slow (qubodup)
636576  Small Town at night.wav (nathanaellentz)
250541  Ambience street binaural (jhumbucker)
"""

ONE = {
    # name: (sound, loudness)
    "step0": (lambda: fade(first(onset(cut(521590, 0.0, 0.7, 1.15, 90)), 0.16)), -24),
    "step1": (lambda: fade(first(onset(cut(521590, 0.7, 1.4, 1.2, 90)), 0.16)), -24),
    "step2": (lambda: fade(first(onset(cut(521590, 1.5, 2.2, 1.1, 90)), 0.16)), -24),
    "land0": (lambda: fade(mix(first(onset(cut(695848, rate=0.8, lo=60)), 0.4) * 0.8, first(onset(cut(521590, 0, 0.7, 0.8)), 0.25))), -17),
    "land1": (lambda: fade(first(onset(cut(553886, rate=0.8, lo=60)), 0.4)), -17),
    "kick0": (lambda: fade(first(onset(cut(763619, rate=1.5, lo=140)), 0.32), 0.003, 0.2), -17),
    "kick1": (lambda: fade(first(onset(cut(425140, rate=1.3, lo=140)), 0.32), 0.003, 0.2), -17),
    "splash0": (lambda: fade(first(onset(cut(763619, lo=120)), 1.4), b=0.5), -17),
    "drench": (lambda: fade(mix(first(cut(698306, 3, 8, 0.8, 60), 2.6), first(onset(cut(763619, rate=0.6)), 2.0) * 1.3), 0.02, 1.4), -13),
    "hiss0": (lambda: fade(first(onset(cut(170235, lo=350)), 0.9), 0.01, 0.6), -21),
    "hiss1": (lambda: fade(first(onset(cut(862443, lo=350)), 0.9), 0.01, 0.6), -21),
    "hiss2": (lambda: fade(first(onset(cut(235597, lo=350)), 0.9), 0.01, 0.6), -21),
    "glass0": (lambda: fade(first(onset(cut(540451, lo=150)), 1.1), b=0.3), -15),
    "glass1": (lambda: fade(first(onset(cut(805170, lo=150)), 1.2), b=0.3), -15),
    "glass2": (lambda: fade(first(onset(cut(648134, lo=150)), 1.6), b=0.4), -15),
    "crash": (lambda: fade(mix(first(onset(cut(487128)), 3.4), first(onset(cut(788380, rate=0.6)), 2.4) * 1.2, first(onset(cut(711656, rate=0.7)), 2.2)), b=0.9), -13),
    "groan0": (lambda: fade(cut(802593, rate=0.7, lo=80), 0.02, 0.3), -17),
    "groan1": (lambda: fade(first(cut(802595, rate=0.62, lo=80), 2.6), 0.02, 0.5), -17),
    "door0": (lambda: fade(first(onset(cut(537737, lo=70)), 0.9), b=0.2), -17),
    "door1": (lambda: fade(first(onset(cut(695848, lo=70)), 0.7), b=0.2), -16),
    "clank0": (lambda: fade(first(onset(cut(816649, rate=1.25, lo=200)), 0.6), b=0.2), -17),
    "clank1": (lambda: fade(first(onset(cut(329962, rate=0.85, lo=200)), 0.8), b=0.4), -19),
    "squeak0": (lambda: fade(first(cut(861827, 0.2, rate=0.9, lo=250), 1.0), 0.02, 0.2), -20),
    "squeak1": (lambda: fade(first(onset(cut(505061, lo=250)), 0.7), 0.01, 0.2), -20),
    "bang0": (lambda: fade(mix(first(onset(cut(750683)), 2.6), first(onset(cut(543540, rate=0.7)), 1.6) * 0.7), b=0.9), -11),
    "bang1": (lambda: fade(first(onset(cut(543540, rate=0.85)), 2.0), b=0.7), -11),
    "whee0": (lambda: fade(first(cut(455547, lo=300), 1.6), 0.02, 0.3), -18),
    "whee1": (lambda: fade(first(cut(140723, lo=300), 1.6), 0.02, 0.3), -18),
    "fuse": (lambda: fade(first(cut(675769, 1, lo=400), 1.6), 0.05, 0.3), -22),
    "whoomp": (lambda: fade(mix(first(cut(494827, 0.5, rate=0.6, hi=900), 1.3) * np.hanning(int(1.3 * R))[: int(1.3 * R)], first(onset(cut(750683, rate=0.55, hi=700)), 1.3) * 0.6, first(cut(563764, 8, 10, 0.8, 350, 2500), 1.3) * np.hanning(int(1.3 * R)) * 2.2), 0.01, 0.6), -13),
    "bounce0": (lambda: fade(mix(first(onset(cut(540276, rate=0.8)), 0.8), first(onset(cut(391945, rate=0.7)), 0.7)), b=0.3), -15),
    "flap0": (lambda: fade(first(onset(cut(391945)), 0.6), b=0.2), -20),
    "yow0": (lambda: fade(first(onset(cut(564873, rate=1.3, lo=150)), 0.9), b=0.2), -16),
    "yow1": (lambda: fade(first(onset(cut(710650, rate=1.25, lo=150)), 0.7), b=0.15), -16),
    "yow2": (lambda: fade(first(onset(cut(751702, rate=1.25, lo=150)), 1.0), b=0.2), -16),
    "meow0": (lambda: fade(onset(cut(448018, lo=200)), b=0.1), -18),
    "meow1": (lambda: fade(onset(cut(877612, lo=200)), b=0.1), -18),
    "meow2": (lambda: fade(first(onset(cut(757186, lo=200)), 1.3), b=0.3), -18),
    "purr": (lambda: fade(first(cut(509524, 1, lo=60), 1.8), 0.2, 0.6), -22),
    "chirp0": (lambda: fade(onset(cut(877612, rate=1.7, lo=300)), b=0.1), -19),
    "chirp1": (lambda: fade(onset(cut(448018, rate=1.9, lo=300)), b=0.1), -19),
    "bell": (lambda: fade(first(onset(cut(396551, lo=200)), 2.0), b=0.6), -17),
    "cheer0": (lambda: fade(first(cut(752709, lo=120), 2.8), 0.02, 0.9), -17),
    "cheer1": (lambda: fade(first(cut(858309, lo=120), 4.6), 0.05, 1.6), -18),
    "radio0": (lambda: fade(cut(701327, lo=300), b=0.04), -23),
    "radio1": (lambda: fade(cut(701326, lo=300), b=0.04), -24),
    "horn": (lambda: fade(first(cut(636075), 5.5), 0.05, 1.8), -15),
    "whistle": (lambda: fade(cut(71778, lo=200), 0.02, 0.5), -17),
    "gull": (lambda: fade(first(cut(699979, 1.0, lo=300), 3.0), 0.05, 0.6), -24),
    "thunder": (lambda: fade(first(cut(237732, 4, hi=1500), 6), 0.3, 2.5), -17),
}

LOOPS = {
    "jet": (lambda: loop(mix(cut(852533, 2, 9, lo=160) / (rms(cut(852533, 2, 9, lo=160))), cut(371715, 0.6, 5.6, lo=300) / rms(cut(371715, 0.6, 5.6, lo=300)) * 0.5)[: int(5 * R)]), -17, 96),
    "fire": (lambda: loop(tame(mix(cut(508110, 2, 14, lo=80) / rms(cut(508110, 2, 14, lo=80)), cut(563764, 5, 17, lo=60) / rms(cut(563764, 5, 17, lo=60)) * 0.7), 3.0)), -21, 80),
    "roar": (lambda: loop(cut(494827, 0.2, None, 0.85, 50, 3200)), -17, 64),
    "night": (lambda: loop(cut(636576, 10, 24, lo=90)), -31, 56),
    "street": (lambda: loop(cut(250541, 10, 24, lo=120)), -31, 56),
    "sea": (lambda: loop(cut(692542, 4, 18, lo=70)), -26, 56),
    "train": (lambda: loop(cut(803178, 14, 28, lo=60)), -20, 72),
    "wind": (lambda: loop(cut(367329, 2, 16, lo=70)), -25, 56),
    "rain": (lambda: loop(cut(409403, 10, 24, lo=90)), -22, 72),
    "heli": (lambda: loop(cut(479511, 6, 13, lo=50)), -20, 56),
    "waltz": (lambda: loop(cut(826247, 0, 20, lo=80), 0.2), -20, 80),
}


def report(name, x):
    phone = band(x, 300)
    print(f"{name:9s} {len(x) / R:5.2f}s  rms {20 * np.log10(rms(x)):6.1f}  peak {20 * np.log10(np.abs(x).max()):5.1f}  on a phone {20 * np.log10(rms(phone)):6.1f}")


def main():
    out = PUBLIC / "audio" / "high-pressure"
    out.mkdir(parents=True, exist_ok=True)
    pos, parts, where = 0.05, [np.zeros(int(0.05 * R))], {}
    for name, (make, db) in ONE.items():
        x = level(make(), db)
        report(name, x)
        where[name] = (round(pos, 4), round(len(x) / R, 4))
        pad = np.zeros(int(0.06 * R))
        parts += [x, pad]
        pos += (len(x) + len(pad)) / R
        if PREVIEW:
            PREVIEW.mkdir(parents=True, exist_ok=True)
            sf.write(PREVIEW / f"{name}.mp3", x, R, format="MP3")
    sf.write(out / "effects.mp3", np.concatenate(parts), R, format="MP3", compression_level=0.72)
    for name, (make, db, _) in LOOPS.items():
        x = level(make(), db)
        report(name, x)
        # A little of the start again at the end, so the player can loop inside it.
        y = np.concatenate([x, x[: int(0.12 * R)]])
        sf.write(out / f"{name}.mp3", y, R, format="MP3", compression_level=0.8)
        where[name] = (0, round(len(x) / R, 4))
        if PREVIEW:
            sf.write(PREVIEW / f"loop-{name}.mp3", np.concatenate([x, x])[: 12 * R], R, format="MP3")
    lines = ["/** Where each sound sits, and how long loops are. Written by scripts/art/high-pressure/sounds.py. */", "export const SPRITE = {"]
    lines += [f"  {n}: [{a}, {b}]," for n, (a, b) in where.items() if n not in LOOPS]
    lines += ["} as const;", "export const LOOP = {"] + [f"  {n}: {b}," for n, (_, b) in where.items() if n in LOOPS] + ["} as const;", ""]
    SPRITE.write_text("\n".join(lines))
    print("total", sum(f.stat().st_size for f in out.iterdir()) // 1024, "KB")


main()

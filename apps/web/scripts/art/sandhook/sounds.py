"""Cuts, shapes, balances and measures every sound in Sandhook.

  run.sh sounds.py <folder of <freesound id>.mp3> <public folder> <sprite.ts> [preview folder]

Every recording is CC0 from freesound.org (SOURCES, each checked on its own
page). Beasts' voices are camels, cows, alligators, a seal and a horse, slowed
to the size of the animal. The rope's singing is recorded wind put through the
resonances of a stretched line, which is how a real one sings.

effects.mp3 holds all the takes end to end; sprite.ts says where each one is.
wind.mp3, slide.mp3, storm.mp3 and camp.mp3 are loops.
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
rng = np.random.default_rng(5)

SOURCES = """
627070 SAND POUR                              nicoproson            | the board on sand
592379 Ski passby                             cribbler              | the board, carving
467301 Sand sliding out of shovel slowly      XfiXy8                | spray
326304 sandfall5                              Wagna                 | sand falling
426174 Soil Slide                             NeoSpica              | sand on the move
383490 Footsteps on sand                      Daphne_in_Wonderland  | steps, hops
483236 Fall on Gravel                         craigsmith            | landings, falls
457528 Avalanche Hit                          Breviceps             | heavy landings
870820 Land Slide, Filtered                   CHallSmith            | a beast in the sand
675736 Landslide                              craigsmith            | a beast breaking out
82722  Digging                                prozaciswack          | a beast going under
402710 Desert wind stereo                     KasDonatov            | wind, storm, the rope's singing
559079 Foley_Leather_Stress_Mono              Nox_Sound             | rope and hide under strain
500143 mooring hawsers creak                  phonoflora            | the rope, tight
676988 Stretch - Short                        NearTheAtmoshphere    | the rope, about to go
529925 Whip Crack                             SciFiSounds           | the rope snapping
719638 Lasso rope being spun                  zapsplat.com          | the throw
875462 Whooshes                               IENBA                 | the throw, the jump
541975 grappling hook                         16bitstudios          | the hook
743261 Small but Heavy Cast Iron Objects      qubodup               | the hook biting
399539 Metal-hit                              Vendarro              | iron coming free
641048 Metallic Scrape 2                      magnuswaker           | iron moving in the hide
423288 Fire Iron, Clanging metal              ninjaotter            | iron
401622 Chain Rattling - 1                     Roxis_Boy             | the great irons
385912 Camels                                 Pol                   | Moller
693564 Dromedaries mooing                     schots                | Moller, Tarrow
852641 Alpaca; High Moan                      TheKingOfGeeks360     | the herd
527844 Alligator Growls 02                    D.jones               | Kesh, Grindle
437960 Seal Bark                              craigsmith            | Kesh
184831 Mooing Cows, Sad, Upset                Hitrison              | Old Wen
546481 Cow Moo                                invertedturtle        | Grindle, the Sleeper
684188 whale song                             muri_kuri             | the Sleeper
547826 Dragon Sounds Heavy Breathing          Karma-Ron             | breath
397236 Horse Snort                            black_trillium        | breath
217657 earth rumble                           Reitanna              | the ground
719551 Earthquake rumble                      betostado99           | the ground
546677 Thunder                                trezz77               | lightning
267551 Thunder2                               Yoyodaman234          | lightning
589866 Wooden Planks, Breaking Wood           TheLittleCrow         | a yacht going over
562189 snd_box_smash                          gristi                | walls
488660 Tumbling Rocks                         Fission9              | walls
330638 Cloth Flapping On A Clothesline        leonelmail            | sails, scarf
527737 Angry frustrated and disappointed      khenshom              | raiders
764657 ice cracking                           getwecked             | glass
488509 ice                                    03Thib                | glass
352611 singing bowl                           macdaddyno1           | a relic
398496 wind chimes - single 04                Anthousai             | flags
479998 Blowing Note on Cow Horn               craigsmith            | your call
248303 campfire in a forest at night          Duophonic             | the camp
546844 goatbell                               skoul                 | the camp
878238 UI Click Wooden                        Qvantor               | buttons
"""

cache = {}


def raw(i):
    if i not in cache:
        x, r = sf.read(RAW / f"{i}.mp3", always_2d=True)
        # Nothing needs more than the first minute and a half.
        x = x[: r * 90].mean(1)
        if r != R:
            x = resample_poly(x, R, r)
        cache[i] = x / max(1e-6, np.abs(x).max())
    return cache[i]


def speed(x, rate):
    """Play it faster or slower, like tape: slower is lower, and sounds bigger."""
    if rate == 1:
        return x
    n = int(len(x) / rate)
    return np.interp(np.arange(n) * rate, np.arange(len(x)), x)


def band(x, lo=None, hi=None, order=3):
    if lo and hi:
        s = butter(order, [lo, hi], "bandpass", fs=R, output="sos")
    else:
        s = butter(order, lo or hi, "highpass" if lo else "lowpass", fs=R, output="sos")
    return sosfiltfilt(s, x)


def running(x, n):
    """Average of every n in a row."""
    c = np.cumsum(np.concatenate([[0], x]))
    return (c[n:] - c[:-n]) / n


def loud(x, win=0.02):
    n = int(win * R)
    return np.sqrt(np.maximum(running(np.pad(x, (n // 2, n - 1 - n // 2)) ** 2, n), 0) + 1e-12)


def pick(i, seconds, n=1, rate=1.0, lead=0.03, skip=0.0, until=None):
    """The n liveliest pieces of a recording, each starting just before something happens."""
    x = raw(i)[int(skip * R) : None if until is None else int(until * R)]
    need = int(seconds * rate * R)
    if len(x) <= need:
        return [speed(x, rate)] * n
    e = loud(x, 0.03)
    rise = np.maximum(0, e - np.roll(e, int(0.05 * R)))
    c = np.cumsum(np.concatenate([[0], e**2]))
    ends = np.minimum(np.arange(len(x)) + need, len(x))
    score = np.sqrt((c[ends] - c[:-1]) / need) * 0.6 + rise
    score[max(0, len(x) - need) :] = 0
    out = []
    for _ in range(n):
        k = int(score.argmax())
        a = max(0, k - int(lead * rate * R))
        out.append(speed(x[a : a + need], rate))
        score[max(0, k - need) : k + need] = 0
        if score.max() <= 0:
            score[:] = np.random.default_rng(len(out)).random(len(score)) * 0.01
            score[max(0, len(x) - need) :] = 0
    return out


def fade(x, a=0.004, b=0.08):
    x = x.copy()
    n, m = min(len(x), int(a * R)), min(len(x), int(b * R))
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m) ** 1.6
    return x


def lay(*parts):
    """(sound, seconds late, gain) on top of each other."""
    n = max(int(t * R) + len(x) for x, t, _ in parts)
    out = np.zeros(n)
    for x, t, g in parts:
        k = int(t * R)
        out[k : k + len(x)] += x * g
    return out


def unit(x):
    return x / max(1e-6, np.sqrt(np.mean(x[np.abs(x) > 1e-3] ** 2)) if (np.abs(x) > 1e-3).any() else 1)


def warm(x, k=1.6):
    """A little saturation: brings a deep voice up to where a phone can play it."""
    return np.tanh(unit(x) * 0.35 * k) / k


def open_air(x, seconds=0.9, wet=0.16):
    """Dunes give back a soft, short, dull answer."""
    n = int(seconds * R)
    ir = rng.normal(0, 1, n) * np.exp(-np.arange(n) / R * 6.5)
    ir = band(ir, None, 1800)
    y = fftconvolve(np.concatenate([x, np.zeros(n)]), ir)[: len(x) + n]
    y *= np.sqrt(np.mean(x**2)) / max(1e-9, np.sqrt(np.mean(y**2)))
    return np.concatenate([x, np.zeros(n)]) + y * wet


def voice(ids, rate, seconds, n, hi=5200, lo=70, body=0.5):
    """An animal's call, slowed to its size, with a second throat under it."""
    out = []
    for k in range(n):
        i, r = ids[k % len(ids)]
        x = pick(i, seconds, 1 + k // len(ids), rate * r * (1 + 0.05 * (k % 3 - 1)))[-1]
        under = speed(x, 0.5)[: len(x)]
        y = unit(band(x, lo, hi)) + body * unit(band(under, 45, 900))[: len(x)]
        # Rasp in the throat: overtones of the same call, where a phone can still play it.
        y = unit(y) + 0.95 * unit(band(np.tanh(unit(x) * 2.6), 380, 2800))
        out.append(open_air(fade(warm(y), 0.05, 0.3), 1.3, 0.22))
    return out


def singing(f, seconds):
    """Wind on a tight line: narrow resonances at the line's own harmonics."""
    w = raw("402710")
    k = rng.integers(0, len(w) - int(seconds * R) - 1)
    x = w[k : k + int(seconds * R)] + rng.normal(0, 0.05, int(seconds * R))
    out = np.zeros(len(x))
    for h, g in ((1, 1), (2, 0.65), (3, 0.42), (4.02, 0.26), (5.05, 0.16), (7.1, 0.08)):
        c = f * h
        out += unit(sosfilt(butter(2, [c * 0.988, c * 1.012], "bandpass", fs=R, output="sos"), x)) * g
    return out


def loop(x, cross=1.2):
    """Ends where it begins."""
    n = int(cross * R)
    t = np.sin(np.linspace(0, np.pi / 2, n))
    y = x[: len(x) - n].copy()
    y[:n] = x[:n] * t + x[-n:] * t[::-1]
    return y


E = {}
E["throw"] = [lay((unit(band(a, 250)), 0, 0.5), (unit(b), 0.02, 0.4)) for a, b in zip(pick("719638", 0.55, 3), pick("875462", 0.5, 3))]
E["hook"] = [open_air(lay((unit(band(a, 220)), 0, 0.8), (unit(b), 0.01, 0.35), (unit(c), 0.0, 0.3))) for a, b, c in zip(pick("743261", 0.16, 3, 0.8), pick("423288", 0.5, 3, 0.85), pick("541975", 0.4, 3))]
E["creak"] = [fade(unit(band(x, 160, 7000)), 0.02, 0.15) for x in pick("559079", 0.8, 4, 0.8) + pick("500143", 0.9, 3, 1.1)]
E["sing"] = [fade(singing(f, 1.6), 0.15, 0.5) for f in (392, 440)]
E["fray"] = [fade(unit(band(x, 300)), 0.005, 0.1) for x in pick("676988", 0.5, 2, 1.1) + pick("559079", 0.35, 2, 1.5)]
E["snap"] = [open_air(lay((unit(band(a, 200)), 0, 1), (unit(b), 0.0, 0.4)), 0.8, 0.25) for a, b in zip(pick("529925", 0.4, 2, 0.8), pick("875462", 0.4, 2))]
E["land"] = [lay((unit(band(a, 110)), 0, 0.8), (unit(band(b, 500)), 0.02, 0.4)) for a, b in zip(pick("483236", 0.5, 4, 1.0), pick("467301", 0.55, 4))]
E["slam"] = [lay((unit(band(a, 90)), 0, 0.8), (unit(b), 0, 0.6), (unit(band(c, 400)), 0.05, 0.4)) for a, b, c in zip(pick("457528", 0.9, 2), pick("483236", 0.7, 2, 0.75), pick("326304", 1.0, 2))]
E["tumble"] = [lay((unit(a), 0, 0.7), (unit(b), 0.35, 0.6), (unit(band(c, 300)), 0.1, 0.4)) for a, b, c in zip(pick("483236", 0.8, 2, 0.9), pick("383490", 0.7, 2, 0.8), pick("426174", 1.2, 2))]
E["step"] = [fade(unit(band(x, 150)), 0.004, 0.06) for x in pick("383490", 0.24, 7, 1.15)]
E["hop"] = [lay((unit(band(a, 300, 5500)), 0, 0.6), (unit(b), 0, 0.25)) for a, b in zip(pick("467301", 0.35, 3, 1.3), pick("875462", 0.35, 3, 1.2))]
E["spray"] = [fade(unit(band(x, 500)), 0.03, 0.25) for x in pick("592379", 0.7, 4, 1.0) + pick("467301", 0.6, 2)]
E["burst"] = [open_air(fade(lay((unit(band(a, 60)), 0, 0.7), (unit(b), 0.05, 0.6), (unit(band(c, 400)), 0.2, 0.5)), 0.01, 0.6), 1.2) for a, b, c in zip(pick("675736", 1.8, 3, 0.8), pick("870820", 1.8, 3), pick("326304", 1.6, 3, 0.8))]
E["dive"] = [fade(lay((unit(band(a, 70, 4000)), 0, 0.7), (unit(b), 0.1, 0.5)), 0.03, 0.5) for a, b in zip(pick("82722", 1.4, 2, 0.7), pick("870820", 1.5, 2, 0.8))]
E["moller"] = voice([("385912", 1.0), ("693564", 0.8)], 0.55, 1.7, 5, 4200)
E["kesh"] = voice([("437960", 0.62), ("527844", 1.15)], 0.8, 1.2, 5, 6500, 120, 0.35)
E["tarrow"] = voice([("693564", 1.0), ("852641", 0.62)], 0.78, 1.5, 5, 5600)
E["grindle"] = voice([("527844", 0.85), ("546481", 0.7)], 0.62, 1.7, 5, 3800, 60, 0.7)
E["wen"] = voice([("184831", 0.9), ("546481", 0.8)], 0.42, 2.6, 5, 3400, 60, 0.7)
E["sleeper"] = voice([("684188", 0.7), ("546481", 0.55)], 0.3, 4.5, 2, 2600, 45, 1.0)
E["breath"] = [fade(unit(band(x, 120, 4200)), 0.06, 0.3) for x in pick("547826", 1.4, 3, 0.7) + pick("397236", 1.2, 2, 0.55)]
E["grind"] = [fade(lay((unit(band(a, 180, 6000)), 0, 0.6), (unit(b), 0.0, 0.5)), 0.03, 0.2) for a, b in zip(pick("641048", 0.8, 3, 0.55), pick("559079", 0.8, 3, 0.6))]
E["clench"] = [lay((unit(band(a, 90, 3000)), 0, 0.7), (unit(b), 0.03, 0.4)) for a, b in zip(pick("559079", 0.6, 2, 0.45), pick("423288", 0.4, 2, 0.6))]
E["free"] = [open_air(lay((unit(band(a, 200)), 0, 0.8), (unit(b), 0.04, 0.5), (unit(band(c, 300)), 0.1, 0.3)), 1.6, 0.3) for a, b, c in zip(pick("399539", 1.3, 2, 0.8), pick("641048", 0.6, 2, 0.8), pick("401622", 0.8, 2))]
E["great"] = [open_air(lay((unit(a), 0, 0.7), (unit(band(b, 60)), 0.1, 0.8), (unit(band(c, 150)), 0.0, 0.5)), 2.0, 0.35) for a, b, c in zip(pick("401622", 2.2, 1, 0.5), pick("675736", 2.4, 1, 0.6), pick("399539", 2.0, 1, 0.45))]
E["quake"] = [fade(lay((unit(band(a, 50)), 0, 0.5), (unit(band(b, 300, 3000)), 0, 0.6)), 0.2, 1.2) for a, b in zip(pick("217657", 3.2, 2, 0.9), pick("719551", 3.2, 2, 1.3))]
E["thunder"] = [fade(unit(band(x, 60)), 0.003, 1.0) for x in pick("546677", 2.8, 2) + pick("267551", 2.8, 1)]
E["sizzle"] = [fade(unit(band(x, 900, 7000)), 0.2, 0.05) for x in pick("326304", 1.2, 2, 0.8)]
E["wreck"] = [open_air(lay((unit(a), 0, 0.8), (unit(b), 0.12, 0.6), (unit(c), 0.3, 0.3))) for a, b, c in zip(pick("589866", 1.5, 2), pick("562189", 0.8, 2, 0.9), pick("330638", 1.0, 2))]
E["wall"] = [open_air(lay((unit(band(a, 70)), 0, 0.8), (unit(b), 0.05, 0.7), (unit(band(c, 80)), 0, 0.5))) for a, b, c in zip(pick("488660", 2.0, 2, 0.85), pick("562189", 0.9, 2, 0.7), pick("457528", 1.0, 2))]
E["shout"] = [open_air(fade(unit(band(x, 220, 5000)), 0.02, 0.15), 0.9, 0.3) for x in pick("527737", 0.8, 5, 1.03)]
E["sail"] = [fade(unit(band(x, 150)), 0.03, 0.2) for x in pick("330638", 0.9, 4)]
E["glass"] = [fade(unit(band(x, 500)), 0.004, 0.2) for x in pick("764657", 0.6, 3) + pick("488509", 0.6, 2, 1.1)]
E["relic"] = [fade(unit(band(pick("352611", 4.0, 1)[0], 150)), 0.004, 1.8)]
E["flag"] = [fade(unit(band(speed(pick("398496", 1.6, 1)[0], r), 400)), 0.003, 0.8) for r in (1.0, 1.122, 1.26, 1.335, 1.498)]
E["horn"] = [open_air(fade(unit(band(speed(pick("479998", 2.2, 1, 0.8)[0], r), 100, 5000)), 0.06, 0.4), 2.2, 0.4) for r in (1.0, 0.94)]
E["bell"] = [fade(unit(band(x, 400)), 0.003, 0.5) for x in pick("546844", 1.1, 4)]
E["tap"] = [fade(unit(x), 0.002, 0.04) for x in pick("878238", 0.12, 2)]

# How loud each is, in dB below full: the ones you must hear sit highest.
LEVEL = dict(throw=-19, hook=-14, creak=-25, sing=-21, fray=-17, snap=-11, land=-19, slam=-14, tumble=-16, step=-26, hop=-22, spray=-23, burst=-13, dive=-16, moller=-14, kesh=-14, tarrow=-14, grindle=-13, wen=-13, sleeper=-12, breath=-22, grind=-18, clench=-16, free=-11, great=-10, quake=-14, thunder=-11, sizzle=-18, wreck=-13, wall=-12, shout=-17, sail=-24, glass=-22, relic=-15, flag=-18, horn=-13, bell=-24, tap=-18)


def level(x, db):
    """Set by its loudest quarter second, as an ear would."""
    n = min(len(x), int(0.25 * R))
    e = np.sqrt(running(x**2, n).max())
    y = x * 10 ** (db / 20) / max(1e-9, e)
    peak = np.abs(y).max()
    if peak > 0.85:
        # Round off a spike rather than turn the rest down.
        y = np.tanh(y / peak * 1.8) / np.tanh(1.8) * 0.85
    return y


def third(x):
    """Middle of the spectrum, Hz, and what's left on a phone's speaker, dB."""
    s = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / R)
    mid = f[np.searchsorted(np.cumsum(s), s.sum() / 2)]
    y = sosfilt(butter(4, 350, "highpass", fs=R, output="sos"), x)
    return mid, 10 * np.log10(np.mean(y**2) / np.mean(x**2) + 1e-9)


out, table, at, notes = [np.zeros(int(0.05 * R))], {}, 0.05, []
if PREVIEW:
    PREVIEW.mkdir(parents=True, exist_ok=True)
for name, takes in E.items():
    table[name] = []
    show = []
    for x in takes:
        y = level(fade(np.nan_to_num(x), 0.003, 0.06), LEVEL[name])
        table[name].append([round(at, 4), round(len(y) / R, 4)])
        out += [y, np.zeros(int(0.06 * R))]
        at += len(y) / R + 0.06
        show += [y, np.zeros(int(0.35 * R))]
    whole = np.concatenate(show)
    mid, left = third(np.concatenate(takes[:1]))
    notes.append(f"{name:9s} {len(takes)} takes  {sum(len(t) for t in takes) / R:5.1f} s  peak {20 * np.log10(np.abs(whole).max()):6.1f} dB  middle {mid:5.0f} Hz  on a phone {left:5.1f} dB")
    if PREVIEW:
        sf.write(PREVIEW / f"{name}.mp3", whole.astype(np.float32), R, format="MP3")
folder = PUBLIC / "audio" / "sandhook"
folder.mkdir(parents=True, exist_ok=True)


def save(name, x, rate=R, quality=0.74):
    with sf.SoundFile(folder / f"{name}.mp3", "w", rate, 1, format="MP3", subtype="MPEG_LAYER_III", compression_level=quality) as f:
        f.write(x.astype(np.float32))


save("effects", np.concatenate(out))
w = raw("402710")
wind = loop(band(w[: 24 * R], 90, 5200))
save("wind", level(wind, -21), quality=0.75)
slow = speed(w[8 * R : 34 * R], 0.72)
storm = loop(unit(band(slow, 80)) + 0.5 * unit(np.resize(band(raw("719551"), 60, 1200), len(slow))) + 0.35 * unit(np.resize(band(raw("326304"), 900), len(slow))))
save("storm", level(storm[: 24 * R], -16), quality=0.75)
s = raw("627070")
slide = loop(unit(band(s[4 * R : 13 * R], 260, 9000)) + 0.35 * unit(np.resize(band(raw("592379"), 600, 9000), 9 * R)), 0.9)
save("slide", level(slide, -17), quality=0.7)
fire = loop(band(raw("248303")[10 * R : 34 * R], 120))
bells = np.zeros(len(fire))
for k, x in enumerate(pick("546844", 1.1, 5)):
    j = int((2.5 + k * 4.3) * R)
    bells[j : j + len(x)] += unit(band(x, 500))[: len(bells) - j] * 0.06
save("camp", level(unit(fire) * 0.4 + bells, -22), quality=0.75)
SPRITE.write_text("/** Where each take is in effects.mp3: [start, length] in seconds. Written by scripts/art/sandhook/sounds.py. */\nexport const SPRITE = " + json.dumps(table) + " as const satisfies Record<string, readonly (readonly [number, number])[]>;\n")
print("\n".join(notes))
if PREVIEW:
    (PREVIEW / "measurements.txt").write_text("\n".join(notes) + "\n")
    # A minute of play, roughly mixed.
    n = 60 * R
    mix = np.resize(level(wind, -21), n) * 0.7
    ride = np.resize(level(slide, -17), n) * (0.35 + 0.3 * np.sin(np.arange(n) / R * 0.9) ** 2)
    mix += ride
    plan = "0.5 throw,1 hook,2 creak,3 moller,4.5 sing,5.5 spray,7 burst,9 throw,9.4 hook,11 creak,12 sing,13 fray,14 snap,16 throw,16.5 hook,19 breath,20 hop,21 step,21.3 step,21.6 step,22 step,23 moller,24 clench,26 grind,27.5 grind,29 clench,31 grind,32.5 free,33.5 moller,36 burst,38 land,40 shout,41 throw,41.5 hook,44 wreck,46 flag,47 flag,48 relic,51 horn,53.5 burst,56 thunder"
    for item in plan.split(","):
        t, name = item.strip().split()
        x = level(E[name][int(float(t)) % len(E[name])], LEVEL[name])
        k = int(float(t) * R)
        mix[k : k + len(x)] += x[: n - k]
    mix = np.tanh(mix * 1.1)
    sf.write(PREVIEW / "a-minute-of-play.mp3", mix.astype(np.float32), R, format="MP3")
    sf.write(PREVIEW / "a-minute-of-play-on-a-phone.mp3", sosfilt(butter(4, 350, "highpass", fs=R, output="sos"), mix).astype(np.float32), R, format="MP3")

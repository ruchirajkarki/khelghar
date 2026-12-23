#!/usr/bin/env python3
"""Cut Echolight's sounds out of real recordings, all CC0, from freesound.org.

  uv run --with numpy --with scipy --with soundfile \
    apps/web/scripts/art/echolight-sounds.py <folder of <sound id>.mp3> [output folder]

The bat's own voice is a real bat's echolocation, slowed until people can hear
it. Everything rings in the cave's own reverb, added by the game (sounds.ts).

  755272 bat echolocation at 0.07 times speed   Garuda1982
  826677 Baby Chick, Peep                       TheKingOfGeeks360
  402929 Drops in the small cave                Selector
  177958 Water Dripping in Cave                 Sclolex
  804853 Cave Ambience, Vieng Xai, Laos         marc.om
  806574 Bat Sounds, Lod Cave, Thailand         marc.om
  561009 Light Wing Flap                        TurboFool
  475287 Peeble_On_Peeble                       Kragnour
  667283 Stone Scrape 2                         alegemaate
  549899 small wine glass                       Tairblenn
  547826 Dragon Sounds Heavy Breathing          Karma-Ron
  841350 Dog Teeth Clattering Clicking          qubodup
  456366 Dog Crunching Crackers                 Bon_Vivant_Pictures
  539823 Bubbles 001                            ristooooo1
  545823 Water Splosh                           benj500
"""

import pathlib
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

RAW = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(
    sys.argv[2]
    if len(sys.argv) > 2
    else pathlib.Path(__file__).resolve().parents[2] / "public/audio/echolight"
)
OUT.mkdir(parents=True, exist_ok=True)
R = 32000


def cut(name, start, end, rate=1.0, low=None, high=None):
    """A piece of a recording, played `rate` times as fast."""
    x, r = sf.read(RAW / f"{name}.mp3", always_2d=True)
    x = x.mean(1)[int(start * r) : int(end * r)]
    x = resample_poly(x, R, int(r * rate))
    if low:
        x = sosfiltfilt(butter(4, low, "highpass", fs=R, output="sos"), x)
    if high:
        x = sosfiltfilt(butter(4, high, "lowpass", fs=R, output="sos"), x)
    return x


def shape(x, fade_in=0.003, fade_out=0.05):
    a, b = int(fade_in * R), int(min(fade_out * R, len(x) * 0.8))
    x = x.copy()
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b) ** 1.5
    return x


def mix(*parts):
    """Lay (sound, loudness, delay) over each other."""
    n = max(int(d * R) + len(x) for x, _, d in parts)
    out = np.zeros(n)
    for x, g, d in parts:
        at = int(d * R)
        out[at : at + len(x)] += g * x / (np.abs(x).max() + 1e-9)
    return out


def save(name, x, peak=0.8):
    # Round off lone spikes, so quiet clicks and drips can be turned up.
    top = 9 * np.sqrt((x**2).mean())
    x = np.tanh(x / top)
    x = x / (np.abs(x).max() + 1e-9) * peak
    sf.write(OUT / f"{name}.mp3", x.astype(np.float32), R, format="MP3", bitrate_mode="VARIABLE", compression_level=0.6)
    print(f"{name:10} {len(x) / R:5.2f}s {(OUT / f'{name}.mp3').stat().st_size // 1024:4} KB  rms {np.sqrt((x**2).mean()):.3f}")


def loop(x, cross):
    """Fold the end into the start so it repeats without a seam."""
    n = int(cross * R)
    k = np.sqrt(np.linspace(0, 1, n))
    body = x[: len(x) - n].copy()
    body[:n] = body[:n] * k + x[-n:] * k[::-1]
    return body


save("call", shape(cut("755272", 5.12, 6.9, 1.3, 350), 0.004, 0.5), 0.9)
save("chirp", shape(cut("755272", 0.36, 1.1, 2.5, 700), 0.003, 0.15), 0.8)
save("pup1", shape(cut("826677", 6.02, 6.22, 1.3, 2500), 0.004, 0.05), 0.6)
save("pup2", shape(cut("826677", 6.27, 6.5, 1.22, 2500), 0.004, 0.05), 0.6)
save("drip1", shape(cut("402929", 72.035, 72.6, 1.0, 300), 0.002, 0.2))
save("drip2", shape(cut("402929", 13.405, 13.9, 0.9, 300), 0.002, 0.2))
save("drip3", shape(cut("177958", 34.865, 35.7, 1.0, 250), 0.002, 0.3))
save("cave", loop(cut("804853", 24, 41, 1.0, 50, 5000), 2.0), 0.5)
save("colony", shape(cut("806574", 10, 18, 0.8, 600), 0.8, 2.5), 0.5)
save("wings", loop(cut("561009", 0.2, 2.05, 1.0, 140, 6000), 0.25), 0.5)

pebble = [(3.695, 4.05), (0.565, 0.75), (1.835, 1.93), (2.585, 2.66), (2.855, 2.93)]
crash = [cut("475287", a, b, r, 60) for (a, b), r in zip(pebble, (0.3, 0.42, 0.6, 0.5, 0.7))]
save("stone", shape(mix((crash[0], 1, 0), (crash[1], 0.6, 0.06), (crash[2], 0.3, 0.42), (crash[3], 0.22, 0.61), (crash[4], 0.12, 0.74)), 0.002, 0.3), 0.95)
save("loose", shape(cut("667283", 0.45, 1.3, 0.8, 90), 0.02, 0.25), 0.7)
save("bump", shape(cut("475287", 1.835, 1.95, 0.45, 90, 5000), 0.002, 0.12), 0.7)
for i, (a, b) in enumerate(pebble[2:]):
    save(f"step{i + 1}", shape(cut("475287", a, b, 0.62 + 0.1 * i, 400), 0.001, 0.06), 0.6)

# Struck glass, then its own strongest tones left ringing the way crystal does.
glass = cut("549899", 0, 0.868, 0.62)
power = np.abs(np.fft.rfft(glass * np.hanning(len(glass))))
freq = np.fft.rfftfreq(len(glass), 1 / R)
t = np.arange(int(3.2 * R)) / R
ring = np.zeros_like(t)
rng = np.random.default_rng(3)
for _ in range(9):
    k = int(power.argmax())
    f, p = freq[k], power[k]
    power[(freq > f * 0.95) & (freq < f * 1.05)] = 0
    for detune in (1.0, 1.0 + rng.uniform(0.0008, 0.002)):
        ring += p**0.7 * np.sin(2 * np.pi * f * detune * t + rng.uniform(0, 6)) * np.exp(-t * (1.1 + f / 2600))
save("crystal", shape(mix((glass, 1, 0), (ring * np.minimum(1, t / 0.03), 0.55, 0)), 0.001, 0.8), 0.7)

save("growl", shape(cut("547826", 16.1, 16.85, 0.6, 40, 2500), 0.05, 0.4), 0.8)
save("breath", shape(cut("547826", 9.5, 9.95, 0.72, 60), 0.05, 0.1), 0.85)
save("snap", shape(mix((cut("841350", 0.645, 0.97, 0.8), 1, 0), (cut("456366", 2.39, 2.47, 0.6), 0.6, 0.004)), 0.001, 0.12), 0.95)
save("eat", shape(cut("456366", 0.52, 0.8, 1.25, 300), 0.002, 0.06), 0.55)
save("bubbles", shape(cut("539823", 1.29, 2.2, 0.8, 100), 0.05, 0.25), 0.8)
save("splash", shape(cut("545823", 0.14, 1.7, 0.95, 60), 0.004, 0.6), 0.85)

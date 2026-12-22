#!/usr/bin/env python3
"""Make the visitors' two voices for First Contact.

elder:   a throat singer's voice, bent into new words, with a second, deeper
         self an octave below. Recording: "Tuvan Internationale Vocal, Self
         Recorded" by Cactus Ronin, CC0, https://commons.wikimedia.org/wiki/File:Tuvan_Internationale_Vocal,_Self_Recorded.wav
crystal: a made-up language said by a speech synthesiser, then spoken by
         ringing glass instead of a throat.

Needs espeak-ng on the PATH and that recording on disk:
  uv run --with numpy --with scipy --with soundfile \
    apps/web/scripts/art/first-contact-voice.py <recording.wav> [output folder]

It prints each voice's word lengths: keep WORD_SECONDS in sounds.ts the same.
"""

import pathlib
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, fftconvolve, resample_poly, sosfiltfilt

RATE = 44100
OUT = pathlib.Path(
    sys.argv[2]
    if len(sys.argv) > 2
    else pathlib.Path(__file__).resolve().parents[2] / "public/audio/first-contact"
)

# Semitones each voice sits above its source.
ELDER_SHIFT = -2
CRYSTAL_SHIFT = -6
# Below 1 is a bigger body: the vowels of the glass voice sit lower.
CRYSTAL_BODY = 0.88

# The melody of each word: syllables of (seconds, pitch bend in semitones).
SHAPES = {
    "word0": [(0.7, (-3, -5, -1))],
    "word1": [(0.2, (3, 1)), (0.4, (-1, -5))],
    "word2": [(0.6, (-3, 6))],
    "word3": [(0.55, (1, -2, 2))],
    "word4": [(0.17, (3, 3)), (0.17, (3, 3)), (0.3, (6, 2))],
    "word5": [(0.6, (6, -5))],
    "word6": [(0.28, (-5, -4)), (0.35, (0, 5))],
    "word7": [(0.4, (0, -5)), (0.25, (-7, -7))],
    "right": [(0.45, (-5, -2)), (0.7, (-1, 5, 4))],
    "wrong": [(0.14, (6, 5)), (0.14, (6, 5)), (0.6, (2, -9))],
    "goodbye": [(0.8, (-5, 1)), (1.1, (1, 6, 5)), (0.8, (2, -6))],
}
# The made-up language, in espeak-ng phonemes, in the same order.
SPOKEN = [
    "mu:Ro:", "ka:lE", "wa:ni:", "RoRa:", "tatakI", "i:lu:n", "maRai", "sE:Som",
    "mu:lu: a:ja:", "kE kE Ra:x", "o:mu: la:ja: mu:n",
]  # fmt: skip


def smooth_path(points, n, blur=0.12):
    """Ease through points over n samples."""
    path = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(points)), points)
    return gaussian_filter1d(path, blur * n / len(points), mode="nearest")


def wander(rand, n, hertz):
    """Slow random drift, about -1 to 1: no living thing holds perfectly still."""
    return smooth_path(rand.standard_normal(max(4, int(n / RATE * hertz) + 4)), n, 0.4)


def band(audio, low, high):
    return sosfiltfilt(butter(2, [low, high], "band", fs=RATE, output="sos"), audio)


def level(audio):
    return audio / (np.sqrt(np.mean(audio**2)) + 1e-9)


def swell(n, rise=0.015, fall=0.09):
    t = np.arange(n) / RATE
    return np.minimum(1, t / rise) * np.sin(np.pi / 2 * np.minimum(1, (t[-1] - t) / fall)) ** 1.5


def elder(source):
    # The strongest moments of the song, kept apart, become the syllables.
    power = np.convolve(source[: 48 * RATE] ** 2, np.ones(4410) / 4410, "same")[::441]
    moments = []
    for i in np.argsort(-power):
        if i > 100 and all(abs(i - m) > 110 for m in moments):
            moments.append(i)
        if len(moments) == 18:
            break
    starts = [int((m / 100 - 0.12) * RATE) for m in sorted(moments)]

    k = 0
    for name, shape in SHAPES.items():
        parts = []
        for seconds, bend in shape:
            n = int(seconds * RATE)
            # Like tape: playing faster is also higher.
            speed = 2 ** (smooth_path([b + ELDER_SHIFT for b in bend], n) / 12)
            at = starts[k % len(starts)] + np.cumsum(speed)
            k += 1
            voice = level(np.interp(at, np.arange(len(source)), source)) * swell(n)
            below = np.interp(np.arange(n) * 0.5, np.arange(n), voice)
            parts += [voice + 0.6 * level(below) * swell(n), np.zeros(int(0.015 * RATE))]
        yield name, np.concatenate(parts)


def said(phonemes):
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        args = ["-v", "en+f2", "-p", "50", "-s", "130", "-w", f.name, f"[[{phonemes}]]"]
        subprocess.run(["espeak-ng", *args], check=True)
        audio, rate = sf.read(f.name)
    n = int(len(audio) * RATE / rate / CRYSTAL_BODY)
    audio = np.interp(np.linspace(0, len(audio) - 1, n), np.arange(len(audio)), audio)
    loud = np.where(abs(audio) > 0.02 * abs(audio).max())[0]
    return level(audio[loud[0] : loud[-1]])


def crystal():
    edges = np.geomspace(90, 8500, 27)
    partials = [(1, 1), (2, 0.8), (2.76, 0.8), (4.1, 0.7), (5.4, 0.6), (8.9, 0.5), (11.3, 0.4), (13.3, 0.4)]
    for k, ((name, shape), phonemes) in enumerate(zip(SHAPES.items(), SPOKEN)):
        speech = said(phonemes)
        n, rand = len(speech), np.random.default_rng(k)
        bend = 0.7 * smooth_path([b for _, bends in shape for b in bends], n) + CRYSTAL_SHIFT
        glass = np.zeros(n)
        for note in (196, 294, 392.5, 589):
            pitch = note * 2 ** (bend / 12) * (1 + 0.003 * wander(rand, n, 5))
            phase = 2 * np.pi * np.cumsum(pitch) / RATE
            for ratio, loudness in partials:
                glass += loudness * np.sin(ratio * phase + rand.uniform(0, 6))
        glass = level(glass) + 0.12 * rand.standard_normal(n)
        # Give the glass the moving loudness of the speech, band by band.
        voice = sum(
            gaussian_filter1d(abs(band(speech, a, b)), 0.007 * RATE) * level(band(glass, a, b))
            for a, b in zip(edges[:-1], edges[1:])
        )
        yield name, voice * swell(n, 0.02, 0.12)


def hall(audio, wet, seconds=1.3):
    """The docking bay: a dark metal room."""
    rand = np.random.default_rng(7)
    t = np.arange(int(seconds * RATE)) / RATE
    echo = band(rand.standard_normal(len(t)) * np.exp(-t * 5) * np.minimum(1, t / 0.015), 160, 3200)
    out = fftconvolve(audio, echo / np.sqrt((echo**2).sum())) * wet
    out[: len(audio)] += audio
    tail = int(0.3 * RATE)
    out[-tail:] *= np.linspace(1, 0, tail)
    return out


def loudness(audio):
    """The loudest quarter second, counting low sounds less, as ears do."""
    ear = 0.9 * sosfiltfilt(butter(1, 500, "high", fs=RATE, output="sos"), audio) + 0.25 * audio
    n = int(0.25 * RATE)
    return np.sqrt(np.convolve(ear**2, np.ones(n) / n, "valid").max())


def save(voice, sounds, wet):
    folder = OUT / voice
    folder.mkdir(parents=True, exist_ok=True)
    seconds = []
    for name, audio in sounds:
        if name.startswith("word"):
            seconds.append(round(len(audio) / RATE, 2))
        audio = hall(np.pad(level(audio), (0, RATE // 4)), wet)
        audio = sosfiltfilt(butter(2, 45, "high", fs=RATE, output="sos"), audio)
        # Round off peaks instead of clipping them.
        audio = np.tanh(audio * 0.13 / loudness(audio) * 1.3) / 1.3
        sf.write(folder / f"{name}.mp3", audio, RATE, format="MP3", compression_level=0.5)
    print(voice, seconds)


recording, rate = sf.read(sys.argv[1], always_2d=True)
save("elder", elder(resample_poly(recording.mean(axis=1), RATE, rate)), wet=0.22)
save("crystal", crystal(), wet=0.28)

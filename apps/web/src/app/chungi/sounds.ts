/**
 * Chungi's own sounds: short synth recipes played with playSound(). Made for
 * Khelghar, no audio files.
 */
import type { SoundRecipe } from "@khelghar/themes";

/** The soft thwap of a rubber-band ball on a foot. */
export const KICK: SoundRecipe = {
  notes: [
    { wave: "noise", freq: 0, duration: 0.035, gain: 0.35, at: 0 },
    { wave: "sine", freq: 210, toFreq: 95, duration: 0.09, gain: 0.5, at: 0 },
  ],
};

export const KNEE: SoundRecipe = {
  notes: [
    { wave: "noise", freq: 0, duration: 0.03, gain: 0.3, at: 0 },
    { wave: "sine", freq: 170, toFreq: 80, duration: 0.11, gain: 0.55, at: 0 },
  ],
};

export const HEEL: SoundRecipe = {
  notes: [
    { wave: "noise", freq: 0, duration: 0.04, gain: 0.35, at: 0 },
    { wave: "sine", freq: 260, toFreq: 120, duration: 0.08, gain: 0.45, at: 0 },
    { wave: "triangle", freq: 660, toFreq: 990, duration: 0.09, gain: 0.12, at: 0.03 },
  ],
};

/** A small bright ping on top of a perfect kick. */
export const PERFECT: SoundRecipe = {
  notes: [{ wave: "triangle", freq: 1320, duration: 0.07, gain: 0.12, at: 0.01 }],
};

/** The foot swings at nothing. */
export const WHIFF: SoundRecipe = {
  notes: [{ wave: "noise", freq: 0, duration: 0.12, gain: 0.12, at: 0 }],
};

/** The game calls a trick. */
export const CALL: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 784, duration: 0.08, gain: 0.18, at: 0 },
    { wave: "triangle", freq: 1047, duration: 0.12, gain: 0.18, at: 0.09 },
  ],
};

/** A called trick landed. */
export const CALLED: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 1047, duration: 0.07, gain: 0.18, at: 0 },
    { wave: "triangle", freq: 1319, duration: 0.07, gain: 0.18, at: 0.07 },
    { wave: "triangle", freq: 1568, duration: 0.14, gain: 0.18, at: 0.14 },
  ],
};

/** The ball drops: a few bounces on the stones. */
export const DROP: SoundRecipe = {
  notes: [
    { wave: "sine", freq: 150, toFreq: 70, duration: 0.12, gain: 0.45, at: 0.05 },
    { wave: "sine", freq: 130, toFreq: 70, duration: 0.09, gain: 0.25, at: 0.3 },
    { wave: "sine", freq: 120, toFreq: 70, duration: 0.07, gain: 0.12, at: 0.46 },
  ],
};

export const TOSS: SoundRecipe = {
  notes: [{ wave: "sine", freq: 300, toFreq: 520, duration: 0.12, gain: 0.15, at: 0 }],
};

export const NEW_BEST: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 523, duration: 0.1, gain: 0.2, at: 0 },
    { wave: "triangle", freq: 659, duration: 0.1, gain: 0.2, at: 0.1 },
    { wave: "triangle", freq: 784, duration: 0.1, gain: 0.2, at: 0.2 },
    { wave: "triangle", freq: 1047, duration: 0.25, gain: 0.2, at: 0.3 },
  ],
};

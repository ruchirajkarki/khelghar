/**
 * Khukuri Kingdoms' sounds: short synth recipes played with playSound(). Made for
 * Khelghar, no audio files.
 */
import type { SoundRecipe } from "@khelghar/themes";

/** A small wooden click when you pick someone. */
export const SELECT: SoundRecipe = {
  notes: [{ wave: "triangle", freq: 520, toFreq: 640, duration: 0.05, gain: 0.12, at: 0 }],
};

/** An order is taken. */
export const ORDER: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 440, duration: 0.05, gain: 0.12, at: 0 },
    { wave: "triangle", freq: 660, duration: 0.06, gain: 0.1, at: 0.05 },
  ],
};

/** Can't do that. */
export const NOPE: SoundRecipe = {
  notes: [{ wave: "square", freq: 180, toFreq: 140, duration: 0.12, gain: 0.08, at: 0 }],
};

/** Hammering done: a building stands. */
export const BUILT: SoundRecipe = {
  notes: [
    { wave: "noise", freq: 0, duration: 0.04, gain: 0.2, at: 0 },
    { wave: "sine", freq: 220, toFreq: 160, duration: 0.08, gain: 0.3, at: 0 },
    { wave: "noise", freq: 0, duration: 0.04, gain: 0.2, at: 0.12 },
    { wave: "sine", freq: 260, toFreq: 180, duration: 0.08, gain: 0.3, at: 0.12 },
  ],
};

/** Someone new is ready. */
export const TRAINED: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 392, duration: 0.08, gain: 0.14, at: 0 },
    { wave: "triangle", freq: 523, duration: 0.12, gain: 0.14, at: 0.08 },
  ],
};

/** A new era: a short bright fanfare on a horn-like tone. */
export const ERA: SoundRecipe = {
  notes: [
    { wave: "sawtooth", freq: 294, duration: 0.18, gain: 0.08, at: 0 },
    { wave: "sawtooth", freq: 392, duration: 0.18, gain: 0.08, at: 0.18 },
    { wave: "sawtooth", freq: 494, duration: 0.35, gain: 0.08, at: 0.36 },
    { wave: "sine", freq: 988, duration: 0.5, gain: 0.05, at: 0.36 },
  ],
};

/** A low drum: enemies are coming, or we're under attack. */
export const DRUM: SoundRecipe = {
  notes: [
    { wave: "sine", freq: 110, toFreq: 55, duration: 0.25, gain: 0.45, at: 0 },
    { wave: "sine", freq: 110, toFreq: 55, duration: 0.25, gain: 0.35, at: 0.28 },
    { wave: "sine", freq: 130, toFreq: 60, duration: 0.35, gain: 0.45, at: 0.5 },
  ],
};

export const BOW: SoundRecipe = {
  notes: [{ wave: "noise", freq: 0, duration: 0.05, gain: 0.05, at: 0 }],
};

export const CLASH: SoundRecipe = {
  notes: [{ wave: "square", freq: 1400, toFreq: 900, duration: 0.04, gain: 0.03, at: 0 }],
};

export const WIN: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 523, duration: 0.15, gain: 0.15, at: 0 },
    { wave: "triangle", freq: 659, duration: 0.15, gain: 0.15, at: 0.15 },
    { wave: "triangle", freq: 784, duration: 0.15, gain: 0.15, at: 0.3 },
    { wave: "triangle", freq: 1047, duration: 0.45, gain: 0.15, at: 0.45 },
  ],
};

export const LOSE: SoundRecipe = {
  notes: [
    { wave: "triangle", freq: 392, duration: 0.25, gain: 0.14, at: 0 },
    { wave: "triangle", freq: 330, duration: 0.25, gain: 0.14, at: 0.25 },
    { wave: "triangle", freq: 262, duration: 0.5, gain: 0.14, at: 0.5 },
  ],
};

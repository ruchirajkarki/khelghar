import type { SoundRecipe, ThemeSounds } from "./types";

/** Reusable synth recipes, so themes can mix and match. */
const thud = (freq: number, gain = 0.5): SoundRecipe => ({
  notes: [
    { wave: "sine", freq, toFreq: freq * 0.5, duration: 0.16, gain, at: 0 },
    { wave: "noise", freq: 0, duration: 0.05, gain: gain * 0.35, at: 0 },
  ],
});

const click = (freq: number, gain = 0.25): SoundRecipe => ({
  notes: [{ wave: "triangle", freq, toFreq: freq * 0.8, duration: 0.07, gain }],
});

const chime = (freq: number, gain = 0.2): SoundRecipe => ({
  notes: [
    { wave: "sine", freq, duration: 0.35, gain, at: 0 },
    { wave: "sine", freq: freq * 2, duration: 0.25, gain: gain * 0.4, at: 0 },
  ],
});

const growl = (freq: number, gain = 0.4): SoundRecipe => ({
  notes: [
    { wave: "sawtooth", freq, toFreq: freq * 0.55, duration: 0.32, gain, at: 0 },
    { wave: "noise", freq: 0, duration: 0.2, gain: gain * 0.4, at: 0 },
  ],
});

const fanfare = (
  base: number,
  wave: "sine" | "triangle" | "square" = "triangle",
  gain = 0.22,
): SoundRecipe => ({
  notes: [
    { wave, freq: base, duration: 0.14, gain },
    { wave, freq: base * 1.26, duration: 0.14, gain },
    { wave, freq: base * 1.5, duration: 0.14, gain },
    { wave, freq: base * 2, duration: 0.4, gain },
  ],
});

export const SOUND_SETS: Record<string, ThemeSounds> = {
  wooden: {
    place: thud(180, 0.55),
    move: thud(140, 0.45),
    capture: growl(130),
    win: fanfare(262, "triangle"),
  },
  crisp: {
    place: click(880),
    move: click(660),
    capture: { notes: [{ wave: "square", freq: 440, toFreq: 220, duration: 0.18, gain: 0.15 }] },
    win: fanfare(523, "sine"),
  },
  drum: {
    place: thud(220, 0.5),
    move: thud(170, 0.4),
    capture: {
      notes: [
        ...thud(110, 0.6).notes,
        { wave: "noise", freq: 0, duration: 0.12, gain: 0.3, at: 0.08 },
      ],
    },
    win: fanfare(294, "triangle"),
  },
  bells: {
    place: chime(1046),
    move: chime(784, 0.15),
    capture: { notes: [{ wave: "sine", freq: 523, toFreq: 262, duration: 0.4, gain: 0.25 }] },
    win: fanfare(523, "sine", 0.18),
  },
  synth: {
    place: { notes: [{ wave: "sine", freq: 520, toFreq: 780, duration: 0.12, gain: 0.2 }] },
    move: { notes: [{ wave: "sine", freq: 440, toFreq: 600, duration: 0.1, gain: 0.16 }] },
    capture: { notes: [{ wave: "sawtooth", freq: 300, toFreq: 80, duration: 0.35, gain: 0.18 }] },
    win: fanfare(392, "square", 0.1),
  },
};

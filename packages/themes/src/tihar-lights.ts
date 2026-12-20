import type { Color, SoundRecipe } from "./types";

/** How Tihar Lights (the night-time connect puzzle) looks and sounds in each theme. */
export interface TiharLightsLook {
  /** Night sky, top to bottom. Tihar's Laxmi Puja falls on the new moon: stars, no moon. */
  sky: [top: Color, bottom: Color];
  stars: Color;
  /** The lane the houses stand on, and the faint dots on empty spots. */
  ground: Color;
  dot: Color;
  house: {
    wall: Color;
    /** Wall colour once the house is lit (warm wash). */
    wallLit: Color;
    roof: Color;
    /** Carved window frames and roof edge. */
    trim: Color;
    window: Color;
    windowLit: Color;
  };
  /** The number plaque over the door. */
  plaque: {
    fill: Color;
    text: Color;
    litFill: Color;
    litText: Color;
    overFill: Color;
    overText: Color;
  };
  /** The wire of a light string, and its bulbs (cycled along the string). */
  wire: Color;
  bulbs: Color[];
  diyo: { clay: Color; flame: Color; glow: Color };
  /** Ring around the picked house and dots on the houses it can reach. */
  select: Color;
  /** Flash on a string that is in the way. */
  blocked: Color;
  sounds: { lay: SoundRecipe; remove: SoundRecipe; lit: SoundRecipe; solved: SoundRecipe };
}

const pluck = (freq: number, wave: "sine" | "triangle" = "triangle", gain = 0.16): SoundRecipe => ({
  notes: [
    { wave, freq, toFreq: freq * 1.02, duration: 0.12, gain, at: 0 },
    { wave: "sine", freq: freq * 2, duration: 0.08, gain: gain * 0.35, at: 0 },
  ],
});

const unpluck = (freq: number, gain = 0.12): SoundRecipe => ({
  notes: [{ wave: "triangle", freq, toFreq: freq * 0.7, duration: 0.14, gain }],
});

const bell = (freq: number, gain = 0.14): SoundRecipe => ({
  notes: [
    { wave: "sine", freq, duration: 0.7, gain, at: 0 },
    { wave: "sine", freq: freq * 2.76, duration: 0.35, gain: gain * 0.25, at: 0 },
    { wave: "sine", freq: freq * 5.4, duration: 0.15, gain: gain * 0.1, at: 0 },
  ],
});

/** A slow run of bells on a pentatonic scale: calm, not a fanfare. */
const bells = (base: number, gain = 0.12): SoundRecipe => ({
  notes: [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2].map((r, i) => ({
    wave: "sine" as const,
    freq: base * r,
    duration: 0.9,
    gain,
    at: i * 0.16,
  })),
});

export const TIHAR_LIGHTS: Record<
  "temple-stone" | "modern" | "dhaka" | "himalayan-snow" | "night",
  TiharLightsLook
> = {
  "temple-stone": {
    sky: [0x0b0e1c, 0x22182a],
    stars: 0xf6e7c8,
    ground: 0x2a2018,
    dot: 0x5a4a3a,
    house: {
      wall: 0x5b3a26,
      wallLit: 0x8a4f2c,
      roof: 0x3a2a1e,
      trim: 0x2a1a10,
      window: 0x1e1610,
      windowLit: 0xffc45e,
    },
    plaque: {
      fill: 0xe6d6b8,
      text: 0x2a1a10,
      litFill: 0xffc45e,
      litText: 0x3a1d08,
      overFill: 0xd2553c,
      overText: 0xfff2e4,
    },
    wire: 0x1a120c,
    bulbs: [0xffb347, 0xffe08a, 0xff7a4a, 0xfff1c9],
    diyo: { clay: 0x9a5a2e, flame: 0xffd36b, glow: 0xff9a3c },
    select: 0xf2c46b,
    blocked: 0xe0644a,
    sounds: { lay: pluck(523), remove: unpluck(392), lit: bell(784), solved: bells(392) },
  },
  modern: {
    // Clean and bright: white plaster houses, sindoor roofs, a deep teal-blue dusk.
    sky: [0x14202a, 0x2c3e4a],
    stars: 0xfff7ea,
    ground: 0x24323c,
    dot: 0x51636e,
    house: {
      wall: 0xf3eee6,
      wallLit: 0xfff3d6,
      roof: 0xb83a2a,
      trim: 0x5a2a20,
      window: 0x6a7378,
      windowLit: 0xffcf6b,
    },
    plaque: {
      fill: 0xfffcf7,
      text: 0x1f1a16,
      litFill: 0xffcf6b,
      litText: 0x2a1a08,
      overFill: 0xd2412f,
      overText: 0xfffcf7,
    },
    wire: 0x101a20,
    bulbs: [0xffcf6b, 0xff8a5c, 0xfff1c9, 0xe2574c],
    diyo: { clay: 0xb4532a, flame: 0xffe6a0, glow: 0xffb84d },
    select: 0xfff1c9,
    blocked: 0xd2412f,
    sounds: { lay: pluck(880, "sine"), remove: unpluck(660), lit: bell(1046), solved: bells(523) },
  },
  dhaka: {
    sky: [0x12060a, 0x3a0f18],
    stars: 0xffe8c2,
    ground: 0x2a0d12,
    dot: 0x6a2a30,
    house: {
      wall: 0x8c2a2a,
      wallLit: 0xb8432e,
      roof: 0x2a1410,
      trim: 0xe8b04a,
      window: 0x2a1010,
      windowLit: 0xffcf6b,
    },
    plaque: {
      fill: 0xfaeee0,
      text: 0x3a0f14,
      litFill: 0xe8b04a,
      litText: 0x2a0a0c,
      overFill: 0x4a1c20,
      overText: 0xfaeee0,
    },
    wire: 0x140608,
    bulbs: [0xe8b04a, 0xff6b4a, 0xffe0a0, 0x7fc4a0],
    diyo: { clay: 0xa4532a, flame: 0xffd36b, glow: 0xff8a3c },
    select: 0xe8b04a,
    blocked: 0xff6b4a,
    sounds: { lay: pluck(587), remove: unpluck(440), lit: bell(880), solved: bells(440) },
  },
  "himalayan-snow": {
    sky: [0x0d1b33, 0x2d4a6e],
    stars: 0xf0f7ff,
    ground: 0x34507a,
    dot: 0x8fa6c2,
    house: {
      wall: 0xf4f1ea,
      wallLit: 0xfff1cf,
      roof: 0x1f6fb2,
      trim: 0x7a4a2a,
      window: 0x5a6f88,
      windowLit: 0xffcc66,
    },
    plaque: {
      fill: 0xffffff,
      text: 0x10243a,
      litFill: 0xffcc66,
      litText: 0x10243a,
      overFill: 0xd2553c,
      overText: 0xffffff,
    },
    wire: 0x223448,
    bulbs: [0xffcc66, 0xff8f6b, 0xbfe6ff, 0xfff4d6],
    diyo: { clay: 0xb06a3a, flame: 0xffe08a, glow: 0xffb04a },
    select: 0x1f6fb2,
    blocked: 0xd2553c,
    sounds: {
      lay: pluck(1046, "sine", 0.12),
      remove: unpluck(784, 0.1),
      lit: bell(1318, 0.12),
      solved: bells(659, 0.1),
    },
  },
  night: {
    // Deep night, lit only by diyos: warm gold on dark, no neon.
    sky: [0x07070c, 0x1a1724],
    stars: 0xf3e6c8,
    ground: 0x14121b,
    dot: 0x3a3442,
    house: {
      wall: 0x2a2430,
      wallLit: 0x4a3a2c,
      roof: 0x16131c,
      trim: 0x8a6a3a,
      window: 0x1e1a24,
      windowLit: 0xffcc66,
    },
    plaque: {
      fill: 0x3a3442,
      text: 0xeee7d8,
      litFill: 0xf0b13e,
      litText: 0x1c1305,
      overFill: 0xd9573f,
      overText: 0x1a0a06,
    },
    wire: 0x3a3442,
    bulbs: [0xf0b13e, 0xffe3a0, 0xe0703a, 0xfff5dc],
    diyo: { clay: 0x6a4a34, flame: 0xfff0a0, glow: 0xf0b13e },
    select: 0xf0b13e,
    blocked: 0xd9573f,
    sounds: { lay: pluck(698, "sine"), remove: unpluck(523), lit: bell(1046), solved: bells(523) },
  },
};

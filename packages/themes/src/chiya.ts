import type { Color, SoundRecipe } from "./types";

/** How Chiya Pasal (the tea stall idle game) looks and sounds in each theme. */
export interface ChiyaLook {
  /** Sky behind the stall, top to bottom, and the hills on the skyline. */
  sky: [top: Color, bottom: Color];
  hills: Color;
  /** Faint dots in the sky (stars in Night, snowflakes in Himalayan Snow); empty for none. */
  skyDots: Color[];
  street: Color;
  streetLine: Color;
  /** Shop walls (pasal and up) and their shaded side. */
  wall: Color;
  wallShade: Color;
  /** Cart, counter, benches, window frames. */
  wood: Color;
  woodDark: Color;
  roof: Color;
  /** Awning stripes, cycled. */
  awning: Color[];
  sign: { board: Color; text: Color };
  stove: Color;
  flame: Color;
  kettle: Color;
  steam: Color;
  /** The small chiya glass and the tea in it. */
  glass: Color;
  tea: Color;
  people: {
    skin: Color[];
    hair: Color;
    student: Color;
    driver: Color;
    office: Color;
    trekker: Color;
    trousers: Color;
  };
  /** Order bubble over a customer's head. */
  bubble: Color;
  bubbleText: Color;
  /** Patience ring: plenty of time, then running out. */
  patience: [ok: Color, low: Color];
  /** The floating "+Rs" when someone pays. */
  coin: Color;
  /** Window glow (warm light inside). */
  glow: Color;
  sounds: {
    pour: SoundRecipe;
    sale: SoundRecipe;
    buy: SoundRecipe;
    stageUp: SoundRecipe;
    leave: SoundRecipe;
  };
}

/** A short liquid pour: a falling filtered noise and a low gurgle. */
const pour = (freq: number, gain = 0.12): SoundRecipe => ({
  notes: [
    { wave: "noise", freq: 0, duration: 0.09, gain: gain * 0.8, at: 0 },
    { wave: "sine", freq, toFreq: freq * 1.5, duration: 0.09, gain, at: 0 },
  ],
});

/** Coins on a counter. */
const coins = (freq: number, gain = 0.1): SoundRecipe => ({
  notes: [
    { wave: "triangle", freq, duration: 0.06, gain, at: 0 },
    { wave: "triangle", freq: freq * 1.34, duration: 0.09, gain: gain * 0.9, at: 0.05 },
    { wave: "sine", freq: freq * 2.68, duration: 0.12, gain: gain * 0.3, at: 0.05 },
  ],
});

const thunk = (freq: number, gain = 0.3): SoundRecipe => ({
  notes: [
    { wave: "sine", freq, toFreq: freq * 0.6, duration: 0.14, gain, at: 0 },
    { wave: "triangle", freq: freq * 3, duration: 0.08, gain: gain * 0.3, at: 0.02 },
  ],
});

/** A calm rising run for a new stage (a shop bell, not a fanfare). */
const rise = (base: number, wave: "sine" | "triangle" = "sine", gain = 0.12): SoundRecipe => ({
  notes: [1, 9 / 8, 5 / 4, 3 / 2, 2].map((r, i) => ({
    wave,
    freq: base * r,
    duration: 0.6,
    gain,
    at: i * 0.12,
  })),
});

const sigh = (freq: number, gain = 0.08): SoundRecipe => ({
  notes: [{ wave: "triangle", freq, toFreq: freq * 0.7, duration: 0.25, gain }],
});

const SKINS_WARM = [0x8d5a3b, 0xa46a45, 0x6f4429, 0xb98157, 0x7c4e33];

export const CHIYA: Record<
  "temple-stone" | "modern" | "dhaka" | "himalayan-snow" | "night",
  ChiyaLook
> = {
  "temple-stone": {
    sky: [0xe9b77a, 0xf5dcb0],
    hills: 0x8a7a68,
    skyDots: [],
    street: 0x6b5d4d,
    streetLine: 0x8c7c68,
    wall: 0xa0522d,
    wallShade: 0x7a3d22,
    wood: 0x6b4426,
    woodDark: 0x3e2614,
    roof: 0x5a6068,
    awning: [0xb5562e, 0xe2b06a],
    sign: { board: 0x3e2614, text: 0xf3d9a0 },
    stove: 0x2f2a26,
    flame: 0xf08a2c,
    kettle: 0xb7a58b,
    steam: 0xfff6e6,
    glass: 0xf6efe2,
    tea: 0xb06a32,
    people: {
      skin: SKINS_WARM,
      hair: 0x1e1712,
      student: 0x3f5f8a,
      driver: 0x6f6a3a,
      office: 0xe9e2d2,
      trekker: 0xb5562e,
      trousers: 0x3a332c,
    },
    bubble: 0xfbf3e4,
    bubbleText: 0x2a1a10,
    patience: [0x6f8f3a, 0xd9502f],
    coin: 0xffd27a,
    glow: 0xffc45e,
    sounds: {
      pour: pour(220),
      sale: coins(1320),
      buy: thunk(180),
      stageUp: rise(392, "triangle"),
      leave: sigh(330),
    },
  },
  modern: {
    sky: [0xc9dcff, 0xeef3ff],
    hills: 0xb3bfd8,
    skyDots: [],
    street: 0x9aa0ae,
    streetLine: 0xe6e8ee,
    wall: 0xffffff,
    wallShade: 0xdfe3ec,
    wood: 0x8b6b4f,
    woodDark: 0x4d3a2b,
    roof: 0x4f46e5,
    awning: [0x4f46e5, 0xffffff],
    sign: { board: 0x1f2433, text: 0xffffff },
    stove: 0x2a2f3d,
    flame: 0xff7a2f,
    kettle: 0xc7ccd8,
    steam: 0xffffff,
    glass: 0xf2f5fb,
    tea: 0xc07b3d,
    people: {
      skin: SKINS_WARM,
      hair: 0x22252e,
      student: 0x2563eb,
      driver: 0x16a34a,
      office: 0xf1f5f9,
      trekker: 0xea6a1f,
      trousers: 0x334155,
    },
    bubble: 0xffffff,
    bubbleText: 0x1f2433,
    patience: [0x16a34a, 0xdc2626],
    coin: 0xd4a106,
    glow: 0xffd88a,
    sounds: {
      pour: pour(330, 0.1),
      sale: coins(1568, 0.09),
      buy: thunk(260, 0.2),
      stageUp: rise(523),
      leave: sigh(440),
    },
  },
  dhaka: {
    sky: [0xd97a4a, 0xf2c38f],
    hills: 0x7a3a35,
    skyDots: [],
    street: 0x5a2e2a,
    streetLine: 0x8a4a3a,
    wall: 0xc2512f,
    wallShade: 0x8f3420,
    wood: 0x5a2a1c,
    woodDark: 0x2e1410,
    roof: 0x2e1a1c,
    awning: [0xb3242f, 0x1e1412, 0xe8b04a, 0x1e1412],
    sign: { board: 0x1e1412, text: 0xe8b04a },
    stove: 0x241a18,
    flame: 0xf07a2a,
    kettle: 0xc9a066,
    steam: 0xfff3e2,
    glass: 0xfaefe0,
    tea: 0xa85a2a,
    people: {
      skin: SKINS_WARM,
      hair: 0x1a1010,
      student: 0x2f4a7a,
      driver: 0x4f5a2a,
      office: 0xf5e6d0,
      trekker: 0xe8b04a,
      trousers: 0x2e2220,
    },
    bubble: 0xfff5e8,
    bubbleText: 0x2e1410,
    patience: [0x4f8a4a, 0xe04a3a],
    coin: 0xf2c94c,
    glow: 0xffbf5a,
    sounds: {
      pour: pour(240),
      sale: coins(1175),
      buy: thunk(200),
      stageUp: rise(349, "triangle"),
      leave: sigh(300),
    },
  },
  "himalayan-snow": {
    sky: [0x8fb8e0, 0xdfeaf6],
    hills: 0xf4f8fc,
    skyDots: [0xffffff],
    street: 0xb8c4d0,
    streetLine: 0xe8eef4,
    wall: 0x7a8fa6,
    wallShade: 0x5c6f86,
    wood: 0x6b4a33,
    woodDark: 0x3a2818,
    roof: 0xf4f8fc,
    awning: [0x1f6fb2, 0xf4f8fc],
    sign: { board: 0x2a3a4e, text: 0xf4f8fc },
    stove: 0x2a2f38,
    flame: 0xff8a3a,
    kettle: 0xb9c2cc,
    steam: 0xffffff,
    glass: 0xf4f8fc,
    tea: 0xb8743c,
    people: {
      skin: SKINS_WARM,
      hair: 0x1e2228,
      student: 0x1f6fb2,
      driver: 0x8a5a2a,
      office: 0xeef2f6,
      trekker: 0xd2662a,
      trousers: 0x2f3a48,
    },
    bubble: 0xffffff,
    bubbleText: 0x1e2a38,
    patience: [0x2f8a5f, 0xd2462a],
    coin: 0xd39b1d,
    glow: 0xffd27a,
    sounds: {
      pour: pour(260, 0.1),
      sale: coins(1760, 0.08),
      buy: thunk(220, 0.22),
      stageUp: rise(587, "sine", 0.1),
      leave: sigh(392),
    },
  },
  night: {
    sky: [0x070a14, 0x1c2440],
    hills: 0x141a2e,
    skyDots: [0xf4f7ff, 0x9fb4ff],
    street: 0x1a2035,
    streetLine: 0x38e0c8,
    wall: 0x2a3350,
    wallShade: 0x1c2238,
    wood: 0x4a3a30,
    woodDark: 0x241c18,
    roof: 0x141a2e,
    awning: [0x38e0c8, 0x141a2e],
    sign: { board: 0x0e1324, text: 0x38e0c8 },
    stove: 0x0e1324,
    flame: 0xff8a3a,
    kettle: 0x8a93b0,
    steam: 0xcfd8ff,
    glass: 0xe8eeff,
    tea: 0xc07b3d,
    people: {
      skin: SKINS_WARM,
      hair: 0x0e1018,
      student: 0x5a7bd8,
      driver: 0x8a8f4a,
      office: 0xd8deee,
      trekker: 0xd4693a,
      trousers: 0x202840,
    },
    bubble: 0xe8eeff,
    bubbleText: 0x0e1324,
    patience: [0x1fa58f, 0xe0504a],
    coin: 0x38e0c8,
    glow: 0xffb85a,
    sounds: {
      pour: pour(200, 0.1),
      sale: { notes: [{ wave: "sine", freq: 880, toFreq: 1320, duration: 0.12, gain: 0.08 }] },
      buy: thunk(160, 0.2),
      stageUp: rise(330, "sine", 0.1),
      leave: sigh(260),
    },
  },
};

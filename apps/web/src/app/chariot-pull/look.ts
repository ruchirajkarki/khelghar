/**
 * How the Chariot Pull street looks in each site theme. The scene has its
 * own palettes (sky, brick, pine, marigold) picked to suit each theme, like
 * Dashain Ping's swing; the page around it uses the theme's tokens. If the
 * theme system later gets a `games.chariotPull` block, read it here.
 */
import type { Judge } from "@khelghar/chariot-pull";

export interface StreetLook {
  skyTop: number;
  skyBottom: number;
  stars: boolean;
  sun: number;
  peaks: number;
  snow: number;
  hills: number;
  brick: number[];
  brickDark: number;
  wood: number;
  woodDark: number;
  window: number;
  /** Lit windows at night; null in daylight. */
  windowGlow: number | null;
  roof: number;
  street: number;
  streetLine: number;
  pine: number;
  pineDark: number;
  pineLight: number;
  marigold: [number, number];
  cloth: number;
  gold: number;
  rope: number;
  wire: number;
  skin: number[];
  clothes: number[];
  text: number;
  shade: number;
}

const DAY: StreetLook = {
  skyTop: 0x79aee0,
  skyBottom: 0xf4dcae,
  stars: false,
  sun: 0xfff3c8,
  peaks: 0x9aa9bf,
  snow: 0xf4f6fa,
  hills: 0x6f8a4f,
  brick: [0xa4482f, 0xb0553a, 0x97412b, 0xa85d3f],
  brickDark: 0x6e2c1c,
  wood: 0x6a4428,
  woodDark: 0x3f2716,
  window: 0x2e1d12,
  windowGlow: null,
  roof: 0x5a3a2a,
  street: 0x9b8a74,
  streetLine: 0x857460,
  pine: 0x2f6a35,
  pineDark: 0x1f4d26,
  pineLight: 0x4f8f45,
  marigold: [0xf08c12, 0xf7c600],
  cloth: 0xb8231f,
  gold: 0xd9a52b,
  rope: 0x8a6a3c,
  wire: 0x2b2b2b,
  skin: [0x8d5a3b, 0xa86e4a, 0x7a4b30, 0xc08a62],
  clothes: [0xb8231f, 0x2f5d9e, 0xe2b13c, 0x3f7f4f, 0xe9e2d0, 0x7b3f8f, 0xd2691e, 0x2c2c2c],
  text: 0xffffff,
  shade: 0x000000,
};

const LOOKS: Record<string, StreetLook> = {
  "temple-stone": DAY,
  modern: {
    ...DAY,
    skyTop: 0x4aa8f0,
    skyBottom: 0xdaf0ff,
    sun: 0xffffff,
    hills: 0x6fbf62,
    street: 0xb3aa9b,
    streetLine: 0x9a907f,
  },
  dhaka: {
    ...DAY,
    skyTop: 0xc9603f,
    skyBottom: 0xf6d3a1,
    sun: 0xffe1a0,
    hills: 0x7d6a3e,
    cloth: 0xa3192d,
    clothes: [0xa3192d, 0x1d1d1d, 0xe7c35a, 0x2a6f6b, 0xf2ead8, 0x8c2f5d, 0xd96f2b, 0x3b5ba5],
  },
  "himalayan-snow": {
    ...DAY,
    skyTop: 0x9cc4ea,
    skyBottom: 0xeef5fb,
    sun: 0xffffff,
    peaks: 0xb9c7d8,
    hills: 0x87a1b0,
    street: 0xb9b4ac,
    streetLine: 0xa19b91,
  },
  night: {
    ...DAY,
    skyTop: 0x0d1530,
    skyBottom: 0x2b2d55,
    stars: true,
    sun: 0xf2efe0,
    peaks: 0x39446a,
    snow: 0xa7b3cf,
    hills: 0x1e2a3a,
    brick: [0x5e2e22, 0x683426, 0x55291e, 0x613a2b],
    brickDark: 0x3a1a12,
    window: 0x1a120c,
    windowGlow: 0xffb84d,
    street: 0x4a4540,
    streetLine: 0x3c3834,
    pine: 0x1f4a28,
    pineDark: 0x12321a,
    pineLight: 0x356a3a,
    rope: 0x7a5d36,
    wire: 0x111111,
  },
};

export const streetLook = (themeId: string): StreetLook => LOOKS[themeId] ?? DAY;

/** Colours for how a pull went, the same in every theme so everyone reads them alike. */
export const JUDGE_LOOK: Record<Judge, { color: number; label: string }> = {
  perfect: { color: 0xf7c600, label: "Perfect!" },
  good: { color: 0x58c76b, label: "Good" },
  poor: { color: 0xf08c12, label: "Off the beat" },
  wrong: { color: 0xf08c12, label: "Wrong rope" },
  miss: { color: 0xe0443a, label: "Missed" },
  jolt: { color: 0xe0443a, label: "Hold!" },
  held: { color: 0x6fb7f0, label: "Held" },
  rest: { color: 0x9aa0a6, label: "" },
};

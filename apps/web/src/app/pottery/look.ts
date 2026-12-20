/**
 * How Mato looks and sounds in each site theme. The game draws nothing
 * with colours of its own: everything comes from here, keyed by theme id.
 * If the theme system later gets a `games.pottery` block, read it here.
 */

import type { PaintColor } from "@khelghar/pottery";
import type { SoundRecipe, Theme } from "@khelghar/themes";

export interface PotteryLook {
  /** Sky above the square, top to bottom. */
  sky: [number, number];
  /** Sun (day) or moon (night) disc. */
  sun: number;
  stars: boolean;
  /** Brick wall behind the square, and its mortar lines. */
  brick: number;
  brickDark: number;
  mortar: number;
  /** Carved wooden window in the wall. */
  wood: number;
  woodDark: number;
  /** The paved square, and its joints. */
  ground: number;
  groundLine: number;
  /** Pots drying in the sun around the wheel. */
  drying: [number, number];
  /** The wheel: top surface, its edge, and the marks that show it turning. */
  wheelTop: number;
  wheelSide: number;
  wheelMark: number;
  /** Wet clay on the wheel: shadow side, middle, highlight. */
  wet: [number, number, number];
  /** Fired clay, by how the firing went. */
  fired: [number, number, number];
  underfired: [number, number, number];
  scorched: [number, number, number];
  /** Inside of the pot's mouth. */
  inside: number;
  /** The order's outline and the finger. */
  guide: number;
  finger: number;
  /** Straw and ash mound, embers, flames, smoke. */
  straw: number;
  strawDark: number;
  ash: number;
  ember: number;
  flame: [number, number];
  smoke: number;
  /** Heat gauge. */
  gauge: number;
  gaugeBand: number;
  gaugeHot: number;
  text: number;
  paint: Record<PaintColor, number>;
}

const TEMPLE: PotteryLook = {
  sky: [0x8fb4cf, 0xf1dcb4],
  sun: 0xfff0c8,
  stars: false,
  brick: 0x9a4a2c,
  brickDark: 0x7c3a22,
  mortar: 0x6a3420,
  wood: 0x4a2e1a,
  woodDark: 0x2e1c10,
  ground: 0xb08860,
  groundLine: 0x8e6a48,
  drying: [0xa25a36, 0x7f4428],
  wheelTop: 0x6b5a4a,
  wheelSide: 0x473a2e,
  wheelMark: 0x8a7562,
  wet: [0x6e4a36, 0x94664a, 0xbf8f6c],
  fired: [0x8f3f22, 0xc0643a, 0xe39a6a],
  underfired: [0x9a6a4c, 0xc49a76, 0xe2c2a0],
  scorched: [0x3e2418, 0x6a3a26, 0x8e5a3e],
  inside: 0x3a2418,
  guide: 0xfff4dc,
  finger: 0xffe2b0,
  straw: 0xd8b25a,
  strawDark: 0xa8823a,
  ash: 0x8a8580,
  ember: 0xff7a2a,
  flame: [0xffb02e, 0xff5a1e],
  smoke: 0x9a948e,
  gauge: 0x2a1e16,
  gaugeBand: 0x6fbf5a,
  gaugeHot: 0xe0442a,
  text: 0xfff8ec,
  paint: { white: 0xf3eadb, black: 0x231a16, red: 0xa8281c },
};

const LOOKS: Record<string, PotteryLook> = {
  "temple-stone": TEMPLE,
  modern: {
    ...TEMPLE,
    sky: [0x74b7ec, 0xe6f4ff],
    sun: 0xffffff,
    brick: 0xc9b8a6,
    brickDark: 0xb3a18f,
    mortar: 0xe7dccf,
    wood: 0x5b6470,
    woodDark: 0x3d444d,
    ground: 0xd8d2c8,
    groundLine: 0xbdb5a8,
    drying: [0xd0825a, 0xb06a46],
    wheelTop: 0x8e98a4,
    wheelSide: 0x5d6672,
    wheelMark: 0xc5ccd4,
    guide: 0x1f6feb,
    finger: 0x1f6feb,
    text: 0x1d232b,
  },
  dhaka: {
    ...TEMPLE,
    sky: [0x9cc6e2, 0xfbe3c4],
    brick: 0xa3402c,
    brickDark: 0x822f20,
    wood: 0x2a1a12,
    woodDark: 0x140c08,
    guide: 0xfff4dc,
    paint: { white: 0xf6efe2, black: 0x1a1210, red: 0xb3202a },
  },
  "himalayan-snow": {
    ...TEMPLE,
    sky: [0xa9c5e0, 0xf1f5fa],
    sun: 0xffffff,
    brick: 0x9e6a58,
    brickDark: 0x84574a,
    mortar: 0xe8e4e0,
    ground: 0xe4e8ec,
    groundLine: 0xc8d0d8,
    drying: [0xb0704e, 0x8e573c],
    wheelTop: 0x7c7f86,
    wheelSide: 0x575a61,
    wheelMark: 0xb6bac2,
    guide: 0x2b4a6e,
    finger: 0x2b4a6e,
    text: 0x1e2a38,
  },
  night: {
    ...TEMPLE,
    sky: [0x0a1030, 0x3a2a5a],
    sun: 0xf3eccd,
    stars: true,
    brick: 0x4e2a22,
    brickDark: 0x3a1e18,
    mortar: 0x2c1612,
    wood: 0x24160e,
    woodDark: 0x140c08,
    ground: 0x4a3a2c,
    groundLine: 0x382a1e,
    drying: [0x6a3a26, 0x52301e],
    wheelTop: 0x4a4038,
    wheelSide: 0x2e2620,
    wheelMark: 0x6e6256,
    guide: 0xffd98a,
    finger: 0xffd98a,
  },
};

export function potteryLook(theme: Theme): PotteryLook {
  return LOOKS[theme.id] ?? TEMPLE;
}

/** One-shot sounds (synth recipes, no audio files). */
export const SOUNDS: Record<"start" | "fireDone" | "dab" | "stars" | "crackle", SoundRecipe> = {
  start: {
    notes: [
      { wave: "noise", freq: 0, duration: 0.18, gain: 0.12, at: 0 },
      { wave: "sine", freq: 140, toFreq: 90, duration: 0.2, gain: 0.18, at: 0 },
    ],
  },
  crackle: { notes: [{ wave: "noise", freq: 0, duration: 0.04, gain: 0.08 }] },
  fireDone: {
    notes: [
      { wave: "sine", freq: 392, duration: 0.6, gain: 0.12, at: 0 },
      { wave: "sine", freq: 523, duration: 0.8, gain: 0.1, at: 0.15 },
    ],
  },
  dab: {
    notes: [
      { wave: "noise", freq: 0, duration: 0.07, gain: 0.07, at: 0 },
      { wave: "sine", freq: 660, toFreq: 600, duration: 0.08, gain: 0.05, at: 0 },
    ],
  },
  stars: {
    notes: [1, 9 / 8, 5 / 4, 3 / 2, 2].map((r, i) => ({
      wave: "sine" as const,
      freq: 330 * r,
      duration: 0.9,
      gain: 0.1,
      at: i * 0.14,
    })),
  },
};

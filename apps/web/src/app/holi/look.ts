/**
 * How the Holi square looks, worked out from the current site theme: the
 * brick paving, temple, stalls and runners all take the theme's colours.
 * The two powder colours (pink and blue) and the spout water are tuned per
 * theme here so they read well on each ground. If the theme system later
 * gets a `games.holi` block, read it here instead.
 */
import type { SoundRecipe, Theme } from "@khelghar/themes";
import { toHex } from "@khelghar/themes";

export function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export function luminance(c: number) {
  const r = (c >> 16) & 255,
    g = (c >> 8) & 255,
    b = c & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

const POWDERS: Record<string, { team: [number, number]; water: number }> = {
  "temple-stone": { team: [0xdc3f86, 0x2f7fd6], water: 0x4f8fa8 },
  modern: { team: [0xf0478f, 0x2b86f0], water: 0x5fb4d8 },
  dhaka: { team: [0xc8296e, 0x2563b8], water: 0x4a8aa0 },
  "himalayan-snow": { team: [0xd93a80, 0x2a66c8], water: 0x7cc0e0 },
  night: { team: [0xff5cb0, 0x4aa8ff], water: 0x3b7fa8 },
};

export interface HoliLook {
  ground: number;
  bricks: number[];
  mortar: number;
  /** Stone: plinth steps, chaityas, spout rims. */
  stone: number;
  stoneDark: number;
  stoneLight: number;
  /** Temple roof tiers and its gold finial. */
  roof: number;
  roofEdge: number;
  gold: number;
  awning: [number, number];
  water: number;
  team: [number, number];
  /** Darker team colour for outlines and clothes. */
  teamDark: [number, number];
  skin: number;
  hair: number;
  kurta: number;
  ink: number;
  /** Ring under your own runner. */
  you: number;
  text: number;
  textOnDark: number;
  shadow: { color: number; alpha: number };
  glow: boolean;
}

export function holiLook(theme: Theme): HoliLook {
  const { ui, board, highlights, pieces } = theme;
  const p = POWDERS[theme.id] ?? POWDERS["temple-stone"];
  const darkUi = luminance(ui.background) < 110;
  const ink = darkUi ? ui.background : ui.text;
  const light = darkUi ? ui.text : ui.surface;
  return {
    ground: board.base,
    bricks: board.texture.length ? board.texture : [board.base],
    mortar: mix(board.base, board.rimShadow, 0.45),
    stone: board.rim,
    stoneDark: board.rimShadow,
    stoneLight: mix(board.rim, light, 0.35),
    roof: mix(theme.games.baghchal.tiger.token[0], board.rimShadow, 0.3),
    roofEdge: theme.games.baghchal.tiger.ring,
    gold: highlights.selected,
    awning: [ui.accent, mix(light, board.base, 0.2)],
    water: p.water,
    team: p.team,
    teamDark: [mix(p.team[0], 0x000000, 0.35), mix(p.team[1], 0x000000, 0.35)],
    skin: 0xb98563,
    hair: 0x241812,
    kurta: mix(light, 0xffffff, 0.4),
    ink,
    you: highlights.selected,
    text: ui.text,
    textOnDark: darkUi ? ui.text : ui.surface,
    shadow: pieces.shadow,
    glow: pieces.finish === "glow",
  };
}

export const css = (c: number) => toHex(c);

/** Splashy sound recipes for this game (no audio files). */
export const HOLI_SOUNDS: Record<
  "squirt" | "throw" | "pop" | "soaked" | "dizzy" | "count" | "go",
  SoundRecipe
> = {
  squirt: { notes: [{ wave: "noise", freq: 0, duration: 0.07, gain: 0.07 }] },
  throw: { notes: [{ wave: "sine", freq: 260, toFreq: 520, duration: 0.14, gain: 0.08 }] },
  pop: {
    notes: [
      { wave: "noise", freq: 0, duration: 0.22, gain: 0.32, at: 0 },
      { wave: "sine", freq: 210, toFreq: 70, duration: 0.2, gain: 0.3, at: 0 },
    ],
  },
  soaked: { notes: [{ wave: "triangle", freq: 520, toFreq: 380, duration: 0.09, gain: 0.08 }] },
  dizzy: {
    notes: [
      { wave: "triangle", freq: 880, toFreq: 440, duration: 0.25, gain: 0.12, at: 0 },
      { wave: "triangle", freq: 660, toFreq: 330, duration: 0.3, gain: 0.1, at: 0.18 },
      { wave: "sine", freq: 520, toFreq: 260, duration: 0.35, gain: 0.08, at: 0.36 },
    ],
  },
  count: { notes: [{ wave: "sine", freq: 660, duration: 0.12, gain: 0.18 }] },
  go: {
    notes: [
      { wave: "triangle", freq: 523, duration: 0.1, gain: 0.18 },
      { wave: "triangle", freq: 659, duration: 0.1, gain: 0.18 },
      { wave: "triangle", freq: 784, duration: 0.25, gain: 0.2 },
    ],
  },
};

/**
 * How the chungi courtyard looks for each site theme. Colours start from
 * the theme's own ui and board colours, with a few scene colours per theme
 * id. If the theme system later gets a `games.chungi` block, read it here.
 */
import type { Theme } from "@khelghar/themes";

export function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export interface ChungiLook {
  skyTop: number;
  skyLow: number;
  stars: boolean;
  /** Old brick wall at the back of the courtyard. */
  wall: number;
  wallMortar: number;
  /** Carved wooden window in the wall. */
  window: number;
  windowDark: number;
  /** Stone paving. */
  ground: number;
  groundLine: number;
  shadow: number;
  /** The kid. */
  skin: number;
  hair: number;
  shirt: number;
  shorts: number;
  shoe: number;
  /** Rubber band colours wound into the chungi. */
  bands: number[];
  text: number;
  accent: number;
  good: number;
  perfect: number;
  bad: number;
}

type SceneBits = Pick<
  ChungiLook,
  "skyTop" | "skyLow" | "stars" | "wall" | "wallMortar" | "ground" | "groundLine"
>;

const SCENES: Record<string, SceneBits> = {
  "temple-stone": {
    skyTop: 0x8fb4cf,
    skyLow: 0xf0d3a2,
    stars: false,
    wall: 0x9a4b2f,
    wallMortar: 0x6f3520,
    ground: 0x9c9182,
    groundLine: 0x7d7266,
  },
  modern: {
    skyTop: 0x5fb2f0,
    skyLow: 0xd9f0ff,
    stars: false,
    wall: 0xc06848,
    wallMortar: 0xa0543a,
    ground: 0xc9c2b6,
    groundLine: 0xaaa296,
  },
  dhaka: {
    skyTop: 0x93c0dd,
    skyLow: 0xf6dfc0,
    stars: false,
    wall: 0x8f3b2b,
    wallMortar: 0x66281c,
    ground: 0xa39581,
    groundLine: 0x85786a,
  },
  "himalayan-snow": {
    skyTop: 0xa6c3df,
    skyLow: 0xf1f5fa,
    stars: false,
    wall: 0x9d6a55,
    wallMortar: 0x7b5040,
    ground: 0xdde3e8,
    groundLine: 0xc0cad3,
  },
  night: {
    skyTop: 0x0b1131,
    skyLow: 0x352a5c,
    stars: true,
    wall: 0x4a2a24,
    wallMortar: 0x2e1915,
    ground: 0x3a3530,
    groundLine: 0x2a2622,
  },
};

export function chungiLook(theme: Theme): ChungiLook {
  const u = theme.ui;
  const scene = SCENES[theme.id] ?? {
    ...SCENES["temple-stone"],
    ground: theme.board.base,
    groundLine: theme.board.rim,
  };
  const night = scene.stars;
  return {
    ...scene,
    window: night ? 0x3b2414 : 0x5a3519,
    windowDark: night ? 0xffc96b : 0x24150b,
    shadow: 0x000000,
    skin: 0xb07a52,
    hair: 0x1d140f,
    shirt: u.accent,
    shorts: mix(u.surfaceRaised, 0x2a3a5a, 0.5),
    shoe: 0x2a1d14,
    bands: [0xd8332a, 0xf2b705, 0x2a7fd8, 0x2f9e5a, 0xe86fa8, 0xf28c28],
    text: 0xffffff,
    accent: u.accent,
    good: 0xb7f07a,
    perfect: 0xffd34d,
    bad: 0xff8a7a,
  };
}

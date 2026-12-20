/**
 * How Khukuri Kingdoms' hills look for each site theme. Land colours are picked per
 * theme id (earthy by default); team colours and accents come from the
 * theme's ui colours. If the theme system later gets a `games.khukuriKingdoms` block,
 * read it here. Everything is drawn in code, no image files.
 */
import type { Theme } from "@khelghar/themes";

export function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export interface KingdomsLook {
  /** Ground for valley, hill and ridge. */
  ground: [number, number, number];
  /** Terrace lines on hills, and the dark edge where land drops. */
  terrace: number;
  cliff: number;
  water: number;
  waterLight: number;
  tree: number;
  treeDark: number;
  trunk: number;
  rock: number;
  rockDark: number;
  /** Rice in the terraces. */
  rice: number;
  riceRipe: number;
  /** Walls, roofs and wood for buildings. */
  brick: number;
  plaster: number;
  wood: number;
  roof: number;
  stone: number;
  stoneDark: number;
  gold: number;
  /** The two sides. */
  team: [number, number];
  skin: number;
  hat: number;
  steel: number;
  hpGood: number;
  hpBad: number;
  select: number;
  enemySelect: number;
  ghostOk: number;
  ghostBad: number;
  shot: number;
  night: boolean;
  text: number;
  minimapBg: number;
}

type Land = Pick<
  KingdomsLook,
  "ground" | "terrace" | "cliff" | "water" | "waterLight" | "tree" | "treeDark" | "night"
>;

const LANDS: Record<string, Land> = {
  "temple-stone": {
    ground: [0x7c9a52, 0x9aa35d, 0xa38c63],
    terrace: 0x84894a,
    cliff: 0x4c4430,
    water: 0x3f7ea3,
    waterLight: 0x7fb3cf,
    tree: 0x3f6b35,
    treeDark: 0x2b4a26,
    night: false,
  },
  modern: {
    ground: [0x8cc06a, 0xb0c978, 0xbaa784],
    terrace: 0x98ad62,
    cliff: 0x5f5a48,
    water: 0x3c8fd0,
    waterLight: 0x9ccbf0,
    tree: 0x3e8a45,
    treeDark: 0x2a6431,
    night: false,
  },
  dhaka: {
    ground: [0x76914c, 0x9c975a, 0x9c7f5c],
    terrace: 0x857f45,
    cliff: 0x4a3626,
    water: 0x3d7397,
    waterLight: 0x79a8c4,
    tree: 0x3d6332,
    treeDark: 0x284323,
    night: false,
  },
  "himalayan-snow": {
    ground: [0x8fa77a, 0xc4cbb8, 0xe8edf2],
    terrace: 0xa9b29b,
    cliff: 0x6d7480,
    water: 0x5c95be,
    waterLight: 0xb4d4ea,
    tree: 0x36604a,
    treeDark: 0x24443a,
    night: false,
  },
  night: {
    ground: [0x2d3d2a, 0x3c4630, 0x4a4334],
    terrace: 0x343c27,
    cliff: 0x171510,
    water: 0x1d3550,
    waterLight: 0x3e6488,
    tree: 0x1e3420,
    treeDark: 0x132416,
    night: true,
  },
};

export function kingdomsLook(theme: Theme): KingdomsLook {
  const land = LANDS[theme.id] ?? LANDS["temple-stone"];
  const u = theme.ui;
  return {
    ...land,
    trunk: 0x5a3b22,
    rock: land.night ? 0x6b6a66 : 0x9a968c,
    rockDark: land.night ? 0x403f3c : 0x6c685f,
    rice: land.night ? 0x48662e : 0x8fbf4a,
    riceRipe: land.night ? 0x7a7334 : 0xd9c25a,
    brick: 0x9a4b2f,
    plaster: land.night ? 0xb9ad98 : 0xe9dcc3,
    wood: 0x6b4426,
    roof: 0x5a3620,
    stone: land.night ? 0x8a857a : 0xb9b2a2,
    stoneDark: land.night ? 0x5a564e : 0x847d6e,
    gold: 0xd9a63a,
    team: [0xc8322e, 0x2f4f8f],
    skin: 0xb07a52,
    hat: 0x1f1f24,
    steel: 0xdfe3e8,
    hpGood: 0x6fd06a,
    hpBad: 0xe0533f,
    select: mix(u.accent, 0xffffff, 0.35),
    enemySelect: 0xff6b5a,
    ghostOk: 0x7be07b,
    ghostBad: 0xff5a4a,
    shot: land.night ? 0xffe2a0 : 0xfff3d0,
    text: 0xffffff,
    minimapBg: mix(u.surface, 0x000000, 0.3),
  };
}

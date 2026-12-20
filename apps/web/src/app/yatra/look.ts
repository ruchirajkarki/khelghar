/**
 * How Yatra's village looks in each site theme. Temple Stone is a clear
 * winter morning, Himalayan Snow a frosty one, Night an evening with lit
 * windows, Dhaka adds bright cloth, Modern is crisp and simple. The accent
 * (target ring) comes straight from the theme. If the theme system later
 * gets a `games.yatra` block, read it here.
 */
import type { Theme } from "@khelghar/themes";

export interface YatraLook {
  night: boolean;
  sky: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  sun: number;
  sunStrength: number;
  hemiSky: number;
  hemiGround: number;
  hemiStrength: number;
  street: number;
  path: number;
  yard: number;
  field: number;
  fallow: number;
  wall: number;
  grass: number;
  water: number;
  farHills: number;
  peaks: number;
  snow: number;
  brick: number;
  plaster: number;
  mud: number;
  redClay: number;
  stoneWall: number;
  woodDark: number;
  wood: number;
  tile: number;
  slate: number;
  thatch: number;
  window: number;
  windowLit: number;
  leaf: number;
  leafDark: number;
  pine: number;
  trunk: number;
  banana: number;
  rock: number;
  skin: number;
  hair: number;
  /** Clothes, picked by each villager's `look.cloth`. */
  cloth: number[];
  /** Scarves and caps. */
  scarf: number[];
  player: { cloth: number; scarf: number };
  doko: number;
  ring: number;
  cow: number;
}

const BASE: YatraLook = {
  night: false,
  sky: 0xbcd6e6,
  fog: 0xcfdde3,
  fogNear: 45,
  fogFar: 190,
  sun: 0xfff1d6,
  sunStrength: 2.2,
  hemiSky: 0xdfeefa,
  hemiGround: 0x6b5a3e,
  hemiStrength: 1.3,
  street: 0x9a958b,
  path: 0xa39579,
  yard: 0xb39467,
  field: 0x8fa04a,
  fallow: 0xc7a75e,
  wall: 0x8a7b66,
  grass: 0x6f8a45,
  water: 0x5d8fa3,
  farHills: 0x6d8378,
  peaks: 0x93a3b3,
  snow: 0xf4f7fa,
  brick: 0x9c4a32,
  plaster: 0xe9dcc3,
  mud: 0xb07a4a,
  redClay: 0x9b4a2e,
  stoneWall: 0x8f8a80,
  woodDark: 0x3f2a1d,
  wood: 0x7a5233,
  tile: 0x8f3f2a,
  slate: 0x5d6168,
  thatch: 0xc9a45c,
  window: 0x2c1f16,
  windowLit: 0x2c1f16,
  leaf: 0x5f7f3a,
  leafDark: 0x3f5f30,
  pine: 0x35553a,
  trunk: 0x5a4030,
  banana: 0x7d9e3c,
  rock: 0x77787a,
  skin: 0xa8734f,
  hair: 0x1d1612,
  cloth: [0x8a2f3a, 0xd9d2c0, 0x4b5a7a, 0x9b5a2a, 0x2f6b5a, 0xc9a13a],
  scarf: [0xb03a2e, 0x2e4a6b, 0xe0c060, 0x7a3a6b, 0xd07a3a, 0x3a6b3a],
  player: { cloth: 0x2f5a7a, scarf: 0xc0392b },
  doko: 0xa27b45,
  ring: 0xffffff,
  cow: 0x8c6a4f,
};

const BY_THEME: Record<string, Partial<YatraLook>> = {
  "temple-stone": {},
  modern: {
    sky: 0xa9d3f0,
    fog: 0xc5e0f2,
    street: 0xa7a7a7,
    field: 0x7fb04a,
    grass: 0x63964a,
    plaster: 0xf3efe6,
  },
  dhaka: {
    sky: 0xe7c9a9,
    fog: 0xe9d3b8,
    sun: 0xffd9a8,
    cloth: [0xb3263a, 0xf0e2c4, 0x264d8c, 0xd9682a, 0x1e7a5c, 0xe0b021],
    scarf: [0xd12f3f, 0x1f3f8a, 0xf2c230, 0x8c2a74, 0xe86a1f, 0x2a8c3f],
    player: { cloth: 0xb3263a, scarf: 0x264d8c },
  },
  "himalayan-snow": {
    sky: 0xd8e6f0,
    fog: 0xe6eef4,
    field: 0xb7c3a8,
    fallow: 0xd9d7cc,
    grass: 0x9fae94,
    yard: 0xc2b49a,
    leaf: 0x6f8a62,
    pine: 0x3f5f4f,
    sunStrength: 2,
  },
  night: {
    night: true,
    sky: 0x111a2e,
    fog: 0x141d33,
    fogNear: 30,
    fogFar: 140,
    sun: 0x9fb4ff,
    sunStrength: 0.7,
    hemiSky: 0x3a4a7a,
    hemiGround: 0x1a1a22,
    hemiStrength: 0.9,
    windowLit: 0xffb347,
    water: 0x2a4a66,
    peaks: 0x4a5670,
    snow: 0xc8d2e6,
    farHills: 0x24304a,
  },
};

export function yatraLook(theme: Theme): YatraLook {
  return { ...BASE, ...(BY_THEME[theme.id] ?? {}), ring: theme.ui.accent };
}

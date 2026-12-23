/**
 * Wobblekin's own colours. The islands keep one look in every site theme (the
 * owner asked for a world of its own); buttons and panels still use the theme.
 */
import type { Traits } from "@khelghar/wobblekin";

/** Skins: a ring of clay and jelly colours, so neighbouring genes look alike. */
const SKINS = [
  0xe8735a, 0xf0a04b, 0xebc24f, 0xa9b750, 0x63a55f, 0x3e9a86, 0x3b8fb0, 0x6a86c9, 0x9468a8,
  0xcf6a8c, 0xb5483c, 0xa06a4c,
];

const mix = (a: number, b: number, t: number) => {
  let out = 0;
  for (const s of [16, 8, 0]) {
    const x = (a >> s) & 255;
    const y = (b >> s) & 255;
    out |= Math.round(x + (y - x) * t) << s;
  }
  return out;
};

export function skinColour(hue: number): number {
  const f = (((hue % 1) + 1) % 1) * SKINS.length;
  const i = Math.floor(f) % SKINS.length;
  return mix(SKINS[i], SKINS[(i + 1) % SKINS.length], f - Math.floor(f));
}

export interface Coat {
  back: number;
  belly: number;
  mark: number;
  dark: number;
}

export function coatOf(t: Traits): Coat {
  const back = skinColour(t.hue * (31 / 32));
  // Marks sit away from the main colour, so they always show.
  const mark = mix(skinColour(t.hue * (31 / 32) + 0.22 + t.hue2 * 0.56), 0x3a2430, 0.12);
  return { back, belly: mix(back, 0xfff0d6, 0.62), mark, dark: mix(back, 0x2a1822, 0.6) };
}

export const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export interface IslandLook {
  sky: number;
  haze: number;
  sun: number;
  ground: number;
  ground2: number;
  path: number;
  cliff: number;
  sea: number;
  shallows: number;
  trees: readonly string[];
  small: readonly string[];
  /** Grass, reeds and so on for every 10 metres. */
  thick: number;
}

export const LOOKS: Record<string, IslandLook> = {
  meadow: {
    sky: 0x9ed0d6,
    haze: 0xf7e3c2,
    sun: 0xfff0d0,
    ground: 0x9db35a,
    ground2: 0xc3c26a,
    path: 0xe3cf98,
    cliff: 0xd9a878,
    sea: 0x2b8a92,
    shallows: 0x86cfc0,
    trees: ["bonnet", "bonnet2", "bush", "rock3"],
    small: ["tuft", "tuft", "tuft", "puffs", "curl", "rock2"],
    thick: 34,
  },
  wood: {
    sky: 0x9cc3b4,
    haze: 0xe9e2b6,
    sun: 0xffe9bd,
    ground: 0x6f8f4c,
    ground2: 0x9da655,
    path: 0xc3a873,
    cliff: 0xa57a58,
    sea: 0x24766f,
    shallows: 0x7dbd9f,
    trees: ["bonnet3", "bonnet", "bonnet3", "bonnet2", "rock"],
    small: ["curl", "curl", "tuft", "puffs", "tuft", "bush"],
    thick: 42,
  },
  dune: {
    sky: 0xa9cfd8,
    haze: 0xffdfae,
    sun: 0xffe2ac,
    ground: 0xe9c37e,
    ground2: 0xf3d79c,
    path: 0xf6dfab,
    cliff: 0xd38f5c,
    sea: 0x2f93a0,
    shallows: 0x9bd9c9,
    trees: ["rock3", "trumpet", "rock", "bush"],
    small: ["tuft", "rock2", "trumpet", "rock"],
    thick: 13,
  },
  reed: {
    sky: 0xa8cfd0,
    haze: 0xeae6c8,
    sun: 0xfff2d2,
    ground: 0x7f9f5c,
    ground2: 0xafb56b,
    path: 0xcdbb86,
    cliff: 0x9b8a62,
    sea: 0x2a7f86,
    shallows: 0x7fc4b4,
    trees: ["bonnet2", "bush", "reeds", "rock"],
    small: ["reeds", "reeds", "tuft", "curl", "puffs"],
    thick: 44,
  },
  burrow: {
    sky: 0x8fb0b5,
    haze: 0xe6cfae,
    sun: 0xffe0b4,
    ground: 0x8a8a50,
    ground2: 0xb39a62,
    path: 0xc99f73,
    cliff: 0x8f5f48,
    sea: 0x2c6e78,
    shallows: 0x80b7a6,
    trees: ["bonnet3", "rock3", "bonnet", "bush"],
    small: ["curl", "puffs", "puffs", "tuft", "rock2"],
    thick: 34,
  },
  cliff: {
    sky: 0x9ccbdc,
    haze: 0xf4e6d0,
    sun: 0xfff0d8,
    ground: 0xa9ae72,
    ground2: 0xcfc58f,
    path: 0xddd0ae,
    cliff: 0xb9a58c,
    sea: 0x20798e,
    shallows: 0x77c4c5,
    trees: ["rock3", "rock", "bonnet2", "rock3"],
    small: ["rock2", "tuft", "tuft", "puffs", "rock"],
    thick: 24,
  },
  ridge: {
    sky: 0x94b9cb,
    haze: 0xe8e3da,
    sun: 0xfdf0dd,
    ground: 0x93a573,
    ground2: 0xb9b98a,
    path: 0xcfc4a2,
    cliff: 0x9c8f86,
    sea: 0x2a6f86,
    shallows: 0x83b9bd,
    trees: ["rock3", "rock", "bush", "rock"],
    small: ["tuft", "tuft", "tuft", "rock2", "curl"],
    thick: 40,
  },
  nest: {
    sky: 0xa7c8cf,
    haze: 0xffd9bd,
    sun: 0xffe3c0,
    ground: 0xb0b064,
    ground2: 0xd8c777,
    path: 0xecd3a0,
    cliff: 0xcf8f70,
    sea: 0x36868f,
    shallows: 0x97d0bf,
    trees: ["bonnet", "bonnet3", "bush", "trumpet"],
    small: ["trumpet", "tuft", "puffs", "tuft", "curl"],
    thick: 32,
  },
};

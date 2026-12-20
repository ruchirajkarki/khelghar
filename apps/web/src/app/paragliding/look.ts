/**
 * Colours and sounds for the paragliding game. The scene's colours follow
 * the site theme by its id (there's no `games.paragliding` theme key yet);
 * canopy colours are the same in every theme so friends know who's who.
 * Sounds are small synth recipes played with playSound(): no audio files.
 */
import type { SoundRecipe } from "@khelghar/themes";

export interface Palette {
  skyTop: number;
  skyBottom: number;
  sun: number;
  night: boolean;
  farPeaks: number;
  snow: number;
  hillFar: number;
  hillNear: number;
  ground: number;
  groundEdge: number;
  trees: number;
  field: number;
  lake: number;
  lakeShine: number;
  cloud: number;
  cloudShade: number;
  thermal: number;
  sink: number;
  bird: number;
  text: number;
}

const DAY: Palette = {
  skyTop: 0x4f8fcf,
  skyBottom: 0xcfe4f2,
  sun: 0xfff3cf,
  night: false,
  farPeaks: 0x9aa9bd,
  snow: 0xf6f8fb,
  hillFar: 0x7f9a63,
  hillNear: 0x5c7e43,
  ground: 0x557a3a,
  groundEdge: 0x3f5f2b,
  trees: 0x2f4f22,
  field: 0x8fb85a,
  lake: 0x3b7ea8,
  lakeShine: 0x9cc9e6,
  cloud: 0xffffff,
  cloudShade: 0xd9e2ec,
  thermal: 0xffd27a,
  sink: 0x5a6f8c,
  bird: 0x2a2018,
  text: 0xffffff,
};

const PALETTES: Record<string, Palette> = {
  "temple-stone": {
    ...DAY,
    skyTop: 0x6b97c4,
    skyBottom: 0xf0dcb8,
    hillFar: 0x8a8f5c,
    hillNear: 0x6c7a44,
    ground: 0x6f7a3e,
    groundEdge: 0x58602f,
    field: 0xa7a85e,
  },
  modern: DAY,
  dhaka: {
    ...DAY,
    skyTop: 0x7fb2d9,
    skyBottom: 0xf7dfc4,
    ground: 0x60803f,
  },
  "himalayan-snow": {
    ...DAY,
    skyTop: 0x8fb3d6,
    skyBottom: 0xeef3f8,
    farPeaks: 0xb8c6d6,
    hillFar: 0x9fb3a0,
    hillNear: 0x809a80,
    ground: 0x7d9670,
    groundEdge: 0x63795a,
    field: 0xb5c79a,
    lake: 0x5f90b3,
  },
  night: {
    ...DAY,
    skyTop: 0x0b1433,
    skyBottom: 0x3a3466,
    sun: 0xf2ecd0,
    night: true,
    farPeaks: 0x46507a,
    snow: 0xc4cbe0,
    hillFar: 0x22344a,
    hillNear: 0x1a2a3a,
    ground: 0x1f3426,
    groundEdge: 0x15241a,
    trees: 0x0f1c12,
    field: 0x34503a,
    lake: 0x1c3a5c,
    lakeShine: 0x6d8fc0,
    cloud: 0xc9cfe6,
    cloudShade: 0x8e95b8,
    thermal: 0xffc36b,
    sink: 0x8ea0c8,
    bird: 0x0a0a12,
  },
};

export const paletteFor = (themeId: string): Palette => PALETTES[themeId] ?? DAY;

/** Canopy colours by pilot colour index (same in every theme). */
export const CANOPIES = [
  { main: 0xd8332a, edge: 0xf2b705, css: "#d8332a" },
  { main: 0x2a7fd8, edge: 0xffffff, css: "#2a7fd8" },
  { main: 0x2f9e5a, edge: 0xf2e6c8, css: "#2f9e5a" },
  { main: 0xf2b705, edge: 0x7a3e0b, css: "#e0a800" },
  { main: 0x8e44ad, edge: 0xf5d0ff, css: "#8e44ad" },
  { main: 0xe86f2a, edge: 0x1e1e1e, css: "#e86f2a" },
  { main: 0x16a5a5, edge: 0xfff1c4, css: "#16a5a5" },
  { main: 0xe86fa8, edge: 0x3a1030, css: "#e86fa8" },
];

export const SOUNDS: Record<"launch" | "bird" | "cloud" | "land" | "splash" | "win", SoundRecipe> =
  {
    launch: {
      notes: [
        { wave: "noise", freq: 0, duration: 0.35, gain: 0.08 },
        { wave: "triangle", freq: 392, toFreq: 523, duration: 0.18, gain: 0.12, at: 0.05 },
      ],
    },
    bird: {
      notes: [
        { wave: "sawtooth", freq: 1400, toFreq: 900, duration: 0.09, gain: 0.08 },
        { wave: "sawtooth", freq: 1500, toFreq: 1000, duration: 0.1, gain: 0.08 },
        { wave: "noise", freq: 0, duration: 0.15, gain: 0.08, at: 0.02 },
      ],
    },
    cloud: { notes: [{ wave: "noise", freq: 0, duration: 0.6, gain: 0.05 }] },
    land: {
      notes: [
        { wave: "sine", freq: 140, toFreq: 70, duration: 0.18, gain: 0.25 },
        { wave: "noise", freq: 0, duration: 0.12, gain: 0.06, at: 0 },
      ],
    },
    splash: {
      notes: [
        { wave: "noise", freq: 0, duration: 0.5, gain: 0.14 },
        { wave: "sine", freq: 320, toFreq: 120, duration: 0.3, gain: 0.08, at: 0.05 },
      ],
    },
    win: {
      notes: [
        { wave: "triangle", freq: 523, duration: 0.12, gain: 0.14 },
        { wave: "triangle", freq: 659, duration: 0.12, gain: 0.14 },
        { wave: "triangle", freq: 784, duration: 0.24, gain: 0.14 },
      ],
    },
  };

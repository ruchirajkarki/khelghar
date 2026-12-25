/**
 * Every modelled thing a place can be furnished with: how big it is, whether
 * you bump into it and what it burns like. The models themselves are built to
 * these sizes by apps/web/scripts/art/high-pressure/kit.py. Models stand on
 * their foot, front towards +z.
 */
import type { Fuel } from "./fire";

export interface ModelDef {
  /** Half sizes. */
  h: [number, number, number];
  shape?: "box" | "cyl" | "none";
  fuel?: Fuel;
  burns?: string;
  /** Lets water and the hose by. */
  thin?: boolean;
  /** Its solid is lower than it looks (a tree's trunk, a lamp's post). */
  core?: [number, number, number];
}

const M = <T extends Record<string, ModelDef>>(m: T) => m as { [K in keyof T]: ModelDef };

export const MODELS = M({
  // The street
  hydrant: { h: [0.28, 0.5, 0.28], shape: "none" },
  engine: { h: [1.25, 1.5, 3.4] },
  lamp: { h: [0.3, 2.3, 0.3], core: [0.09, 2.3, 0.09], thin: true },
  bench: { h: [0.9, 0.42, 0.32], fuel: "wood", burns: "Y" },
  barrel: { h: [0.4, 0.55, 0.4], shape: "cyl", fuel: "wood" },
  crate: { h: [0.55, 0.55, 0.55], fuel: "wood" },
  cart: { h: [0.8, 0.7, 1.3], fuel: "wood" },
  tree: { h: [1.8, 2.8, 1.8], core: [0.22, 1.6, 0.22], shape: "cyl", fuel: "wood" },
  tub: { h: [0.45, 0.55, 0.45], shape: "cyl" },
  chimney: { h: [0.5, 1.1, 0.5] },
  watertank: { h: [1.3, 2.0, 1.3], shape: "none" },
  dormer: { h: [0.9, 0.95, 1.0] },
  skylight: { h: [1.0, 0.3, 0.8] },
  // Rooms
  oven: { h: [1.7, 1.5, 1.1] },
  counter: { h: [1.6, 0.55, 0.4], fuel: "wood", burns: "zZY" },
  rack: { h: [0.9, 1.1, 0.35], fuel: "wood", burns: "Zz" },
  table: { h: [1.0, 0.45, 0.6], fuel: "wood", burns: "Y" },
  chair: { h: [0.27, 0.5, 0.27], fuel: "wood", burns: "Y" },
  sacks: { h: [0.75, 0.5, 0.55], fuel: "cloth", burns: "YZ" },
  bed: { h: [0.65, 0.45, 1.1], fuel: "cloth", burns: "Y" },
  wardrobe: { h: [0.7, 1.15, 0.35], fuel: "wood", burns: "ZxX" },
  armchair: { h: [0.5, 0.55, 0.5], fuel: "cloth", burns: "Y" },
  shelf: { h: [0.9, 1.15, 0.3], fuel: "wood", burns: "Zz" },
  drape: { h: [0.55, 1.35, 0.1], fuel: "cloth", burns: "Z", thin: true },
  // The toy factory
  teddy: { h: [1.5, 2.0, 1.2], fuel: "cloth", burns: "ZxXY" },
  block: { h: [0.7, 0.7, 0.7], fuel: "wood" },
  vat: { h: [0.85, 0.9, 0.85], shape: "cyl", fuel: "paint", burns: "Y" },
  press: { h: [1.0, 1.6, 0.8] },
  horse: { h: [0.4, 0.7, 0.8], fuel: "wood", burns: "Y" },
  toybox: { h: [0.7, 0.45, 0.5], fuel: "paper", burns: "Y" },
  // The theatre
  seats: { h: [1.5, 0.5, 0.35], fuel: "cloth", burns: "Y" },
  curtain: { h: [1.5, 3.4, 0.25], fuel: "cloth", burns: "Z", thin: true },
  chandelier: { h: [1.3, 0.9, 1.3], shape: "none" },
  flat: { h: [1.4, 1.9, 0.12], fuel: "cloth", burns: "Zz" },
  spotlight: { h: [0.3, 0.4, 0.4], shape: "none" },
  trunk: { h: [0.7, 0.45, 0.42], fuel: "wood", burns: "Y" },
  // The harbour
  lifeboat: { h: [0.8, 0.55, 2.0], fuel: "wood", burns: "Y" },
  funnel: { h: [1.1, 2.3, 1.1], shape: "cyl" },
  mast: { h: [0.9, 4.5, 0.9], core: [0.16, 4.5, 0.16], shape: "cyl", thin: true },
  vent: { h: [0.35, 0.8, 0.35], shape: "cyl" },
  drum: { h: [0.36, 0.5, 0.36], shape: "cyl", fuel: "oil", burns: "Y" },
  bollard: { h: [0.3, 0.35, 0.3], shape: "cyl" },
  winch: { h: [0.8, 0.5, 0.5] },
  coil: { h: [0.55, 0.25, 0.55], shape: "cyl", fuel: "cloth", burns: "Y" },
  // The fireworks shop
  rockets: { h: [0.6, 0.8, 0.4], fuel: "paper", burns: "Z" },
  mortar: { h: [0.45, 0.6, 0.45], shape: "cyl" },
  lantern: { h: [0.4, 0.5, 0.4], shape: "none" },
  stall: { h: [1.5, 1.4, 0.9], core: [1.5, 0.5, 0.9], fuel: "wood", burns: "ZY" },
  // The tower going up
  mixer: { h: [0.7, 0.85, 0.9] },
  reel: { h: [0.8, 0.8, 0.45], fuel: "wood", burns: "Zz" },
  bricks: { h: [0.6, 0.45, 0.45] },
  timber: { h: [1.5, 0.35, 0.5], fuel: "wood", burns: "YZz" },
  privy: { h: [0.55, 1.15, 0.55] },
  hook: { h: [0.4, 0.6, 0.4], shape: "none" },
  // The railway
  loco: { h: [1.35, 1.9, 4.2], shape: "none" },
  pine: { h: [1.7, 4.4, 1.7], core: [0.24, 4, 0.24], shape: "cyl", fuel: "wood" },
  logs: { h: [1.4, 0.7, 0.9], fuel: "wood", burns: "YZz" },
  signal: { h: [0.5, 2.4, 0.2], core: [0.1, 2.4, 0.1], thin: true },
  luggage: { h: [0.7, 0.5, 0.45], fuel: "cloth", burns: "Y" },
  coal: { h: [1.0, 0.5, 1.0] },
  lens: { h: [0.7, 1.0, 0.7], shape: "none" },
  // On the wall, for show
  sign: { h: [1.6, 0.4, 0.08], shape: "none" },
  awning: { h: [1.8, 0.5, 0.7], shape: "none" },
  bunting: { h: [3.0, 0.3, 0.05], shape: "none" },
  poster: { h: [0.45, 0.65, 0.03], shape: "none" },
  pipe: { h: [0.08, 2.0, 0.1], shape: "none" },
  clock: { h: [0.6, 0.6, 0.15], shape: "none" },
});

export type ModelName = keyof typeof MODELS;

/** Things the jet can throw about, and big things it can push. */
export const LOOSE_MODELS = [
  "loaf",
  "basket",
  "ball",
  "blockling",
  "bucket",
  "hat",
  "bottle",
  "buoy",
  "helmet",
  "cone",
  "pinecone",
  "case",
] as const;
export type LooseName = (typeof LOOSE_MODELS)[number];

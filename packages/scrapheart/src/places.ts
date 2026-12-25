/** The seven places you fight in: their shape, what's lying about, and what the place itself does to you. */

import type { PieceId } from "./pieces";

export type PlaceId = "heap" | "crusher" | "belts" | "train" | "beach" | "foundry" | "court";

export interface Block {
  x: number;
  z: number;
  r: number;
  h: number;
}

/** A moving floor: a rectangle that carries whatever stands on it. */
export interface Belt {
  x: number;
  z: number;
  hx: number;
  hz: number;
  vx: number;
  vz: number;
}

export interface Place {
  id: PlaceId;
  name: string;
  /** Half width and half depth. Round places have the same number twice and `round`. */
  hx: number;
  hz: number;
  round: boolean;
  /** You can fall off the edge (the train). */
  open?: boolean;
  blocks: Block[];
  belts?: Belt[];
  /** A press that slams when something stands in it. */
  press?: { x: number; z: number; hx: number; hz: number };
  /** Molten iron that floods a channel from time to time. */
  pour?: { x: number; z: number; hx: number; hz: number };
  /** The sea comes in from +z. */
  tide?: boolean;
  /** Signal bars sweep along the train at head height. */
  signals?: boolean;
  /** A magnet crane worked by standing on its plate. */
  crane?: { x: number; z: number; r: number };
  /** What lies about: repeats make a thing likelier. */
  deck: PieceId[];
  /** Pieces lying about at the start, and how many the place keeps topped up. */
  start: number;
  keep: number;
}

const COMMON: PieceId[] = [
  "pipe",
  "exhaust",
  "shock",
  "plank",
  "hubcap",
  "binlid",
  "sign",
  "drum",
  "tyre",
  "bucket",
];

export const PLACES: Record<PlaceId, Place> = {
  heap: {
    id: "heap",
    name: "The heap",
    hx: 11,
    hz: 11,
    round: true,
    blocks: [
      { x: -7.6, z: -5.2, r: 1.3, h: 1.6 },
      { x: 7.4, z: 5.6, r: 1.5, h: 1.8 },
    ],
    deck: [
      ...COMMON,
      "hydrant",
      "washer",
      "door",
      "hook",
      "telly",
      "cone",
      "spanner",
      "radiator",
      "kettle",
      "pan",
      "stool",
    ],
    start: 20,
    keep: 16,
  },
  crusher: {
    id: "crusher",
    name: "The crusher yard",
    hx: 13,
    hz: 13,
    round: true,
    blocks: [
      { x: -9.2, z: 5.5, r: 1.6, h: 3 },
      { x: 9.4, z: 5, r: 1.6, h: 3 },
      { x: 8.4, z: -7, r: 1.5, h: 1.6 },
    ],
    press: { x: 0, z: -7.4, hx: 2.6, hz: 2 },
    deck: [
      ...COMMON,
      "door",
      "door",
      "bonnet",
      "bumper",
      "engine",
      "exhaust",
      "girder",
      "sledge",
      "headlamp",
      "stopsign",
      "trafficlight",
      "gas",
      "meter",
      "car",
    ],
    start: 22,
    keep: 18,
  },
  belts: {
    id: "belts",
    name: "The sorting line",
    hx: 13,
    hz: 11,
    round: false,
    blocks: [
      { x: -6.4, z: 0, r: 1.2, h: 3 },
      { x: 6.4, z: 0, r: 1.2, h: 3 },
    ],
    belts: [
      { x: 0, z: -5.4, hx: 13, hz: 1.7, vx: 2.4, vz: 0 },
      { x: 0, z: 5.4, hx: 13, hz: 1.7, vx: -2.4, vz: 0 },
    ],
    deck: [
      "washer",
      "oven",
      "fridge",
      "toaster",
      "kettle",
      "pan",
      "telly",
      "speaker",
      "pipe",
      "stool",
      "radiator",
      "bath",
      "boiler",
      "cabinet",
      "extinguisher",
      "bedpost",
      "clock",
      "guitar",
      "springs",
    ],
    start: 18,
    keep: 18,
  },
  train: {
    id: "train",
    name: "The night train",
    hx: 6,
    hz: 13,
    round: false,
    open: true,
    blocks: [{ x: 0, z: 11.6, r: 1.1, h: 1.4 }],
    signals: true,
    deck: [
      ...COMMON,
      "girder",
      "girder",
      "lamp",
      "ladder",
      "bell",
      "trafficlight",
      "cabinet",
      "sledge",
      "guitar",
      "speaker",
      "bedpost",
      "vending",
      "horse",
      "clock",
    ],
    start: 20,
    keep: 18,
  },
  beach: {
    id: "beach",
    name: "The wreck beach",
    hx: 14,
    hz: 13,
    round: true,
    blocks: [
      { x: -9.8, z: -4.4, r: 2, h: 3 },
      { x: 8.8, z: -7.6, r: 1.5, h: 2 },
    ],
    tide: true,
    crane: { x: 7.4, z: 2.6, r: 1.3 },
    deck: [
      "anchor",
      "propeller",
      "ball",
      "boiler",
      "bath",
      "ladder",
      "drum",
      "tyre",
      "plank",
      "pipe",
      "hook",
      "bell",
      "radiator",
      "gas",
      "tin",
      "shock",
      "digger",
      "barrow",
      "manhole",
      "pickaxe",
    ],
    start: 20,
    keep: 18,
  },
  foundry: {
    id: "foundry",
    name: "The foundry",
    hx: 12.5,
    hz: 12.5,
    round: true,
    blocks: [
      { x: -8.6, z: -6, r: 1.5, h: 4 },
      { x: 8.6, z: -6, r: 1.5, h: 4 },
    ],
    pour: { x: 0, z: 0, hx: 1.5, hz: 12.5 },
    deck: [
      "girder",
      "girder",
      "hydrant",
      "manhole",
      "radiator",
      "anchor",
      "sledge",
      "drill",
      "sawblade",
      "engine",
      "boiler",
      "gas",
      "pipe",
      "digger",
      "door",
      "spanner",
      "bell",
      "pickaxe",
      "shock",
      "drum",
      "trafficlight",
    ],
    start: 22,
    keep: 20,
  },
  court: {
    id: "court",
    name: "The King's court",
    hx: 18,
    hz: 18,
    round: true,
    blocks: [],
    deck: [
      "door",
      "girder",
      "hydrant",
      "lamp",
      "engine",
      "washer",
      "vending",
      "ball",
      "anchor",
      "digger",
      "stopsign",
      "manhole",
      "sledge",
      "bath",
      "clock",
      "horse",
      "gas",
      "trafficlight",
      "radiator",
      "drill",
      "car",
      "tyre",
      "shock",
      "bonnet",
    ],
    start: 26,
    keep: 24,
  },
};

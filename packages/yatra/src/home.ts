/**
 * Your home village: it starts as one small mud house and grows as you
 * gather and build. Each part has steps; some need a villager's help first.
 */
import type { Cost } from "./types";

export const PARTS = ["house", "garden", "goth", "bhakari", "dhara", "chautari"] as const;
export type Part = (typeof PARTS)[number];

export type HomeLevels = Record<Part, number>;

export interface PartStep {
  /** The level this step builds. */
  level: number;
  name: string;
  blurb: string;
  cost: Cost;
  /** A villager whose request must be done first (they teach or give you something). */
  needsHelpFrom?: string;
  /** The house must be at least this level. */
  needsHouse?: number;
}

export interface PartInfo {
  label: string;
  np: string;
  /** Where it stands on your plot, metres from the plot centre, and its size. */
  slot: { dx: number; dz: number; w: number; d: number; round?: boolean };
  steps: PartStep[];
}

export const HOUSE_SIZES: Record<number, { w: number; d: number; floors: number }> = {
  1: { w: 3.2, d: 3, floors: 1 },
  2: { w: 4.2, d: 3.6, floors: 1 },
  3: { w: 4.6, d: 4, floors: 2 },
  4: { w: 5, d: 4.2, floors: 2 },
  5: { w: 5.2, d: 4.4, floors: 3 },
};

export const PART_INFO: Record<Part, PartInfo> = {
  house: {
    label: "House",
    np: "घर",
    slot: { dx: 0.5, dz: 1.8, w: 5.2, d: 4.4 },
    steps: [
      {
        level: 1,
        name: "Mud hut",
        blurb: "One room, mud walls, a thatched roof. It's a start.",
        cost: {},
      },
      {
        level: 2,
        name: "Mud house",
        blurb: "A bigger mud house with a deep thatched roof and a porch.",
        cost: { wood: 6, clay: 8, straw: 6 },
      },
      {
        level: 3,
        name: "Stone house",
        blurb: "Two storeys of stone with a slate roof.",
        cost: { wood: 8, stone: 12, clay: 4 },
        needsHelpFrom: "bishnu",
      },
      {
        level: 4,
        name: "Brick house",
        blurb: "Red brick walls and a clay tile roof.",
        cost: { wood: 10, clay: 14, stone: 6 },
        needsHelpFrom: "sita",
      },
      {
        level: 5,
        name: "Town house",
        blurb: "Three storeys like the houses on the bazaar street, with carved windows.",
        cost: { wood: 16, stone: 8, clay: 6 },
        needsHelpFrom: "ramesh",
      },
    ],
  },
  garden: {
    label: "Kitchen garden",
    np: "करेसाबारी",
    slot: { dx: -4.2, dz: 0, w: 3, d: 3 },
    steps: [
      {
        level: 1,
        name: "Kitchen garden",
        blurb: "Mustard greens, radish and beans beside the house.",
        cost: { straw: 4, wood: 3 },
        needsHelpFrom: "kanchi",
      },
    ],
  },
  goth: {
    label: "Cattle shed",
    np: "गोठ",
    slot: { dx: 4.4, dz: 1.8, w: 2.6, d: 2.4 },
    steps: [
      {
        level: 1,
        name: "Cattle shed",
        blurb: "A shed of wood and straw for a cow and her calf.",
        cost: { wood: 8, straw: 6 },
        needsHouse: 2,
      },
    ],
  },
  bhakari: {
    label: "Grain store",
    np: "भकारी",
    slot: { dx: -4, dz: 3.6, w: 1.7, d: 1.7, round: true },
    steps: [
      {
        level: 1,
        name: "Grain store",
        blurb: "A woven grain bin. Your basket holds more once you have somewhere to keep things.",
        cost: { straw: 8, wood: 3 },
      },
    ],
  },
  dhara: {
    label: "Stone water tap",
    np: "धारा",
    slot: { dx: 4, dz: -3, w: 1.6, d: 1.2 },
    steps: [
      {
        level: 1,
        name: "Stone water tap",
        blurb: "A stone spout fed by a pipe from the spring.",
        cost: { stone: 10, clay: 2 },
        needsHouse: 3,
      },
    ],
  },
  chautari: {
    label: "Resting platform",
    np: "चौतारी",
    slot: { dx: -3.8, dz: -3.8, w: 2.4, d: 2.4 },
    steps: [
      {
        level: 1,
        name: "Resting platform",
        blurb: "A stone platform by the path where anyone can sit and rest.",
        cost: { stone: 8, wood: 2 },
        needsHouse: 2,
      },
    ],
  },
};

export const startingHome = (): HomeLevels => ({
  house: 1,
  garden: 0,
  goth: 0,
  bhakari: 0,
  dhara: 0,
  chautari: 0,
});

export const maxLevel = (part: Part) =>
  PART_INFO[part].steps[PART_INFO[part].steps.length - 1].level;

/** The next step for a part, or null when it's finished. */
export function nextStep(part: Part, home: HomeLevels): PartStep | null {
  return PART_INFO[part].steps.find((s) => s.level === home[part] + 1) ?? null;
}

/** How grown your home village is: one point per level of every part. */
export function homeScore(home: HomeLevels) {
  return PARTS.reduce((n, p) => n + home[p], 0);
}

export const MAX_HOME_SCORE = PARTS.reduce((n, p) => n + maxLevel(p), 0);

const TITLES = [
  "Mud hut",
  "Small homestead",
  "Homestead",
  "Farmstead",
  "Hill home",
  "Proud hill home",
];

export function homeTitle(home: HomeLevels) {
  const s = homeScore(home);
  return TITLES[
    Math.min(TITLES.length - 1, Math.floor(((s - 1) / (MAX_HOME_SCORE - 1)) * (TITLES.length - 1)))
  ];
}

/** How much of each resource your basket holds. */
export const basketSize = (home: HomeLevels) => (home.bhakari > 0 ? 50 : 30);

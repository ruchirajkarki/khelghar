import { dailyNumber, nepalDateKey } from "./daily";
import type { PaintColor, Painting, Pattern, Zone } from "./paint";
import { hashSeed, pick, seededRandom } from "./random";
import { type Profile, SHAPES, type ShapeId, shapeProfile } from "./shapes";

/** One customer's order: a form, its size, how to paint it, and who it is for. */
export interface Order {
  /** Stable id, used to save results ("level:3", "daily:2026-12-19"). */
  key: string;
  shape: ShapeId;
  heightScale: number;
  radiusScale: number;
  paint: Painting;
  customer: string;
  note: string;
}

export function orderTarget(order: Order): Profile {
  return shapeProfile(order.shape, order.heightScale, order.radiusScale);
}

/** Why each customer wants the pot. Written for Khelghar. */
const NOTES: Record<ShapeId, string[]> = {
  katora: ["to set curd in", "for serving dal at the feast", "to keep spices by the stove"],
  gamala: [
    "for marigolds on the balcony",
    "for a tulsi plant in the courtyard",
    "for chillies on the roof",
  ],
  diyo: [
    "for the Tihar lights on the window sills",
    "for the evening lamp at the shrine",
    "to light up the doorstep",
  ],
  matka: ["to keep drinking water cool", "to store rice", "for the tea shop's water corner"],
  ghaito: [
    "to carry water from the stone spout",
    "for the kitchen water",
    "to replace the one that cracked",
  ],
  kalash: ["for a puja at home", "for a wedding at the family house", "for Dashain at home"],
  surahi: [
    "to keep water cool on hot days",
    "for the guesthouse table",
    "as a gift for a cousin abroad",
  ],
};

const CUSTOMERS = [
  "Hajurama from the next lane",
  "The tea shop didi",
  "The flower seller",
  "A family from Taumadhi",
  "The guesthouse owner",
  "Sahu dai from the corner shop",
  "A neighbour",
  "A teacher from the school",
];

const noteFor = (shape: ShapeId, i: number) => {
  const list = NOTES[shape];
  return list[i % list.length]!;
};

/** The level path: hand-made orders that teach one thing at a time. */
export const LEVELS: Omit<Order, "key">[] = [
  {
    shape: "katora",
    heightScale: 1,
    radiusScale: 1,
    paint: {},
    customer: "Hajurama from the next lane",
    note: noteFor("katora", 0),
  },
  {
    shape: "gamala",
    heightScale: 1,
    radiusScale: 1,
    paint: {},
    customer: "The flower seller",
    note: noteFor("gamala", 0),
  },
  {
    shape: "diyo",
    heightScale: 1,
    radiusScale: 1,
    paint: {},
    customer: "A neighbour",
    note: noteFor("diyo", 0),
  },
  {
    shape: "katora",
    heightScale: 1.1,
    radiusScale: 0.95,
    paint: { rim: { pattern: "line", color: "white" } },
    customer: "Sahu dai from the corner shop",
    note: noteFor("katora", 2),
  },
  {
    shape: "matka",
    heightScale: 1,
    radiusScale: 1,
    paint: {},
    customer: "The tea shop didi",
    note: noteFor("matka", 2),
  },
  {
    shape: "gamala",
    heightScale: 1.1,
    radiusScale: 1,
    paint: { shoulder: { pattern: "wave", color: "white" } },
    customer: "A teacher from the school",
    note: noteFor("gamala", 1),
  },
  {
    shape: "diyo",
    heightScale: 1,
    radiusScale: 1.05,
    paint: { rim: { pattern: "dots", color: "white" } },
    customer: "Hajurama from the next lane",
    note: noteFor("diyo", 1),
  },
  {
    shape: "ghaito",
    heightScale: 1,
    radiusScale: 1,
    paint: {},
    customer: "A family from Taumadhi",
    note: noteFor("ghaito", 0),
  },
  {
    shape: "matka",
    heightScale: 0.95,
    radiusScale: 1,
    paint: {
      shoulder: { pattern: "line", color: "black" },
      belly: { pattern: "line", color: "black" },
    },
    customer: "The guesthouse owner",
    note: noteFor("matka", 0),
  },
  {
    shape: "kalash",
    heightScale: 1,
    radiusScale: 1,
    paint: { rim: { pattern: "line", color: "red" } },
    customer: "A family from Taumadhi",
    note: noteFor("kalash", 0),
  },
  {
    shape: "ghaito",
    heightScale: 1.05,
    radiusScale: 0.95,
    paint: { shoulder: { pattern: "zigzag", color: "white" } },
    customer: "The tea shop didi",
    note: noteFor("ghaito", 1),
  },
  {
    shape: "surahi",
    heightScale: 1,
    radiusScale: 1,
    paint: { belly: { pattern: "wave", color: "black" } },
    customer: "The guesthouse owner",
    note: noteFor("surahi", 1),
  },
  {
    shape: "kalash",
    heightScale: 1.05,
    radiusScale: 1,
    paint: { rim: { pattern: "dots", color: "white" }, belly: { pattern: "zigzag", color: "red" } },
    customer: "Sahu dai from the corner shop",
    note: noteFor("kalash", 2),
  },
];

const ZONE_IDS: Zone[] = ["rim", "shoulder", "belly"];
const PATTERN_IDS: Pattern[] = ["line", "dots", "wave", "zigzag"];
const COLOR_IDS: PaintColor[] = ["white", "black", "red"];

/** A random but repeatable order from a seed. Harder orders get more bands. */
export function generateOrder(key: string, seed: string, minDifficulty = 2): Order {
  const rand = seededRandom(seed);
  const shapes = (Object.keys(SHAPES) as ShapeId[]).filter(
    (s) => SHAPES[s].difficulty >= minDifficulty,
  );
  const shape = pick(rand, shapes);
  const heightScale = Math.round((0.92 + rand() * 0.16) * 100) / 100;
  const radiusScale = Math.round((0.94 + rand() * 0.1) * 100) / 100;
  const bands = Math.floor(rand() * 3); // 0, 1 or 2 bands
  const zones = ZONE_IDS.slice()
    .sort(() => rand() - 0.5)
    .slice(0, bands);
  const paint: Painting = {};
  for (const z of zones)
    paint[z] = { pattern: pick(rand, PATTERN_IDS), color: pick(rand, COLOR_IDS) };
  return {
    key,
    shape,
    heightScale,
    radiusScale,
    paint,
    customer: pick(rand, CUSTOMERS),
    note: noteFor(shape, Math.floor(rand() * 3)),
  };
}

/** Level n (from 1). After the hand-made levels, orders are generated and never run out. */
export function levelOrder(n: number): Order {
  const level = Math.max(1, Math.floor(n));
  const key = `level:${level}`;
  const made = LEVELS[level - 1];
  if (made) return { key, ...made };
  return generateOrder(key, key, level > 20 ? 4 : 3);
}

export const LEVEL_COUNT_HANDMADE = LEVELS.length;

/** The same order for everyone on a Nepal date. */
export function dailyOrder(dateKey: string = nepalDateKey()): Order {
  return generateOrder(`daily:${dateKey}`, `daily:${dateKey}`, 2);
}

/** Share text for the daily, with no spoilers beyond the pot's name. */
export function dailyShareText(dateKey: string, total: number, stars: number): string {
  const order = dailyOrder(dateKey);
  const s = "★".repeat(stars) + "☆".repeat(3 - stars);
  return `Khelghar Mato #${dailyNumber(dateKey)}\n${SHAPES[order.shape].name} ${s} ${total}/100`;
}

/** The wind during firing is fixed per order, so everyone's daily firing is the same. */
export function kilnPhaseFor(order: Pick<Order, "key">): number {
  return (hashSeed(`kiln:${order.key}`) % 6283) / 1000;
}

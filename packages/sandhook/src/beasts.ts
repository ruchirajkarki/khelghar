/**
 * The beasts: their size and shape, and how each one lives in the sand.
 * The sculpting script reads the same shapes (scripts/art/sandhook/shapes.mjs),
 * so the back you run along is the back you see.
 */

export type BeastId = "moller" | "kesh" | "tarrow" | "grindle" | "wen";

export interface Spike {
  /** Metres behind the nose. */
  s: number;
  /** Across the back, -1 left flank to 1 right flank. */
  a: number;
  /** How stubborn: seconds of good hauling. */
  stuck: number;
}

/** Something on the back you have to go round: plates, a sail, old harness. */
export interface Ridge {
  from: number;
  to: number;
  /** The part of the back it fills, -1..1. */
  left: number;
  right: number;
}

/** What it does while you're on its back. */
export type Trick = "buck" | "wash" | "roll" | "duck" | "arc";

export interface BeastShape {
  id: BeastId;
  name: string;
  /** What it is, in a few words. */
  sort: string;
  length: number;
  /** Half-width and height above the spine line along the body, nose to tail in even steps. */
  girth: readonly number[];
  rise: readonly number[];
  /** How far the spine line rides above (or below) the sand. */
  float: number;
  /** How deep it goes when it goes under. */
  deep: number;
  cruise: number;
  sprint: number;
  /** Radians a second. */
  turn: number;
  spikes: readonly Spike[];
  ridges: readonly Ridge[];
  tricks: readonly Trick[];
  /** Seconds between tricks, and how long it warns you. */
  beat: number;
  tell: number;
  /** How much pulling tires it. */
  wind: number;
}

export const BEASTS: Record<BeastId, BeastShape> = {
  // A digger: shovel nose, velvet hide, huge spade hands.
  moller: {
    id: "moller",
    name: "Moller",
    sort: "the digger",
    length: 27,
    girth: [0.9, 2.1, 2.9, 3.5, 3.9, 4.1, 4.0, 3.6, 2.9, 2.0, 1.1, 0.55, 0.25],
    rise: [0.7, 1.7, 2.5, 3.1, 3.5, 3.6, 3.5, 3.1, 2.5, 1.7, 1.0, 0.5, 0.2],
    float: -0.5,
    deep: 7,
    cruise: 16.5,
    sprint: 20,
    turn: 0.5,
    spikes: [
      { s: 13.2, a: 0.12, stuck: 3.0 },
      { s: 9.8, a: -0.3, stuck: 3.4 },
      { s: 6.2, a: 0.1, stuck: 3.8 },
    ],
    ridges: [],
    tricks: ["wash", "buck"],
    beat: 2.9,
    tell: 0.95,
    wind: 1.25,
  },
  // A leaper: long, sleek, glossy scales, a sail of a tail.
  kesh: {
    id: "kesh",
    name: "Kesh",
    sort: "the leaper",
    length: 31,
    girth: [0.45, 1.15, 1.75, 2.2, 2.5, 2.6, 2.5, 2.2, 1.8, 1.35, 0.95, 0.6, 0.3],
    rise: [0.4, 1.1, 1.7, 2.1, 2.4, 2.5, 2.4, 2.1, 1.7, 1.25, 0.85, 0.5, 0.25],
    float: 0.1,
    deep: 6,
    cruise: 18.5,
    sprint: 22,
    turn: 0.62,
    spikes: [
      { s: 14.6, a: -0.15, stuck: 3.0 },
      { s: 11, a: 0.2, stuck: 3.4 },
      { s: 7.0, a: 0, stuck: 3.8 },
    ],
    ridges: [],
    tricks: ["arc", "roll"],
    beat: 2.6,
    tell: 0.8,
    wind: 0.88,
  },
  // The herd mother: long neck, saddle back, shaggy mane, and she never runs alone.
  tarrow: {
    id: "tarrow",
    name: "Tarrow",
    sort: "the herd mother",
    length: 20,
    girth: [0.45, 0.7, 0.75, 0.85, 1.5, 2.2, 2.5, 2.5, 2.3, 1.9, 1.2, 0.5, 0.2],
    rise: [0.5, 0.75, 0.85, 1.0, 1.7, 2.4, 2.5, 2.4, 2.5, 2.1, 1.3, 0.5, 0.2],
    float: 0.35,
    deep: 5,
    cruise: 17.5,
    sprint: 21.5,
    turn: 0.5,
    spikes: [
      { s: 10.6, a: 0.2, stuck: 3.0 },
      { s: 9.2, a: -0.25, stuck: 3.4 },
      { s: 7.6, a: 0.1, stuck: 3.8 },
    ],
    ridges: [],
    tricks: ["roll", "buck"],
    beat: 2.1,
    tell: 0.78,
    wind: 0.72,
  },
  // Armour: plates down the back, a club of bone, and no patience.
  grindle: {
    id: "grindle",
    name: "Grindle",
    sort: "the wall-breaker",
    length: 29,
    girth: [1.0, 1.9, 2.4, 3.2, 3.9, 4.2, 4.2, 3.9, 3.3, 2.4, 1.6, 1.2, 1.5],
    rise: [0.8, 1.6, 1.9, 2.5, 3.0, 3.2, 3.2, 2.9, 2.4, 1.7, 1.1, 0.9, 1.1],
    float: -0.1,
    deep: 6,
    cruise: 17.5,
    sprint: 22.5,
    turn: 0.7,
    spikes: [
      { s: 14.9, a: 0.45, stuck: 3.2 },
      { s: 11.5, a: -0.42, stuck: 3.6 },
      { s: 8.2, a: 0, stuck: 4.0 },
    ],
    ridges: [
      { from: 16.4, to: 17.4, left: -0.3, right: 1 },
      { from: 12.6, to: 13.8, left: -1, right: 0.25 },
      { from: 9.4, to: 10.4, left: -0.18, right: 1 },
    ],
    tricks: ["duck", "buck", "roll"],
    beat: 2.3,
    tell: 0.72,
    wind: 1,
  },
  // Very old: a sail along the back, a grey muzzle, one white eye. It walks round the storm.
  wen: {
    id: "wen",
    name: "Old Wen",
    sort: "the storm walker",
    length: 38,
    girth: [0.8, 1.7, 2.1, 2.5, 3.2, 3.7, 3.9, 3.7, 3.2, 2.5, 1.7, 1.0, 0.4],
    rise: [0.8, 1.6, 2.0, 2.4, 3.0, 3.4, 3.5, 3.3, 2.8, 2.1, 1.4, 0.8, 0.3],
    float: 0.0,
    deep: 7,
    cruise: 19,
    sprint: 23.5,
    turn: 0.55,
    spikes: [
      { s: 24.6, a: 0, stuck: 3.0 },
      { s: 18.6, a: 0.5, stuck: 3.4 },
      { s: 13.4, a: -0.5, stuck: 3.8 },
      { s: 8.4, a: 0, stuck: 4.4 },
    ],
    ridges: [{ from: 10.5, to: 24, left: -0.2, right: 0.2 }],
    tricks: ["roll", "buck", "wash"],
    beat: 2.2,
    tell: 0.68,
    wind: 0.95,
  },
};

export const ORDER: readonly BeastId[] = ["moller", "kesh", "tarrow", "grindle", "wen"];

/** A profile read at metre s of a body this long. */
export function along(profile: readonly number[], length: number, s: number): number {
  const t = Math.max(0, Math.min(1, s / length)) * (profile.length - 1);
  const i = Math.min(profile.length - 2, Math.floor(t));
  const u = t - i;
  return profile[i] + (profile[i + 1] - profile[i]) * u;
}

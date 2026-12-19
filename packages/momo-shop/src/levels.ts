/**
 * The three shops. Each level adds something new to the kitchen.
 * Times are in seconds here to keep the table easy to read.
 */
import type { Filling, StationId, Style } from "./types";

export interface LevelSpec {
  id: number;
  name: string;
  place: string;
  blurb: string;
  stations: StationId[];
  fillings: Filling[];
  /** Chance of each style for an ordinary customer (they add up to 1). */
  styles: Partial<Record<Style, number>>;
  steamerSlots: number;
  fryerSlots: number;
  /** Seconds between ordinary customers at the start and at the end of the round. */
  orderGap: [start: number, end: number];
  /** Seconds an ordinary customer will wait. */
  patience: number;
  /** Planned surprises (seconds into the round), moved a little each game. */
  events: { at: number; kind: "power" | "dog" | "bus" | "vip" }[];
  /** How many guests a bus (or the wedding party) brings. */
  rushSize: number;
  rushName: string;
}

export const LEVELS: LevelSpec[] = [
  {
    id: 1,
    name: "Asan",
    place: "A tiny shop in Asan bazaar",
    blurb: "Steamed momo only. Fold, steam, add achar, serve.",
    stations: ["fold", "steamer", "achar", "serve", "bin"],
    fillings: ["buff", "veg"],
    styles: { steamed: 1 },
    steamerSlots: 2,
    fryerSlots: 0,
    orderGap: [17, 13],
    patience: 60,
    events: [
      { at: 50, kind: "vip" },
      { at: 85, kind: "power" },
      { at: 130, kind: "dog" },
    ],
    rushSize: 0,
    rushName: "",
  },
  {
    id: 2,
    name: "Thamel",
    place: "A busy corner in Thamel",
    blurb: "The fryer is in. Watch out for the tourist bus.",
    stations: ["fold", "steamer", "fryer", "achar", "serve", "bin"],
    fillings: ["buff", "chicken", "veg"],
    styles: { steamed: 0.65, fried: 0.35 },
    steamerSlots: 3,
    fryerSlots: 1,
    orderGap: [15, 11],
    patience: 55,
    events: [
      { at: 40, kind: "dog" },
      { at: 70, kind: "bus" },
      { at: 105, kind: "vip" },
      { at: 125, kind: "power" },
    ],
    rushSize: 3,
    rushName: "A tourist bus pulls up!",
  },
  {
    id: 3,
    name: "Wedding",
    place: "Catering a wedding in Bhaktapur",
    blurb: "Jhol momo, two fryers, and the whole wedding party at once.",
    stations: ["fold", "steamer", "fryer", "jhol", "achar", "serve", "bin"],
    fillings: ["buff", "chicken", "veg"],
    styles: { steamed: 0.45, fried: 0.25, jhol: 0.3 },
    steamerSlots: 4,
    fryerSlots: 2,
    orderGap: [14, 7],
    patience: 60,
    events: [
      { at: 35, kind: "vip" },
      { at: 55, kind: "power" },
      { at: 80, kind: "bus" },
      { at: 110, kind: "dog" },
      { at: 135, kind: "bus" },
      { at: 150, kind: "vip" },
    ],
    rushSize: 4,
    rushName: "The wedding guests arrive!",
  },
];

export function getLevel(id: number): LevelSpec {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

export const FILLING_NAMES: Record<Filling, string> = {
  buff: "Buff",
  chicken: "Chicken",
  veg: "Veg",
};

export const STYLE_NAMES: Record<Style, string> = {
  steamed: "Steamed",
  fried: "Fried",
  jhol: "Jhol",
};

export const STATION_NAMES: Record<StationId, string> = {
  fold: "Fold",
  steamer: "Steamer",
  fryer: "Fryer",
  jhol: "Jhol pot",
  achar: "Achar",
  serve: "Serve",
  bin: "Bin",
};

/** Stars needed on a level to open the next one. */
export const STARS_TO_UNLOCK = 1;

/**
 * The fixed numbers of Teahouse Trail: the trail, the calendar, prices and
 * upgrades. Trail stops are made-up but real-feeling; they are not real
 * villages or lodges.
 */

export type Season = "spring" | "monsoon" | "autumn" | "winter";
export type Weather = "clear" | "cloudy" | "rain" | "snow" | "storm";
export type PriceLevel = "low" | "fair" | "high";
export type UpgradeKind = "rooms" | "kitchen" | "shower" | "comfort";

export interface Stop {
  id: string;
  name: string;
  /** Metres above sea level. */
  altitude: number;
  /** Days a porter walks up from the roadhead bazaar. */
  daysUp: number;
  /** Days back down (downhill, empty basket). */
  daysDown: number;
  /** Share of the trail's trekkers who get this high. */
  reach: number;
  /** Price to open a lodge here. */
  lodgeCost: number;
}

export const STOPS: readonly Stop[] = [
  {
    id: "riverside",
    name: "Riverside village",
    altitude: 1820,
    daysUp: 1,
    daysDown: 1,
    reach: 1,
    lodgeCost: 0,
  },
  {
    id: "rhododendron",
    name: "Rhododendron ridge",
    altitude: 2640,
    daysUp: 2,
    daysDown: 1,
    reach: 0.85,
    lodgeCost: 45_000,
  },
  {
    id: "pine",
    name: "Pine forest",
    altitude: 3210,
    daysUp: 3,
    daysDown: 2,
    reach: 0.62,
    lodgeCost: 90_000,
  },
  {
    id: "yak",
    name: "Yak pastures",
    altitude: 3870,
    daysUp: 4,
    daysDown: 2,
    reach: 0.42,
    lodgeCost: 160_000,
  },
  {
    id: "glacier",
    name: "Glacier view",
    altitude: 4480,
    daysUp: 5,
    daysDown: 3,
    reach: 0.28,
    lodgeCost: 260_000,
  },
];

/** Porters won't carry above this height without warm gear. */
export const GEAR_ALTITUDE = 3500;

export const DAYS_PER_SEASON = 20;
export const SEASONS: readonly Season[] = ["spring", "monsoon", "autumn", "winter"];
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS.length;

export const SEASON_INFO: Record<Season, { name: string; trekkers: number; note: string }> = {
  spring: { name: "Spring", trekkers: 1, note: "Rhododendrons in bloom. A busy season." },
  monsoon: {
    name: "Monsoon",
    trekkers: 0.3,
    note: "Rain, leeches and landslides. Few trekkers come.",
  },
  autumn: {
    name: "Autumn",
    trekkers: 1.35,
    note: "Clear skies after the rains. The busiest season.",
  },
  winter: { name: "Winter", trekkers: 0.4, note: "Cold and snowy, quiet up high." },
};

/** Chance of each kind of weather, by season. "storm" is a blizzard in the cold months and a cloudburst in the monsoon. */
export const WEATHER_ODDS: Record<Season, readonly (readonly [Weather, number])[]> = {
  spring: [
    ["clear", 50],
    ["cloudy", 30],
    ["rain", 14],
    ["snow", 4],
    ["storm", 2],
  ],
  monsoon: [
    ["clear", 10],
    ["cloudy", 30],
    ["rain", 52],
    ["storm", 8],
  ],
  autumn: [
    ["clear", 70],
    ["cloudy", 20],
    ["rain", 5],
    ["snow", 3],
    ["storm", 2],
  ],
  winter: [
    ["clear", 45],
    ["cloudy", 22],
    ["snow", 26],
    ["storm", 7],
  ],
};

export const WEATHER_INFO: Record<Weather, { name: string; trekkers: number }> = {
  clear: { name: "Clear", trekkers: 1.05 },
  cloudy: { name: "Cloudy", trekkers: 1 },
  rain: { name: "Rain", trekkers: 0.75 },
  snow: { name: "Snow", trekkers: 0.7 },
  storm: { name: "Storm", trekkers: 0.4 },
};

/** Trekkers who start up the trail on an ordinary day. */
export const BASE_TREKKERS = 16;

export const PRICE_MULT: Record<PriceLevel, number> = { low: 0.8, fair: 1, high: 1.3 };

/** What a porter's load costs at the roadhead bazaar, per kg. */
export const SUPPLY_PRICE = { food: 90, fuel: 140 } as const;

/** What one guest uses in a night. */
export const USE = {
  food: 1,
  cookingFuel: 0.25,
  /** Gas for one hot shower. */
  showerFuel: 0.4,
  /** A dining stove at night, at Pine forest and above, in the cold months. */
  stoveFuel: 1,
} as const;

/** A guest's spend in a night, before the price level. */
export function bedPrice(stop: number) {
  return 200 + 100 * stop;
}
export function mealPrice(stop: number, kitchen: number) {
  return Math.round((650 + 220 * stop) * (1 + 0.15 * kitchen));
}
export function showerPrice(stop: number) {
  return 150 + 50 * stop;
}

export const MAX_ROOMS = 10;

export const UPGRADES: Record<
  Exclude<UpgradeKind, "rooms">,
  { names: string[]; costs: number[] }
> = {
  kitchen: {
    names: ["Dal bhat", "Chiya and momo", "Garlic soup and apple pie", "Bakery and real coffee"],
    costs: [12_000, 30_000, 60_000],
  },
  shower: {
    names: ["Bucket of cold water", "Solar hot shower", "Gas hot shower"],
    costs: [15_000, 40_000],
  },
  comfort: {
    names: ["Plain rooms", "Thick blankets and a dining stove", "Attached bathrooms"],
    costs: [14_000, 45_000],
  },
};

/** Materials are carried up by porters, so building costs more up high. */
export function altitudeCostFactor(stop: number) {
  return 1 + 0.25 * stop;
}

export function roomCost(stop: number, rooms: number) {
  return Math.round(((6000 + 2500 * stop) * (1 + 0.15 * rooms)) / 100) * 100;
}

export const WAGES = [
  { wage: 1200, name: "Low" },
  { wage: 1600, name: "Fair" },
  { wage: 2000, name: "Generous" },
] as const;

/** Load choices per porter, in kg. 30 kg is the most we ever ask. */
export const LOADS = [20, 25, 30] as const;
export const MAX_LOAD = 30;

/** One-off cost of a warm jacket, boots and sunglasses for one porter. */
export const GEAR_COST = 4000;

/** Dashain bonus per porter, as days of wages. */
export const DASHAIN_BONUS_DAYS = 5;
/** Days into autumn when the porters go home for Dashain, and how long. */
export const DASHAIN_START = 6;
export const DASHAIN_DAYS = 4;

/** Days of wages paid when a porter is let go. */
export const SEVERANCE_DAYS = 3;

export const PORTER_NAMES = [
  "Pemba",
  "Dawa",
  "Ram",
  "Hari",
  "Kami",
  "Lhakpa",
  "Mingma",
  "Bir",
  "Tenzing",
  "Nima",
  "Gopal",
  "Krishna",
  "Sonam",
  "Phurba",
  "Shyam",
  "Dorje",
  "Ang",
  "Bishnu",
  "Karma",
  "Tashi",
];

/** Lodge names, one per stop. */
export const LODGE_NAMES = [
  "River Bend Teahouse",
  "Laligurans Lodge",
  "Pine Shade Lodge",
  "Yak Herder's Rest",
  "Glacier View Lodge",
];

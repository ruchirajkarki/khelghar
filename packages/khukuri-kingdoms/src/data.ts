/**
 * Every number in Khukuri Kingdoms lives here: units, buildings, eras, high ground and
 * the first mission's attack waves. Re-run the package tests after tuning
 * (they play whole games bot against bot and check they finish).
 */

/** One simulation step. The game always advances in these fixed steps. */
export const TICK_MS = 100;
export const DT = TICK_MS / 1000;

export type Res = "rice" | "timber" | "stone" | "salt";
export const RESOURCES: Res[] = ["rice", "timber", "stone", "salt"];
export type Stock = Record<Res, number>;
export type Cost = Partial<Stock>;

export const emptyStock = (): Stock => ({ rice: 0, timber: 0, stone: 0, salt: 0 });

export type Era = 1 | 2 | 3;
export type Faction = "hill" | "company";

export type UnitKind = "villager" | "khukuri" | "archer";
export const UNIT_KINDS: UnitKind[] = ["villager", "khukuri", "archer"];

export interface UnitStats {
  cost: Cost;
  hp: number;
  /** Tiles per second on flat ground. */
  speed: number;
  attack: number;
  /** Reach in tiles. Ranged units have more than 2. */
  range: number;
  /** Seconds between attacks. */
  cooldown: number;
  /** How far it notices enemies, tiles. */
  sight: number;
  trainS: number;
  era: Era;
  ranged: boolean;
  /** Extra damage against this kind (multiplier). */
  bonus?: Partial<Record<UnitKind, number>>;
}

export const UNITS: Record<UnitKind, UnitStats> = {
  villager: {
    cost: { rice: 50 },
    hp: 25,
    speed: 1.5,
    attack: 3,
    range: 0.9,
    cooldown: 1.5,
    sight: 5,
    trainS: 12,
    era: 1,
    ranged: false,
  },
  khukuri: {
    cost: { rice: 60, timber: 20 },
    hp: 60,
    speed: 1.8,
    attack: 8,
    range: 0.9,
    cooldown: 1.2,
    sight: 6,
    trainS: 15,
    era: 1,
    ranged: false,
    bonus: { archer: 1.5 },
  },
  archer: {
    cost: { rice: 30, timber: 45, salt: 5 },
    hp: 35,
    speed: 1.6,
    attack: 6,
    range: 5,
    cooldown: 1.6,
    sight: 7,
    trainS: 16,
    era: 2,
    ranged: true,
    bonus: { khukuri: 1.25 },
  },
};

/** What each side calls its units (stats are the same). */
export const UNIT_NAMES: Record<Faction, Record<UnitKind, string>> = {
  hill: { villager: "Villager", khukuri: "Khukuri soldier", archer: "Archer (dhanu)" },
  company: { villager: "Camp worker", khukuri: "Infantry", archer: "Musketeer" },
};

export type BuildingKind =
  "hall" | "house" | "field" | "store" | "barracks" | "tower" | "fort" | "market" | "temple";
export const BUILD_MENU: BuildingKind[] = [
  "house",
  "field",
  "store",
  "barracks",
  "tower",
  "fort",
  "market",
  "temple",
];

export interface BuildingStats {
  name: string;
  /** Square footprint, tiles. */
  size: number;
  hp: number;
  cost: Cost;
  buildS: number;
  era: Era;
  /** Population room it adds. */
  pop?: number;
  /** Resources villagers can drop off here. */
  dropoff?: Res[];
  trains?: UnitKind[];
  /** Shoots arrows at enemies in range. */
  shoots?: { attack: number; range: number; cooldown: number };
  /** Salt per second (trade on the salt route). */
  salt?: number;
  /** Heals own units nearby, hp per second, within radius tiles. */
  heal?: { rate: number; radius: number };
  /** Villagers can walk across it (fields). */
  walkable?: boolean;
  blurb: string;
}

export const BUILDINGS: Record<BuildingKind, BuildingStats> = {
  hall: {
    name: "Village hall",
    size: 3,
    hp: 1200,
    cost: {},
    buildS: 60,
    era: 1,
    pop: 10,
    dropoff: ["rice", "timber", "stone", "salt"],
    trains: ["villager"],
    shoots: { attack: 4, range: 5, cooldown: 2 },
    blurb:
      "Trains villagers, takes every resource, and leads the village into the next era. Lose it and you lose.",
  },
  house: {
    name: "House",
    size: 2,
    hp: 250,
    cost: { timber: 30 },
    buildS: 15,
    era: 1,
    pop: 5,
    blurb: "Room for 5 more people.",
  },
  field: {
    name: "Rice terrace",
    size: 2,
    hp: 120,
    cost: { timber: 40 },
    buildS: 10,
    era: 1,
    walkable: true,
    blurb: "One villager farms rice here. It never runs out.",
  },
  store: {
    name: "Storehouse",
    size: 2,
    hp: 400,
    cost: { timber: 60 },
    buildS: 20,
    era: 1,
    dropoff: ["rice", "timber", "stone"],
    blurb: "Villagers drop off rice, timber and stone here. Build it near a forest or rocks.",
  },
  barracks: {
    name: "Barracks",
    size: 3,
    hp: 700,
    cost: { timber: 120 },
    buildS: 30,
    era: 1,
    trains: ["khukuri", "archer"],
    blurb: "Trains khukuri soldiers, and archers from the trade town era.",
  },
  tower: {
    name: "Watchtower",
    size: 1,
    hp: 350,
    cost: { timber: 40, stone: 40 },
    buildS: 25,
    era: 1,
    shoots: { attack: 5, range: 5.5, cooldown: 1.5 },
    blurb: "Shoots arrows at enemies nearby. Higher ground lets it shoot further and harder.",
  },
  fort: {
    name: "Ridge fort (gadhi)",
    size: 3,
    hp: 2000,
    cost: { timber: 100, stone: 200 },
    buildS: 50,
    era: 2,
    shoots: { attack: 7, range: 6.5, cooldown: 1 },
    blurb: "A stone fort. Put it on a ridge: from up high its arrows reach further and hit harder.",
  },
  market: {
    name: "Salt market (haat)",
    size: 3,
    hp: 500,
    cost: { timber: 150 },
    buildS: 35,
    era: 2,
    salt: 0.4,
    blurb: "Traders on the salt route bring salt here, a little every few seconds.",
  },
  temple: {
    name: "Pagoda temple",
    size: 2,
    hp: 900,
    cost: { stone: 150, salt: 40 },
    buildS: 40,
    era: 3,
    heal: { rate: 1.5, radius: 4.5 },
    blurb: "A tiered-roof temple. Your people nearby slowly recover.",
  },
};

export interface EraInfo {
  name: string;
  nepali: string;
  cost: Cost;
  researchS: number;
  blurb: string;
}

export const ERAS: Record<Era, EraInfo> = {
  1: {
    name: "Hill settlement",
    nepali: "Gaun",
    cost: {},
    researchS: 0,
    blurb: "Farms, houses and a few khukuri soldiers.",
  },
  2: {
    name: "Trade town",
    nepali: "Bazaar",
    cost: { rice: 400, timber: 200 },
    researchS: 40,
    blurb: "Archers, stone ridge forts and the salt market.",
  },
  3: {
    name: "Kingdom",
    nepali: "Rajya",
    cost: { rice: 600, stone: 300, salt: 100 },
    researchS: 60,
    blurb: "Pagoda temples, and soldiers trained in the kingdom have 20% more health.",
  },
};

/** Soldiers' health bonus from the kingdom era. */
export const KINGDOM_HP = 1.2;

export const START_STOCK: Stock = { rice: 200, timber: 200, stone: 100, salt: 0 };
export const POP_MAX = 60;
export const CARRY = 10;
export const QUEUE_MAX = 5;

/** Gather speed per second for a villager. */
export const GATHER: Record<"rice" | "timber" | "stone", number> = {
  rice: 0.55,
  timber: 0.6,
  stone: 0.45,
};
/** What one forest or rock tile holds. */
export const TILE_AMOUNT = { forest: 100, rock: 250 } as const;

/**
 * High ground. Every level the attacker stands above the target:
 * ranged reach +1 tile (max +2) and damage +25%. Shooting uphill: -25%.
 * Melee uphill -20%, downhill +15%. Walking uphill is 30% slower.
 */
export const HIGH = {
  rangePerLevel: 1,
  rangedUp: 0.25,
  rangedDown: 0.25,
  meleeUp: 0.2,
  meleeDown: 0.15,
  climbSlow: 0.7,
};

export type Difficulty = "easy" | "normal" | "hard";

/** First mission: attack waves of the Company army. */
export interface Wave {
  at: number;
  khukuri: number;
  archer: number;
}

export const MISSION_WAVES: Wave[] = [
  { at: 240, khukuri: 3, archer: 0 },
  { at: 340, khukuri: 4, archer: 1 },
  { at: 440, khukuri: 5, archer: 2 },
  { at: 540, khukuri: 6, archer: 3 },
  { at: 640, khukuri: 7, archer: 4 },
  { at: 740, khukuri: 8, archer: 5 },
  { at: 840, khukuri: 9, archer: 6 },
  { at: 940, khukuri: 11, archer: 8 },
];

export const WAVE_SCALE: Record<Difficulty, number> = { easy: 0.65, normal: 1, hard: 1.35 };

/** Every ride in the story, in order, and the one that changes each day. */
import type { BeastId } from "./beasts";
import type { Band, LandSpec } from "./land";
import { random, seedOf } from "./maths";

export type Light = "morning" | "noon" | "dusk" | "night" | "storm" | "gold" | "dawn";

/** What a friend has to get you past, at x metres along a crossing. */
export interface Hazard {
  x: number;
  /** bar: dive under. gap: leap over (w wide). net: be in another lane. cable: lie flat. gate: charge the weak part. */
  kind: "bar" | "gap" | "net" | "cable" | "gate";
  /** Lane for nets (-1, 0, 1), or how far off the way the weak part of a gate is. */
  at: number;
  /** How wide a gap is. */
  w: number;
}

export interface Relic {
  id: string;
  name: string;
  /** Along the crossing, or an angle round a hunt's middle, and how far to the side. */
  x: number;
  z: number;
}

export interface Quest {
  id: string;
  kind: "hunt" | "crossing" | "sleeper";
  title: string;
  /** One line, shown as it begins. */
  line: string;
  land: LandSpec;
  light: Light;
  beast?: BeastId;
  /** Who you can call, and where the friend is needed. */
  friend?: BeastId;
  bands?: readonly Band[];
  hazards?: readonly Hazard[];
  /** Raider yachts, and when they turn up: seconds into a hunt, metres along a crossing. */
  raiders?: readonly number[];
  relics: readonly Relic[];
  /** Seconds for the Swift mark. */
  par: number;
  /** Beasts tire slower and move faster than usual. */
  hard?: number;
  /** What its iron builds at the camp. */
  builds?: string;
  /** Flags to ride through, metres apart. 0 for none. */
  flags?: number;
}

/** Metres from one end of a crossing to the other. */
export const CROSSING = 1900;

const SINKS: Band[] = [{ from: 760, to: 1330 }];
const CHASMS: Band[] = [
  { from: 830, to: 866 },
  { from: 985, to: 1027 },
  { from: 1150, to: 1198 },
  { from: 1310, to: 1360 },
];
const HERDS: Band[] = [{ from: 720, to: 1380 }];
const CITY: Band[] = [{ from: 700, to: 1400 }];

export const QUESTS: readonly Quest[] = [
  {
    id: "moller",
    kind: "hunt",
    title: "Moller",
    line: "Something under the sand is hurting.",
    land: { style: "open", seed: 11 },
    light: "morning",
    beast: "moller",
    relics: [{ id: "bowl", name: "Singing bowl", x: 330, z: 1.1 }],
    par: 165,
    builds: "the well",
  },
  {
    id: "sinks",
    kind: "crossing",
    title: "The soft miles",
    line: "Boards drown out there. Moller doesn't.",
    land: { style: "sinks", seed: 23, bands: SINKS },
    light: "noon",
    friend: "moller",
    bands: SINKS,
    flags: 105,
    hazards: [860, 960, 1040, 1150, 1245].map((x) => ({ x, kind: "bar" as const, at: 0, w: 5 })),
    relics: [{ id: "comb", name: "Bone comb", x: 520, z: 78 }],
    par: 118,
  },
  {
    id: "kesh",
    kind: "hunt",
    title: "Kesh",
    line: "Lightning made this glass. Don't lean on it.",
    land: { style: "glass", seed: 37 },
    light: "noon",
    beast: "kesh",
    relics: [{ id: "lens", name: "Lightning lens", x: 300, z: 2.4 }],
    par: 175,
    builds: "the forge",
  },
  {
    id: "chasms",
    kind: "crossing",
    title: "The broken shelf",
    line: "Four cracks, and no bridge. Raiders want your iron.",
    land: { style: "chasms", seed: 41, bands: CHASMS },
    light: "dusk",
    friend: "kesh",
    bands: [{ from: 830, to: 1360 }],
    flags: 105,
    hazards: CHASMS.map((b) => ({ x: b.from, kind: "gap" as const, at: 0, w: b.to - b.from })),
    raiders: [330, 1480],
    relics: [{ id: "bell", name: "Goat bell", x: 610, z: -84 }],
    par: 124,
  },
  {
    id: "tarrow",
    kind: "hunt",
    title: "Tarrow",
    line: "She never runs alone. Go in over the others.",
    land: { style: "night", seed: 53 },
    light: "night",
    beast: "tarrow",
    relics: [{ id: "flute", name: "Reed flute", x: 310, z: 4.1 }],
    par: 185,
    builds: "the lantern line",
  },
  {
    id: "blockade",
    kind: "crossing",
    title: "The blockade",
    line: "They've strung nets and cable across the whole plain.",
    land: { style: "blockade", seed: 61, bands: HERDS },
    light: "dawn",
    friend: "tarrow",
    bands: HERDS,
    flags: 105,
    hazards: [
      { x: 830, kind: "net", at: 0, w: 4 },
      { x: 905, kind: "cable", at: 0, w: 4 },
      { x: 975, kind: "net", at: -1, w: 4 },
      { x: 1035, kind: "net", at: 0, w: 4 },
      { x: 1110, kind: "cable", at: 0, w: 4 },
      { x: 1170, kind: "net", at: 1, w: 4 },
      { x: 1225, kind: "net", at: 0, w: 4 },
      { x: 1300, kind: "cable", at: 0, w: 4 },
    ],
    raiders: [280, 560, 1500],
    relics: [{ id: "spur", name: "Raider's compass", x: 430, z: 82 }],
    par: 122,
  },
  {
    id: "grindle",
    kind: "hunt",
    title: "Grindle",
    line: "A canyon of old ribs. He knows every one.",
    land: { style: "canyon", seed: 71 },
    light: "gold",
    beast: "grindle",
    raiders: [38, 95],
    relics: [{ id: "tooth", name: "Carved tooth", x: 900, z: 44 }],
    par: 190,
    builds: "the wall",
  },
  {
    id: "city",
    kind: "crossing",
    title: "The city under the wind",
    line: "The wind has turned. There are roofs.",
    land: { style: "city", seed: 83, bands: CITY },
    light: "gold",
    friend: "grindle",
    bands: CITY,
    flags: 105,
    hazards: [
      { x: 850, kind: "gate", at: 0, w: 10 },
      { x: 985, kind: "gate", at: 15, w: 10 },
      { x: 1120, kind: "gate", at: -16, w: 10 },
      { x: 1270, kind: "gate", at: 6, w: 10 },
    ],
    raiders: [300, 1500],
    relics: [{ id: "tile", name: "Blue roof tile", x: 560, z: -80 }],
    par: 124,
  },
  {
    id: "wen",
    kind: "hunt",
    title: "Old Wen",
    line: "He has walked round this storm for a hundred years.",
    land: { style: "storm", seed: 97 },
    light: "storm",
    beast: "wen",
    relics: [{ id: "chime", name: "Storm chime", x: 120, z: 0.8 }],
    par: 240,
    builds: "the wind harp",
  },
  {
    id: "sleeper",
    kind: "sleeper",
    title: "The Sleeper",
    line: "The dunes are breathing.",
    land: { style: "sleeper", seed: 113 },
    light: "dawn",
    relics: [{ id: "eyelash", name: "Eyelash", x: 640, z: 70 }],
    par: 300,
    builds: "the lake",
  },
];

export const questOf = (id: string) => QUESTS.find((q) => q.id === id);

/** Days since the first daily ride, by the date in Kathmandu. Number 1 is 23 December 2026. */
export function dayNumber(now: number): number {
  const kathmandu = Math.floor((now + 345 * 60_000) / 86_400_000);
  return kathmandu - Math.floor(Date.UTC(2026, 11, 23) / 86_400_000) + 1;
}

const LIGHTS: readonly Light[] = ["morning", "noon", "dusk", "night", "gold", "dawn"];
const HUNTS: readonly { beast: BeastId; style: LandSpec["style"]; name: string }[] = [
  { beast: "moller", style: "open", name: "Moller" },
  { beast: "kesh", style: "glass", name: "Kesh" },
  { beast: "tarrow", style: "night", name: "Tarrow" },
  { beast: "grindle", style: "canyon", name: "Grindle" },
  { beast: "wen", style: "storm", name: "Old Wen" },
];

/** Today's ride: a beast with fresh trouble, on sand nobody has seen. */
export function dailyQuest(day: number): Quest {
  const r = random(seedOf(`sandhook-day-${day}`));
  const pick = HUNTS[(day * 2 + Math.floor(r() * 2)) % HUNTS.length];
  const style = pick.style;
  const light = style === "storm" ? "storm" : LIGHTS[Math.floor(r() * LIGHTS.length)];
  const hard = 1 + r() * 0.16;
  return {
    id: `day-${day}`,
    kind: "hunt",
    title: pick.name,
    line: `Day ${day}. New sand, new iron.`,
    land: {
      style,
      seed: 1000 + Math.floor(r() * 1e6),
      tall: 0.88 + r() * 0.34,
      tight: 0.85 + r() * 0.4,
    },
    light,
    beast: pick.beast,
    raiders: r() < 0.45 ? [30 + Math.floor(r() * 40)] : undefined,
    relics: [],
    par: Math.round(150 + hard * 20),
    hard,
  };
}

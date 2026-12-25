/** The way through the yard, the day's challenge, what you've found, and the save. */

import type { Fight, FightSpec } from "./fight";
import { FOES, type FoeId } from "./foes";
import { clamp, pick, rng, seedOf } from "./math";
import { type Mods, NO_MODS } from "./mods";
import { PIECES, type PieceId } from "./pieces";
import type { PlaceId } from "./places";

export interface Bout {
  foe: FoeId;
  place: PlaceId;
  /** Seconds that earn the star for speed. */
  par: number;
}

export const RUN: readonly Bout[] = [
  { foe: "rattle", place: "heap", par: 60 },
  { foe: "clatter", place: "crusher", par: 95 },
  { foe: "bullbar", place: "crusher", par: 95 },
  { foe: "pop", place: "belts", par: 80 },
  { foe: "maestro", place: "train", par: 110 },
  { foe: "magpie", place: "beach", par: 115 },
  { foe: "cinder", place: "foundry", par: 110 },
  { foe: "king", place: "court", par: 190 },
];

export const KEEPSAKES = ["musicbox", "boat", "globe", "top", "shoe", "key", "frame"] as const;
export type KeepsakeId = (typeof KEEPSAKES)[number];
/** Somebody lost one small thing in each place. It lies at the edge, and takes a long, patient pull. */
export const LOST: Record<
  PlaceId,
  { id: KeepsakeId; name: string; x: number; z: number; light: LightId }
> = {
  heap: { id: "top", name: "A spinning top", x: 9.4, z: -3.2, light: "rose" },
  crusher: { id: "key", name: "A house key", x: -11.4, z: -3.6, light: "leaf" },
  belts: { id: "globe", name: "A snow globe", x: 0, z: 9.6, light: "frost" },
  train: { id: "shoe", name: "A dancing shoe", x: -5, z: 11.4, light: "violet" },
  beach: { id: "boat", name: "A toy boat", x: -7.4, z: 9.4, light: "tide" },
  foundry: { id: "frame", name: "A photograph", x: 10.6, z: 3.6, light: "white" },
  court: { id: "musicbox", name: "A music box", x: -15.4, z: 6.4, light: "gold" },
};

export const LIGHTS = {
  amber: { name: "Amber", colour: [1, 0.5, 0.14] },
  rose: { name: "Rose", colour: [1, 0.26, 0.32] },
  leaf: { name: "Leaf", colour: [0.42, 0.95, 0.3] },
  frost: { name: "Frost", colour: [0.45, 0.8, 1] },
  violet: { name: "Dusk", colour: [0.78, 0.42, 1] },
  tide: { name: "Tide", colour: [0.16, 0.92, 0.78] },
  white: { name: "Daylight", colour: [1, 0.93, 0.82] },
  gold: { name: "Gold", colour: [1, 0.74, 0.1] },
} as const;
export type LightId = keyof typeof LIGHTS;

/** Up to three: for winning, for being quick, and for never being left with nothing. */
export function stars(g: Fight, par: number): number {
  return 1 + +(g.time <= par) + +(g.stats.worst > 40 && g.stats.comebacks === 0);
}

export function score(g: Fight): number {
  const heart = clamp(g.you.heart / g.you.heartMax, 0, 1);
  return Math.round(
    1000 +
      Math.max(0, 180 - g.time) * 8 +
      heart * 600 +
      g.stats.parries * 60 +
      g.stats.torn * 15 +
      g.stats.comebacks * 80,
  );
}

/** Extra heart for every time you've lost to someone, so nobody is stuck for ever. */
export const mercy = (losses: number) => Math.min(1.2, losses * 0.2);

// ---- The day's challenge -------------------------------------------------------------

const HEAVY: PieceId[] = [
  "anchor",
  "ball",
  "girder",
  "hydrant",
  "engine",
  "digger",
  "manhole",
  "radiator",
  "bath",
  "vending",
  "car",
  "gas",
];
const KITCHEN: PieceId[] = [
  "pan",
  "kettle",
  "toaster",
  "oven",
  "fridge",
  "washer",
  "stool",
  "radiator",
  "boiler",
  "bucket",
  "binlid",
  "pipe",
];
const BOUNCE: PieceId[] = [
  "tyre",
  "tyre",
  "springs",
  "shock",
  "shock",
  "trampoline",
  "trampoline",
  "cone",
  "pipe",
  "drum",
  "exhaust",
  "plank",
];
const STREET: PieceId[] = [
  "stopsign",
  "lamp",
  "trafficlight",
  "cone",
  "meter",
  "hydrant",
  "manhole",
  "sign",
  "door",
  "bonnet",
  "tyre",
  "clock",
];
const LOUD: PieceId[] = [
  "guitar",
  "speaker",
  "bell",
  "dish",
  "clock",
  "extinguisher",
  "drum",
  "lamp",
  "bedpost",
  "horse",
  "telly",
  "hubcap",
];

export interface Twist {
  id: string;
  name: string;
  what: string;
  mods: Partial<Mods>;
}
export const TWISTS: readonly Twist[] = [
  { id: "heavy", name: "Heavy weather", what: "Only the heaviest junk", mods: { deck: HEAVY } },
  {
    id: "kitchen",
    name: "Kitchen clear-out",
    what: "Only what came out of kitchens",
    mods: { deck: KITCHEN },
  },
  { id: "bounce", name: "Bounce", what: "Tyres, springs and trampolines", mods: { deck: BOUNCE } },
  {
    id: "street",
    name: "Street furniture",
    what: "Somebody has stolen a street",
    mods: { deck: STREET },
  },
  { id: "loud", name: "Loud", what: "Bells, speakers and guitars", mods: { deck: LOUD } },
  {
    id: "glass",
    name: "Glass hearts",
    what: "Everyone hits half as hard again",
    mods: { you: 1.5, hurt: 1.4 },
  },
  {
    id: "rush",
    name: "Rush hour",
    what: "Nobody waits their turn",
    mods: { pause: 0.7, foe: 0.85 },
  },
];

export interface Daily {
  day: string;
  number: number;
  seed: number;
  twist: Twist;
  bouts: Bout[];
  mods: Mods;
}

/** The date in Kathmandu (UTC+5:45). */
export const nepalDay = (now: number) => new Date(now + 345 * 60000).toISOString().slice(0, 10);
const FIRST = Date.parse("2026-12-23T00:00:00Z");

export function daily(day: string): Daily {
  const seed = seedOf(`scrapheart ${day}`);
  const r = rng(seed);
  const twist = pick(r, TWISTS);
  // Three hearts, gentler first, never the same one twice and never the King.
  const pool = RUN.slice(0, 7);
  const bouts: Bout[] = [];
  for (const [from, to] of [
    [0, 2],
    [2, 5],
    [4, 7],
  ]) {
    const left = pool.slice(from, to).filter((b) => !bouts.includes(b));
    bouts.push(pick(r, left));
  }
  const mods = { ...NO_MODS, ...twist.mods, foe: (twist.mods.foe ?? 1) * 0.75 };
  return {
    day,
    number: Math.round((Date.parse(`${day}T00:00:00Z`) - FIRST) / 86400000) + 1,
    seed,
    twist,
    bouts,
    mods,
  };
}

export function dailySpec(d: Daily, i: number, body: PieceId[], losses = 0): FightSpec {
  const b = d.bouts[i];
  return {
    foe: b.foe,
    place: b.place,
    seed: (d.seed + i * 977) >>> 0,
    body,
    mods: d.mods,
    mercy: mercy(losses),
  };
}

// ---- The save ------------------------------------------------------------------------

export interface Save {
  v: 1;
  /** Best stars and time against each foe. */
  beaten: Partial<Record<FoeId, { stars: number; time: number }>>;
  /** The part you carry from one fight to the next. */
  kept: PieceId | null;
  found: KeepsakeId[];
  light: LightId;
  ended: boolean;
  daily: { day: string; score: number; best: number; streak: number };
}

export const newSave = (): Save => ({
  v: 1,
  beaten: {},
  kept: null,
  found: [],
  light: "amber",
  ended: false,
  daily: { day: "", score: 0, best: 0, streak: 0 },
});

const num = (v: unknown, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? clamp(v, 0, max) : 0;

/** Whatever can be read out of an old, half-broken or tampered save. Never throws. */
export function readSave(raw: unknown): Save {
  const out = newSave();
  if (!raw || typeof raw !== "object") return out;
  const s = raw as Record<string, unknown>;
  if (s.beaten && typeof s.beaten === "object") {
    for (const b of RUN) {
      const e = (s.beaten as Record<string, unknown>)[b.foe] as Record<string, unknown> | undefined;
      if (!e || typeof e !== "object") continue;
      const n = Math.round(num(e.stars, 3));
      if (n > 0) out.beaten[b.foe] = { stars: n, time: num(e.time, 3600) };
    }
  }
  if (typeof s.kept === "string" && Object.hasOwn(PIECES, s.kept) && !tooBig(s.kept as PieceId))
    out.kept = s.kept as PieceId;
  if (Array.isArray(s.found))
    out.found = KEEPSAKES.filter((k) => (s.found as unknown[]).includes(k));
  if (
    typeof s.light === "string" &&
    Object.hasOwn(LIGHTS, s.light) &&
    hasLight(out, s.light as LightId)
  )
    out.light = s.light as LightId;
  out.ended = s.ended === true;
  if (s.daily && typeof s.daily === "object") {
    const d = s.daily as Record<string, unknown>;
    out.daily = {
      day: typeof d.day === "string" && /^\d{4}-\d\d-\d\d$/.test(d.day) ? d.day : "",
      score: Math.round(num(d.score, 99999)),
      best: Math.round(num(d.best, 99999)),
      streak: Math.round(num(d.streak, 99999)),
    };
  }
  return out;
}

export const hasLight = (s: Save, id: LightId) =>
  id === "amber" || Object.values(LOST).some((l) => l.light === id && s.found.includes(l.id));

/** Buses, houses and the like can't be carried out of the gate. */
export const tooBig = (id: PieceId) => PIECES[id].mass > 60;

/** The first fight not yet won, or the last one. */
export const next = (s: Save) => {
  const i = RUN.findIndex((b) => !s.beaten[b.foe]);
  return i < 0 ? RUN.length - 1 : i;
};

export function won(s: Save, foe: FoeId, n: number, time: number): Save {
  const was = s.beaten[foe];
  return {
    ...s,
    beaten: {
      ...s.beaten,
      [foe]: { stars: Math.max(n, was?.stars ?? 0), time: was ? Math.min(was.time, time) : time },
    },
    ended: s.ended || foe === "king",
  };
}

export function dailyDone(s: Save, d: Daily, points: number): Save {
  const yesterday = new Date(Date.parse(`${d.day}T00:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10);
  const again = s.daily.day === d.day;
  return {
    ...s,
    daily: {
      day: d.day,
      score: again ? Math.max(points, s.daily.score) : points,
      best: Math.max(points, s.daily.best),
      streak: again ? s.daily.streak : s.daily.day === yesterday ? s.daily.streak + 1 : 1,
    },
  };
}

export const foeName = (id: FoeId) => FOES[id].name;

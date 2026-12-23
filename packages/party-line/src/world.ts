/** What the town remembers from one night to the next. This is all that is saved. */

import { FACTS, type Fact } from "./town";

export const FLAGS = [
  // Friends, lovers, sisters.
  "lesson1",
  "lesson2",
  "breather1",
  "breather2",
  "breather3",
  "boiler",
  "coached",
  "courting",
  "sistersMet",
  "sisters",
  "friends",
  "needle",
  "names",
  "baby",
  // The water in Number Two.
  "hushed",
  "creekInBook",
  "reasonTimber",
  "reasonCreek",
  "reasonLetter",
  "reasonCrane",
  // The letter.
  "letterRead",
  "letterBurnt",
  "letterLost",
  "letterInBook",
  "inspector",
  // Who is on which side of the pass.
  "craneHired",
  "caughtOut",
  "craneStays",
  "truckGone",
  "pellWarned",
  "pellAway",
  // Sunday.
  "rescued",
] as const;
export type Flag = (typeof FLAGS)[number];

export interface World {
  /** The night to play next, 1 to 7. 8 means it's over. */
  night: number;
  /** Picks the ordinary calls between the ones that matter. */
  seed: number;
  flags: Flag[];
  heard: Fact[];
  /** Times somebody heard you listening. */
  clicks: number;
  /** Calls that came in, and how many never got where they were going. */
  calls: number;
  missed: number;
  /** Ordinary calls already used. */
  used: string[];
}

export const LAST_NIGHT = 7;

export const newWorld = (seed: number): World => ({
  night: 1,
  seed,
  flags: [],
  heard: [],
  clicks: 0,
  calls: 0,
  missed: 0,
  used: [],
});

export const copyWorld = (w: World): World => ({
  ...w,
  flags: [...w.flags],
  heard: [...w.heard],
  used: [...w.used],
});

const count = (n: unknown, max: number): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= max;
const strings = (a: unknown): a is string[] =>
  Array.isArray(a) && a.length < 100 && a.every((x) => typeof x === "string");

/** A saved world, or null if it's from somewhere else or has been damaged. */
export function readWorld(raw: unknown): World | null {
  if (!raw || typeof raw !== "object") return null;
  const w = raw as Record<string, unknown>;
  if (!count(w.night, LAST_NIGHT + 1) || w.night < 1) return null;
  if (!count(w.seed, 2 ** 32) || !count(w.clicks, 1e4)) return null;
  if (!count(w.calls, 1e4) || !count(w.missed, w.calls)) return null;
  if (!strings(w.flags) || !strings(w.heard) || !strings(w.used)) return null;
  const known = w.flags.filter((f): f is Flag => (FLAGS as readonly string[]).includes(f));
  const heard = w.heard.filter((f): f is Fact => Object.hasOwn(FACTS, f));
  return {
    night: w.night,
    seed: w.seed,
    flags: [...new Set(known)],
    heard: [...new Set(heard)],
    clicks: w.clicks,
    calls: w.calls,
    missed: w.missed,
    used: [...w.used],
  };
}

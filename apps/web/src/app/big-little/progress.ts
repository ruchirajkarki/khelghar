/** What's remembered on this device. Anything odd in it is dropped, never trusted. */
import { CHAPTERS, makeTown, TOWN_AREAS } from "@khelghar/big-little";
import { LEVELS, type Level } from "./quality";

const KEY = "khelghar:big-little";

export interface Best {
  time: number;
  falls: number;
}
export interface Progress {
  /** Best run of each chapter. */
  best: Record<string, Best>;
  /** Brass buttons, by their place in the town's list. */
  buttons: number[];
  /** Parcel rounds by day. */
  days: Record<string, Best>;
  streak: number;
  lastDay: string;
  /** Halfway through a chapter: which, and at which beat. */
  at: { chapter: string; beat: number; time: number; falls: number } | null;
  ended: boolean;
  quality: Level | "auto";
  calm: boolean;
}

export const fresh = (): Progress => ({
  best: {},
  buttons: [],
  days: {},
  streak: 0,
  lastDay: "",
  at: null,
  ended: false,
  quality: "auto",
  calm: false,
});

let count = 0;
export const buttonCount = () => {
  count ||= makeTown().build.buttons.length;
  return count;
};

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
const best = (x: unknown): Best | null => {
  const b = x as Best | null;
  return b && typeof b === "object" && num(b.time) && b.time > 5 && num(b.falls)
    ? { time: b.time, falls: b.falls }
    : null;
};

/** Read a save of unknown age and honesty. */
export function tidy(raw: unknown): Progress {
  const p = fresh();
  if (!raw || typeof raw !== "object") return p;
  const r = raw as Record<string, unknown>;
  if (r.best && typeof r.best === "object")
    for (const c of CHAPTERS) {
      const b = best((r.best as Record<string, unknown>)[c.id]);
      if (b) p.best[c.id] = b;
    }
  if (Array.isArray(r.buttons))
    p.buttons = [
      ...new Set(r.buttons.filter((i) => Number.isInteger(i) && i >= 0 && i < buttonCount())),
    ] as number[];
  if (r.days && typeof r.days === "object")
    for (const [k, v] of Object.entries(r.days as Record<string, unknown>).slice(-60)) {
      const b = best(v);
      if (b && /^\d{4}-\d\d-\d\d$/.test(k)) p.days[k] = b;
    }
  if (num(r.streak)) p.streak = Math.floor(r.streak);
  if (typeof r.lastDay === "string" && /^\d{4}-\d\d-\d\d$/.test(r.lastDay)) p.lastDay = r.lastDay;
  const a = r.at as Progress["at"];
  const c = a && typeof a === "object" ? CHAPTERS.find((q) => q.id === a.chapter) : null;
  if (
    a &&
    c &&
    Number.isInteger(a.beat) &&
    a.beat > 0 &&
    a.beat < c.beats.length &&
    num(a.time) &&
    num(a.falls)
  )
    p.at = { chapter: a.chapter, beat: a.beat, time: a.time, falls: a.falls };
  p.ended = r.ended === true;
  p.calm = r.calm === true;
  if (LEVELS.includes(r.quality as Level)) p.quality = r.quality as Level;
  return p;
}

export function load(): Progress {
  try {
    return tidy(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return fresh();
  }
}
export function save(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private windows may refuse; the game goes on without.
  }
}
void TOWN_AREAS;

export type Medal = "gold" | "silver" | "bronze";
export const medal = (c: { gold: number; silver: number }, time: number): Medal =>
  time <= c.gold ? "gold" : time <= c.silver ? "silver" : "bronze";
export const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

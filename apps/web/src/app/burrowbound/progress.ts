/** What is remembered on this device. A save from an older version, or a broken one, is read as far as it makes sense. */
import type { Game, V3 } from "@khelghar/burrowbound";
import type { Level } from "./quality";

const KEY = "khelghar:burrowbound";

export interface DayScore {
  seconds: number;
  /** 3 gold, 2 silver, 1 bronze, 0 finished. */
  lamp: number;
}
export interface Save {
  v: 1;
  /** The furthest chapter reached, 1 to 8; 9 when it is all done. */
  chapter: number;
  best: Record<number, number>;
  finds: string[];
  /** Every way dug, chapter by chapter: whole metres, for the last picture. */
  ways: Record<number, number[]>;
  tows: number;
  seconds: number;
  dug: number;
  daily: Record<number, DayScore>;
  level: Level | null;
  calm: boolean | null;
  flip: boolean;
}
export const fresh = (): Save => ({
  v: 1,
  chapter: 1,
  best: {},
  finds: [],
  ways: {},
  tows: 0,
  seconds: 0,
  dug: 0,
  daily: {},
  level: null,
  calm: null,
  flip: false,
});

const num = (x: unknown, lo: number, hi: number, or: number) =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or;

export function read(text: string | null): Save {
  const s = fresh();
  if (!text) return s;
  let d: Record<string, unknown>;
  try {
    const p: unknown = JSON.parse(text);
    if (!p || typeof p !== "object") return s;
    d = p as Record<string, unknown>;
  } catch {
    return s;
  }
  s.chapter = Math.round(num(d.chapter, 1, 9, 1));
  s.tows = num(d.tows, 0, 1e6, 0);
  s.seconds = num(d.seconds, 0, 1e8, 0);
  s.dug = num(d.dug, 0, 1e9, 0);
  s.flip = d.flip === true;
  if (typeof d.calm === "boolean") s.calm = d.calm;
  if (d.level === "low" || d.level === "medium" || d.level === "high") s.level = d.level;
  if (Array.isArray(d.finds))
    s.finds = [
      ...new Set(d.finds.filter((x): x is string => typeof x === "string" && /^k\d{1,2}$/.test(x))),
    ];
  if (d.best && typeof d.best === "object")
    for (const [k, x] of Object.entries(d.best))
      if (/^[1-8]$/.test(k)) s.best[+k] = num(x, 1, 1e5, 1e5);
  if (d.ways && typeof d.ways === "object")
    for (const [k, x] of Object.entries(d.ways))
      if (/^[1-8]$/.test(k) && Array.isArray(x))
        s.ways[+k] = x.filter((n) => typeof n === "number" && Math.abs(n) < 400).slice(0, 3000);
  if (d.daily && typeof d.daily === "object")
    for (const [k, x] of Object.entries(d.daily)) {
      const q = x as Partial<DayScore> | null;
      if (/^\d{1,5}$/.test(k) && q && typeof q === "object")
        s.daily[+k] = {
          seconds: num(q.seconds, 1, 1e5, 1e5),
          lamp: Math.round(num(q.lamp, 0, 3, 0)),
        };
    }
  return s;
}
export function loadProgress(): Save {
  try {
    return read(localStorage.getItem(KEY));
  } catch {
    return fresh();
  }
}
export function keepProgress(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Full or forbidden: the game goes on without it.
  }
}

/** The trail thinned out to a point every few metres. */
export function wayOf(trail: V3[]): number[] {
  const out: number[] = [];
  let last: V3 | null = null;
  for (const p of trail) {
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < 5) continue;
    out.push(Math.round(p[0]), Math.round(p[1]), Math.round(p[2]));
    last = p;
  }
  return out;
}
/** Lay the ways of earlier chapters under this game's own, for the picture at the end. */
export function wholeTrail(s: Save, g: Game, from: number): V3[] {
  const out: V3[] = [];
  for (let c = 1; c < from; c++) {
    const w = s.ways[c] ?? [];
    for (let i = 0; i + 2 < w.length; i += 3) out.push([w[i], w[i + 1], w[i + 2]]);
  }
  return [...out, ...g.trail];
}
export const lampFor = (seconds: number, par: [number, number, number]) =>
  seconds <= par[0] ? 3 : seconds <= par[1] ? 2 : seconds <= par[2] ? 1 : 0;
export const LAMPS = ["Finished", "Bronze lamp", "Silver lamp", "Gold lamp"];
export const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

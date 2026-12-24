/** What a device remembers. Anything odd in a save is dropped, never trusted. */
import type { Result } from "./game";
import { ORDER } from "./places";

export interface Best {
  brass: number;
  time: number;
  kept: number;
  tortoise: boolean;
}

export interface Settings {
  level: "auto" | "low" | "medium" | "high";
  calm: boolean;
  look: number;
  flipY: boolean;
  help: boolean;
}

export interface Progress {
  v: 1;
  places: Record<string, Best>;
  nights: Record<string, Best>;
  /** The ending has been seen. */
  ended: boolean;
  settings: Settings;
}

export const fresh = (): Progress => ({
  v: 1,
  places: {},
  nights: {},
  ended: false,
  settings: { level: "auto", calm: false, look: 1, flipY: false, help: true },
});

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown, lo: number, hi: number, or: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or;

function bests(v: unknown, ok: (k: string) => boolean): Record<string, Best> {
  const out: Record<string, Best> = {};
  for (const [k, raw] of Object.entries(obj(v))) {
    if (!ok(k)) continue;
    const b = obj(raw);
    if (typeof b.time !== "number" || !Number.isFinite(b.time)) continue;
    out[k] = {
      brass: Math.round(num(b.brass, 0, 3, 0)),
      time: num(b.time, 1, 36_000, 3600),
      kept: num(b.kept, 0, 1, 0),
      tortoise: b.tortoise === true,
    };
  }
  return out;
}

export function read(raw: unknown): Progress {
  const o = obj(raw);
  const s = obj(o.settings);
  const p = fresh();
  p.places = bests(o.places, (k) => ORDER.includes(k));
  p.nights = bests(o.nights, (k) => /^\d{4}-\d\d-\d\d$/.test(k));
  p.ended = o.ended === true;
  if (s.level === "low" || s.level === "medium" || s.level === "high") p.settings.level = s.level;
  p.settings.calm = s.calm === true;
  p.settings.look = num(s.look, 0.4, 2.2, 1);
  p.settings.flipY = s.flipY === true;
  p.settings.help = s.help !== false;
  return p;
}

const better = (a: Best | undefined, r: Result): Best => ({
  brass: Math.max(a?.brass ?? 0, r.brass),
  time: Math.min(a?.time ?? Number.POSITIVE_INFINITY, r.time),
  kept: Math.max(a?.kept ?? 0, r.kept),
  tortoise: (a?.tortoise ?? false) || r.tortoise,
});

/** Write a finished call into a copy of the save. A lost one changes nothing. */
export function record(p: Progress, id: string, r: Result, night = false): Progress {
  if (r.brass <= 0) return p;
  const next = { ...p, places: { ...p.places }, nights: { ...p.nights } };
  if (night) next.nights[id] = better(p.nights[id], r);
  else next.places[id] = better(p.places[id], r);
  return next;
}

/** Calls you can take: every finished one, and the one after. */
export function open(p: Progress): string[] {
  const n = ORDER.findIndex((id) => !p.places[id]);
  return n < 0 ? [...ORDER] : ORDER.slice(0, n + 1);
}

/** Nights in a row up to `key` (or the night before, if tonight is still to do). */
export function streak(p: Progress, key: string): number {
  const day = 86_400_000;
  let t = Date.parse(`${key}T00:00:00Z`);
  const has = (q: number) => !!p.nights[new Date(q).toISOString().slice(0, 10)];
  if (!has(t)) t -= day;
  let n = 0;
  while (has(t)) {
    n++;
    t -= day;
  }
  return n;
}

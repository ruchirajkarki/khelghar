/** What is kept between visits, and a careful look at anything read back. */
import { building } from "./building";
import { FRIENDS, type FriendId, type Saved } from "./night";
import { AREAS, type AreaId } from "./plan";

export interface Progress {
  v: 1;
  night: Saved | null;
  /** Best way out so far. */
  best: { seconds: number; friends: number; coins: number; caught: number } | null;
  escapes: number;
  /** Everyone and everything ever found, over all nights. */
  friends: FriendId[];
  coins: number[];
  errands: Record<string, { seconds: number; stars: number }>;
  settings: { calm: boolean; look: number; level: "auto" | "low" | "medium" | "high" };
}

export const fresh = (): Progress => ({
  v: 1,
  night: null,
  best: null,
  escapes: 0,
  friends: [],
  coins: [],
  errands: {},
  settings: { calm: false, look: 1, level: "auto" },
});

const obj = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const num = (x: unknown, lo: number, hi: number, or: number) =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or;
const list = <T>(x: unknown, ok: (v: unknown) => v is T): T[] =>
  Array.isArray(x) ? [...new Set(x.filter(ok))] : [];

export function readNight(x: unknown): Saved | null {
  if (!obj(x) || x.v !== 1) return null;
  const plan = building();
  const fixtures = new Set(plan.fixtures.map((f) => f.id));
  const tags = new Set(plan.solids.map((s) => s.tag).filter(Boolean));
  const homes = new Set(plan.pools.filter((p) => p.home && p.id !== "sea").map((p) => p.id));
  if (typeof x.at !== "string" || !homes.has(x.at)) return null;
  const known =
    (s: Set<unknown>) =>
    (v: unknown): v is string =>
      typeof v === "string" && s.has(v);
  return {
    v: 1,
    at: x.at,
    done: list(x.done, known(fixtures)),
    open: list(x.open, known(tags)),
    friends: list(x.friends, known(new Set(FRIENDS)) as (v: unknown) => v is FriendId),
    coins: list(
      x.coins,
      (v): v is number =>
        Number.isInteger(v) && (v as number) >= 0 && (v as number) < plan.coins.length,
    ),
    seen: list(x.seen, known(new Set(AREAS)) as (v: unknown) => v is AreaId),
    time: num(x.time, 0, 1e6, 0),
    caught: num(x.caught, 0, 1e4, 0),
    spotted: num(x.spotted, 0, 1e4, 0),
    changes: list(
      x.changes,
      (v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 7,
    ),
    sea: x.sea === true,
  };
}

/** Whatever is in storage, made safe. */
export function readProgress(x: unknown): Progress {
  const p = fresh();
  if (!obj(x) || x.v !== 1) return p;
  p.night = readNight(x.night);
  if (obj(x.best))
    p.best = {
      seconds: num(x.best.seconds, 1, 1e6, 1e6),
      friends: num(x.best.friends, 0, 6, 0),
      coins: num(x.best.coins, 0, 24, 0),
      caught: num(x.best.caught, 0, 1e4, 0),
    };
  p.escapes = Math.floor(num(x.escapes, 0, 1e6, 0));
  p.friends = list(x.friends, (v): v is FriendId => (FRIENDS as readonly unknown[]).includes(v));
  p.coins = list(
    x.coins,
    (v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 24,
  );
  if (obj(x.errands))
    for (const [day, e] of Object.entries(x.errands))
      if (/^\d{4}-\d\d-\d\d$/.test(day) && obj(e))
        p.errands[day] = { seconds: num(e.seconds, 1, 1e5, 1e5), stars: num(e.stars, 1, 3, 1) };
  if (obj(x.settings)) {
    p.settings.calm = x.settings.calm === true;
    p.settings.look = num(x.settings.look, 0.4, 2, 1);
    if (x.settings.level === "low" || x.settings.level === "medium" || x.settings.level === "high")
      p.settings.level = x.settings.level;
  }
  return p;
}

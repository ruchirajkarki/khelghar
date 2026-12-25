/** What a player has done, and which toys they've won. Checked on the way in: an old or broken save never breaks the game. */
import type { Battle } from "./battle";
import { CAMPAIGN } from "./battles";
import { FRIENDS, type FriendKind } from "./kinds";

export interface Best {
  /** Won with every ship afloat, inside the time, and with the trick done. Each stays once earned. */
  afloat: boolean;
  quick: boolean;
  trick: boolean;
  time: number;
}

export interface Voyage {
  v: 1;
  best: Record<string, Best>;
  /** The fleet last taken to sea. */
  fleet: FriendKind[];
  /** Best score on each day's battle. */
  days: Record<string, number>;
  ended: boolean;
}

export const fresh = (): Voyage => ({ v: 1, best: {}, fleet: ["tug"], days: {}, ended: false });

const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);

export function isVoyage(x: unknown): x is Voyage {
  if (!object(x) || x.v !== 1 || !object(x.best) || !object(x.days) || !Array.isArray(x.fleet))
    return false;
  if (typeof x.ended !== "boolean" || !x.fleet.every((k) => FRIENDS.includes(k as FriendKind)))
    return false;
  for (const [id, b] of Object.entries(x.best)) {
    if (!CAMPAIGN.some((c) => c.def.id === id) || !object(b)) return false;
    if (
      typeof b.afloat !== "boolean" ||
      typeof b.quick !== "boolean" ||
      typeof b.trick !== "boolean"
    )
      return false;
    if (typeof b.time !== "number" || !Number.isFinite(b.time)) return false;
  }
  return Object.entries(x.days).every(
    ([d, s]) => /^\d{4}-\d\d-\d\d$/.test(d) && typeof s === "number" && Number.isFinite(s),
  );
}

/** Toys won so far, oldest first. */
export function owned(v: Voyage): FriendKind[] {
  const out: FriendKind[] = ["tug"];
  for (const c of CAMPAIGN)
    if (c.wins && v.best[c.def.id] && !out.includes(c.wins)) out.push(c.wins);
  return out;
}

/** The furthest battle open. All before it are won. */
export function reached(v: Voyage): number {
  const i = CAMPAIGN.findIndex((c) => !v.best[c.def.id]);
  return i < 0 ? CAMPAIGN.length - 1 : i;
}

/** Who can go: a ship already lent to this battle stays out of the way of a second one. */
export function choices(v: Voyage, i: number): FriendKind[] {
  const lent = CAMPAIGN[i].def.lent ?? [];
  return owned(v).filter((k) => !lent.some((s) => s.kind === k));
}

/** The fleet for a battle: last time's as far as it goes, topped up with the newest toys. */
export function muster(v: Voyage, i: number): FriendKind[] {
  const can = choices(v, i);
  const out = v.fleet.filter((k, n) => can.includes(k) && v.fleet.indexOf(k) === n);
  for (const k of [...can].reverse()) if (!out.includes(k)) out.push(k);
  return out.slice(0, CAMPAIGN[i].slots);
}

export function judge(b: Battle): Best {
  return { afloat: b.lost === 0, quick: b.time <= b.def.par, trick: b.trick, time: b.time };
}

export function record(v: Voyage, b: Battle): Voyage {
  if (b.state !== "won" || !CAMPAIGN.some((c) => c.def.id === b.def.id)) return v;
  const now = judge(b);
  const old = v.best[b.def.id];
  const best: Best = old
    ? {
        afloat: old.afloat || now.afloat,
        quick: old.quick || now.quick,
        trick: old.trick || now.trick,
        time: Math.min(old.time, now.time),
      }
    : now;
  return {
    ...v,
    best: { ...v.best, [b.def.id]: best },
    ended: v.ended || b.def.goal.type === "whale",
  };
}

export function recordDay(v: Voyage, date: string, score: number): Voyage {
  const days = { ...v.days, [date]: Math.max(score, v.days[date] ?? 0) };
  // Two months is plenty.
  return { ...v, days: Object.fromEntries(Object.entries(days).sort().slice(-60)) };
}

export const marks = (b: Best | undefined) => (b ? +b.afloat + +b.quick + +b.trick : 0);

/** Days in a row, counting back from today (or yesterday, if today's isn't done). */
export function streak(v: Voyage, today: string): number {
  let t = Date.parse(today);
  const key = () => new Date(t).toISOString().slice(0, 10);
  if (!v.days[key()]) t -= 86_400_000;
  let n = 0;
  while (v.days[key()]) {
    n++;
    t -= 86_400_000;
  }
  return n;
}

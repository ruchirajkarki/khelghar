/** What a player has done, kept between visits. An old or broken save becomes a fresh start, never a crash. */
import { BOARDS } from "./board";
import { QUESTS, type Quest } from "./quests";
import type { Tally } from "./ride";

export interface Best {
  time: number;
  style: number;
  /** Marks earned, ever: swift, clean, relic. */
  marks: [boolean, boolean, boolean];
}

export interface Progress {
  v: 1;
  /** Best runs by ride. A ride with one has been finished. */
  best: Record<string, Best>;
  relics: string[];
  board: string;
  /** Raider iron brought home. */
  scrap: number;
  ended: boolean;
  daily: { day: number; time: number; streak: number };
  seen: string[];
}

export const fresh = (): Progress => ({
  v: 1,
  best: {},
  relics: [],
  board: "plank",
  scrap: 0,
  ended: false,
  daily: { day: 0, time: 0, streak: 0 },
  seen: [],
});

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
const words = (x: unknown): x is string[] =>
  Array.isArray(x) && x.length < 200 && x.every((s) => typeof s === "string" && s.length < 40);

export function isProgress(x: unknown): x is Progress {
  if (typeof x !== "object" || x === null) return false;
  const p = x as Progress;
  if (
    p.v !== 1 ||
    !words(p.relics) ||
    !words(p.seen) ||
    typeof p.board !== "string" ||
    !num(p.scrap)
  )
    return false;
  if (typeof p.ended !== "boolean" || typeof p.best !== "object" || p.best === null) return false;
  const d = p.daily;
  if (typeof d !== "object" || d === null || !num(d.day) || !num(d.time) || !num(d.streak))
    return false;
  return Object.values(p.best).every(
    (b) =>
      typeof b === "object" &&
      b !== null &&
      num(b.time) &&
      num(b.style) &&
      Array.isArray(b.marks) &&
      b.marks.length === 3 &&
      b.marks.every((m) => typeof m === "boolean"),
  );
}

/** Rides that may be ridden: everything finished, and the one after. */
export function openRides(p: Progress): number {
  let n = 0;
  while (n < QUESTS.length && p.best[QUESTS[n].id]) n++;
  return Math.min(QUESTS.length, n + 1);
}

/** Falls and lost ropes allowed for the Clean mark. */
export const CLEAN = 2;

export function marksFor(q: Quest, t: Tally, have: readonly string[]): [boolean, boolean, boolean] {
  return [t.time <= q.par, t.falls + t.snaps <= CLEAN, q.relics.every((r) => have.includes(r.id))];
}

/** Relics needed for each board after the first. */
export const BOARD_COST: Record<string, number> = { plank: 0, keel: 2, feather: 5, runner: 8 };
export const hasBoard = (p: Progress, id: string) => p.relics.length >= (BOARD_COST[id] ?? 99);
export const boardOf = (p: Progress) =>
  BOARDS.find((b) => b.id === p.board && hasBoard(p, b.id)) ?? BOARDS[0];

export interface Gear {
  /** Rope strength and reach, from what the camp has built. */
  strong: number;
  reach: number;
}

/** The forge makes stronger rope, the lantern line and the harp a longer throw. */
export function gearOf(p: Progress): Gear {
  return {
    strong: 1 + (p.best.kesh ? 0.12 : 0) + (p.best.grindle ? 0.1 : 0),
    reach: 1 + (p.best.tarrow ? 0.1 : 0) + (p.best.wen ? 0.1 : 0),
  };
}

/** Put a finished ride into the book. Changes p, and returns what was new. */
export function record(p: Progress, q: Quest, t: Tally, found: readonly string[]) {
  const fresh = found.filter((id) => !p.relics.includes(id));
  p.relics.push(...fresh);
  p.scrap += Math.max(0, t.iron - (q.kind === "hunt" ? 1 : 0));
  const marks = marksFor(q, t, p.relics);
  const old = p.best[q.id];
  const boards = BOARDS.filter(
    (b) => p.relics.length >= BOARD_COST[b.id] && p.relics.length - fresh.length < BOARD_COST[b.id],
  );
  p.best[q.id] = {
    time: old ? Math.min(old.time, t.time) : t.time,
    style: old ? Math.max(old.style, t.style) : t.style,
    marks: marks.map((m, i) => m || (old?.marks[i] ?? false)) as [boolean, boolean, boolean],
  };
  const ending = q.id === "sleeper" && !p.ended;
  if (ending) p.ended = true;
  return { marks, first: !old, faster: !old || t.time < old.time, relics: fresh, boards, ending };
}

/** The daily ride keeps its own page. */
export function recordDaily(p: Progress, day: number, time: number) {
  const again = p.daily.day === day;
  const faster = !again || time < p.daily.time;
  p.daily = {
    day,
    time: faster ? time : p.daily.time,
    streak: again ? p.daily.streak : p.daily.day === day - 1 ? p.daily.streak + 1 : 1,
  };
  return { faster, streak: p.daily.streak };
}

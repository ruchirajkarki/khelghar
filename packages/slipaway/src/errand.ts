/**
 * The nightly errand: everyone got away, and somebody left things behind.
 * Five of them, a different five each night, a tank to start from and be back
 * in, and a night shift that is never quite where it was.
 */
import { building } from "./building";
import type { Errand } from "./night";
import type { AreaId } from "./plan";
import { rng } from "./random";
import { dist, type V3 } from "./vec";

/** The day in Kathmandu, as YYYY-MM-DD. */
export function nepalDay(now = Date.now()): string {
  return new Date(now + (5 * 60 + 45) * 60_000).toISOString().slice(0, 10);
}

const FIRST = Date.UTC(2026, 11, 23);
/** Night 1 was 23 December 2026. */
export const errandNumber = (day: string) =>
  Math.round((Date.parse(`${day}T00:00:00Z`) - FIRST) / 86_400_000) + 1;

const HOMES: Partial<Record<AreaId, string>> = {
  hall: "touch-pool",
  kitchen: "sink",
  vents: "drip-tray",
  penguins: "penguin-pool",
  shop: "fountain",
  plant: "sickbay",
  tank: "great",
};
/** Rooms next to each other, so a night stays in one part of the building. */
const WINGS: AreaId[][] = [
  ["hall", "kitchen", "shop"],
  ["hall", "kitchen", "vents", "penguins"],
  ["kitchen", "vents", "shop"],
  ["vents", "penguins", "plant"],
  ["shop", "plant", "hall"],
  ["plant", "tank"],
  ["penguins", "plant", "tank"],
];
const WALKS: Partial<Record<AreaId, string>> = {
  hall: "hall",
  kitchen: "kitchen",
  penguins: "penguins",
  shop: "shop",
  plant: "plant",
  tank: "tank",
};

export function makeErrand(seed: number): Errand {
  const random = rng(seed * 2654435761);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const wing = pick(WINGS);
  const plan = building();
  const start = HOMES[pick(wing.filter((a) => a !== "vents"))] as string;
  const pool = plan.pools.find((p) => p.id === start) as { lo: V3; hi: V3; area: string };
  const from = { x: (pool.lo.x + pool.hi.x) / 2, y: pool.hi.y, z: (pool.lo.z + pool.hi.z) / 2 };
  const all = plan.spots.filter((s) => wing.includes(s.area) && dist(s.at, from) > 3);
  const finds: { area: AreaId; at: V3 }[] = [];
  // Spread them out: every room gets one before any gets two.
  for (let i = 0; i < 5; i++) {
    const count = (a: AreaId) => finds.filter((f) => f.area === a).length;
    const least = Math.min(
      ...wing.map((a) => (all.some((s) => s.area === a && !finds.includes(s)) ? count(a) : 9)),
    );
    const left = all.filter(
      (s) =>
        !finds.includes(s) && count(s.area) === least && finds.every((f) => dist(f.at, s.at) > 1.6),
    );
    finds.push(pick(left.length ? left : all.filter((s) => !finds.includes(s))));
  }
  const people: Errand["people"] = [];
  for (const a of wing) {
    const walk = WALKS[a];
    if (!walk || people.length >= 2) continue;
    const kind = a === "kitchen" ? "cleaner" : "guard";
    if (people.some((p) => p.kind === kind)) continue;
    people.push({ kind, walk, start: Math.floor(random() * 6), keen: 0.9 + random() * 0.5 });
  }
  return { seed, start, finds, people };
}

export const errandFor = (day: string) => makeErrand(errandNumber(day) + 1000);

/** Seconds: under the first is gold, under the second silver. */
export const PAR = { gold: 120, silver: 210 };

export interface ErrandScore {
  seconds: number;
  caught: number;
  spotted: number;
  /** 1 to 3. */
  stars: number;
}

export function errandScore(seconds: number, caught: number, spotted: number): ErrandScore {
  let stars = seconds <= PAR.gold ? 3 : seconds <= PAR.silver ? 2 : 1;
  if (caught) stars = Math.max(1, stars - 1);
  return { seconds: Math.round(seconds), caught, spotted, stars };
}

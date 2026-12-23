import { type Generated, generate, type Recipe } from "./generate";

/** Nepal is UTC+5:45 all year (no daylight saving). */
const NEPAL_OFFSET_MINUTES = 5 * 60 + 45;

/** The first daily map. Numbers count from here. */
export const FIRST_DAILY = "2026-12-22";

/** Today's date in Nepal as YYYY-MM-DD: the daily map changes at midnight in Kathmandu. */
export function nepalDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + NEPAL_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** Map number for a date key: 1 on the first day. */
export function dailyNumber(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${FIRST_DAILY}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** A plan for each day of Nepal's week, Sunday first: gentle to start, hardest on Saturday, the day off. */
const WEEK: readonly Recipe[] = [
  { w: 4, h: 4, folds: 2, decoys: 2 },
  { w: 4, h: 5, folds: 2, rocks: 1, decoys: 1 },
  { w: 4, h: 5, folds: 3, decoys: 3 },
  { w: 5, h: 5, folds: 3, boats: 1, decoys: 2 },
  { w: 5, h: 5, folds: 3, lamps: 1, decoys: 2 },
  { w: 5, h: 5, folds: 3, houses: 2, rocks: 1, decoys: 1 },
  { w: 5, h: 6, folds: 4, decoys: 3 },
];

/** The same map for everyone on a given Nepal date. The solver has proved its fewest folds. */
export function dailyMap(dateKey: string = nepalDateKey()): Generated {
  const day = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
  // Days alternate which side the courier sets out from.
  const start = dailyNumber(dateKey) % 2 === 0 ? 1 : 0;
  const recipe = { ...WEEK[day], start, end: start ? 0 : 1 } as const;
  for (let i = 0; i < 20; i++) {
    const made = generate(`daily:${dateKey}:${i}`, recipe);
    if (made) return made;
  }
  throw new Error(`No daily map for ${dateKey}`);
}

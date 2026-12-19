/** The daily safari: the same trail for everyone on a Nepal date. */
import { DEFAULT_RULES } from "./rules";
import { makeTrail, type Trail } from "./trail";

/** Nepal is UTC+5:45 all year (no daylight saving). */
const NEPAL_OFFSET_MINUTES = 5 * 60 + 45;

/** The first daily safari. Safari numbers count from here. */
export const FIRST_DAILY = "2026-12-19";

/** Today's date in Nepal as YYYY-MM-DD: the daily safari changes at midnight in Kathmandu. */
export function nepalDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + NEPAL_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** Safari number for a date key: 1 on the first day. */
export function dailyNumber(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${FIRST_DAILY}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

export const dailySeed = (dateKey: string) => `daily:${dateKey}`;

/** Today's trail, with the default length. */
export function dailyTrail(dateKey: string = nepalDateKey()): Trail {
  return makeTrail(dailySeed(dateKey), DEFAULT_RULES.length * 1000);
}

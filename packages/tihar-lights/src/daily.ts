import type { Difficulty } from "./board";
import { type Generated, generate } from "./generate";

/** Nepal is UTC+5:45 all year (no daylight saving). */
const NEPAL_OFFSET_MINUTES = 5 * 60 + 45;

/** The first daily puzzle. Puzzle numbers count from here. */
export const FIRST_DAILY = "2026-12-19";

/** Today's date in Nepal as YYYY-MM-DD: the daily puzzle changes at midnight in Kathmandu. */
export function nepalDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + NEPAL_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** Puzzle number for a date key: 1 on the first day. */
export function dailyNumber(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${FIRST_DAILY}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/**
 * How hard the daily is: easier early in Nepal's week (which starts on
 * Sunday), hardest on Saturday, the day off.
 */
export function dailyDifficulty(dateKey: string): Difficulty {
  const day = new Date(`${dateKey}T00:00:00Z`).getUTCDay(); // 0 Sunday
  if (day === 6) return "hard";
  if (day === 0 || day === 1) return "easy";
  return "medium";
}

/** The same puzzle for everyone on a given Nepal date. */
export function dailyPuzzle(dateKey: string = nepalDateKey()): Generated {
  return generate(`daily:${dateKey}`, dailyDifficulty(dateKey));
}

/** The level path: starts gentle, ends brain-melting, never runs out. */
export function levelDifficulty(level: number): Difficulty {
  if (level <= 3) return "gentle";
  if (level <= 8) return "easy";
  if (level <= 16) return "medium";
  if (level <= 28) return "hard";
  return "expert";
}

export function levelPuzzle(level: number): Generated {
  return generate(`level:${level}`, levelDifficulty(level));
}

/** Where each stage of the path starts, for the level map. */
export const STAGES: { from: number; difficulty: Difficulty; name: string }[] = [
  { from: 1, difficulty: "gentle", name: "First diyo" },
  { from: 4, difficulty: "easy", name: "Lane lights" },
  { from: 9, difficulty: "medium", name: "Tole glow" },
  { from: 17, difficulty: "hard", name: "Bazaar night" },
  { from: 29, difficulty: "expert", name: "Laxmi Puja" },
];

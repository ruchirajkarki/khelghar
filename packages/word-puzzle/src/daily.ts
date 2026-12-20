import { ANSWERS } from "../data/answers";

/** Everyone gets the same word on the same day in Nepal. */
export const TIME_ZONE = "Asia/Kathmandu";

/** Puzzle #1 is this day (Kathmandu date). */
export const FIRST_DAY = "2026-12-19";

/** The calendar date in Kathmandu for a moment, as "YYYY-MM-DD". */
export function kathmanduDate(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function dayIndex(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Puzzle number for a Kathmandu date: 1 on FIRST_DAY, 2 the day after... Never below 1. */
export function puzzleNumber(date: string): number {
  return Math.max(1, dayIndex(date) - dayIndex(FIRST_DAY) + 1);
}

/** Small seeded random numbers, so the shuffle is the same everywhere. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fixed order of answers, so days don't run alphabetically. */
function shuffled(list: readonly string[], seed: number): string[] {
  const out = [...list];
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const ORDER = shuffled(ANSWERS, 20261219);

/** The answer for a puzzle number. After the list runs out it starts again. */
export function answerFor(puzzle: number): string {
  return ORDER[(puzzle - 1) % ORDER.length]!;
}

/** Today's puzzle number and answer. */
export function todaysPuzzle(now: Date = new Date()): {
  date: string;
  number: number;
  answer: string;
} {
  const date = kathmanduDate(now);
  const number = puzzleNumber(date);
  return { date, number, answer: answerFor(number) };
}

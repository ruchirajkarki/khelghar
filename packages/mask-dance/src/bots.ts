/**
 * Bot dancers for the dance-off. A bot plays the same chart as a person,
 * tapping a little off the beat and now and then missing a note, so it can
 * be beaten.
 */
import type { Lane, Note } from "./songs";

export type BotLevel = "relaxed" | "steady" | "sharp";
export const BOT_LEVELS: readonly BotLevel[] = ["relaxed", "steady", "sharp"];

/** Spread of a bot's timing (ms) and how often it skips a note. */
const LEVELS: Record<BotLevel, { spread: number; skip: number }> = {
  relaxed: { spread: 70, skip: 0.1 },
  steady: { spread: 45, skip: 0.04 },
  sharp: { spread: 26, skip: 0.015 },
};

export const BOT_NAMES = [
  "Kumari's cousin",
  "Old Lakhey",
  "Asan Bazaar",
  "Dhime Dai",
  "Jatra Didi",
  "Bhusya Baje",
];

export interface BotTap {
  lane: Lane;
  time: number;
}

/** A rough bell curve from a uniform random source. */
function gauss(rng: () => number) {
  return (rng() + rng() + rng() + rng() - 2) * 1.7;
}

/** Every tap the bot will make over the song, in time order. */
export function botTaps(notes: Note[], level: BotLevel, rng: () => number): BotTap[] {
  const { spread, skip } = LEVELS[level];
  const taps: BotTap[] = [];
  for (const n of notes) {
    if (rng() < skip) continue;
    taps.push({ lane: n.lane, time: Math.round(n.time + gauss(rng) * spread) });
  }
  return taps.sort((a, b) => a.time - b.time);
}

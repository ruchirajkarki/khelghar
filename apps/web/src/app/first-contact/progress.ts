/** Visits kept on this device (localStorage). */

import { dailySeed, type GameState, makeSignal, newGame } from "@khelghar/first-contact";

const KEY = "khelghar-first-contact-2";
const KEEP = 8;

interface Saved {
  /** The visit last played. */
  seed: string | null;
  games: Record<string, GameState>;
}

function read(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw === "object" && raw.games) return raw;
  } catch {
    /* unreadable save: start fresh */
  }
  return { seed: null, games: {} };
}

/** The saved visit for a seed, or a new one. */
export function loadGame(seed: string): GameState {
  const game = read().games[seed];
  const fits =
    game?.seed === seed && Number.isInteger(game.step) && makeSignal(seed).steps[game.step];
  return fits ? game : newGame(seed);
}

/** Carry on an unfinished practice visit; otherwise today's signal. */
export function lastSeed(today: string): string {
  const { seed, games } = read();
  const practice = seed && !seed.startsWith("daily:") && games[seed]?.status === "playing";
  return practice ? seed : dailySeed(today);
}

export function saveGame(game: GameState) {
  try {
    const { games } = read();
    // Re-adding puts it last, so the oldest visits are the ones dropped.
    delete games[game.seed];
    games[game.seed] = game;
    const kept = Object.fromEntries(Object.entries(games).slice(-KEEP));
    localStorage.setItem(KEY, JSON.stringify({ seed: game.seed, games: kept }));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}

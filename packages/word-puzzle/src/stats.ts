import { type GameState, MAX_GUESSES } from "./game";

/** Saved in the browser for now; can move to the account later. */
export interface Stats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  /** wins by number of guesses: index 0 = won in 1 guess. */
  distribution: number[];
  /** Puzzle number of the last finished game, to count each day once. */
  lastPuzzle: number | null;
  /** Puzzle number of the last win, for the streak. */
  lastWonPuzzle: number | null;
}

export function emptyStats(): Stats {
  return {
    played: 0,
    won: 0,
    currentStreak: 0,
    maxStreak: 0,
    distribution: Array.from({ length: MAX_GUESSES }, () => 0),
    lastPuzzle: null,
    lastWonPuzzle: null,
  };
}

/** Add a finished game. A puzzle is only counted once. The streak breaks on a loss or a missed day. */
export function recordGame(stats: Stats, game: GameState): Stats {
  if (game.status === "playing") return stats;
  if (stats.lastPuzzle !== null && game.puzzle <= stats.lastPuzzle) return stats;
  const next: Stats = {
    ...stats,
    distribution: [...stats.distribution],
    played: stats.played + 1,
    lastPuzzle: game.puzzle,
  };
  if (game.status === "won") {
    next.won += 1;
    const i = game.guesses.length - 1;
    next.distribution[i] = (next.distribution[i] ?? 0) + 1;
    next.currentStreak = stats.lastWonPuzzle === game.puzzle - 1 ? stats.currentStreak + 1 : 1;
    next.maxStreak = Math.max(next.maxStreak, next.currentStreak);
    next.lastWonPuzzle = game.puzzle;
  } else {
    next.currentStreak = 0;
  }
  return next;
}

/** The streak as it stands today: it shows 0 once a day has been missed. */
export function currentStreak(stats: Stats, todayPuzzle: number): number {
  if (stats.lastWonPuzzle === null) return 0;
  return todayPuzzle - stats.lastWonPuzzle <= 1 ? stats.currentStreak : 0;
}

/** Read stats saved as JSON, filling in anything missing. */
export function parseStats(json: string | null): Stats {
  const base = emptyStats();
  if (!json) return base;
  try {
    const v = JSON.parse(json) as Partial<Stats>;
    const dist = Array.isArray(v.distribution)
      ? v.distribution.slice(0, MAX_GUESSES).map(Number)
      : base.distribution;
    while (dist.length < MAX_GUESSES) dist.push(0);
    return {
      played: Number(v.played) || 0,
      won: Number(v.won) || 0,
      currentStreak: Number(v.currentStreak) || 0,
      maxStreak: Number(v.maxStreak) || 0,
      distribution: dist.map((n) => (Number.isFinite(n) ? n : 0)),
      lastPuzzle: typeof v.lastPuzzle === "number" ? v.lastPuzzle : null,
      lastWonPuzzle: typeof v.lastWonPuzzle === "number" ? v.lastWonPuzzle : null,
    };
  } catch {
    return base;
  }
}

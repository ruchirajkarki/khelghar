/**
 * Computer opponent for Baghchal: a small minimax search with alpha-beta
 * pruning. Pure TypeScript, so the browser (solo games) and the game server
 * (bots that top up quick play) use the same bot.
 */

import type { Bot } from "./players";
import {
  ADJACENT,
  applyMove,
  type GameState,
  GOATS_TO_CAPTURE,
  JUMPS,
  legalMoves,
  type Move,
  POINTS,
  type Side,
} from "./rules";

export type Level = "easy" | "medium" | "hard";

export const LEVELS: { id: Level; label: string; depth: number; noise: number }[] = [
  { id: "easy", label: "Easy", depth: 1, noise: 60 },
  { id: "medium", label: "Medium", depth: 2, noise: 8 },
  { id: "hard", label: "Hard", depth: 4, noise: 0 },
];

const WIN = 100_000;

/** How good a position is for the tigers (negative = good for goats). */
export function evaluate(s: GameState): number {
  if (s.winner === "tiger") return WIN;
  if (s.winner === "goat") return -WIN;
  let score = s.goatsCaptured * 120;
  let mobility = 0;
  let threats = 0;
  let trapped = 0;
  for (let p = 0; p < POINTS; p++) {
    if (s.board[p] !== "T") continue;
    let free = 0;
    for (const n of ADJACENT[p]) if (s.board[n] === null) free++;
    for (const [over, to] of JUMPS[p]) {
      if (s.board[over] === "G" && s.board[to] === null) {
        threats++;
        free++;
      }
    }
    mobility += free;
    if (free === 0) trapped++;
  }
  score += threats * 25 + mobility * 3 - trapped * 30;
  // Near the end, every capture matters more.
  if (s.goatsCaptured === GOATS_TO_CAPTURE - 1) score += threats * 40;
  return score;
}

function search(s: GameState, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || s.winner) {
    // Prefer quicker wins and slower losses.
    const v = evaluate(s);
    return v === WIN ? v + depth : v === -WIN ? v - depth : v;
  }
  const moves = order(legalMoves(s));
  if (s.turn === "tiger") {
    let best = -Infinity;
    for (const m of moves) {
      best = Math.max(best, search(applyMove(s, m), depth - 1, alpha, beta));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    best = Math.min(best, search(applyMove(s, m), depth - 1, alpha, beta));
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return best;
}

/** Captures first: they prune the search best. */
function order(moves: Move[]): Move[] {
  return moves.slice().sort((a, b) => (b.type === "jump" ? 1 : 0) - (a.type === "jump" ? 1 : 0));
}

/** The best move for the side to move, with a little randomness on easier levels. */
export function bestMove(
  s: GameState,
  level: Level = "medium",
  rng: () => number = Math.random,
): Move {
  const moves = legalMoves(s);
  if (moves.length === 0) throw new Error("No legal moves");
  const { depth, noise } = LEVELS.find((l) => l.id === level)!;
  const sign = s.turn === "tiger" ? 1 : -1;
  let best: Move[] = [];
  let bestScore = -Infinity;
  for (const m of order(moves)) {
    const raw = search(applyMove(s, m), depth - 1, -Infinity, Infinity) * sign;
    const score = raw + (noise ? (rng() - 0.5) * noise : 0);
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = [m];
    } else if (Math.abs(score - bestScore) <= 1e-9) {
      best.push(m);
    }
  }
  return best[Math.floor(rng() * best.length)];
}

/** A computer player for one side, at the given level. */
export function computerBot(level: Level = "medium", rng: () => number = Math.random): Bot {
  const label = LEVELS.find((l) => l.id === level)?.label ?? level;
  return {
    name: `Computer (${label})`,
    chooseMove: (state) => bestMove(state, level, rng),
  };
}

export const otherSide = (side: Side): Side => (side === "tiger" ? "goat" : "tiger");

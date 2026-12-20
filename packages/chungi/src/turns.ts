/**
 * Friends taking turns on one phone or computer. Each player gets the same
 * number of turns; every turn is one chungi run. Highest total score wins;
 * a tie goes to the player with the single best run, then most kicks.
 */
import type { RunResult } from "./run";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const TURN_CHOICES = [1, 2, 3] as const;
export const NAME_MAX = 16;

export interface TurnPlayer {
  name: string;
  runs: RunResult[];
}

export interface Standing {
  seat: number;
  name: string;
  total: number;
  bestRun: number;
  mostKicks: number;
  rank: number;
}

export function cleanName(raw: string, fallback: string) {
  const s = raw.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  return s || fallback;
}

export class TurnGame {
  readonly players: TurnPlayer[];
  /** Index of the player whose turn it is. */
  current = 0;
  /** 1-based round number. */
  round = 1;
  finished = false;

  constructor(
    names: string[],
    readonly turnsEach: number = 1,
  ) {
    if (names.length < MIN_PLAYERS || names.length > MAX_PLAYERS) {
      throw new Error(`Chungi turns need ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
    }
    if (!Number.isInteger(turnsEach) || turnsEach < 1)
      throw new Error("turnsEach must be 1 or more");
    this.players = names.map((n, i) => ({ name: cleanName(n, `Player ${i + 1}`), runs: [] }));
  }

  get currentPlayer() {
    return this.players[this.current];
  }

  /** Record the current player's finished run and move to the next turn. */
  record(result: RunResult) {
    if (this.finished) throw new Error("The game is over");
    this.currentPlayer.runs.push(result);
    this.current++;
    if (this.current >= this.players.length) {
      this.current = 0;
      this.round++;
      if (this.round > this.turnsEach) this.finished = true;
    }
  }

  /** The score to beat this turn: the best total so far among the others. */
  leaderTotal() {
    return Math.max(0, ...this.standings().map((s) => s.total));
  }

  standings(): Standing[] {
    const rows = this.players.map((p, seat) => ({
      seat,
      name: p.name,
      total: p.runs.reduce((s, r) => s + r.score, 0),
      bestRun: Math.max(0, ...p.runs.map((r) => r.score)),
      mostKicks: Math.max(0, ...p.runs.map((r) => r.kicks)),
      rank: 0,
    }));
    const cmp = (a: Standing, b: Standing) =>
      b.total - a.total || b.bestRun - a.bestRun || b.mostKicks - a.mostKicks;
    rows.sort((a, b) => cmp(a, b) || a.seat - b.seat);
    rows.forEach((r, i) => {
      r.rank = i > 0 && cmp(rows[i - 1], r) === 0 ? rows[i - 1].rank : i + 1;
    });
    return rows;
  }

  /** Everyone sharing first place, once the game is over. */
  winners(): Standing[] {
    if (!this.finished) return [];
    return this.standings().filter((s) => s.rank === 1);
  }
}

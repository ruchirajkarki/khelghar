/**
 * Raja Mantri Chor Sipahi, the chits game.
 *
 * Each round the 4 chits are shuffled and every seat gets one in secret.
 * The Raja shows their chit and calls the Mantri, who must find the Chor
 * among the other two players. Right guess: everyone keeps their chit's
 * points. Wrong guess: the Chor takes the Mantri's points.
 *
 * Pure functions on plain data: the game server runs them, the browser and
 * the bots only ever see a redacted view (see view.ts).
 */

export type Role = "raja" | "mantri" | "chor" | "sipahi";

export const ROLES: readonly Role[] = ["raja", "mantri", "chor", "sipahi"];

export const POINTS: Readonly<Record<Role, number>> = {
  raja: 1000,
  mantri: 800,
  sipahi: 500,
  chor: 0,
};

export const ROLE_NAMES: Readonly<Record<Role, string>> = {
  raja: "Raja",
  mantri: "Mantri",
  chor: "Chor",
  sipahi: "Sipahi",
};

export const SEATS = 4;
export const ROUND_CHOICES = [5, 10, 15] as const;
export type RoundChoice = (typeof ROUND_CHOICES)[number];
export const DEFAULT_ROUNDS: RoundChoice = 10;

/**
 * reveal:   chits dealt, the Raja is known, waiting for the Raja to call.
 * guess:    the Mantri is known and picks one of the two suspects.
 * result:   the round's chits are shown and points added.
 * finished: all rounds played.
 */
export type Phase = "reveal" | "guess" | "result" | "finished";

export interface RoundResult {
  round: number;
  /** Role of each seat this round. */
  chits: Role[];
  /** The seat the Mantri accused. */
  accused: number;
  correct: boolean;
  /** Points each seat earned this round. */
  points: number[];
}

export interface GameState {
  totalRounds: number;
  /** 1-based number of the round being played. */
  round: number;
  phase: Phase;
  /** Role of each seat in the current round. Secret: never send as is. */
  chits: Role[];
  scores: number[];
  history: RoundResult[];
}

export type Rng = () => number;

export class RuleError extends Error {}

export function isRoundChoice(n: unknown): n is RoundChoice {
  return ROUND_CHOICES.includes(n as RoundChoice);
}

/** Fisher-Yates shuffle of the 4 chits. */
export function dealChits(rng: Rng = Math.random): Role[] {
  const chits = [...ROLES];
  for (let i = chits.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [chits[i], chits[j]] = [chits[j], chits[i]];
  }
  return chits;
}

export function createGame(
  totalRounds: number = DEFAULT_ROUNDS,
  rng: Rng = Math.random,
): GameState {
  if (!isRoundChoice(totalRounds)) {
    throw new RuleError(`Rounds must be one of ${ROUND_CHOICES.join(", ")}`);
  }
  return {
    totalRounds,
    round: 1,
    phase: "reveal",
    chits: dealChits(rng),
    scores: [0, 0, 0, 0],
    history: [],
  };
}

export function seatOf(state: Pick<GameState, "chits">, role: Role): number {
  return state.chits.indexOf(role);
}

/** The two seats the Mantri chooses between. */
export function suspects(state: Pick<GameState, "chits">): number[] {
  return [0, 1, 2, 3].filter(
    (s) => state.chits[s] === "chor" || state.chits[s] === "sipahi",
  );
}

/** Points each seat gets for a round, given whether the Mantri was right. */
export function roundPoints(chits: Role[], correct: boolean): number[] {
  return chits.map((role) => {
    if (correct) return POINTS[role];
    if (role === "mantri") return POINTS.chor;
    if (role === "chor") return POINTS.mantri;
    return POINTS[role];
  });
}

/** The Raja calls the Mantri: the Mantri becomes known and must guess. */
export function callMantri(state: GameState): GameState {
  if (state.phase !== "reveal") throw new RuleError("Not the time to call");
  return { ...state, phase: "guess" };
}

/** The Mantri accuses one of the two suspects. */
export function makeGuess(state: GameState, accused: number): GameState {
  if (state.phase !== "guess") throw new RuleError("Not the time to guess");
  if (!suspects(state).includes(accused)) {
    throw new RuleError("The Mantri must pick one of the other two players");
  }
  const correct = state.chits[accused] === "chor";
  const points = roundPoints(state.chits, correct);
  return {
    ...state,
    phase: "result",
    scores: state.scores.map((s, i) => s + points[i]),
    history: [
      ...state.history,
      { round: state.round, chits: [...state.chits], accused, correct, points },
    ],
  };
}

export function isLastRound(state: GameState): boolean {
  return state.round >= state.totalRounds;
}

/** After a result: deal the next round, or finish the game. */
export function nextRound(state: GameState, rng: Rng = Math.random): GameState {
  if (state.phase !== "result") throw new RuleError("The round isn't over");
  if (isLastRound(state)) return { ...state, phase: "finished" };
  return {
    ...state,
    round: state.round + 1,
    phase: "reveal",
    chits: dealChits(rng),
  };
}

/** Seats ordered by total score, best first (ties keep seat order). */
export function standings(scores: number[]): number[] {
  return [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a] || a - b);
}

/** Every seat that shares the top score. */
export function winners(scores: number[]): number[] {
  const top = Math.max(...scores);
  return [0, 1, 2, 3].filter((s) => scores[s] === top);
}

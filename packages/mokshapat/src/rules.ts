/**
 * Mokshapat rules: pure functions, no timers, no randomness. Whoever runs
 * the game (the server room, or the browser for a solo game) rolls the die
 * and passes the number in.
 *
 * Every token starts off the board, just before square 1. On your turn you
 * roll one die and walk that many squares. Land on a ladder's foot and you
 * climb it; land on a snake's head and you slide down. First to square 100
 * wins.
 */
import { BOARDS, type Board, type Jump, jumpAt, LAST } from "./board";

export type Mode = "mokshapat" | "classic";
/**
 * How the last squares work:
 * - exact: you need the exact number to reach 100; a bigger roll and you stay.
 * - bounce: walk to 100 and back by what is left over.
 * - any: reaching or passing 100 wins.
 */
export type Finish = "exact" | "bounce" | "any";
/** any: start moving on any roll. six: you need a 6 to come onto the board. */
export type Enter = "any" | "six";
export type PlayerCount = 2 | 3 | 4;

export interface Options {
  mode: Mode;
  finish: Finish;
  /** A 6 gives you another roll. */
  sixAgain: boolean;
  enterOn: Enter;
  /** How many tokens race; bots fill seats people don't take. */
  players: PlayerCount;
}

export const DEFAULT_OPTIONS: Options = {
  mode: "mokshapat",
  finish: "exact",
  sixAgain: true,
  enterOn: "any",
  players: 4,
};

export const MODES: readonly Mode[] = ["mokshapat", "classic"];
export const FINISHES: readonly Finish[] = ["exact", "bounce", "any"];
export const ENTERS: readonly Enter[] = ["any", "six"];
export const PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4];

/** At most this many 6s in a row give another roll; the next one ends the turn. */
export const MAX_SIXES_IN_A_ROW = 3;

/** Keep only valid option values, falling back to the defaults. */
export function cleanOptions(raw: unknown, base: Options = DEFAULT_OPTIONS): Options {
  const r = (raw ?? {}) as Partial<Record<keyof Options, unknown>>;
  return {
    mode: MODES.includes(r.mode as Mode) ? (r.mode as Mode) : base.mode,
    finish: FINISHES.includes(r.finish as Finish) ? (r.finish as Finish) : base.finish,
    sixAgain: typeof r.sixAgain === "boolean" ? r.sixAgain : base.sixAgain,
    enterOn: ENTERS.includes(r.enterOn as Enter) ? (r.enterOn as Enter) : base.enterOn,
    players: PLAYER_COUNTS.includes(r.players as PlayerCount)
      ? (r.players as PlayerCount)
      : base.players,
  };
}

export class RuleError extends Error {}

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  /** 0 = not on the board yet, 1..100 = square. */
  pos: number;
  /** Ids of the virtues (ladders) and vices (snakes) this player met. */
  virtues: string[];
  vices: string[];
  ladders: number;
  snakes: number;
}

export interface Move {
  player: number;
  roll: number;
  from: number;
  /** Squares walked, in order (with a bounce, they come back down). */
  path: number[];
  /** Where the walk ended, before any ladder or snake. */
  landed: number;
  jump: Jump | null;
  /** Final square after the move. */
  to: number;
  /** Why the token did not move, if it didn't. */
  blocked: "needSix" | "overshoot" | null;
  bounced: boolean;
  /** The same player rolls again. */
  again: boolean;
  /** This roll was one 6 too many and ended the turn. */
  tooManySixes: boolean;
  won: boolean;
}

export interface GameState {
  options: Options;
  players: Player[];
  /** Index into players whose turn it is. */
  turn: number;
  phase: "playing" | "finished";
  winner: number | null;
  /** Rolls made so far. */
  rolls: number;
  /** 6s the current player has rolled in a row this turn. */
  sixesInRow: number;
  lastMove: Move | null;
}

export function boardFor(options: Pick<Options, "mode">): Board {
  return BOARDS[options.mode];
}

export function createGame(
  players: { id: string; name: string; isBot: boolean }[],
  options: Partial<Options> = {},
): GameState {
  if (players.length < 2 || players.length > 4)
    throw new RuleError("Mokshapat needs 2 to 4 players.");
  const opts = cleanOptions(options);
  return {
    options: { ...opts, players: players.length as PlayerCount },
    players: players.map((p) => ({ ...p, pos: 0, virtues: [], vices: [], ladders: 0, snakes: 0 })),
    turn: 0,
    phase: "playing",
    winner: null,
    rolls: 0,
    sixesInRow: 0,
    lastMove: null,
  };
}

export function isDieRoll(n: unknown): n is number {
  return Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 6;
}

/** Work out a move without changing anything. */
export function planMove(state: GameState, roll: number): Move {
  if (!isDieRoll(roll)) throw new RuleError("A die shows 1 to 6.");
  const { options } = state;
  const board = boardFor(options);
  const player = state.turn;
  const from = state.players[player].pos;
  const sixes = roll === 6 ? state.sixesInRow + 1 : 0;
  const tooManySixes = options.sixAgain && roll === 6 && sixes > MAX_SIXES_IN_A_ROW;
  const base = {
    player,
    roll,
    from,
    path: [] as number[],
    landed: from,
    jump: null,
    to: from,
    bounced: false,
    tooManySixes,
    won: false,
  };

  if (tooManySixes) return { ...base, blocked: null, again: false };

  if (from === 0 && options.enterOn === "six") {
    if (roll !== 6) return { ...base, blocked: "needSix", again: false };
    // A 6 brings you onto square 1.
    return finish({ ...base, path: [1], landed: 1, to: 1 }, board, options);
  }

  const path: number[] = [];
  let bounced = false;
  let pos = from;
  if (from + roll > LAST) {
    if (options.finish === "exact") {
      return { ...base, blocked: "overshoot", again: options.sixAgain && roll === 6 };
    }
    if (options.finish === "any") {
      for (let s = from + 1; s <= LAST; s++) path.push(s);
      pos = LAST;
    } else {
      let dir = 1;
      for (let i = 0; i < roll; i++) {
        if (pos === LAST) {
          dir = -1;
          bounced = true;
        }
        pos += dir;
        path.push(pos);
      }
    }
  } else {
    for (let s = from + 1; s <= from + roll; s++) path.push(s);
    pos = from + roll;
  }
  return finish({ ...base, path, landed: pos, to: pos, bounced }, board, options);
}

function finish(m: Omit<Move, "blocked" | "again">, board: Board, options: Options): Move {
  const jump = jumpAt(board, m.landed) ?? null;
  const to = jump ? jump.to : m.landed;
  const won = to === LAST;
  return { ...m, jump, to, won, blocked: null, again: !won && options.sixAgain && m.roll === 6 };
}

/** Apply one roll for whoever's turn it is. */
export function applyRoll(state: GameState, roll: number): GameState {
  if (state.phase !== "playing") throw new RuleError("The game is over.");
  const move = planMove(state, roll);
  const players = state.players.map((p, i) => {
    if (i !== move.player) return p;
    const next = { ...p, pos: move.to };
    if (move.jump) {
      const id = move.jump.quality?.id;
      if (move.jump.kind === "ladder") {
        next.ladders += 1;
        if (id) next.virtues = [...p.virtues, id];
      } else {
        next.snakes += 1;
        if (id) next.vices = [...p.vices, id];
      }
    }
    return next;
  });
  const sixesInRow = move.again ? (roll === 6 ? state.sixesInRow + 1 : 0) : 0;
  return {
    ...state,
    players,
    rolls: state.rolls + 1,
    lastMove: move,
    phase: move.won ? "finished" : "playing",
    winner: move.won ? move.player : null,
    turn: move.won || move.again ? state.turn : (state.turn + 1) % state.players.length,
    sixesInRow,
  };
}

export interface Standing {
  playerId: string;
  name: string;
  isBot: boolean;
  pos: number;
  place: number;
  virtues: string[];
  vices: string[];
}

/** Winner first, then the rest by how far up the board they got. */
export function standings(state: GameState): Standing[] {
  const order = state.players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      if (a.i === state.winner) return -1;
      if (b.i === state.winner) return 1;
      return b.p.pos - a.p.pos;
    });
  let place = 0;
  let lastPos = -1;
  return order.map(({ p, i }, k) => {
    if (i === state.winner || p.pos !== lastPos) place = k + 1;
    lastPos = i === state.winner ? -1 : p.pos;
    return {
      playerId: p.id,
      name: p.name,
      isBot: p.isBot,
      pos: p.pos,
      place,
      virtues: p.virtues,
      vices: p.vices,
    };
  });
}

export interface GameSummary {
  rolls: number;
  standings: Standing[];
}

export function summarize(state: GameState): GameSummary {
  return { rolls: state.rolls, standings: standings(state) };
}

/**
 * Ludo rules: pure functions, no timers, no randomness. Whoever runs the
 * game (the server room, or the browser for a solo game) rolls the die and
 * passes the number in.
 *
 * A turn is: roll (applyRoll), then, if a token can move, pick one
 * (applyMove). Every house rule lives in LudoRules; sanitizeRules() is the
 * only way rules get in from outside.
 */
import {
  BASE,
  COLUMN_START,
  CORNERS_FOR,
  type Corner,
  ENTRY,
  HOME,
  isSafeSquare,
  LOOP_END,
  squareOf,
  startSquare,
} from "./board";

export type BotLevel = "easy" | "medium" | "hard";
export type PlayerCount = 2 | 3 | 4;
export type TokenCount = 2 | 3 | 4;
/** six: only a 6 brings a token out of the yard. oneOrSix: a 1 or a 6. */
export type EnterOn = "six" | "oneOrSix";

export interface LudoRules {
  /** Sides in the game. People sit first, bots take the rest. */
  players: PlayerCount;
  /** With 4 players: partners sit opposite and win together. */
  teams: boolean;
  /** Tokens each side has to bring home. */
  tokens: TokenCount;
  enterOn: EnterOn;
  /** A 6 gives another roll. */
  sixAgain: boolean;
  /** With sixAgain: a third 6 in a row is not played and ends the turn. */
  threeSixes: boolean;
  /** Capturing a token gives another roll. */
  captureBonus: boolean;
  /** Bringing a token home gives another roll. */
  homeBonus: boolean;
  /** Start squares and star squares are safe: nobody is captured there. */
  safeSquares: boolean;
  /** Two or more of one side's tokens on a square block it: nobody else may pass or land. */
  blocks: boolean;
  /** You need the exact number to reach home; otherwise any roll that gets there will do. */
  exactFinish: boolean;
  /** A side must capture at least once before its tokens may turn into the home column. */
  captureToEnter: boolean;
  /** Keep playing after the first side is home, for 2nd and 3rd place. */
  playForPlaces: boolean;
  /** Seconds to roll or move online; 0 for no clock. */
  turnSeconds: number;
  botLevel: BotLevel;
}

export const PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4];
export const TOKEN_COUNTS: readonly TokenCount[] = [2, 3, 4];
export const ENTER_ON: readonly EnterOn[] = ["six", "oneOrSix"];
export const BOT_LEVELS: readonly BotLevel[] = ["easy", "medium", "hard"];
export const TURN_SECONDS_CHOICES = [0, 10, 15, 20, 30] as const;

export const DEFAULT_RULES: LudoRules = {
  players: 4,
  teams: false,
  tokens: 4,
  enterOn: "six",
  sixAgain: true,
  threeSixes: true,
  captureBonus: true,
  homeBonus: true,
  safeSquares: true,
  blocks: false,
  exactFinish: true,
  captureToEnter: false,
  playForPlaces: false,
  turnSeconds: 20,
  botLevel: "medium",
};

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  rules: LudoRules;
}

export const PRESETS: readonly Preset[] = [
  {
    id: "classic",
    name: "Classic",
    blurb: "Four tokens, a 6 to come out, safe squares, exact roll home. The default.",
    rules: DEFAULT_RULES,
  },
  {
    id: "quick",
    name: "Quick game",
    blurb: "Two tokens each, a 1 or a 6 brings one out, any roll finishes.",
    rules: { ...DEFAULT_RULES, tokens: 2, enterOn: "oneOrSix", exactFinish: false },
  },
  {
    id: "hard-road",
    name: "Hard road",
    blurb: "Capture someone before you may go home, and pairs block the road.",
    rules: { ...DEFAULT_RULES, captureToEnter: true, blocks: true },
  },
  {
    id: "partners",
    name: "Partners",
    blurb: "Four players, partners sit opposite and win together.",
    rules: { ...DEFAULT_RULES, players: 4, teams: true },
  },
];

const pick = <T>(choices: readonly T[], v: unknown, fallback: T): T =>
  (choices as readonly unknown[]).includes(v) ? (v as T) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

/** Clean rules from outside (a browser, saved settings): keep what's valid, default the rest. */
export function sanitizeRules(input: unknown, base: LudoRules = DEFAULT_RULES): LudoRules {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const players = pick(PLAYER_COUNTS, r.players, base.players);
  return {
    players,
    // Partners need four sides.
    teams: players === 4 && bool(r.teams, base.teams),
    tokens: pick(TOKEN_COUNTS, r.tokens, base.tokens),
    enterOn: pick(ENTER_ON, r.enterOn, base.enterOn),
    sixAgain: bool(r.sixAgain, base.sixAgain),
    threeSixes: bool(r.threeSixes, base.threeSixes),
    captureBonus: bool(r.captureBonus, base.captureBonus),
    homeBonus: bool(r.homeBonus, base.homeBonus),
    safeSquares: bool(r.safeSquares, base.safeSquares),
    blocks: bool(r.blocks, base.blocks),
    exactFinish: bool(r.exactFinish, base.exactFinish),
    captureToEnter: bool(r.captureToEnter, base.captureToEnter),
    playForPlaces: bool(r.playForPlaces, base.playForPlaces),
    turnSeconds: pick(
      TURN_SECONDS_CHOICES as readonly number[],
      r.turnSeconds,
      pick(TURN_SECONDS_CHOICES as readonly number[], base.turnSeconds, 20),
    ),
    botLevel: pick(BOT_LEVELS, r.botLevel, base.botLevel),
  };
}

/** Which preset these rules are, if any. Player count, clock and bot level don't count. */
export function presetOf(rules: LudoRules): string | null {
  const skip = new Set<keyof LudoRules>(["players", "turnSeconds", "botLevel"]);
  const same = (a: LudoRules, b: LudoRules) =>
    (Object.keys(a) as (keyof LudoRules)[]).every((k) => skip.has(k) || a[k] === b[k]);
  return PRESETS.find((p) => same(p.rules, rules))?.id ?? null;
}

/** Short lines describing the rules, shown to everyone before and during the game. */
export function describeRules(r: LudoRules): string[] {
  const lines: string[] = [];
  lines.push(
    r.teams
      ? "Partners: opposite sides play together and win together."
      : `${r.players} players, everyone for themselves.`,
  );
  lines.push(`${r.tokens} tokens each.`);
  lines.push(r.enterOn === "six" ? "A 6 brings a token out." : "A 1 or a 6 brings a token out.");
  if (r.sixAgain)
    lines.push(
      r.threeSixes ? "A 6 rolls again; a third 6 in a row ends the turn." : "A 6 rolls again.",
    );
  else lines.push("No extra roll on a 6.");
  const bonus = [r.captureBonus && "a capture", r.homeBonus && "reaching home"].filter(Boolean);
  if (bonus.length) lines.push(`Another roll for ${bonus.join(" or ")}.`);
  lines.push(r.safeSquares ? "Start and star squares are safe." : "No safe squares.");
  if (r.blocks) lines.push("Two tokens of one colour on a square block it.");
  lines.push(r.exactFinish ? "Exact roll to reach home." : "Any roll that gets home will do.");
  if (r.captureToEnter) lines.push("Capture someone before your tokens may go home.");
  if (!r.teams) lines.push(r.playForPlaces ? "Play on for every place." : "First side home wins.");
  lines.push(r.turnSeconds > 0 ? `${r.turnSeconds} seconds a turn.` : "No turn clock.");
  return lines;
}

export class RuleError extends Error {}

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  corner: Corner;
  /** One position per token (see board.ts): BASE, 0..51, 52..56, HOME. */
  tokens: number[];
  /** Tokens this player captured, and times their own were captured. */
  captures: number;
  lost: number;
  /** Finishing place (1 = first) once all their tokens are home, else null. */
  place: number | null;
}

export interface Capture {
  player: number;
  token: number;
}

export interface Move {
  /** Who rolled. */
  player: number;
  /** Whose token moves: the roller, or their partner once the roller is home. */
  owner: number;
  token: number;
  roll: number;
  from: number;
  to: number;
  /** Positions walked, in order (just [0] when coming out of the yard). */
  path: number[];
  captures: Capture[];
  entered: boolean;
  home: boolean;
}

export type RollOutcome = "choose" | "none" | "threeSixes";

export interface GameState {
  rules: LudoRules;
  /** Seat order, which is also turn order (clockwise). */
  players: Player[];
  turn: number;
  phase: "roll" | "move" | "finished";
  /** The die after the last roll. */
  dice: number | null;
  sixesInRow: number;
  /** Moves the current player may pick from (phase "move"); one per distinct token position. */
  legal: Move[];
  /** Rolls and moves made so far. */
  rolls: number;
  moves: number;
  lastRoll: { player: number; value: number; outcome: RollOutcome } | null;
  lastMove: Move | null;
  /** The same player rolls again. */
  again: boolean;
  /** Player indexes in the order they finished. */
  finishOrder: number[];
  /** Winning player (or both partners), once the game is over. */
  winners: number[];
}

export function createGame(
  people: { id: string; name: string; isBot: boolean }[],
  rules: LudoRules,
): GameState {
  const count = people.length;
  if (count < 2 || count > 4) throw new RuleError("Ludo needs 2 to 4 players.");
  const r = sanitizeRules({ ...rules, players: count });
  if (rules.teams && count !== 4) throw new RuleError("Partners need four players.");
  const corners = CORNERS_FOR[count as PlayerCount];
  return {
    rules: r,
    players: people.map((p, i) => ({
      ...p,
      corner: corners[i],
      tokens: Array(r.tokens).fill(BASE),
      captures: 0,
      lost: 0,
      place: null,
    })),
    turn: 0,
    phase: "roll",
    dice: null,
    sixesInRow: 0,
    legal: [],
    rolls: 0,
    moves: 0,
    lastRoll: null,
    lastMove: null,
    again: false,
    finishOrder: [],
    winners: [],
  };
}

// ---- helpers ---------------------------------------------------------------

export const allHome = (p: Player) => p.tokens.every((t) => t === HOME);

/** Partners sit opposite: players 0 and 2, 1 and 3. */
export function partnerOf(state: GameState, player: number): number | null {
  return state.rules.teams ? (player + 2) % 4 : null;
}

export function sameTeam(state: GameState, a: number, b: number) {
  return a === b || partnerOf(state, a) === b;
}

/** Whose tokens a player moves: their own, or their partner's once theirs are all home. */
export function controlledBy(state: GameState, player: number): number {
  const partner = partnerOf(state, player);
  if (partner !== null && allHome(state.players[player])) return partner;
  return player;
}

/** May this player's tokens turn into the home column yet? */
export function mayGoHome(state: GameState, owner: number): boolean {
  if (!state.rules.captureToEnter) return true;
  const partner = partnerOf(state, owner);
  const caps =
    state.players[owner].captures + (partner === null ? 0 : state.players[partner].captures);
  return caps > 0;
}

/** One step forward from a position. */
export function stepFrom(pos: number, mayEnter: boolean): number {
  if (pos === ENTRY) return mayEnter ? COLUMN_START : LOOP_END;
  if (pos === LOOP_END) return 0;
  return pos + 1;
}

/** Tokens (of any player) standing on an absolute loop square. */
export function tokensOn(state: GameState, square: number): Capture[] {
  const out: Capture[] = [];
  state.players.forEach((p, pi) => {
    p.tokens.forEach((t, ti) => {
      if (squareOf(p.corner, t) === square) out.push({ player: pi, token: ti });
    });
  });
  return out;
}

/** Is this square blocked for a player's tokens: two or more of another player's tokens on it? */
export function isBlocked(state: GameState, square: number, owner: number): boolean {
  if (!state.rules.blocks) return false;
  const counts = new Map<number, number>();
  for (const t of tokensOn(state, square)) {
    if (t.player === owner) continue;
    const n = (counts.get(t.player) ?? 0) + 1;
    if (n >= 2) return true;
    counts.set(t.player, n);
  }
  return false;
}

/** How far along a token is, 0 (yard) to 58 (home): for standings and bots. */
export function progressOf(pos: number): number {
  return pos === BASE ? 0 : pos + 1;
}

// ---- moves -----------------------------------------------------------------

function planToken(
  state: GameState,
  player: number,
  owner: number,
  token: number,
  roll: number,
): Move | null {
  const r = state.rules;
  const me = state.players[owner];
  const from = me.tokens[token];
  if (from === HOME) return null;
  const path: number[] = [];
  let entered = false;
  if (from === BASE) {
    if (!(roll === 6 || (r.enterOn === "oneOrSix" && roll === 1))) return null;
    if (isBlocked(state, startSquare(me.corner), owner)) return null;
    path.push(0);
    entered = true;
  } else {
    const mayEnter = mayGoHome(state, owner);
    let cur = from;
    for (let s = 0; s < roll; s++) {
      if (cur === HOME) {
        if (r.exactFinish) return null;
        break;
      }
      cur = stepFrom(cur, mayEnter);
      const sq = squareOf(me.corner, cur);
      if (sq !== null && isBlocked(state, sq, owner)) return null;
      path.push(cur);
    }
  }
  const to = path[path.length - 1];
  const captures: Capture[] = [];
  const sq = squareOf(me.corner, to);
  if (sq !== null && !(r.safeSquares && isSafeSquare(sq))) {
    for (const t of tokensOn(state, sq)) {
      if (!sameTeam(state, owner, t.player)) captures.push(t);
    }
  }
  return { player, owner, token, roll, from, to, path, captures, entered, home: to === HOME };
}

/**
 * Every move the player could make with this roll. Tokens standing on the
 * same position give the same move, so only the first of them is listed.
 */
export function legalMoves(state: GameState, player: number, roll: number): Move[] {
  const owner = controlledBy(state, player);
  const seen = new Set<number>();
  const out: Move[] = [];
  state.players[owner].tokens.forEach((pos, token) => {
    if (seen.has(pos)) return;
    seen.add(pos);
    const m = planToken(state, player, owner, token, roll);
    if (m) out.push(m);
  });
  return out;
}

function nextTurn(state: GameState): number {
  const n = state.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (state.turn + k) % n;
    // Without partners, a side that is home sits out.
    if (state.rules.teams || state.players[i].place === null) return i;
  }
  return state.turn;
}

function passTurn(state: GameState): GameState {
  return { ...state, turn: nextTurn(state), phase: "roll", sixesInRow: 0, legal: [], again: false };
}

/** Roll the die for the current player. */
export function applyRoll(state: GameState, value: number): GameState {
  if (state.phase !== "roll") throw new RuleError("Not time to roll.");
  if (!Number.isInteger(value) || value < 1 || value > 6) throw new RuleError("Bad roll.");
  const r = state.rules;
  const player = state.turn;
  const sixesInRow = value === 6 ? state.sixesInRow + 1 : 0;
  const base = { ...state, dice: value, rolls: state.rolls + 1, sixesInRow, lastMove: null };
  if (r.sixAgain && r.threeSixes && sixesInRow >= 3) {
    return passTurn({ ...base, lastRoll: { player, value, outcome: "threeSixes" } });
  }
  const legal = legalMoves(state, player, value);
  if (legal.length === 0) {
    const s = { ...base, lastRoll: { player, value, outcome: "none" as const } };
    if (value === 6 && r.sixAgain) return { ...s, phase: "roll", legal: [], again: true };
    return passTurn(s);
  }
  return {
    ...base,
    phase: "move",
    legal,
    again: false,
    lastRoll: { player, value, outcome: "choose" },
  };
}

/** Move one of the current player's tokens with the rolled number. */
export function applyMove(state: GameState, token: number): GameState {
  if (state.phase !== "move") throw new RuleError("Roll first.");
  const owner = controlledBy(state, state.turn);
  const pos = state.players[owner]?.tokens[token];
  const move =
    state.legal.find((m) => m.token === token) ?? state.legal.find((m) => m.from === pos);
  if (pos === undefined || !move) throw new RuleError("That token can't move.");
  const m = { ...move, token };
  const r = state.rules;

  const players = state.players.map((p) => ({ ...p, tokens: [...p.tokens] }));
  players[owner].tokens[token] = m.to;
  for (const c of m.captures) {
    players[c.player].tokens[c.token] = BASE;
    players[c.player].lost++;
  }
  players[state.turn].captures += m.captures.length;

  let next: GameState = {
    ...state,
    players,
    moves: state.moves + 1,
    lastMove: m,
    legal: [],
  };

  // Did someone finish?
  const finishOrder = [...state.finishOrder];
  const justFinished = m.home && allHome(players[owner]) && players[owner].place === null;
  if (justFinished) {
    finishOrder.push(owner);
    players[owner].place = finishOrder.length;
  }
  next.finishOrder = finishOrder;

  if (r.teams) {
    const partner = (owner + 2) % 4;
    if (allHome(players[owner]) && allHome(players[partner])) {
      return { ...next, phase: "finished", winners: [owner, partner].sort(), again: false };
    }
  } else if (justFinished) {
    const left = players.map((_, i) => i).filter((i) => players[i].place === null);
    if (!r.playForPlaces || left.length <= 1) {
      // Rank whoever is left by how far along they are.
      left
        .sort((a, b) => totalProgress(players[b]) - totalProgress(players[a]) || a - b)
        .forEach((i) => {
          finishOrder.push(i);
          players[i].place = finishOrder.length;
        });
      return { ...next, phase: "finished", winners: [finishOrder[0]], again: false };
    }
    // The finished side sits out; play passes on.
    return passTurn(next);
  }

  const again =
    (m.roll === 6 && r.sixAgain) ||
    (m.captures.length > 0 && r.captureBonus) ||
    (m.home && r.homeBonus);
  if (again) {
    next = { ...next, phase: "roll", again: true };
    // A 6 streak only continues on 6s.
    if (m.roll !== 6) next.sixesInRow = 0;
    return next;
  }
  return passTurn(next);
}

export function totalProgress(p: Player): number {
  return p.tokens.reduce((s, t) => s + progressOf(t), 0);
}

export interface Standing {
  player: number;
  name: string;
  isBot: boolean;
  place: number;
  home: number;
  progress: number;
  captures: number;
}

/** Places: finishers in order, then the rest by how far along they are. Partners share a place. */
export function standings(state: GameState): Standing[] {
  const order = state.players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      const pa = a.p.place ?? 99;
      const pb = b.p.place ?? 99;
      return pa - pb || totalProgress(b.p) - totalProgress(a.p) || a.i - b.i;
    });
  const rows = order.map(({ p, i }, k) => ({
    player: i,
    name: p.name,
    isBot: p.isBot,
    place: k + 1,
    home: p.tokens.filter((t) => t === HOME).length,
    progress: totalProgress(p),
    captures: p.captures,
  }));
  if (state.rules.teams && state.winners.length) {
    for (const row of rows) row.place = state.winners.includes(row.player) ? 1 : 2;
    rows.sort((a, b) => a.place - b.place || a.player - b.player);
  }
  return rows;
}

export interface GameSummary {
  rolls: number;
  winners: number[];
  standings: Standing[];
}

export function summarize(state: GameState): GameSummary {
  return { rolls: state.rolls, winners: state.winners, standings: standings(state) };
}

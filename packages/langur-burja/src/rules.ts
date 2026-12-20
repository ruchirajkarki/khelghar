/**
 * Langur Burja, the Dashain dice game. Pure functions, no I/O.
 *
 * Six dice, each with six faces: crown, flag, heart, spade, diamond and club.
 * Every round each player bets play points on one or more faces, then the
 * dice are rolled. If at least two dice show a face you bet on, you win that
 * bet once for each of those dice. Otherwise you lose that bet.
 *
 * Play points only: nothing here is money, and nothing is sold or cashed out.
 *
 * The same functions run in the browser (local games against bots), on the
 * game server (online rooms, where the server rolls) and in bots.
 */

export const FACES = ["crown", "flag", "heart", "spade", "diamond", "club"] as const;
export type Face = (typeof FACES)[number];

export const DICE_COUNT = 6;

export interface RulesConfig {
  /** Points every player starts with. */
  startingPoints: number;
  /** Rolls in a game. The richest player after the last roll wins. */
  rounds: number;
  /** Smallest bet on one face, and the step bets go up in. */
  minBet: number;
  /**
   * How many matching dice a face needs before it pays. Khelghar uses the
   * stricter family rule: 2 (the owner's pick, Dec 19). Set it to 1 for the
   * looser rule where a single match pays. Below this, the bet is lost.
   */
  minMatches: number;
}

export const DEFAULT_CONFIG: RulesConfig = {
  startingPoints: 1000,
  rounds: 10,
  minBet: 10,
  minMatches: 2,
};

export type Bets = Partial<Record<Face, number>>;

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  points: number;
  /** This round's bets. Points are only taken when the dice land. */
  bets: Bets;
  /** Done betting for this round. */
  ready: boolean;
}

export interface FaceResult {
  face: Face;
  bet: number;
  matches: number;
  /** Points won (positive) or lost (negative) on this face. */
  delta: number;
}

export interface PlayerRoundResult {
  playerId: string;
  faces: FaceResult[];
  delta: number;
  pointsAfter: number;
}

export interface RoundRecord {
  round: number;
  roll: Face[];
  results: PlayerRoundResult[];
}

export type Phase = "betting" | "result" | "finished";

export interface GameState {
  config: RulesConfig;
  players: PlayerState[];
  /** 1-based round number. */
  round: number;
  phase: Phase;
  /** The last roll, shown until the next round starts. */
  lastRoll: Face[] | null;
  history: RoundRecord[];
}

export class RuleError extends Error {}

export interface SeatInput {
  id: string;
  name: string;
  isBot?: boolean;
}

export function createGame(seats: SeatInput[], config: Partial<RulesConfig> = {}): GameState {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  if (seats.length < 1) throw new RuleError("A game needs at least one player");
  if (new Set(seats.map((s) => s.id)).size !== seats.length) {
    throw new RuleError("Player ids must be unique");
  }
  if (!Number.isInteger(cfg.rounds) || cfg.rounds < 1)
    throw new RuleError("Rounds must be 1 or more");
  if (!Number.isInteger(cfg.minBet) || cfg.minBet < 1)
    throw new RuleError("Minimum bet must be 1 or more");
  if (cfg.minMatches < 1 || cfg.minMatches > DICE_COUNT)
    throw new RuleError("minMatches must be 1 to 6");
  return {
    config: cfg,
    players: seats.map((s) => ({
      id: s.id,
      name: s.name,
      isBot: s.isBot ?? false,
      points: cfg.startingPoints,
      bets: {},
      ready: false,
    })),
    round: 1,
    phase: "betting",
    lastRoll: null,
    history: [],
  };
}

export function isFace(value: unknown): value is Face {
  return typeof value === "string" && (FACES as readonly string[]).includes(value);
}

export function totalBet(bets: Bets): number {
  let sum = 0;
  for (const face of FACES) sum += bets[face] ?? 0;
  return sum;
}

/** Points a player can still put down this round. */
export function availablePoints(player: PlayerState): number {
  return player.points - totalBet(player.bets);
}

/** A player with too few points for the minimum bet sits the round out. */
export function canBet(state: GameState, player: PlayerState): boolean {
  return player.points >= state.config.minBet;
}

function findPlayer(state: GameState, playerId: string): PlayerState {
  const p = state.players.find((x) => x.id === playerId);
  if (!p) throw new RuleError(`No player ${playerId}`);
  return p;
}

function updatePlayer(
  state: GameState,
  playerId: string,
  fn: (p: PlayerState) => PlayerState,
): GameState {
  findPlayer(state, playerId);
  return { ...state, players: state.players.map((p) => (p.id === playerId ? fn(p) : p)) };
}

/** Check a whole set of bets for one player. Throws RuleError when it breaks a rule. */
export function validateBets(state: GameState, playerId: string, bets: Bets): void {
  const player = findPlayer(state, playerId);
  const { minBet } = state.config;
  for (const [key, amount] of Object.entries(bets)) {
    if (!isFace(key)) throw new RuleError(`Unknown face ${key}`);
    if (amount === undefined || amount === 0) continue;
    if (!Number.isInteger(amount) || amount < 0) throw new RuleError("Bets must be whole points");
    if (amount < minBet || amount % minBet !== 0) {
      throw new RuleError(`Bets go in steps of ${minBet}`);
    }
  }
  if (totalBet(bets) > player.points) throw new RuleError("Not enough points for these bets");
}

function cleanBets(bets: Bets): Bets {
  const out: Bets = {};
  for (const face of FACES) {
    const v = bets[face];
    if (v && v > 0) out[face] = v;
  }
  return out;
}

/** Replace a player's bets for this round. */
export function setBets(state: GameState, playerId: string, bets: Bets): GameState {
  if (state.phase !== "betting") throw new RuleError("Betting is closed");
  const player = findPlayer(state, playerId);
  if (player.ready) throw new RuleError("Already locked in for this round");
  validateBets(state, playerId, bets);
  return updatePlayer(state, playerId, (p) => ({ ...p, bets: cleanBets(bets) }));
}

/** Add `amount` to the bet on one face (a negative amount takes some back). */
export function addBet(state: GameState, playerId: string, face: Face, amount: number): GameState {
  const player = findPlayer(state, playerId);
  const next = Math.max(0, (player.bets[face] ?? 0) + amount);
  return setBets(state, playerId, { ...player.bets, [face]: next });
}

export function clearBets(state: GameState, playerId: string): GameState {
  return setBets(state, playerId, {});
}

/** Lock in (or unlock) a player's bets for this round. Betting nothing is allowed. */
export function setReady(state: GameState, playerId: string, ready: boolean): GameState {
  if (state.phase !== "betting") throw new RuleError("Betting is closed");
  return updatePlayer(state, playerId, (p) => ({ ...p, ready }));
}

/** True when everyone who can bet has locked in. */
export function allReady(state: GameState): boolean {
  return state.players.every((p) => p.ready || !canBet(state, p));
}

/** Roll the six dice. Pass a seeded rng in tests; the server uses a secure one. */
export function rollDice(rng: () => number = Math.random): Face[] {
  return Array.from(
    { length: DICE_COUNT },
    () => FACES[Math.min(FACES.length - 1, Math.floor(rng() * FACES.length))],
  );
}

export function countMatches(roll: readonly Face[], face: Face): number {
  return roll.filter((f) => f === face).length;
}

/** Points won (positive) or lost (negative) on one bet. */
export function payout(
  bet: number,
  matches: number,
  config: Pick<RulesConfig, "minMatches"> = DEFAULT_CONFIG,
): number {
  if (bet <= 0) return 0;
  return matches >= config.minMatches ? bet * matches : -bet;
}

/** Score a roll for one set of bets. */
export function scoreBets(
  bets: Bets,
  roll: readonly Face[],
  config: Pick<RulesConfig, "minMatches"> = DEFAULT_CONFIG,
): FaceResult[] {
  const out: FaceResult[] = [];
  for (const face of FACES) {
    const bet = bets[face] ?? 0;
    if (bet <= 0) continue;
    const matches = countMatches(roll, face);
    out.push({ face, bet, matches, delta: payout(bet, matches, config) });
  }
  return out;
}

/**
 * Apply a roll: settle every bet and move to the result phase.
 * The caller decides when (usually once allReady, or when a timer runs out);
 * players who haven't locked in keep whatever bets they had placed.
 */
export function resolveRoll(state: GameState, roll: Face[]): GameState {
  if (state.phase !== "betting") throw new RuleError("Not in the betting phase");
  if (roll.length !== DICE_COUNT || !roll.every(isFace)) throw new RuleError("A roll is six faces");
  const results: PlayerRoundResult[] = [];
  const players = state.players.map((p) => {
    const faces = scoreBets(p.bets, roll, state.config);
    const delta = faces.reduce((s, f) => s + f.delta, 0);
    const points = p.points + delta;
    results.push({ playerId: p.id, faces, delta, pointsAfter: points });
    return { ...p, points, ready: false };
  });
  return {
    ...state,
    players,
    phase: "result",
    lastRoll: roll,
    history: [...state.history, { round: state.round, roll, results }],
  };
}

/** True when no one can place even the smallest bet. */
export function everyoneBroke(state: GameState): boolean {
  return state.players.every((p) => !canBet(state, p));
}

/** After showing a result: start the next round, or finish the game. */
export function nextRound(state: GameState): GameState {
  if (state.phase !== "result") throw new RuleError("No result to move on from");
  const done = state.round >= state.config.rounds || everyoneBroke(state);
  const players = state.players.map((p) => ({ ...p, bets: {}, ready: false }));
  if (done) return { ...state, players, phase: "finished" };
  return { ...state, players, round: state.round + 1, phase: "betting" };
}

export interface Standing {
  playerId: string;
  name: string;
  isBot: boolean;
  points: number;
  /** 1 = first. Players on equal points share a place. */
  place: number;
}

export function standings(state: GameState): Standing[] {
  const sorted = [...state.players].sort((a, b) => b.points - a.points);
  return sorted.map((p) => ({
    playerId: p.id,
    name: p.name,
    isBot: p.isBot,
    points: p.points,
    place: sorted.findIndex((q) => q.points === p.points) + 1,
  }));
}

/** Everyone tied on the most points. */
export function winners(state: GameState): Standing[] {
  return standings(state).filter((s) => s.place === 1);
}

/**
 * What a finished game hands to the later coins / XP / rank system (see the
 * plan's "Player progress"). Nothing consumes it yet. Bots are marked so the
 * progress system can leave bot games out of rank.
 */
export interface GameSummary {
  game: "langur-burja";
  rounds: number;
  startingPoints: number;
  humans: number;
  bots: number;
  standings: Standing[];
}

export function summarize(state: GameState): GameSummary {
  if (state.phase !== "finished") throw new RuleError("Game isn't finished");
  return {
    game: "langur-burja",
    rounds: state.history.length,
    startingPoints: state.config.startingPoints,
    humans: state.players.filter((p) => !p.isBot).length,
    bots: state.players.filter((p) => p.isBot).length,
    standings: standings(state),
  };
}

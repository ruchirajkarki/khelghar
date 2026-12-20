/**
 * Lukamari rules: pure functions over plain data, no timers or network.
 * Time comes in as `now` (ms), randomness as `rng`, so the server, the
 * in-browser table and the tests all run the same code.
 *
 * A game is one round per player: everyone is the seeker once.
 * Each round: hiding (the seeker can't look), then seeking until every
 * hider is found or the clock runs out. A wrong guess takes time off.
 */
import { distance, isKind, isSpot, type Kind, kindsFor, SPOTS, ZONE_FILL, ZONE_KINDS } from "./map";

export class RuleError extends Error {}

export interface Config {
  /** Hiders' time to pick a place while the seeker counts. */
  hideMs: number;
  /** Seeking time before any penalties. */
  seekMs: number;
  /** A wrong guess takes this much off the seeker's clock. */
  penaltyMs: number;
  /** A hider can sneak to a new place this often. */
  sneakCooldownMs: number;
  /** How far a hider can sneak, in courtyard units. */
  sneakRange: number;
  /** Points for the seeker for each hider found. */
  findPoints: number;
  /** A hider gets 1 point per this many ms they stay hidden. */
  msPerHiderPoint: number;
  /** Extra points for a hider who is never found. */
  survivorBonus: number;
}

export const DEFAULT_CONFIG: Config = {
  hideMs: 25_000,
  seekMs: 180_000,
  penaltyMs: 10_000,
  sneakCooldownMs: 15_000,
  sneakRange: 260,
  findPoints: 50,
  msPerHiderPoint: 3_000,
  survivorBonus: 40,
};

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  score: number;
}

export interface Hider {
  id: string;
  /** Null until they pick a place (or the hiding time runs out). */
  spot: number | null;
  kind: Kind | null;
  found: boolean;
  foundAt: number | null;
  /** When they may sneak again. */
  nextSneakAt: number;
}

export interface Guess {
  spot: number;
  hit: boolean;
  at: number;
  /** Who was found there, if anyone. */
  foundId: string | null;
}

export interface Rustle {
  spot: number;
  at: number;
}

export interface RoundResult {
  round: number;
  seekerId: string;
  foundIds: string[];
  allFound: boolean;
  /** Points each player got this round, by id. */
  points: Record<string, number>;
  /** Where everyone was hiding, for the reveal. */
  hiders: { id: string; spot: number; kind: Kind; found: boolean }[];
}

export type Phase = "hiding" | "seeking" | "roundOver" | "finished";

export interface GameState {
  config: Config;
  players: Player[];
  /** 0-based round number; round r's seeker is seekerOrder[r]. */
  round: number;
  seekerOrder: string[];
  phase: Phase;
  /** Props that are just props, by spot. */
  decoys: Record<number, Kind>;
  hiders: Hider[];
  guesses: Guess[];
  /** Recent twitches of props (kept a few seconds). */
  rustles: Rustle[];
  hideEndsAt: number;
  seekStartedAt: number | null;
  seekEndsAt: number | null;
  lastResult: RoundResult | null;
  history: RoundResult[];
}

export const RUSTLE_KEEP_MS = 4_000;

// ---- setup ---------------------------------------------------------------

function pickWeighted<T extends { weight: number }>(items: readonly T[], rng: () => number): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r < 0) return item;
  }
  return items[items.length - 1];
}

/** Fill about half the spots with ordinary props. */
export function makeDecoys(rng: () => number): Record<number, Kind> {
  const decoys: Record<number, Kind> = {};
  for (const spot of SPOTS) {
    if (rng() < ZONE_FILL[spot.zone])
      decoys[spot.id] = pickWeighted(ZONE_KINDS[spot.zone], rng).kind;
  }
  return decoys;
}

export function createGame(
  players: { id: string; name: string; isBot: boolean }[],
  opts: { config?: Partial<Config>; rng: () => number; now: number },
): GameState {
  if (players.length < 2) throw new RuleError("Lukamari needs at least 2 players.");
  const config = { ...DEFAULT_CONFIG, ...opts.config };
  // Everyone seeks once, in a shuffled order.
  const order = players.map((p) => p.id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(opts.rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const base: GameState = {
    config,
    players: players.map((p) => ({ ...p, score: 0 })),
    round: -1,
    seekerOrder: order,
    phase: "hiding",
    decoys: {},
    hiders: [],
    guesses: [],
    rustles: [],
    hideEndsAt: 0,
    seekStartedAt: null,
    seekEndsAt: null,
    lastResult: null,
    history: [],
  };
  return startRound(base, 0, opts.rng, opts.now);
}

function startRound(g: GameState, round: number, rng: () => number, now: number): GameState {
  const seekerId = g.seekerOrder[round];
  return {
    ...g,
    round,
    phase: "hiding",
    decoys: makeDecoys(rng),
    hiders: g.players
      .filter((p) => p.id !== seekerId)
      .map((p) => ({
        id: p.id,
        spot: null,
        kind: null,
        found: false,
        foundAt: null,
        nextSneakAt: 0,
      })),
    guesses: [],
    rustles: [],
    hideEndsAt: now + g.config.hideMs,
    seekStartedAt: null,
    seekEndsAt: null,
    lastResult: null,
  };
}

export const seekerOf = (g: GameState) => g.seekerOrder[g.round];
export const totalRounds = (g: GameState) => g.seekerOrder.length;

// ---- what is where ---------------------------------------------------------

export function hiderAt(g: GameState, spot: number): Hider | undefined {
  return g.hiders.find((h) => h.spot === spot && !h.found);
}

/** Free for a hider: no decoy, no hider (found hiders have left). */
export function isFree(g: GameState, spot: number, except?: string): boolean {
  if (g.decoys[spot] !== undefined) return false;
  return !g.hiders.some((h) => h.id !== except && !h.found && h.spot === spot);
}

/** Every prop the seeker can see: decoys and hiders not yet found. */
export function visibleProps(g: GameState): { spot: number; kind: Kind }[] {
  const out: { spot: number; kind: Kind }[] = [];
  for (const [spot, kind] of Object.entries(g.decoys)) out.push({ spot: Number(spot), kind });
  for (const h of g.hiders)
    if (!h.found && h.spot !== null && h.kind) out.push({ spot: h.spot, kind: h.kind });
  return out.sort((a, b) => a.spot - b.spot);
}

function hider(g: GameState, id: string): Hider {
  const h = g.hiders.find((x) => x.id === id);
  if (!h) throw new RuleError("You're the seeker this round.");
  return h;
}

function checkDisguise(spot: unknown, kind: unknown): asserts spot is number {
  if (!isSpot(spot)) throw new RuleError("That isn't a place to hide.");
  if (!isKind(kind) || !kindsFor(SPOTS[spot].zone).includes(kind)) {
    throw new RuleError("That disguise doesn't fit there.");
  }
}

function withHider(g: GameState, id: string, change: Partial<Hider>): GameState {
  return { ...g, hiders: g.hiders.map((h) => (h.id === id ? { ...h, ...change } : h)) };
}

// ---- hiding ---------------------------------------------------------------

/** Pick (or change) where to hide and what to look like. */
export function hide(g: GameState, id: string, spot: unknown, kind: unknown): GameState {
  if (g.phase !== "hiding") throw new RuleError("Hiding time is over.");
  hider(g, id);
  checkDisguise(spot, kind);
  if (!isFree(g, spot, id)) throw new RuleError("Something is already there.");
  return withHider(g, id, { spot, kind: kind as Kind });
}

/** Hiding time is up: anyone who hasn't picked is put somewhere at random. */
export function beginSeeking(g: GameState, rng: () => number, now: number): GameState {
  if (g.phase !== "hiding") return g;
  let next = g;
  for (const h of g.hiders) {
    if (h.spot !== null) continue;
    const free = SPOTS.filter((s) => isFree(next, s.id));
    const spot = free[Math.floor(rng() * free.length)];
    const kind = pickWeighted(ZONE_KINDS[spot.zone], rng).kind;
    next = withHider(next, h.id, { spot: spot.id, kind });
  }
  return {
    ...next,
    phase: "seeking",
    seekStartedAt: now,
    seekEndsAt: now + g.config.seekMs,
    hiders: next.hiders.map((h) => ({ ...h, nextSneakAt: now + g.config.sneakCooldownMs })),
  };
}

// ---- seeking --------------------------------------------------------------

export function hidersLeft(g: GameState): number {
  return g.hiders.filter((h) => !h.found).length;
}

/** The seeker taps a prop. */
export function guess(g: GameState, seekerId: string, spot: unknown, now: number): GameState {
  if (g.phase !== "seeking") throw new RuleError("You can't guess right now.");
  if (seekerId !== seekerOf(g)) throw new RuleError("Only the seeker can guess.");
  if (!isSpot(spot)) throw new RuleError("Nothing there.");
  const h = hiderAt(g, spot);
  if (!h && g.decoys[spot] === undefined) throw new RuleError("Nothing there.");
  if (!h && g.guesses.some((x) => x.spot === spot && !x.hit))
    throw new RuleError("You already checked that one.");
  if (h) {
    const found = withHider(g, h.id, { found: true, foundAt: now });
    const next = { ...found, guesses: [...g.guesses, { spot, hit: true, at: now, foundId: h.id }] };
    return hidersLeft(next) === 0 ? endRound(next, now) : next;
  }
  const seekEndsAt = Math.max(now, (g.seekEndsAt ?? now) - g.config.penaltyMs);
  return {
    ...g,
    seekEndsAt,
    guesses: [...g.guesses, { spot, hit: false, at: now, foundId: null }],
  };
}

/** Can this hider sneak to that spot now? Returns a reason when not. */
export function sneakProblem(g: GameState, id: string, to: number, now: number): string | null {
  if (g.phase !== "seeking") return "You can only sneak while the seeker is looking.";
  const h = g.hiders.find((x) => x.id === id);
  if (!h) return "You're the seeker this round.";
  if (h.found) return "You've been found.";
  if (h.spot === null) return "You aren't hidden.";
  if (now < h.nextSneakAt) return "Stay still a little longer first.";
  if (!isFree(g, to)) return "Something is already there.";
  if (distance(h.spot, to) > g.config.sneakRange) return "That's too far to sneak.";
  return null;
}

/** A hider slips to a nearby empty place, maybe as something else. */
export function sneak(
  g: GameState,
  id: string,
  to: unknown,
  kind: unknown,
  now: number,
): GameState {
  checkDisguise(to, kind);
  const problem = sneakProblem(g, id, to, now);
  if (problem) throw new RuleError(problem);
  return withHider(g, id, {
    spot: to,
    kind: kind as Kind,
    nextSneakAt: now + g.config.sneakCooldownMs,
  });
}

/** A prop twitches: a hider breathing, or a pigeon being a pigeon. */
export function rustle(g: GameState, spot: number, now: number): GameState {
  if (g.phase !== "seeking") return g;
  const recent = g.rustles.filter((r) => now - r.at < RUSTLE_KEEP_MS);
  return { ...g, rustles: [...recent, { spot, at: now }] };
}

/** The clock ran out. */
export function timeUp(g: GameState, now: number): GameState {
  if (g.phase !== "seeking" || g.seekEndsAt === null || now < g.seekEndsAt) return g;
  return endRound(g, now);
}

export function endRound(g: GameState, now: number): GameState {
  if (g.phase !== "seeking") return g;
  const c = g.config;
  const seekerId = seekerOf(g);
  const start = g.seekStartedAt ?? now;
  const end = Math.min(now, g.seekEndsAt ?? now);
  const points: Record<string, number> = Object.fromEntries(g.players.map((p) => [p.id, 0]));
  const foundIds = g.hiders.filter((h) => h.found).map((h) => h.id);
  const allFound = foundIds.length === g.hiders.length;
  points[seekerId] = foundIds.length * c.findPoints;
  if (allFound) points[seekerId] += Math.floor(Math.max(0, (g.seekEndsAt ?? now) - now) / 2000);
  for (const h of g.hiders) {
    const hiddenUntil = h.found ? (h.foundAt ?? end) : end;
    points[h.id] = Math.floor(Math.max(0, hiddenUntil - start) / c.msPerHiderPoint);
    if (!h.found) points[h.id] += c.survivorBonus;
  }
  const result: RoundResult = {
    round: g.round,
    seekerId,
    foundIds,
    allFound,
    points,
    hiders: g.hiders
      .filter((h) => h.spot !== null && h.kind !== null)
      .map((h) => ({ id: h.id, spot: h.spot!, kind: h.kind!, found: h.found })),
  };
  return {
    ...g,
    phase: "roundOver",
    seekEndsAt: end,
    players: g.players.map((p) => ({ ...p, score: p.score + (points[p.id] ?? 0) })),
    lastResult: result,
    history: [...g.history, result],
  };
}

export function nextRound(g: GameState, rng: () => number, now: number): GameState {
  if (g.phase !== "roundOver") return g;
  if (g.round + 1 >= totalRounds(g)) return { ...g, phase: "finished" };
  return startRound(g, g.round + 1, rng, now);
}

/** Change a player's name and bot flag (someone took a bot's seat, or left). */
export function renamePlayer(g: GameState, id: string, name: string, isBot: boolean): GameState {
  return { ...g, players: g.players.map((p) => (p.id === id ? { ...p, name, isBot } : p)) };
}

// ---- end of game ------------------------------------------------------------

export function winners(g: GameState): Player[] {
  const best = Math.max(...g.players.map((p) => p.score));
  return g.players.filter((p) => p.score === best);
}

export interface GameSummary {
  rounds: number;
  standings: { playerId: string; name: string; isBot: boolean; points: number; place: number }[];
}

/** For the later coins / XP system. */
export function summarize(g: GameState): GameSummary {
  const sorted = [...g.players].sort((a, b) => b.score - a.score);
  return {
    rounds: g.history.length,
    standings: sorted.map((p) => ({
      playerId: p.id,
      name: p.name,
      isBot: p.isBot,
      points: p.score,
      place: sorted.findIndex((q) => q.score === p.score) + 1,
    })),
  };
}

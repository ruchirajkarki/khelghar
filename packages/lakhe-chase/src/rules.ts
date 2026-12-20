/**
 * Lakhe chase rules.
 *
 * One player starts each round as the Lakhe, the masked dancer of the
 * Indra Jatra festival. Everyone else is a kid in the festival streets. The
 * Lakhe chases; kids grab sweets and dodge through the lanes. A caught kid
 * puts on a mask and joins the Lakhe's side. The last kid standing wins the
 * round; if time runs out first, every kid still free wins it.
 *
 * This is a real-time game, so the state is a plain object that step()
 * moves forward in place, about 20 times a second. There is no I/O here:
 * the time comes in as `now` and randomness as `rng`, so the same inputs
 * always give the same game (the server is the authority online).
 */
import {
  DEFAULT_MAP,
  distanceField,
  type Grid,
  getGrid,
  isMapId,
  type MapId,
  TILE,
  tileCentre,
} from "./map";
import { clampStick, dist, moveBody } from "./physics";

export type Role = "kid" | "lakhe";
export type Phase = "ready" | "chase" | "roundOver" | "finished";

export const SWEET_KINDS = ["laddu", "jeri", "yomari", "peda"] as const;
export type SweetKind = (typeof SWEET_KINDS)[number];

// ---- host settings ------------------------------------------------------

export const ROUND_SECS = [60, 90, 120] as const;
export const LAKHE_COUNTS = [1, 2] as const;
export const ROUND_COUNTS = [1, 3, 5] as const;
export const TABLE_SIZES = [4, 6, 8] as const;

export interface Settings {
  map: MapId;
  /** Length of each chase. */
  roundSecs: (typeof ROUND_SECS)[number];
  /** How many Lakhes start each round. */
  lakhes: (typeof LAKHE_COUNTS)[number];
  /** Sweets on the streets (worth points, and they refill your dash). */
  sweets: boolean;
  rounds: (typeof ROUND_COUNTS)[number];
  /** Players at the table, people plus bots. */
  size: (typeof TABLE_SIZES)[number];
}

export const DEFAULT_SETTINGS: Settings = {
  map: DEFAULT_MAP,
  roundSecs: 90,
  lakhes: 1,
  sweets: true,
  rounds: 3,
  size: 6,
};

const pick = <T>(list: readonly T[], x: unknown, fallback: T): T =>
  (list as readonly unknown[]).includes(x) ? (x as T) : fallback;

/** Settings from untrusted input: anything not allowed keeps its old value. */
export function cleanSettings(raw: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    map: isMapId(r.map) ? r.map : base.map,
    roundSecs: pick(ROUND_SECS, r.roundSecs, base.roundSecs),
    lakhes: pick(LAKHE_COUNTS, r.lakhes, base.lakhes),
    sweets: typeof r.sweets === "boolean" ? r.sweets : base.sweets,
    rounds: pick(ROUND_COUNTS, r.rounds, base.rounds),
    size: pick(TABLE_SIZES, r.size, base.size),
  };
}

// ---- tuning -------------------------------------------------------------

export interface Config {
  /** Head start: kids may run, the Lakhe dances in place. */
  readyMs: number;
  /** Speeds in world units per second (a tile is 32). */
  kidSpeed: number;
  lakheSpeed: number;
  /** Kids who were caught and now wear a mask. */
  joinedSpeed: number;
  kidRadius: number;
  lakheRadius: number;
  /** A catch happens when bodies come within this much of touching. */
  reach: number;
  dashBoost: number;
  dashMs: number;
  kidDashCooldownMs: number;
  lakheDashCooldownMs: number;
  /** A caught kid stands still this long while the mask goes on. */
  maskOnMs: number;
  sweetEveryMs: number;
  /** Sweets on the map at once, per player. */
  sweetsPerPlayer: number;
  sweetReach: number;
  sweetPoints: number;
  catchPoints: number;
  /** A kid scores a point for every this many ms free during the chase. */
  msPerFreePoint: number;
  lastKidBonus: number;
  timeUpBonus: number;
  /** Ms of chase per second of the round-time setting (tests shorten it). */
  chaseMsPerSec: number;
}

export const DEFAULT_CONFIG: Config = {
  readyMs: 3_000,
  kidSpeed: 135,
  lakheSpeed: 146,
  joinedSpeed: 135,
  kidRadius: 9,
  lakheRadius: 11,
  reach: 5,
  dashBoost: 1.8,
  dashMs: 450,
  kidDashCooldownMs: 5_000,
  lakheDashCooldownMs: 6_500,
  maskOnMs: 1_500,
  sweetEveryMs: 2_500,
  sweetsPerPlayer: 1,
  sweetReach: 14,
  sweetPoints: 10,
  catchPoints: 25,
  msPerFreePoint: 1_000,
  lastKidBonus: 50,
  timeUpBonus: 30,
  chaseMsPerSec: 1000,
};

// ---- state --------------------------------------------------------------

export interface Runner {
  /** Seat number as a string ("0" to "7"). */
  id: string;
  name: string;
  isBot: boolean;
  /** Points over the whole game. */
  score: number;
  role: Role;
  /** Started this round as a Lakhe (not a caught kid). */
  starter: boolean;
  x: number;
  y: number;
  /** Facing, in radians. */
  face: number;
  /** Where the stick points (length 0 to 1). */
  stickX: number;
  stickY: number;
  /** Can't move before this time (the mask going on). */
  frozenUntil: number;
  dashUntil: number;
  dashReadyAt: number;
  caughtAt: number | null;
  caughtBy: string | null;
  /** This round. */
  sweets: number;
  catches: number;
}

export interface Sweet {
  id: number;
  x: number;
  y: number;
  kind: SweetKind;
}

export type GameEvent =
  | { kind: "go" }
  | { kind: "catch"; by: string; who: string; x: number; y: number }
  | { kind: "sweet"; who: string; sweet: SweetKind; x: number; y: number }
  | { kind: "dash"; who: string }
  | { kind: "end" };

export type EndReason = "lastKid" | "allCaught" | "time";

export interface RoundResult {
  round: number;
  reason: EndReason;
  /** Who won the round: the last kid, or every kid still free at time-up. */
  winners: string[];
  /** Who started as the Lakhe. */
  starters: string[];
  /** Points each player made this round, and how. */
  lines: {
    id: string;
    points: number;
    free: number;
    sweets: number;
    catches: number;
    bonus: number;
    caught: boolean;
  }[];
}

export interface GameState {
  settings: Settings;
  config: Config;
  phase: Phase;
  /** 0-based. */
  round: number;
  /** Shuffled seats; round r's Lakhes are the next `lakhes` in this list. */
  lakheOrder: string[];
  runners: Runner[];
  sweets: Sweet[];
  nextSweetId: number;
  nextSweetAt: number;
  readyEndsAt: number;
  chaseStartedAt: number;
  chaseEndsAt: number;
  /** Time of the last step. */
  now: number;
  /** Things that happened since the last drainEvents(). */
  events: GameEvent[];
  lastResult: RoundResult | null;
  history: RoundResult[];
}

export class RuleError extends Error {}

export interface NewPlayer {
  id: string;
  name: string;
  isBot: boolean;
}

export const MIN_PLAYERS = 3;

// ---- small helpers ------------------------------------------------------

export const gridOf = (g: GameState): Grid => getGrid(g.settings.map);

export const runnerOf = (g: GameState, id: string) => g.runners.find((r) => r.id === id);

export const kidsFree = (g: GameState) => g.runners.filter((r) => r.role === "kid");

/** How many Lakhes start each round: two only with 5 or more players. */
export function lakheCount(settings: Settings, players: number) {
  return players >= 5 ? settings.lakhes : 1;
}

export function radiusOf(r: Runner, c: Config) {
  return r.role === "lakhe" ? c.lakheRadius : c.kidRadius;
}

/** Can this runner move right now? */
export function canMove(g: GameState, r: Runner, now: number) {
  if (g.phase === "ready") return r.role === "kid";
  if (g.phase !== "chase") return false;
  return now >= r.frozenUntil;
}

/** Top speed right now, in units per second. */
export function speedOf(r: Runner, c: Config, now: number) {
  const base = r.role === "kid" ? c.kidSpeed : r.starter ? c.lakheSpeed : c.joinedSpeed;
  return now < r.dashUntil ? base * c.dashBoost : base;
}

export function dashCooldown(r: Runner, c: Config) {
  return r.role === "kid" ? c.kidDashCooldownMs : c.lakheDashCooldownMs;
}

function shuffle<T>(list: T[], rng: () => number) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ---- making a game ------------------------------------------------------

export function createGame(
  players: readonly NewPlayer[],
  opts: { settings?: Partial<Settings>; config?: Partial<Config>; rng: () => number; now: number },
): GameState {
  if (players.length < MIN_PLAYERS)
    throw new RuleError(`Lakhe chase needs at least ${MIN_PLAYERS} players.`);
  const settings = cleanSettings(opts.settings ?? {});
  const config = { ...DEFAULT_CONFIG, ...opts.config };
  const g: GameState = {
    settings,
    config,
    phase: "ready",
    round: 0,
    lakheOrder: shuffle(
      players.map((p) => p.id),
      opts.rng,
    ),
    runners: players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      score: 0,
      role: "kid",
      starter: false,
      x: 0,
      y: 0,
      face: 0,
      stickX: 0,
      stickY: 0,
      frozenUntil: 0,
      dashUntil: 0,
      dashReadyAt: 0,
      caughtAt: null,
      caughtBy: null,
      sweets: 0,
      catches: 0,
    })),
    sweets: [],
    nextSweetId: 1,
    nextSweetAt: 0,
    readyEndsAt: 0,
    chaseStartedAt: 0,
    chaseEndsAt: 0,
    now: opts.now,
    events: [],
    lastResult: null,
    history: [],
  };
  startRound(g, opts.rng, opts.now);
  return g;
}

/** Who starts round `round` as the Lakhe. */
export function startersFor(g: GameState, round: number): string[] {
  const n = lakheCount(g.settings, g.runners.length);
  const order = g.lakheOrder;
  const out: string[] = [];
  for (let i = 0; out.length < n && i < order.length; i++) {
    const id = order[(round * n + i) % order.length]!;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Spread-out start tiles for the kids, far from the Lakhe. */
function kidStarts(grid: Grid, count: number, rng: () => number): number[] {
  const fromLakhe = distanceField(grid, [grid.lakheStart]);
  let far = grid.open.filter((i) => fromLakhe[i]! >= 9 && grid.cells[i] !== "a");
  if (far.length < count) far = grid.open.filter((i) => fromLakhe[i]! >= 4);
  const chosen: number[] = [];
  const pos = (i: number) => tileCentre(grid, i);
  while (chosen.length < count && far.length) {
    if (!chosen.length) {
      chosen.push(far[Math.floor(rng() * far.length)]!);
      continue;
    }
    let best = far[0]!;
    let bestScore = -Infinity;
    for (const i of far) {
      if (chosen.includes(i)) continue;
      const p = pos(i);
      const near = Math.min(...chosen.map((c) => dist(p, pos(c))));
      const score = near + rng() * TILE * 2;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    chosen.push(best);
  }
  return chosen;
}

function lakheStarts(grid: Grid, count: number): number[] {
  const d = distanceField(grid, [grid.lakheStart]);
  const out = [grid.lakheStart];
  const byDist = grid.open.slice().sort((a, b) => d[a]! - d[b]! || a - b);
  for (const i of byDist) {
    if (out.length >= count) break;
    if (d[i]! >= 3 * out.length) out.push(i);
  }
  return out;
}

export function startRound(g: GameState, rng: () => number, now: number) {
  const grid = gridOf(g);
  const starters = startersFor(g, g.round);
  const lakheTiles = lakheStarts(grid, starters.length);
  const kids = g.runners.filter((r) => !starters.includes(r.id));
  const kidTiles = kidStarts(grid, kids.length, rng);
  for (const r of g.runners) {
    const starter = starters.includes(r.id);
    const tile = starter
      ? lakheTiles[starters.indexOf(r.id)]!
      : (kidTiles[kids.indexOf(r)] ?? grid.open[0]!);
    const p = tileCentre(grid, tile);
    Object.assign(r, {
      role: starter ? "lakhe" : "kid",
      starter,
      x: p.x,
      y: p.y,
      face: Math.PI / 2,
      stickX: 0,
      stickY: 0,
      frozenUntil: 0,
      dashUntil: 0,
      dashReadyAt: 0,
      caughtAt: null,
      caughtBy: null,
      sweets: 0,
      catches: 0,
    } satisfies Partial<Runner>);
  }
  g.sweets = [];
  g.phase = "ready";
  g.readyEndsAt = now + g.config.readyMs;
  g.chaseStartedAt = g.readyEndsAt;
  g.chaseEndsAt = g.readyEndsAt + g.settings.roundSecs * g.config.chaseMsPerSec;
  g.nextSweetAt = g.readyEndsAt;
  g.now = now;
  if (g.settings.sweets) {
    // A few sweets are out from the start.
    const first = Math.ceil(maxSweets(g) / 2);
    for (let i = 0; i < first; i++) spawnSweet(g, rng);
  }
}

// ---- input --------------------------------------------------------------

/** Point a runner's stick (from a joystick or the keys). */
export function setStick(g: GameState, id: string, x: unknown, y: unknown) {
  const r = runnerOf(g, id);
  if (!r) return;
  const s = clampStick(x, y);
  r.stickX = s.x;
  r.stickY = s.y;
}

/** Why a dash isn't possible right now, or null. */
export function dashProblem(g: GameState, id: string, now: number): string | null {
  const r = runnerOf(g, id);
  if (!r) return "You're not in this game.";
  if (!canMove(g, r, now)) return "You can't dash right now.";
  if (now < r.dashReadyAt) return "Your dash isn't ready yet.";
  return null;
}

export function dash(g: GameState, id: string, now: number): boolean {
  if (dashProblem(g, id, now)) return false;
  const r = runnerOf(g, id)!;
  r.dashUntil = now + g.config.dashMs;
  r.dashReadyAt = now + dashCooldown(r, g.config);
  g.events.push({ kind: "dash", who: id });
  return true;
}

// ---- the clock ----------------------------------------------------------

export function maxSweets(g: GameState) {
  return g.settings.sweets
    ? Math.max(3, Math.round(g.runners.length * g.config.sweetsPerPlayer))
    : 0;
}

function spawnSweet(g: GameState, rng: () => number) {
  const grid = gridOf(g);
  for (let tries = 0; tries < 25; tries++) {
    const tile = grid.open[Math.floor(rng() * grid.open.length)]!;
    const p = tileCentre(grid, tile);
    const crowded =
      g.runners.some((r) => dist(r, p) < TILE * 3) || g.sweets.some((s) => dist(s, p) < TILE * 2);
    if (crowded) continue;
    g.sweets.push({
      id: g.nextSweetId++,
      x: p.x,
      y: p.y,
      kind: SWEET_KINDS[Math.floor(rng() * SWEET_KINDS.length)]!,
    });
    return;
  }
}

function moveRunner(g: GameState, grid: Grid, r: Runner, dt: number, now: number) {
  if (!canMove(g, r, now)) return;
  if (r.stickX === 0 && r.stickY === 0) return;
  const speed = speedOf(r, g.config, now);
  const p = moveBody(grid, r, r.stickX * speed, r.stickY * speed, dt, radiusOf(r, g.config));
  r.x = p.x;
  r.y = p.y;
  r.face = Math.atan2(r.stickY, r.stickX);
}

/**
 * Move the game forward to `now`: running, catches, sweets, the end of the
 * head start and the end of the chase.
 */
export function step(g: GameState, now: number, rng: () => number) {
  if (g.phase === "roundOver" || g.phase === "finished") {
    g.now = now;
    return;
  }
  const dt = Math.max(0, Math.min(120, now - g.now));
  g.now = now;
  const grid = gridOf(g);
  const c = g.config;

  for (const r of g.runners) moveRunner(g, grid, r, dt, now);

  if (g.phase === "ready") {
    if (now >= g.readyEndsAt) {
      g.phase = "chase";
      g.chaseStartedAt = g.readyEndsAt;
      g.events.push({ kind: "go" });
    }
    return;
  }

  // Catches: an active Lakhe touching a kid.
  const caughtNow: string[] = [];
  for (const l of g.runners) {
    if (l.role !== "lakhe" || now < l.frozenUntil) continue;
    for (const k of g.runners) {
      if (k.role !== "kid") continue;
      if (dist(l, k) > c.lakheRadius + c.kidRadius + c.reach) continue;
      k.role = "lakhe";
      k.caughtAt = now;
      k.caughtBy = l.id;
      k.frozenUntil = now + c.maskOnMs;
      k.dashUntil = 0;
      k.dashReadyAt = now + c.maskOnMs;
      l.catches += 1;
      l.score += c.catchPoints;
      caughtNow.push(k.id);
      g.events.push({ kind: "catch", by: l.id, who: k.id, x: k.x, y: k.y });
    }
  }

  // Sweets: kids pick them up.
  if (g.settings.sweets) {
    for (const k of g.runners) {
      if (k.role !== "kid") continue;
      const s = g.sweets.find((s) => dist(s, k) <= c.sweetReach + c.kidRadius);
      if (!s) continue;
      g.sweets = g.sweets.filter((o) => o !== s);
      k.sweets += 1;
      k.score += c.sweetPoints;
      k.dashReadyAt = Math.min(k.dashReadyAt, now);
      g.events.push({ kind: "sweet", who: k.id, sweet: s.kind, x: s.x, y: s.y });
    }
    if (now >= g.nextSweetAt) {
      if (g.sweets.length < maxSweets(g)) spawnSweet(g, rng);
      g.nextSweetAt = now + c.sweetEveryMs;
    }
  }

  const free = kidsFree(g);
  if (free.length === 1) return endRound(g, now, "lastKid");
  if (free.length === 0) return endRound(g, now, "allCaught", caughtNow);
  if (now >= g.chaseEndsAt) return endRound(g, now, "time");
}

/** Score the round and stop the chase. */
export function endRound(g: GameState, now: number, reason: EndReason, lastCaught: string[] = []) {
  if (g.phase !== "chase" && g.phase !== "ready") return;
  const c = g.config;
  const endAt = Math.min(now, g.chaseEndsAt);
  const free = kidsFree(g).map((r) => r.id);
  const winners = reason === "allCaught" ? lastCaught : free;
  const bonus =
    reason === "lastKid" ? c.lastKidBonus : reason === "time" ? c.timeUpBonus : c.lastKidBonus;
  const lines: RoundResult["lines"] = [];
  for (const r of g.runners) {
    let freePts = 0;
    if (!r.starter) {
      const until = r.caughtAt ?? endAt;
      freePts = Math.floor(Math.max(0, until - g.chaseStartedAt) / c.msPerFreePoint);
    }
    const b = winners.includes(r.id) ? bonus : 0;
    r.score += freePts + b;
    lines.push({
      id: r.id,
      points: freePts + b + r.sweets * c.sweetPoints + r.catches * c.catchPoints,
      free: freePts,
      sweets: r.sweets,
      catches: r.catches,
      bonus: b,
      caught: r.caughtAt !== null,
    });
    r.stickX = r.stickY = 0;
  }
  const result: RoundResult = {
    round: g.round,
    reason,
    winners,
    starters: g.runners.filter((r) => r.starter).map((r) => r.id),
    lines,
  };
  g.lastResult = result;
  g.history.push(result);
  g.phase = "roundOver";
  g.events.push({ kind: "end" });
}

/** Start the next round, or finish the game after the last one. */
export function nextRound(g: GameState, rng: () => number, now: number) {
  if (g.phase !== "roundOver") return;
  if (g.round + 1 >= g.settings.rounds) {
    g.phase = "finished";
    g.now = now;
    return;
  }
  g.round += 1;
  startRound(g, rng, now);
}

export function drainEvents(g: GameState): GameEvent[] {
  const out = g.events;
  g.events = [];
  return out;
}

// ---- results ------------------------------------------------------------

export function winners(g: GameState): string[] {
  const best = Math.max(...g.runners.map((r) => r.score));
  return g.runners.filter((r) => r.score === best).map((r) => r.id);
}

export interface Standing {
  playerId: string;
  name: string;
  isBot: boolean;
  points: number;
  /** 1 for the winner(s); ties share a place. */
  place: number;
}

export interface GameSummary {
  rounds: number;
  standings: Standing[];
}

/** Final standings, for the screen and the later coins / XP system. */
export function summarize(g: GameState): GameSummary {
  const sorted = g.runners.slice().sort((a, b) => b.score - a.score || Number(a.id) - Number(b.id));
  const standings: Standing[] = [];
  sorted.forEach((r, i) => {
    const prev = standings[i - 1];
    const place = prev && prev.points === r.score ? prev.place : i + 1;
    standings.push({ playerId: r.id, name: r.name, isBot: r.isBot, points: r.score, place });
  });
  return { rounds: g.history.length, standings };
}

/** A person takes a bot's place (or a bot takes over for someone who left). */
export function renamePlayer(g: GameState, id: string, name: string, isBot: boolean) {
  const r = runnerOf(g, id);
  if (!r) return;
  r.name = name;
  r.isBot = isBot;
  r.stickX = r.stickY = 0;
}

/**
 * Holi colour battle: the match simulation.
 *
 * Two teams run around the square throwing colour balloons and spraying
 * pichkaris (water guns). Every splash paints the ground. When the clock
 * runs out, the team whose colour covers more of the square wins.
 * Getting soaked makes you dizzy for a few seconds: slow, wobbly and unable
 * to throw. Nobody gets hurt; it's colour, not damage.
 *
 * The server runs this at a fixed tick (TICK_MS). step() advances one tick
 * in place, deterministically for a given rng. No rendering, no network.
 * Browsers call movePlayer() to predict their own runner between updates.
 */
import {
  ARENA_H,
  ARENA_W,
  CELL,
  collide,
  GRID_H,
  GRID_W,
  inSpout,
  insideObstacle,
  PAINTABLE,
  PAINTABLE_COUNT,
  spawnPoint,
} from "./arena";

export type Team = 0 | 1;

export const TICK_MS = 50;
export const DT = TICK_MS / 1000;

export const RULES = {
  /** Match length in seconds. */
  matchSeconds: 180,
  /** "3, 2, 1, Holi!" before the clock starts. */
  countdownSeconds: 3,
  runnerRadius: 0.55,
  speed: 6.5,
  /** Speed while dizzy, as a share of normal. */
  dizzySpeed: 0.35,
  tankMax: 100,
  /** Pichkari: one squirt every gunEvery seconds while the trigger is held. */
  gunEvery: 0.1,
  gunCost: 3.5,
  dropSpeed: 16,
  dropRange: 7,
  dropSoak: 22,
  dropSplat: 0.85,
  dropTrail: 0.4,
  /** Balloon: lobbed over everything, bursts where it lands. */
  balloonCost: 34,
  balloonCooldown: 0.8,
  balloonRange: 9,
  balloonSplat: 2.1,
  balloonDizzyRadius: 1.5,
  balloonSoakRadius: 2.5,
  balloonSoak: 45,
  /** Refill per second: on your colour, elsewhere, at a stone spout. */
  refillOwn: 28,
  refillOther: 10,
  refillSpout: 90,
  /** No refilling until this long after your last squirt. */
  refillDelay: 0.35,
  /** Soak at 100 makes you dizzy; it drains when you're left alone. */
  soakMax: 100,
  soakDrain: 14,
  soakDrainDelay: 1,
  dizzySeconds: 2.5,
  /** After the dizziness wears off, you can't be soaked for a moment. */
  immuneSeconds: 1.5,
} as const;

export interface Input {
  /** Increases with every input a browser sends; the server echoes the last one it used. */
  seq: number;
  /** Move direction; length up to 1. */
  mx: number;
  my: number;
  /** Aim direction (any length; normalised here). */
  ax: number;
  ay: number;
  /** Pichkari trigger held. */
  fire: boolean;
  /** Throw a balloon at this spot (clamped to range), once. */
  throwAt: { x: number; y: number } | null;
}

export const IDLE: Input = { seq: 0, mx: 0, my: 0, ax: 1, ay: 0, fire: false, throwAt: null };

export interface Runner {
  id: number;
  team: Team;
  name: string;
  x: number;
  y: number;
  /** Unit aim direction. */
  ax: number;
  ay: number;
  /** Last move direction, for drawing the runner facing that way. */
  mx: number;
  my: number;
  water: number;
  soak: number;
  /** Seconds of dizziness left. */
  dizzy: number;
  immune: number;
  gunCooldown: number;
  balloonCooldown: number;
  /** Seconds since the last squirt or throw (for refilling). */
  sinceShot: number;
  /** Seconds since this runner was last splashed (for drying off). */
  sinceHit: number;
  /** Seq of the last input used. */
  lastSeq: number;
  /** Drift direction while dizzy, in radians. */
  wobble: number;
  stats: { thrown: number; dizzied: number; timesDizzy: number };
}

export interface Drop {
  kind: "drop";
  id: number;
  team: Team;
  owner: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds left before it falls to the ground. */
  life: number;
}

export interface Balloon {
  kind: "balloon";
  id: number;
  team: Team;
  owner: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  /** Seconds in the air so far, and the whole flight. */
  t: number;
  flight: number;
}

export type Projectile = Drop | Balloon;

/** Paint grid value for unpainted ground. */
export const BARE = 255;

export type MatchEvent =
  | { type: "splat"; x: number; y: number; r: number; team: Team }
  | { type: "pop"; x: number; y: number; team: Team; big: boolean }
  | { type: "soaked"; id: number; by: number }
  | { type: "dizzy"; id: number; by: number }
  | { type: "squirt"; id: number }
  | { type: "throw"; id: number };

export interface MatchState {
  tick: number;
  phase: "countdown" | "playing" | "over";
  /** Seconds left in the current phase. */
  clock: number;
  /** How long the match runs once the countdown ends. */
  matchSeconds: number;
  /** GRID_W * GRID_H cells: 0 or 1 for a team's colour, BARE for none. */
  grid: Uint8Array;
  /** Painted cells per team. */
  counts: [number, number];
  runners: Runner[];
  projectiles: Projectile[];
  nextId: number;
  /** What happened during the last step (splats, pops, dizzy...). */
  events: MatchEvent[];
}

export interface Entrant {
  id: number;
  team: Team;
  name: string;
}

export function createMatch(
  entrants: Entrant[],
  opts: { matchSeconds?: number; countdown?: boolean } = {},
): MatchState {
  const perTeam: [number, number] = [0, 0];
  const size = Math.max(
    1,
    entrants.filter((e) => e.team === 0).length,
    entrants.filter((e) => e.team === 1).length,
  );
  const runners = entrants.map((e) => {
    const slot = perTeam[e.team]++;
    const at = spawnPoint(e.team, slot, size);
    const r: Runner = {
      id: e.id,
      team: e.team,
      name: e.name,
      x: at.x,
      y: at.y,
      ax: e.team === 0 ? 1 : -1,
      ay: 0,
      mx: e.team === 0 ? 1 : -1,
      my: 0,
      water: RULES.tankMax,
      soak: 0,
      dizzy: 0,
      immune: 0,
      gunCooldown: 0,
      balloonCooldown: 0,
      sinceShot: 99,
      sinceHit: 99,
      lastSeq: 0,
      wobble: 0,
      stats: { thrown: 0, dizzied: 0, timesDizzy: 0 },
    };
    return r;
  });
  const grid = new Uint8Array(GRID_W * GRID_H).fill(BARE);
  const countdown = opts.countdown ?? true;
  const matchSeconds = opts.matchSeconds ?? RULES.matchSeconds;
  return {
    tick: 0,
    phase: countdown ? "countdown" : "playing",
    clock: countdown ? RULES.countdownSeconds : matchSeconds,
    matchSeconds,
    grid,
    counts: [0, 0],
    runners,
    projectiles: [],
    nextId: 1,
    events: [],
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Normalise a direction; returns [0,0] for a zero vector. Length capped at 1. */
export function clampDir(x: number, y: number, cap = 1): [number, number] {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return [0, 0];
  const len = Math.hypot(x, y);
  if (len < 1e-6) return [0, 0];
  const k = len > cap ? cap / len : 1;
  return [x * k, y * k];
}

/** Clean up an input that came over the network. */
export function sanitizeInput(raw: unknown): Input | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const seq = Math.floor(num(r.seq));
  if (seq < 0) return null;
  const [mx, my] = clampDir(num(r.mx), num(r.my));
  let throwAt: Input["throwAt"] = null;
  const t = r.throwAt as Record<string, unknown> | null | undefined;
  if (t && typeof t === "object") {
    throwAt = {
      x: Math.max(0, Math.min(ARENA_W, num(t.x))),
      y: Math.max(0, Math.min(ARENA_H, num(t.y))),
    };
  }
  return { seq, mx, my, ax: num(r.ax), ay: num(r.ay), fire: r.fire === true, throwAt };
}

/**
 * Move one runner for one tick by its move direction. Used by the server and
 * by browsers to predict their own runner, so it must stay deterministic.
 */
export function movePlayer(
  x: number,
  y: number,
  mx: number,
  my: number,
  speedShare = 1,
): { x: number; y: number } {
  const [dx, dy] = clampDir(mx, my);
  const step = RULES.speed * speedShare * DT;
  return collide(x + dx * step, y + dy * step, RULES.runnerRadius);
}

/** Paint a disk; returns how many cells changed hands. */
export function paint(
  state: Pick<MatchState, "grid" | "counts">,
  x: number,
  y: number,
  r: number,
  team: Team,
): number {
  const { grid, counts } = state;
  const gx0 = Math.max(0, Math.floor((x - r) / CELL));
  const gx1 = Math.min(GRID_W - 1, Math.floor((x + r) / CELL));
  const gy0 = Math.max(0, Math.floor((y - r) / CELL));
  const gy1 = Math.min(GRID_H - 1, Math.floor((y + r) / CELL));
  const r2 = r * r;
  let changed = 0;
  for (let gy = gy0; gy <= gy1; gy++) {
    const cy = (gy + 0.5) * CELL - y;
    for (let gx = gx0; gx <= gx1; gx++) {
      const cx = (gx + 0.5) * CELL - x;
      if (cx * cx + cy * cy > r2) continue;
      const i = gy * GRID_W + gx;
      if (!PAINTABLE[i]) continue;
      const was = grid[i];
      if (was === team) continue;
      if (was !== BARE) counts[was as Team]--;
      grid[i] = team;
      counts[team]++;
      changed++;
    }
  }
  return changed;
}

/** Apply a splat and record it, so browsers can paint the same thing. */
function splat(state: MatchState, x: number, y: number, r: number, team: Team) {
  const e = { type: "splat" as const, x: round2(x), y: round2(y), r, team };
  paint(state, e.x, e.y, e.r, team);
  state.events.push(e);
}

export function cellAt(grid: Uint8Array, x: number, y: number): number {
  const gx = Math.floor(x / CELL),
    gy = Math.floor(y / CELL);
  if (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H) return BARE;
  return grid[gy * GRID_W + gx];
}

/** Share of the paintable square each team covers, 0..1. */
export function coverage(state: Pick<MatchState, "counts">): [number, number] {
  return [state.counts[0] / PAINTABLE_COUNT, state.counts[1] / PAINTABLE_COUNT];
}

/** null while playing; the winning team, or "draw", when over. */
export function winner(state: MatchState): Team | "draw" | null {
  if (state.phase !== "over") return null;
  if (state.counts[0] === state.counts[1]) return "draw";
  return state.counts[0] > state.counts[1] ? 0 : 1;
}

function soakRunner(state: MatchState, target: Runner, amount: number, by: Runner | undefined) {
  if (target.dizzy > 0 || target.immune > 0) return;
  target.soak = Math.min(RULES.soakMax, target.soak + amount);
  target.sinceHit = 0;
  const byId = by?.id ?? -1;
  if (target.soak >= RULES.soakMax) {
    target.soak = 0;
    target.dizzy = RULES.dizzySeconds;
    target.stats.timesDizzy++;
    if (by) by.stats.dizzied++;
    state.events.push({ type: "dizzy", id: target.id, by: byId });
  } else {
    state.events.push({ type: "soaked", id: target.id, by: byId });
  }
}

/**
 * Advance the match by one tick. inputs maps runner id to the input to use
 * this tick (missing: stand still, hold nothing). Mutates state in place.
 */
export function step(
  state: MatchState,
  inputs: ReadonlyMap<number, Input>,
  rng: () => number = Math.random,
): MatchState {
  state.events = [];
  state.tick++;
  if (state.phase === "over") return state;
  if (state.phase === "countdown") {
    // Runners may turn to aim, but nobody moves or throws yet.
    for (const r of state.runners) {
      const inp = inputs.get(r.id);
      if (inp) {
        aimAt(r, inp);
        r.lastSeq = Math.max(r.lastSeq, inp.seq);
      }
    }
    state.clock = round2(state.clock - DT);
    if (state.clock <= 1e-6) {
      state.phase = "playing";
      state.clock = state.matchSeconds;
    }
    return state;
  }

  const byId = new Map(state.runners.map((r) => [r.id, r]));

  for (const r of state.runners) {
    const inp = inputs.get(r.id) ?? { ...IDLE, seq: r.lastSeq, ax: r.ax, ay: r.ay };
    r.lastSeq = Math.max(r.lastSeq, inp.seq);
    aimAt(r, inp);

    // Timers.
    r.gunCooldown = Math.max(0, r.gunCooldown - DT);
    r.balloonCooldown = Math.max(0, r.balloonCooldown - DT);
    r.sinceShot += DT;
    r.sinceHit += DT;
    if (r.dizzy > 0) {
      r.dizzy = Math.max(0, r.dizzy - DT);
      if (r.dizzy === 0) r.immune = RULES.immuneSeconds;
    } else if (r.immune > 0) {
      r.immune = Math.max(0, r.immune - DT);
    }
    if (r.sinceHit > RULES.soakDrainDelay) r.soak = Math.max(0, r.soak - RULES.soakDrain * DT);

    // Moving. Dizzy runners drift and stagger.
    let [mx, my] = clampDir(inp.mx, inp.my);
    let share = 1;
    if (r.dizzy > 0) {
      r.wobble += (rng() - 0.5) * 1.6;
      mx = mx * 0.6 + Math.cos(r.wobble) * 0.6;
      my = my * 0.6 + Math.sin(r.wobble) * 0.6;
      share = RULES.dizzySpeed;
    }
    const moved = movePlayer(r.x, r.y, mx, my, share);
    r.x = moved.x;
    r.y = moved.y;
    if (Math.hypot(inp.mx, inp.my) > 0.1) {
      [r.mx, r.my] = clampDir(inp.mx, inp.my);
    }

    if (r.dizzy > 0) continue;

    // Pichkari.
    if (inp.fire && r.gunCooldown === 0 && r.water >= RULES.gunCost) {
      r.water -= RULES.gunCost;
      r.gunCooldown = RULES.gunEvery;
      r.sinceShot = 0;
      const spread = (rng() - 0.5) * 0.16;
      const c = Math.cos(spread),
        s = Math.sin(spread);
      const dx = r.ax * c - r.ay * s,
        dy = r.ax * s + r.ay * c;
      state.projectiles.push({
        kind: "drop",
        id: state.nextId++,
        team: r.team,
        owner: r.id,
        x: r.x + dx * (RULES.runnerRadius + 0.2),
        y: r.y + dy * (RULES.runnerRadius + 0.2),
        vx: dx * RULES.dropSpeed,
        vy: dy * RULES.dropSpeed,
        life: RULES.dropRange / RULES.dropSpeed,
      });
      state.events.push({ type: "squirt", id: r.id });
    }

    // Balloon.
    if (inp.throwAt && r.balloonCooldown === 0 && r.water >= RULES.balloonCost) {
      let tx = inp.throwAt.x - r.x,
        ty = inp.throwAt.y - r.y;
      const d = Math.hypot(tx, ty);
      if (d > RULES.balloonRange) {
        tx *= RULES.balloonRange / d;
        ty *= RULES.balloonRange / d;
      }
      const dist = Math.min(d, RULES.balloonRange);
      r.water -= RULES.balloonCost;
      r.balloonCooldown = RULES.balloonCooldown;
      r.sinceShot = 0;
      r.stats.thrown++;
      state.projectiles.push({
        kind: "balloon",
        id: state.nextId++,
        team: r.team,
        owner: r.id,
        sx: r.x,
        sy: r.y,
        tx: round2(Math.max(0, Math.min(ARENA_W, r.x + tx))),
        ty: round2(Math.max(0, Math.min(ARENA_H, r.y + ty))),
        t: 0,
        flight: round2(0.3 + dist / 15),
      });
      state.events.push({ type: "throw", id: r.id });
    }
  }

  // Projectiles.
  const keep: Projectile[] = [];
  for (const p of state.projectiles) {
    if (p.kind === "drop") {
      const nx = p.x + p.vx * DT,
        ny = p.y + p.vy * DT;
      p.life -= DT;
      if (insideObstacle(nx, ny) || nx < 0 || ny < 0 || nx > ARENA_W || ny > ARENA_H) {
        splat(state, p.x, p.y, RULES.dropSplat, p.team);
        continue;
      }
      const hit = state.runners.find(
        (r) => r.team !== p.team && Math.hypot(r.x - nx, r.y - ny) < RULES.runnerRadius + 0.25,
      );
      if (hit) {
        splat(state, nx, ny, RULES.dropSplat, p.team);
        soakRunner(state, hit, RULES.dropSoak, byId.get(p.owner));
        continue;
      }
      p.x = nx;
      p.y = ny;
      if (p.life <= 0) {
        splat(state, p.x, p.y, RULES.dropSplat, p.team);
        continue;
      }
      // A thin trail of colour where the stream passes.
      if (state.tick % 2 === 0) splat(state, p.x, p.y, RULES.dropTrail, p.team);
      keep.push(p);
    } else {
      p.t = round2(p.t + DT);
      if (p.t + 1e-6 < p.flight) {
        keep.push(p);
        continue;
      }
      splat(state, p.tx, p.ty, RULES.balloonSplat, p.team);
      state.events.push({ type: "pop", x: p.tx, y: p.ty, team: p.team, big: true });
      const thrower = byId.get(p.owner);
      for (const r of state.runners) {
        if (r.team === p.team) continue;
        const d = Math.hypot(r.x - p.tx, r.y - p.ty);
        if (d < RULES.balloonDizzyRadius) soakRunner(state, r, RULES.soakMax, thrower);
        else if (d < RULES.balloonSoakRadius) soakRunner(state, r, RULES.balloonSoak, thrower);
      }
    }
  }
  state.projectiles = keep;

  // Refill tanks (after shooting, so this tick's squirt counts).
  for (const r of state.runners) {
    if (r.sinceShot < RULES.refillDelay) continue;
    const rate = inSpout(r.x, r.y)
      ? RULES.refillSpout
      : cellAt(state.grid, r.x, r.y) === r.team
        ? RULES.refillOwn
        : RULES.refillOther;
    r.water = Math.min(RULES.tankMax, r.water + rate * DT);
  }

  state.clock = round2(state.clock - DT);
  if (state.clock <= 1e-6) {
    state.clock = 0;
    state.phase = "over";
  }
  return state;
}

function aimAt(r: Runner, inp: Input) {
  const [ax, ay] = clampDir(inp.ax, inp.ay, 1e9);
  const len = Math.hypot(ax, ay);
  if (len > 1e-6) {
    r.ax = ax / len;
    r.ay = ay / len;
  }
}

/** Grid as text (one character per cell), for sending the whole square at once. */
export function encodeGrid(grid: Uint8Array): string {
  let out = "";
  for (let i = 0; i < grid.length; i++) out += grid[i] === BARE ? "." : grid[i] === 0 ? "a" : "b";
  return out;
}

export function decodeGrid(text: string): { grid: Uint8Array; counts: [number, number] } {
  const grid = new Uint8Array(GRID_W * GRID_H).fill(BARE);
  const counts: [number, number] = [0, 0];
  for (let i = 0; i < grid.length && i < text.length; i++) {
    const c = text[i];
    if (c === "a" && PAINTABLE[i]) {
      grid[i] = 0;
      counts[0]++;
    } else if (c === "b" && PAINTABLE[i]) {
      grid[i] = 1;
      counts[1]++;
    }
  }
  return { grid, counts };
}

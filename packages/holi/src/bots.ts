/**
 * Bot runners. A bot sees the same match state a player's screen shows (no
 * hidden information in this game) and returns an Input each tick, exactly
 * like a person's browser would. Keep them friendly: they aim a little
 * loosely and take turns between painting, splashing and refilling.
 */
import { ARENA_H, ARENA_W, CELL, GRID_H, GRID_W, insideObstacle, PAINTABLE, SPOUTS } from "./arena";
import { cellAt, clampDir, type Input, type MatchState, RULES, type Runner } from "./rules";

export interface BotMemory {
  target: { x: number; y: number } | null;
  /** Ticks until the bot rethinks its target. */
  retarget: number;
  /** Strafe side when facing someone: 1 or -1. */
  strafe: number;
  stuckTicks: number;
  lastX: number;
  lastY: number;
  /** Ticks to wait before the next balloon decision. */
  balloonWait: number;
  seq: number;
}

export const newBotMemory = (): BotMemory => ({
  target: null,
  retarget: 0,
  strafe: 1,
  stuckTicks: 0,
  lastX: -1,
  lastY: -1,
  balloonWait: 10,
  seq: 0,
});

export const BOT_NAMES = [
  "Bikash",
  "Sunita",
  "Ramesh",
  "Anjali",
  "Prakash",
  "Sarita",
  "Dipesh",
  "Kamala",
  "Nabin",
  "Puja",
  "Suman",
  "Rojina",
  "Bishal",
  "Manisha",
  "Kiran",
  "Laxmi",
];

/** Pick a direction toward (dx, dy) that doesn't walk straight into a wall. */
function steer(me: Runner, dx: number, dy: number): [number, number] {
  const [ux, uy] = clampDir(dx, dy, 1e9);
  const len = Math.hypot(ux, uy);
  if (len < 1e-6) return [0, 0];
  const base = Math.atan2(uy, ux);
  for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2]) {
    const a = base + off;
    const px = me.x + Math.cos(a) * 1.6,
      py = me.y + Math.sin(a) * 1.6;
    if (px < 0.6 || py < 0.6 || px > ARENA_W - 0.6 || py > ARENA_H - 0.6) continue;
    if (!insideObstacle(px, py, RULES.runnerRadius)) return [Math.cos(a), Math.sin(a)];
  }
  return [Math.cos(base), Math.sin(base)];
}

/** Somewhere worth painting: not yet our colour, not too far. */
function pickPaintTarget(state: MatchState, me: Runner, rng: () => number) {
  let best: { x: number; y: number } | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < 14; i++) {
    const gx = Math.floor(rng() * GRID_W),
      gy = Math.floor(rng() * GRID_H);
    const idx = gy * GRID_W + gx;
    if (!PAINTABLE[idx]) continue;
    const x = (gx + 0.5) * CELL,
      y = (gy + 0.5) * CELL;
    const v = state.grid[idx];
    const d = Math.hypot(x - me.x, y - me.y);
    const worth = v === me.team ? -8 : v === 255 ? 4 : 6;
    const score = worth - d * 0.35 + rng() * 2;
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}

export function botInput(
  state: MatchState,
  me: Runner,
  mem: BotMemory,
  rng: () => number = Math.random,
): Input {
  mem.seq++;
  const out: Input = {
    seq: mem.seq,
    mx: 0,
    my: 0,
    ax: me.ax,
    ay: me.ay,
    fire: false,
    throwAt: null,
  };
  if (state.phase !== "playing") return out;

  // Stuck against something? Pick somewhere else.
  if (Math.hypot(me.x - mem.lastX, me.y - mem.lastY) < 0.05) mem.stuckTicks++;
  else mem.stuckTicks = 0;
  mem.lastX = me.x;
  mem.lastY = me.y;
  if (mem.stuckTicks > 8) {
    mem.target = null;
    mem.stuckTicks = 0;
  }

  if (me.dizzy > 0) {
    // Stagger back toward home while the world spins.
    out.mx = me.team === 0 ? -0.5 : 0.5;
    return out;
  }

  const enemies = state.runners
    .filter((r) => r.team !== me.team && r.dizzy === 0)
    .map((r) => ({ r, d: Math.hypot(r.x - me.x, r.y - me.y) }))
    .sort((a, b) => a.d - b.d);
  const near = enemies[0];

  // Low on water and nobody close: go and refill.
  if (me.water < 18 && (!near || near.d > 5)) {
    const spout = [...SPOUTS].sort(
      (a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y),
    )[0];
    const onOwn = cellAt(state.grid, me.x, me.y) === me.team;
    if (spout && Math.hypot(spout.x - me.x, spout.y - me.y) < 10) {
      [out.mx, out.my] = steer(me, spout.x - me.x, spout.y - me.y);
    } else if (!onOwn) {
      [out.mx, out.my] = steer(me, me.team === 0 ? -1 : 1, 0);
    }
    return out;
  }

  // A balloon now and then at someone in range, leading their run.
  mem.balloonWait--;
  if (
    near &&
    near.d < RULES.balloonRange &&
    me.balloonCooldown === 0 &&
    me.water >= RULES.balloonCost + 6 &&
    mem.balloonWait <= 0
  ) {
    mem.balloonWait = 18 + Math.floor(rng() * 30);
    const flight = 0.3 + near.d / 15;
    const lead = RULES.speed * flight * 0.6;
    out.throwAt = {
      x: near.r.x + near.r.mx * lead + (rng() - 0.5) * 1.6,
      y: near.r.y + near.r.my * lead + (rng() - 0.5) * 1.6,
    };
  }

  if (near && near.d < 6.5) {
    // Face them, spray, and side-step.
    const jitter = (rng() - 0.5) * 0.3;
    const a = Math.atan2(near.r.y - me.y, near.r.x - me.x) + jitter;
    out.ax = Math.cos(a);
    out.ay = Math.sin(a);
    out.fire = me.water > RULES.gunCost;
    if (rng() < 0.03) mem.strafe = -mem.strafe;
    const sx = -Math.sin(a) * mem.strafe,
      sy = Math.cos(a) * mem.strafe;
    const close = near.d < 3 ? -0.6 : 0.3;
    [out.mx, out.my] = steer(me, sx + Math.cos(a) * close, sy + Math.sin(a) * close);
    return out;
  }

  // Otherwise paint the square.
  mem.retarget--;
  if (
    !mem.target ||
    mem.retarget <= 0 ||
    Math.hypot(mem.target.x - me.x, mem.target.y - me.y) < 1.2
  ) {
    mem.target = pickPaintTarget(state, me, rng);
    mem.retarget = 50 + Math.floor(rng() * 40);
  }
  if (mem.target) {
    [out.mx, out.my] = steer(me, mem.target.x - me.x, mem.target.y - me.y);
    // Spray a little ahead and to the side as they walk.
    const wave = Math.sin(state.tick * 0.25 + me.id) * 0.6;
    const a = Math.atan2(out.my, out.mx) + wave;
    out.ax = Math.cos(a);
    out.ay = Math.sin(a);
    out.fire = me.water > 30;
  }
  return out;
}

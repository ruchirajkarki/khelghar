/**
 * Bots for Lakhe chase. They see only what everyone sees (there is no hidden
 * information in this game) and steer with the same stick and dash a person
 * has, so they never move faster or through walls.
 *
 * - A Lakhe bot picks the nearest free kid by walking distance and follows
 *   the shortest path; caught kids who joined the Lakhe sometimes aim a
 *   little ahead of the kid, to cut them off. It dashes when close.
 * - A kid bot keeps away from every Lakhe: it looks a few steps around,
 *   prefers places the Lakhe would take longer to reach, avoids dead ends,
 *   and grabs sweets when the coast is clear. It dashes when a Lakhe is near.
 *
 * They think a few times a second, with a little wobble, so they can be beaten.
 */
import {
  distanceField,
  exits,
  type Grid,
  getGrid,
  neighbours,
  TILE,
  tileAt,
  tileCentre,
} from "./map";
import { dist, type Point } from "./physics";
import { canMove, dash, dashProblem, type GameState, type Runner, runnerOf } from "./rules";

export interface BotBrain {
  nextThinkAt: number;
  /** A Lakhe's current target. */
  target: string | null;
  /** Wander goal when nothing is near. */
  wander: number | null;
  /** Last seen positions, to guess where kids are heading. */
  seen: Map<string, Point>;
}

export const newBrain = (): BotBrain => ({
  nextThinkAt: 0,
  target: null,
  wander: null,
  seen: new Map(),
});

export const BOT_NAMES = [
  "Sanu",
  "Kanchha",
  "Maiya",
  "Bhai",
  "Nani",
  "Babu",
  "Chhori",
  "Dai",
  "Didi",
  "Kancchi",
  "Raju",
  "Sita",
];

export const BOT_LINES_CAUGHT = [
  "Aaah! Mask on.",
  "Got me!",
  "Now I'm coming for you.",
  "Ha, my turn to chase.",
];
export const BOT_LINES_START = [
  "Run!",
  "Here comes the Lakhe!",
  "Stay out of sight!",
  "To the lanes!",
];

const THINK_MS: readonly [number, number] = [170, 300];

function towards(from: Point, to: Point): Point {
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  return len < 0.5 ? { x: 0, y: 0 } : { x: dx / len, y: dy / len };
}

/** The next tile to step onto to get closer along `field` (lower is closer). */
function nextStep(grid: Grid, field: Float64Array, from: number): number {
  let best = from;
  let bestVal = field[from]!;
  for (const n of neighbours(grid, from)) {
    if (field[n]! < bestVal) {
      bestVal = field[n]!;
      best = n;
    }
  }
  return best;
}

/** Steer along a field towards its source, smoothing round corners. */
function steer(grid: Grid, me: Runner, field: Float64Array): Point {
  const here = tileAt(grid, me.x, me.y);
  if (here < 0) return { x: 0, y: 0 };
  let next = nextStep(grid, field, here);
  if (next === here) return { x: 0, y: 0 };
  const c = tileCentre(grid, next);
  // Nearly there: look one tile further so the bot doesn't stutter.
  if (dist(me, c) < TILE * 0.35) {
    const after = nextStep(grid, field, next);
    if (after !== next) next = after;
  }
  return towards(me, tileCentre(grid, next));
}

function wobble(p: Point, rng: () => number, amount: number): Point {
  if (p.x === 0 && p.y === 0) return p;
  const a = Math.atan2(p.y, p.x) + (rng() - 0.5) * amount;
  return { x: Math.cos(a), y: Math.sin(a) };
}

function thinkLakhe(
  g: GameState,
  grid: Grid,
  me: Runner,
  brain: BotBrain,
  now: number,
  rng: () => number,
) {
  const kids = g.runners.filter((r) => r.role === "kid");
  if (!kids.length) return { x: 0, y: 0 };
  const here = tileAt(grid, me.x, me.y);
  const fromMe = distanceField(grid, [here]);
  // Keep a target unless another kid is clearly closer.
  let target = kids.find((k) => k.id === brain.target);
  const score = (k: Runner) => {
    const d = fromMe[tileAt(grid, k.x, k.y)] ?? Infinity;
    // Spread out a little: avoid a kid another Lakhe is right on top of.
    const crowd = g.runners.filter(
      (l) => l.role === "lakhe" && l !== me && dist(l, k) < TILE * 2,
    ).length;
    return d + crowd * 4;
  };
  const best = kids.reduce((a, b) => (score(b) < score(a) ? b : a));
  if (!target || score(best) + 3 < score(target)) target = best;
  brain.target = target.id;

  const close = dist(me, target);
  if (close < TILE * 1.6) {
    if (close < TILE * 1.4 && !dashProblem(g, me.id, now) && rng() < 0.6) dash(g, me.id, now);
    return towards(me, target);
  }

  // Joined Lakhes sometimes aim ahead of the kid to cut them off.
  let aim = tileAt(grid, target.x, target.y);
  const last = brain.seen.get(target.id);
  if (!me.starter && last && rng() < 0.5) {
    const ahead = { x: target.x + (target.x - last.x) * 6, y: target.y + (target.y - last.y) * 6 };
    const t = tileAt(grid, ahead.x, ahead.y);
    if (t >= 0 && !grid.solid[t]) aim = t;
  }
  const dir = steer(grid, me, distanceField(grid, [aim]));
  if (close < TILE * 3 && !dashProblem(g, me.id, now) && rng() < 0.15) dash(g, me.id, now);
  return wobble(dir, rng, 0.25);
}

function thinkKid(
  g: GameState,
  grid: Grid,
  me: Runner,
  brain: BotBrain,
  now: number,
  rng: () => number,
) {
  const lakhes = g.runners.filter((r) => r.role === "lakhe");
  const here = tileAt(grid, me.x, me.y);
  if (here < 0) return { x: 0, y: 0 };
  const danger = distanceField(
    grid,
    lakhes.map((l) => tileAt(grid, l.x, l.y)),
  );
  const nearest = lakhes.length ? Math.min(...lakhes.map((l) => dist(l, me))) : Infinity;
  const fromMe = distanceField(grid, [here]);

  // Coast clear: go for a sweet, or wander.
  if (danger[here]! >= 9) {
    const safeSweets = g.sweets
      .map((s) => ({ s, t: tileAt(grid, s.x, s.y) }))
      .filter(({ t }) => t >= 0 && danger[t]! >= 6 && fromMe[t]! <= 12)
      .sort((a, b) => fromMe[a.t]! - fromMe[b.t]!);
    if (safeSweets.length) {
      const { s, t } = safeSweets[0]!;
      if (t === here) return towards(me, s);
      return steer(grid, me, distanceField(grid, [t]));
    }
    if (brain.wander === null || brain.wander === here || rng() < 0.05) {
      const choices = grid.open.filter(
        (t) => danger[t]! >= 8 && fromMe[t]! <= 10 && fromMe[t]! >= 3,
      );
      brain.wander = choices.length ? choices[Math.floor(rng() * choices.length)]! : null;
    }
    if (brain.wander !== null)
      return wobble(steer(grid, me, distanceField(grid, [brain.wander])), rng, 0.2);
    return { x: 0, y: 0 };
  }
  brain.wander = null;

  // Flee: pick a nearby place the Lakhe reaches later than I do, with ways out.
  let best = here;
  let bestScore = -Infinity;
  for (const t of grid.open) {
    const m = fromMe[t]!;
    if (m > 6) continue;
    const d = danger[t]!;
    let s = d * 3 - m + exits(grid, t) * 1.5 + rng() * 2;
    if (d <= m) s -= 20; // the Lakhe gets there first
    if (exits(grid, t) <= 1) s -= 6; // dead end
    if (s > bestScore) {
      bestScore = s;
      best = t;
    }
  }
  let dir: Point;
  if (best === here) {
    // Nowhere better: just move away from the nearest Lakhe.
    const l = lakhes.reduce((a, b) => (dist(a, me) < dist(b, me) ? a : b));
    dir = towards(l, me);
  } else {
    dir = steer(grid, me, distanceField(grid, [best]));
  }
  if (nearest < TILE * 1.8 && !dashProblem(g, me.id, now) && rng() < 0.7) dash(g, me.id, now);
  return wobble(dir, rng, 0.15);
}

/**
 * Let every bot whose turn it is think, and set its stick. Call once per
 * tick with the bots' seat ids.
 */
export function botsThink(
  g: GameState,
  bots: readonly string[],
  brains: Map<string, BotBrain>,
  now: number,
  rng: () => number,
) {
  if (g.phase !== "ready" && g.phase !== "chase") return;
  const grid = getGrid(g.settings.map);
  for (const id of bots) {
    const me = runnerOf(g, id);
    if (!me) continue;
    let brain = brains.get(id);
    if (!brain) {
      brain = newBrain();
      brains.set(id, brain);
    }
    if (now < brain.nextThinkAt) continue;
    brain.nextThinkAt = now + THINK_MS[0] + rng() * (THINK_MS[1] - THINK_MS[0]);
    if (!canMove(g, me, now)) {
      me.stickX = me.stickY = 0;
      continue;
    }
    const dir =
      me.role === "lakhe"
        ? thinkLakhe(g, grid, me, brain, now, rng)
        : thinkKid(g, grid, me, brain, now, rng);
    me.stickX = dir.x;
    me.stickY = dir.y;
    for (const r of g.runners) brain.seen.set(r.id, { x: r.x, y: r.y });
  }
}

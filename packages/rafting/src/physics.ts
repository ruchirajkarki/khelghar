/**
 * Raft physics, one fixed step at a time. Pure and deterministic given the
 * same actions and random numbers, so the server can be the authority and
 * the browser can run the very same code for solo games.
 *
 * Coordinates: x across the river, y downstream (metres). The raft's heading
 * is the angle of its nose from straight downstream: positive turns the nose
 * toward +x (river right).
 */
import { banksAt, type Course, flowAt } from "./course";

export const SEATS = 4;
/** Seats 0 and 2 paddle on the left, 1 and 3 on the right. 0 and 1 sit at the front. */
export const sideOf = (seat: number): -1 | 1 => (seat % 2 === 0 ? -1 : 1);
export const isFront = (seat: number) => seat < 2;

export const TICK_MS = 50;
export const DT = TICK_MS / 1000;

/** Physics numbers. Tuned with all-bot runs (see sim.test.ts). */
export const PHYS = {
  raftRadius: 1.6,
  /** Speed one stroke adds along the nose, m/s. */
  strokeThrust: 0.34,
  /** Turn one stroke adds, rad/s. */
  strokeTurn: 0.42,
  /** Least time between two strokes from one paddler, s. */
  strokeCooldown: 0.45,
  /** Strokes from both sides this close together count as in sync. */
  syncWindow: 0.3,
  /** In-sync strokes push this much harder. */
  syncBonus: 1.4,
  /** How fast the water drags the raft to its own speed, per second. */
  waterDrag: 1.15,
  spinDrag: 1.7,
  /** You count as braced (holding on) this long after a stroke. */
  braceTime: 0.9,
  /** A swimmer swims this fast toward the raft for one stroke. */
  swimThrust: 0.9,
  /** Pull a swimmer in from this close (raft centre to swimmer). */
  pullReach: 4.2,
  pullsNeeded: 2,
  pullCooldown: 0.4,
  /** The safety kayak brings a swimmer back after this long, or this far away. */
  kayakAfter: 15,
  kayakDistance: 35,
  kayakPenalty: 6,
  /** Hard knocks start here, m/s into a rock. */
  hardHit: 1.8,
  /** Give up and finish the run here (the light goes). */
  timeLimit: 300,
} as const;

export type Dir = 1 | -1;

export interface Raft {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  spin: number;
}

export interface PaddlerStats {
  strokes: number;
  synced: number;
  swims: number;
  rescues: number;
}

export interface Paddler {
  inRaft: boolean;
  /** Swimmer position and speed (only while out of the raft). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  outFor: number;
  pulls: number;
  cooldown: number;
  /** World time of the last stroke, -Infinity if none. */
  lastStroke: number;
  stats: PaddlerStats;
}

export type Action = { type: "stroke"; dir: Dir } | { type: "pull" };
export interface SeatAction {
  seat: number;
  action: Action;
}

export type RaftEvent =
  | { kind: "stroke"; seat: number; dir: Dir; synced: boolean }
  | { kind: "swim"; seat: number }
  | { kind: "bump"; power: number; x: number; y: number }
  | { kind: "wave"; power: number; x: number; y: number }
  | { kind: "overboard"; seat: number }
  | { kind: "pull"; seat: number; by: number }
  | { kind: "rescued"; seat: number; by: number }
  | { kind: "kayak"; seat: number }
  | { kind: "finish" };

export interface World {
  course: Course;
  /** Seconds since the start horn. */
  t: number;
  raft: Raft;
  paddlers: Paddler[];
  bumps: number;
  /** Seconds added (safety kayak pick-ups). */
  penalty: number;
  finished: boolean;
  /** Events from the last step. */
  events: RaftEvent[];
  /** How long the raft has sat stuck against something, s. */
  pinned: number;
  /** World time of the last counted knock. */
  lastBump: number;
  /** Last stroke per side: [left, right]. */
  lastSide: [{ t: number; dir: Dir }, { t: number; dir: Dir }];
}

export function newWorld(course: Course): World {
  return {
    course,
    t: 0,
    raft: { x: 0, y: 8, vx: 0, vy: 0, heading: 0, spin: 0 },
    paddlers: Array.from({ length: SEATS }, () => ({
      inRaft: true,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      outFor: 0,
      pulls: 0,
      cooldown: 0,
      lastStroke: -Infinity,
      stats: { strokes: 0, synced: 0, swims: 0, rescues: 0 },
    })),
    bumps: 0,
    penalty: 0,
    pinned: 0,
    lastBump: -Infinity,
    finished: false,
    events: [],
    lastSide: [
      { t: -Infinity, dir: 1 },
      { t: -Infinity, dir: 1 },
    ],
  };
}

/** Unit vector along the raft's nose. */
export const noseOf = (heading: number) => ({ x: Math.sin(heading), y: Math.cos(heading) });
/** Unit vector out of the raft's right side. */
export const rightOf = (heading: number) => ({ x: Math.cos(heading), y: -Math.sin(heading) });

/** Where a seat sits, in world metres (for drawing and for throwing people out). */
export function seatPosition(raft: Raft, seat: number) {
  const n = noseOf(raft.heading);
  const r = rightOf(raft.heading);
  const along = isFront(seat) ? 0.75 : -0.75;
  const across = sideOf(seat) * 0.85;
  return { x: raft.x + n.x * along + r.x * across, y: raft.y + n.y * along + r.y * across };
}

/** Water velocity at a point, with whirlpools and holes. */
export function waterAt(course: Course, x: number, y: number) {
  const f = flowAt(course, x, y);
  let vx = f.vx;
  let vy = f.vy;
  for (const w of course.whirlpools) {
    const dx = x - w.x;
    const dy = y - w.y;
    const d = Math.hypot(dx, dy);
    if (d >= w.r || d < 1e-6) continue;
    const k = 1 - d / w.r;
    const swirl = course.info.swirl;
    // Slower downstream inside, a spin round the eye, and a pull inward.
    vy *= 0.45 + 0.55 * (d / w.r);
    const tan = 3.2 * swirl * Math.sqrt(k) * w.spin;
    vx += (dy / d) * tan - (dx / d) * 1.1 * swirl * k;
    vy += (-dx / d) * tan - (dy / d) * 1.1 * swirl * k;
  }
  for (const h of course.holes) {
    if (Math.abs(y - h.y) < 1.6 && x > h.x0 && x < h.x1) vy *= 0.55;
  }
  return { vx, vy };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Advance the world by one fixed step. `rng` decides who falls out. */
export function step(world: World, actions: SeatAction[], rng: () => number, dt = DT): World {
  const w = world;
  w.events = [];
  if (w.finished) return w;
  w.t += dt;
  const { raft, course } = w;

  for (const { seat, action } of actions) applyAction(w, seat, action);
  for (const p of w.paddlers) p.cooldown = Math.max(0, p.cooldown - dt);

  // Water drags the raft toward its own speed; whirlpools also spin it.
  const water = waterAt(course, raft.x, raft.y);
  const drag = 1 - Math.exp(-PHYS.waterDrag * dt);
  raft.vx += (water.vx - raft.vx) * drag;
  raft.vy += (water.vy - raft.vy) * drag;
  raft.spin *= Math.exp(-PHYS.spinDrag * dt);
  for (const wp of course.whirlpools) {
    const d = Math.hypot(raft.x - wp.x, raft.y - wp.y);
    if (d < wp.r) raft.spin += wp.spin * course.info.swirl * 2.4 * (1 - d / wp.r) * dt;
  }

  const prevY = raft.y;
  raft.x += raft.vx * dt;
  raft.y += raft.vy * dt;
  raft.heading += raft.spin * dt;
  // Keep the heading in -PI..PI.
  raft.heading = Math.atan2(Math.sin(raft.heading), Math.cos(raft.heading));

  const touching = hitRocks(w, rng) + hitBanks(w);
  unstick(w, touching > 0, dt);
  hitHoles(w, prevY, rng);
  moveSwimmers(w, dt);

  if (raft.y >= course.length || w.t >= PHYS.timeLimit) {
    w.finished = true;
    w.events.push({ kind: "finish" });
  }
  return w;
}

function applyAction(w: World, seat: number, action: Action) {
  const p = w.paddlers[seat];
  if (!p || p.cooldown > 0) return;
  const raft = w.raft;
  if (action.type === "stroke") {
    const dir: Dir = action.dir === -1 ? -1 : 1;
    if (!p.inRaft) {
      // Swim toward the raft.
      const dx = raft.x - p.x;
      const dy = raft.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      p.vx += (dx / d) * PHYS.swimThrust;
      p.vy += (dy / d) * PHYS.swimThrust;
      p.cooldown = PHYS.strokeCooldown;
      w.events.push({ kind: "swim", seat });
      return;
    }
    const side = sideOf(seat);
    const other = w.lastSide[side < 0 ? 1 : 0];
    const synced = other.dir === dir && w.t - other.t <= PHYS.syncWindow;
    const power = PHYS.strokeThrust * (synced ? PHYS.syncBonus : 1) * dir;
    const n = noseOf(raft.heading);
    raft.vx += n.x * power;
    raft.vy += n.y * power;
    raft.spin += -side * dir * PHYS.strokeTurn;
    p.cooldown = PHYS.strokeCooldown;
    p.lastStroke = w.t;
    p.stats.strokes++;
    if (synced) p.stats.synced++;
    w.lastSide[side < 0 ? 0 : 1] = { t: w.t, dir };
    w.events.push({ kind: "stroke", seat, dir, synced });
    return;
  }
  // Pull: grab the nearest swimmer within reach.
  if (!p.inRaft) return;
  let best = -1;
  let bestD = Infinity;
  w.paddlers.forEach((q, i) => {
    if (q.inRaft) return;
    const d = Math.hypot(q.x - raft.x, q.y - raft.y);
    if (d <= PHYS.pullReach && d < bestD) {
      best = i;
      bestD = d;
    }
  });
  if (best < 0) return;
  const q = w.paddlers[best];
  p.cooldown = PHYS.pullCooldown;
  q.pulls++;
  q.x += (raft.x - q.x) * 0.4;
  q.y += (raft.y - q.y) * 0.4;
  q.vx = raft.vx;
  q.vy = raft.vy;
  w.events.push({ kind: "pull", seat: best, by: seat });
  if (q.pulls >= PHYS.pullsNeeded) {
    climbIn(q);
    p.stats.rescues++;
    w.events.push({ kind: "rescued", seat: best, by: seat });
  }
}

function climbIn(q: Paddler) {
  q.inRaft = true;
  q.pulls = 0;
  q.outFor = 0;
  q.cooldown = 0.6;
}

function throwOut(w: World, seat: number, awayX: number, awayY: number) {
  const p = w.paddlers[seat];
  if (!p.inRaft) return;
  const pos = seatPosition(w.raft, seat);
  const d = Math.hypot(awayX, awayY) || 1;
  p.inRaft = false;
  p.x = pos.x + (awayX / d) * 1.4;
  p.y = pos.y + (awayY / d) * 1.4;
  p.vx = w.raft.vx * 0.6 + (awayX / d) * 1.2;
  p.vy = w.raft.vy * 0.6 + (awayY / d) * 1.2;
  p.outFor = 0;
  p.pulls = 0;
  p.stats.swims++;
  w.events.push({ kind: "overboard", seat });
}

const braced = (w: World, p: Paddler) => w.t - p.lastStroke < PHYS.braceTime;

function hitRocks(w: World, rng: () => number): number {
  let touching = 0;
  const raft = w.raft;
  const R = PHYS.raftRadius;
  for (const rock of w.course.rocks) {
    if (Math.abs(rock.y - raft.y) > rock.r + R + 1) continue;
    const dx = raft.x - rock.x;
    const dy = raft.y - rock.y;
    const d = Math.hypot(dx, dy);
    const min = rock.r + R;
    if (d >= min || d < 1e-6) continue;
    touching++;
    const nx = dx / d;
    const ny = dy / d;
    raft.x = rock.x + nx * min;
    raft.y = rock.y + ny * min;
    const vn = raft.vx * nx + raft.vy * ny;
    if (vn >= 0) continue;
    const impact = -vn;
    raft.vx -= 1.3 * vn * nx;
    raft.vy -= 1.3 * vn * ny;
    // Glancing blows spin the raft.
    raft.spin += (nx * raft.vy - ny * raft.vx) * 0.18;
    slideOff(w, nx, ny, rock.x);
    if (impact < 0.6 || w.t - w.lastBump < 0.6) continue;
    w.bumps++;
    w.lastBump = w.t;
    w.events.push({
      kind: "bump",
      power: impact,
      x: rock.x + nx * rock.r,
      y: rock.y + ny * rock.r,
    });
    if (impact < PHYS.hardHit) continue;
    // The side that hit the rock may lose someone.
    const r = rightOf(raft.heading);
    const facing: -1 | 1 = r.x * -nx + r.y * -ny > 0 ? 1 : -1;
    const chance = clamp01((impact - PHYS.hardHit) * 0.25 * w.course.info.wave);
    for (const seat of [0, 1, 2, 3].filter((s) => sideOf(s) === facing)) {
      const p = w.paddlers[seat];
      if (!p.inRaft) continue;
      if (rng() < chance * (braced(w, p) ? 0.4 : 1)) {
        throwOut(w, seat, -nx, -ny);
        break;
      }
    }
  }
  return touching;
}

/** A raft held still against a rock or bank gets washed off it. */
function unstick(w: World, touching: boolean, dt: number) {
  const raft = w.raft;
  if (touching && Math.hypot(raft.vx, raft.vy) < 0.8) w.pinned += dt;
  else w.pinned = 0;
  if (w.pinned < 2.5) return;
  w.pinned = 0;
  const [l, r] = banksAt(w.course, raft.y);
  const towardMiddle = raft.x < (l + r) / 2 ? 1 : -1;
  raft.vx += towardMiddle * 1.2;
  raft.vy += 1.2;
}

/**
 * Water piles up on a rock and pushes the raft round it, so a raft held
 * against a rock slides off instead of sticking there for good.
 */
function slideOff(w: World, nx: number, ny: number, rockX: number) {
  const raft = w.raft;
  const water = waterAt(w.course, raft.x, raft.y);
  let tx = -ny;
  let ty = nx;
  let along = water.vx * tx + water.vy * ty;
  if (Math.abs(along) < 0.3) along = raft.x >= rockX ? Math.sign(tx || 1) : -Math.sign(tx || 1);
  if (along < 0) {
    tx = -tx;
    ty = -ty;
  }
  raft.vx += tx * 0.5;
  raft.vy += ty * 0.5;
}

function hitBanks(w: World): number {
  const raft = w.raft;
  const R = PHYS.raftRadius;
  const [l, r] = banksAt(w.course, raft.y);
  if (raft.x - R < l) {
    raft.x = l + R;
    if (raft.vx < 0) {
      if (raft.vx < -0.8) bankBump(w, l);
      raft.vx *= -0.25;
      raft.vy *= 0.85;
    }
    return 1;
  }
  if (raft.x + R > r) {
    raft.x = r - R;
    if (raft.vx > 0) {
      if (raft.vx > 0.8) bankBump(w, r);
      raft.vx *= -0.25;
      raft.vy *= 0.85;
    }
    return 1;
  }
  return 0;
}

function bankBump(w: World, x: number) {
  if (w.t - w.lastBump < 0.6) return;
  w.lastBump = w.t;
  w.bumps++;
  w.events.push({ kind: "bump", power: Math.abs(w.raft.vx), x, y: w.raft.y });
}

function hitHoles(w: World, prevY: number, rng: () => number) {
  const raft = w.raft;
  const wave = w.course.info.wave;
  for (const h of w.course.holes) {
    if (!(prevY < h.y && raft.y >= h.y)) continue;
    if (raft.x < h.x0 - 0.8 || raft.x > h.x1 + 0.8) continue;
    const n = noseOf(raft.heading);
    const flow = flowAt(w.course, raft.x, raft.y);
    const forward = (raft.vx - flow.vx) * n.x + (raft.vy - flow.vy) * n.y;
    const sideways = Math.abs(Math.sin(raft.heading));
    const slow = clamp01(1 - Math.max(0, forward) / 2.2);
    const risk = h.power * wave * (0.06 + 0.42 * sideways + 0.22 * slow);
    raft.vy -= raft.vy * clamp01(0.35 * h.power * wave);
    raft.spin += (rng() - 0.5) * 1.6 * h.power * wave * (0.3 + sideways);
    w.events.push({ kind: "wave", power: h.power * wave, x: raft.x, y: h.y });
    let lost = 0;
    for (let seat = 0; seat < SEATS && lost < 2; seat++) {
      const p = w.paddlers[seat];
      if (!p.inRaft) continue;
      if (rng() < risk * (braced(w, p) ? 0.3 : 1)) {
        const r = rightOf(raft.heading);
        throwOut(w, seat, r.x * sideOf(seat), r.y * sideOf(seat));
        lost++;
      }
    }
  }
}

function moveSwimmers(w: World, dt: number) {
  const raft = w.raft;
  for (let seat = 0; seat < SEATS; seat++) {
    const p = w.paddlers[seat];
    if (p.inRaft) continue;
    p.outFor += dt;
    const water = waterAt(w.course, p.x, p.y);
    const drag = 1 - Math.exp(-2 * dt);
    p.vx += (water.vx - p.vx) * drag;
    p.vy += (water.vy - p.vy) * drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const [l, r] = banksAt(w.course, p.y);
    p.x = Math.max(l + 0.4, Math.min(r - 0.4, p.x));
    const far = Math.hypot(p.x - raft.x, p.y - raft.y) > PHYS.kayakDistance;
    if (p.outFor >= PHYS.kayakAfter || far) {
      climbIn(p);
      w.penalty += PHYS.kayakPenalty;
      w.events.push({ kind: "kayak", seat });
    }
  }
}

/** Swimmers the raft can reach right now. */
export function swimmersInReach(w: World): number[] {
  const out: number[] = [];
  w.paddlers.forEach((p, i) => {
    if (!p.inRaft && Math.hypot(p.x - w.raft.x, p.y - w.raft.y) <= PHYS.pullReach) out.push(i);
  });
  return out;
}

/** Final time: race clock plus penalties. */
export const finalTime = (w: World) => w.t + w.penalty;

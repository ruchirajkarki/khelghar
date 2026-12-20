/**
 * Carrom physics: round discs sliding on a powdered board.
 *
 * Deterministic on purpose: a fixed time step, a fixed order, and only
 * + - * / and Math.sqrt (which every JavaScript engine rounds the same
 * way). So the server's result is the truth online, and the browser can
 * replay the very same shot frame by frame to animate it.
 */
import {
  BOARD,
  COIN_MASS,
  COIN_RADIUS,
  POCKET_RADIUS,
  POCKETS,
  STRIKER_MASS,
  STRIKER_RADIUS,
} from "./board";

export type DiscKind = "white" | "black" | "queen" | "striker";

export interface Disc {
  /** 0 is the striker; coins are 1..19. */
  id: number;
  kind: DiscKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** False once it has dropped into a pocket. */
  on: boolean;
}

/** Steps per second. */
export const STEP_HZ = 600;
const DT = 1 / STEP_HZ;
/** Fastest striker shot, mm/s. */
export const MAX_SPEED = 2800;
/** Sliding friction as a steady slow-down, mm/s². */
export const FRICTION = 900;
/** Bounciness: off the frame and between discs. */
export const WALL_BOUNCE = 0.7;
export const DISC_BOUNCE = 0.9;
/** Below this speed a disc stops. */
const REST_SPEED = 3;
/** Longest a shot may run (in steps), so nothing can spin forever. */
export const MAX_STEPS = STEP_HZ * 20;

export function radiusOf(d: Disc) {
  return d.kind === "striker" ? STRIKER_RADIUS : COIN_RADIUS;
}

function massOf(d: Disc) {
  return d.kind === "striker" ? STRIKER_MASS : COIN_MASS;
}

export type SimEvent =
  | { type: "hit"; a: number; b: number; speed: number }
  | { type: "wall"; id: number; speed: number }
  | { type: "pocket"; id: number; pocket: number };

/**
 * One running shot. Call step() until done. The browser steps it in real
 * time to animate; simulate() runs it to the end at once.
 */
export class Sim {
  readonly discs: Disc[];
  steps = 0;
  done = false;
  /** Discs pocketed so far, in the order they dropped. */
  readonly pocketed: number[] = [];
  /** First disc the striker touched (null: touched nothing). */
  firstHit: number | null = null;

  constructor(discs: readonly Disc[]) {
    this.discs = discs.map((d) => ({ ...d }));
  }

  step(): SimEvent[] {
    if (this.done) return [];
    const events: SimEvent[] = [];
    const ds = this.discs;
    let moving = false;

    for (const d of ds) {
      if (!d.on) continue;
      const sp2 = d.vx * d.vx + d.vy * d.vy;
      if (sp2 === 0) continue;
      const sp = Math.sqrt(sp2);
      const dec = FRICTION * DT;
      if (sp <= dec || sp < REST_SPEED) {
        d.vx = 0;
        d.vy = 0;
        continue;
      }
      const k = (sp - dec) / sp;
      d.vx *= k;
      d.vy *= k;
      d.x += d.vx * DT;
      d.y += d.vy * DT;
      moving = true;

      // The frame.
      const r = radiusOf(d);
      if (d.x < r) {
        d.x = r;
        if (d.vx < 0) {
          events.push({ type: "wall", id: d.id, speed: -d.vx });
          d.vx = -d.vx * WALL_BOUNCE;
        }
      } else if (d.x > BOARD - r) {
        d.x = BOARD - r;
        if (d.vx > 0) {
          events.push({ type: "wall", id: d.id, speed: d.vx });
          d.vx = -d.vx * WALL_BOUNCE;
        }
      }
      if (d.y < r) {
        d.y = r;
        if (d.vy < 0) {
          events.push({ type: "wall", id: d.id, speed: -d.vy });
          d.vy = -d.vy * WALL_BOUNCE;
        }
      } else if (d.y > BOARD - r) {
        d.y = BOARD - r;
        if (d.vy > 0) {
          events.push({ type: "wall", id: d.id, speed: d.vy });
          d.vy = -d.vy * WALL_BOUNCE;
        }
      }
    }

    // Pockets: a disc drops when its centre is over the hole.
    for (const d of ds) {
      if (!d.on) continue;
      for (let p = 0; p < POCKETS.length; p++) {
        const dx = d.x - POCKETS[p].x;
        const dy = d.y - POCKETS[p].y;
        if (dx * dx + dy * dy < POCKET_RADIUS * POCKET_RADIUS) {
          d.on = false;
          d.vx = 0;
          d.vy = 0;
          this.pocketed.push(d.id);
          events.push({ type: "pocket", id: d.id, pocket: p });
          break;
        }
      }
    }

    // Collisions between discs.
    for (let i = 0; i < ds.length; i++) {
      const a = ds[i];
      if (!a.on) continue;
      for (let j = i + 1; j < ds.length; j++) {
        const b = ds[j];
        if (!b.on) continue;
        if (a.vx === 0 && a.vy === 0 && b.vx === 0 && b.vy === 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const rr = radiusOf(a) + radiusOf(b);
        const dist2 = dx * dx + dy * dy;
        if (dist2 >= rr * rr || dist2 === 0) continue;
        const dist = Math.sqrt(dist2);
        const nx = dx / dist;
        const ny = dy / dist;
        const ma = massOf(a);
        const mb = massOf(b);
        // Push apart so they no longer overlap.
        const overlap = rr - dist;
        const wa = mb / (ma + mb);
        const wb = ma / (ma + mb);
        a.x -= nx * overlap * wa;
        a.y -= ny * overlap * wa;
        b.x += nx * overlap * wb;
        b.y += ny * overlap * wb;
        const vrel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (vrel <= 0) continue;
        const jImp = ((1 + DISC_BOUNCE) * vrel) / (1 / ma + 1 / mb);
        a.vx -= (jImp / ma) * nx;
        a.vy -= (jImp / ma) * ny;
        b.vx += (jImp / mb) * nx;
        b.vy += (jImp / mb) * ny;
        if (this.firstHit === null) {
          if (a.kind === "striker") this.firstHit = b.id;
          else if (b.kind === "striker") this.firstHit = a.id;
        }
        events.push({ type: "hit", a: a.id, b: b.id, speed: vrel });
      }
    }

    this.steps++;
    if (!moving || this.steps >= MAX_STEPS) {
      for (const d of ds) {
        d.vx = 0;
        d.vy = 0;
      }
      this.done = true;
    }
    return events;
  }
}

export interface SimResult {
  discs: Disc[];
  pocketed: number[];
  firstHit: number | null;
  steps: number;
}

/** Run a shot to the end. */
export function simulate(discs: readonly Disc[]): SimResult {
  const sim = new Sim(discs);
  while (!sim.done) sim.step();
  return { discs: sim.discs, pocketed: sim.pocketed, firstHit: sim.firstHit, steps: sim.steps };
}

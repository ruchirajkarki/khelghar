/**
 * One pilot's flight: simple glider physics, stepped at a fixed rate so the
 * browser and the server get exactly the same flight from the same inputs.
 *
 * The pilot has three controls:
 * - glide (hands off): about 10 m/s forward, sinking 1.4 m/s in still air.
 * - speed bar: 15 m/s forward but sinking 3.6 m/s. Faster, and how you lose height.
 * - circle: turn in tight circles. No forward progress (the wind drifts you
 *   back a little) and you sink 1.8 m/s, so inside a thermal you go up.
 *
 * Game time runs WORLD_DT / STEP_MS faster than real time (10x), so a 6 km
 * flight takes about two minutes.
 */
import {
  airAt,
  BIRD_HIT_RADIUS,
  birdAt,
  groundAt,
  inCloud,
  isField,
  isLake,
  LAUNCH_ALT,
  type Sky,
  windAt,
} from "./sky";

/** Real milliseconds per physics step. */
export const STEP_MS = 50;
/** Game seconds per physics step. */
export const WORLD_DT = 0.5;

export const GLIDE = 0;
export const SPEED = 1;
export const CIRCLE = 2;
export type Control = typeof GLIDE | typeof SPEED | typeof CIRCLE;

export const isControl = (c: unknown): c is Control => c === GLIDE || c === SPEED || c === CIRCLE;

/** Forward speed and sink (m/s) for each control, and how much the wind pushes you back. */
export const POLAR: readonly { fwd: number; sink: number; drift: number }[] = [
  { fwd: 10, sink: 1.4, drift: 1 },
  { fwd: 15, sink: 3.6, drift: 1 },
  { fwd: 0, sink: 1.8, drift: 0.5 },
];

/** Each step, speed and sink move this fraction of the way to the new control's. */
const RESPONSE = 0.25;
/** After hitting a bird you tumble for this long (game s): no control, extra sink. */
export const RUFFLE_S = 6;
const RUFFLE_SINK = 2.2;
/** The same bird can't be hit again for this long (game s). */
const BIRD_COOLDOWN = 25;

export type LandingKind = "field" | "lake" | "short" | "timeout";

export interface Landing {
  kind: LandingKind;
  x: number;
  step: number;
  /** Game seconds from launch. */
  t: number;
  /** Came in on the speed bar (a hard landing). */
  hard: boolean;
}

/** Par time for the course, game seconds. Beat it for full time points. */
export function parTime(sky: Sky): number {
  return sky.targetX / (11 - sky.wind);
}

/** A flight still in the air after this many steps ends where it is. */
export function maxSteps(sky: Sky): number {
  return Math.ceil((parTime(sky) * 3) / WORLD_DT);
}

export interface FlightSnapshot {
  step: number;
  x: number;
  y: number;
  control: Control;
}

export class Flight {
  step = 0;
  /** Game seconds since launch. */
  t = 0;
  x = 0;
  y = LAUNCH_ALT + 6;
  fwd = POLAR[GLIDE].fwd;
  sink = POLAR[GLIDE].sink;
  drift = 1;
  /** The control that actually applied on the last step. */
  control: Control = GLIDE;
  /** Game seconds of tumbling left after a bird strike. */
  ruffled = 0;
  birdsHit = 0;
  /** Step of the last bird strike, or -1. */
  lastHitStep = -1;
  /** Game seconds spent inside clouds. */
  cloudTime = 0;
  inCloud = false;
  /** Climb (+) or sink (-) on the last step, m/s. */
  vario = 0;
  landing: Landing | null = null;
  private hitAt = new Map<number, number>();
  private readonly limit: number;

  constructor(readonly sky: Sky) {
    this.limit = maxSteps(sky);
  }

  get landed() {
    return this.landing !== null;
  }

  /** Ground speed towards the lake, m/s. */
  get groundSpeed() {
    return this.fwd - windAt(this.sky, this.t) * this.drift;
  }

  snapshot(): FlightSnapshot {
    return { step: this.step, x: this.x, y: this.y, control: this.control };
  }

  /** One physics step with the pilot holding `control`. */
  advance(control: Control) {
    if (this.landing) return;
    const sky = this.sky;
    const c: Control = this.ruffled > 0 ? GLIDE : control;
    const want = POLAR[c];
    this.control = c;
    this.fwd += (want.fwd - this.fwd) * RESPONSE;
    this.sink += (want.sink - this.sink) * RESPONSE;
    this.drift += (want.drift - this.drift) * RESPONSE;

    const vx = this.fwd - windAt(sky, this.t) * this.drift;
    const vy = airAt(sky, this.x, this.y) - this.sink - (this.ruffled > 0 ? RUFFLE_SINK : 0);
    this.vario = vy;
    this.x += vx * WORLD_DT;
    this.y += vy * WORLD_DT;
    this.t += WORLD_DT;
    this.step++;
    this.ruffled = Math.max(0, this.ruffled - WORLD_DT);

    this.inCloud = inCloud(sky, this.x, this.y);
    if (this.inCloud) this.cloudTime += WORLD_DT;

    for (let i = 0; i < sky.birds.length; i++) {
      const b = birdAt(sky.birds[i], this.t);
      const dx = b.x - this.x;
      const dy = b.y - this.y;
      if (dx * dx + dy * dy > BIRD_HIT_RADIUS * BIRD_HIT_RADIUS) continue;
      const last = this.hitAt.get(i);
      if (last !== undefined && this.t - last < BIRD_COOLDOWN) continue;
      this.hitAt.set(i, this.t);
      this.birdsHit++;
      this.lastHitStep = this.step;
      this.ruffled = RUFFLE_S;
    }

    const ground = groundAt(sky, this.x);
    if (this.y <= ground) {
      this.y = ground;
      const kind: LandingKind = isLake(sky, this.x)
        ? "lake"
        : isField(sky, this.x)
          ? "field"
          : "short";
      this.land(kind, c === SPEED);
    } else if (this.step >= this.limit) {
      this.land("timeout", false);
    }
  }

  private land(kind: LandingKind, hard: boolean) {
    this.vario = 0;
    this.landing = { kind, x: this.x, step: this.step, t: this.t, hard };
  }

  /** If you glided straight on from here, how high above the field you'd arrive (m, negative = short). */
  arrivalHeight(): number {
    const sky = this.sky;
    const dist = sky.targetX - this.x;
    if (dist <= 0) return this.y - groundAt(sky, this.x);
    const speed = POLAR[GLIDE].fwd - sky.wind;
    if (speed <= 0) return -Infinity;
    return this.y - groundAt(sky, sky.targetX) - (dist / speed) * POLAR[GLIDE].sink;
  }
}

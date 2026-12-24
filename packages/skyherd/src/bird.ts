/**
 * The great bird. The thumb asks for a direction; the body leans, swings round
 * and trades height for speed. Beating drives her on, and beating nose-down
 * folds the wings into a stoop. She never crashes: near the ground she pulls
 * herself up, and against rock she kicks off.
 */
import { clamp, ease, lerp, type Point, smooth, turnOf } from "./maths";
import { LENGTH, SEA, type Valley, WIDTH } from "./valley";

export interface Input {
  /** Left -1 to right 1. */
  x: number;
  /** Nose down -1 to nose up 1. */
  y: number;
  /** Beat hard; with the nose down, fold and stoop. */
  beat: boolean;
  /** Clap the wings. Only the step it goes from false to true counts. */
  clap: boolean;
}

export const REST: Input = { x: 0, y: 0, beat: false, clap: false };

export const WINGS = {
  /** Metres per second when left alone, and at the slowest. */
  cruise: 25,
  slow: 13,
  beat: 45,
  /** How fast she swings round, slow and fast (radians a second). */
  turnSlow: 1.75,
  turnFast: 1.0,
  climb: 0.85,
  dive: 1.25,
  gravity: 21,
  /** Closest she comes to the ground on her own. */
  belly: 2.6,
  ceiling: 1150,
};

export interface Bird extends Point {
  px: number;
  py: number;
  pz: number;
  /** Heading: 0 looks north (-z), growing to the right. */
  yaw: number;
  pitch: number;
  bank: number;
  speed: number;
  /** Turning, radians a second. */
  swing: number;
  /** 0 wings spread, 1 folded for a stoop. */
  tuck: number;
  /** How hard she is beating, 0 to 1. */
  effort: number;
  /** Seconds left dazed by a bump or a bolt. */
  dazed: number;
  /** Height over ground or water. */
  clear: number;
  vx: number;
  vy: number;
  vz: number;
}

export function hatch(x: number, y: number, z: number, yaw: number, speed = 20): Bird {
  return {
    x,
    y,
    z,
    px: x,
    py: y,
    pz: z,
    yaw,
    pitch: 0,
    bank: 0,
    speed,
    swing: 0,
    tuck: 0,
    effort: 0,
    dazed: 0,
    clear: 99,
    vx: 0,
    vy: 0,
    vz: 0,
  };
}

export type Contact = "brush" | "skim" | "bump" | null;

const facing: Point = { x: 0, y: 1, z: 0 };

/**
 * One step. `hush` (0 to 1) is how close she is behind the flock: she eases off
 * to their pace so she can work them. `lift` is warm air rising under her.
 */
export function fly(
  b: Bird,
  input: Input,
  dt: number,
  valley: Valley,
  floor: (x: number, z: number) => number,
  hush: number,
  lift: number,
): Contact {
  b.px = b.x;
  b.py = b.y;
  b.pz = b.z;
  let x = clamp(input.x, -1, 1);
  let y = clamp(input.y, -1, 1);
  let beat = input.beat;
  if (b.dazed > 0) {
    b.dazed -= dt;
    x *= 0.25;
    y = y * 0.25 - 0.1;
    beat = false;
  }

  // Ease her back at the edges of the world.
  const edge = Math.min(b.x - 60, WIDTH - 60 - b.x, b.z - 20, LENGTH + 120 - b.z);
  if (edge < 0) {
    const home = Math.atan2(WIDTH / 2 - b.x, -(LENGTH / 2 - b.z));
    x = clamp(turnOf(home - b.yaw) * 1.6, -1, 1) * clamp(-edge / 60, 0.3, 1) + x * 0.3;
  }

  // See the ground coming, a second or so ahead, and start to pull up.
  const here = floor(b.x, b.z);
  const sin = Math.sin(b.yaw);
  const cos = -Math.cos(b.yaw);
  // Water is soft: there she lets herself be flown right down to it.
  const water = here > valley.ground(b.x, b.z) + 0.3;
  let up = 0;
  for (const t of [0.35, 0.8, 1.4]) {
    const run = b.speed * t * Math.cos(b.pitch);
    const g = floor(b.x + sin * run, b.z + cos * run);
    const room = b.y + b.vy * t * 0.85 - g;
    up = Math.max(up, smooth(water ? 3 : 9, water ? -2 : 1.5, room) * (t < 0.5 ? 1 : 0.8));
  }
  if (b.y > WINGS.ceiling) y = Math.min(y, -0.2);

  const fast = smooth(18, 60, b.speed);
  const rate = lerp(WINGS.turnSlow, WINGS.turnFast, fast);
  b.swing += (x * rate - b.swing) * ease(dt, 0.17);
  b.yaw = turnOf(b.yaw + b.swing * dt);
  b.bank += (clamp(b.swing * (0.72 + fast * 0.35), -1.25, 1.25) - b.bank) * ease(dt, 0.13);

  let want = y > 0 ? y * WINGS.climb : y * WINGS.dive;
  want = lerp(want, Math.max(want, 0.8), up);
  b.pitch += (want - b.pitch) * ease(dt, up > 0.4 ? 0.13 : 0.24);

  const diving = smooth(-0.22, -0.6, b.pitch);
  b.tuck += ((beat ? diving : diving * 0.35) - b.tuck) * ease(dt, 0.18);
  const work = beat ? 1 - b.tuck : 0;
  b.effort += (work - b.effort) * ease(dt, 0.12);

  // Thrust holds a cruising pace; beating asks for more; a dive needs none.
  const pace = lerp(lerp(WINGS.cruise, 15, beat ? 0 : hush), WINGS.beat, b.effort);
  const slower = y > 0 && !beat ? lerp(pace, WINGS.slow, y * 0.75) : pace;
  const push = clamp((slower - b.speed) * 1.3, -2.5, 9 + b.effort * 15);
  // Folded wings slip through the air; spread ones hold her back once she's quick.
  const over = Math.max(0, b.speed - pace);
  // Coming up behind the flock she spreads her tail and brakes.
  const drag = over * (lerp(0.34, 0.1, b.tuck) + (beat ? 0 : hush * 0.6));
  const pull = -WINGS.gravity * Math.sin(b.pitch) * (b.pitch < 0 ? 0.95 : 0.42);
  b.speed = clamp(b.speed + (push + pull - drag) * dt, 9, 92);

  const level = Math.cos(b.pitch) * b.speed;
  b.vx = Math.sin(b.yaw) * level;
  b.vz = -Math.cos(b.yaw) * level;
  b.vy = Math.sin(b.pitch) * b.speed + lift;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;

  let touch: Contact = null;
  const g = floor(b.x, b.z);
  if (b.y < g + WINGS.belly) {
    const wet = g > valley.ground(b.x, b.z) + 0.05;
    valley.normal(b.x, b.z, facing);
    const steep = !wet && facing.y < 0.62;
    const into = -(b.vx * facing.x + b.vz * facing.z);
    b.y = g + WINGS.belly;
    if (steep && into > 7) {
      // Kick off the rock, back into open air.
      const side = Math.atan2(facing.x, -facing.z);
      b.yaw = turnOf(b.yaw + clamp(turnOf(side - b.yaw), -1.1, 1.1));
      b.speed = Math.max(15, b.speed * 0.55);
      b.pitch = 0.5;
      b.dazed = 0.35;
      b.x += facing.x * 3;
      b.z += facing.z * 3;
      touch = "bump";
    } else {
      if (b.pitch < 0.06) b.pitch = lerp(b.pitch, 0.06, wet ? 0.35 : 0.6);
      if (!wet && b.vy < -9) b.speed *= 0.94;
      touch = wet ? "skim" : "brush";
    }
  }
  b.y = Math.max(b.y, SEA + 30);
  b.clear = b.y - Math.max(g, here - 6);
  return touch;
}

/**
 * Bot pilots. A bot's choice each step depends only on its own flight, the
 * sky and its "brain" (a few numbers made from a seed), so the server and
 * every browser fly a bot exactly the same way.
 *
 * What a bot does: if it can glide to the field, it does, using the speed
 * bar or circling down when it's too high. If it can't, it circles in
 * thermals until it's near the cloud, then glides on. Better bots look
 * further ahead for birds, aim closer to the target and climb higher.
 */
import { CIRCLE, GLIDE, POLAR, SPEED, type Control, type Flight } from "./flight";
import { seeded } from "./random";
import { FIELD_ALT, airAt, birdAt, groundAt, thermalAt, windAt } from "./sky";

export interface BotBrain {
  /** 0 (beginner) to 1 (expert). */
  skill: number;
  /** Where it aims, metres past (+) or before (-) the target. */
  aim: number;
  /** How much spare height it wants before it trusts a final glide (1.1 = 10%). */
  safety: number;
  /** Stops climbing this far below the cloud. */
  margin: number;
  /** Only circles where it climbs at least this fast (m/s). */
  minClimb: number;
  /** How many 2-second looks ahead it checks for birds (0 = never dodges). */
  look: number;
}

export const BOT_NAMES = ["Garud", "Chil", "Baaz", "Giddha", "Kaag", "Sarus", "Dhanesh", "Bakulla"];

/** Skills for the bots that join a race, in seat order. */
export const BOT_SKILLS = [0.85, 0.6, 0.4, 0.7, 0.5, 0.3, 0.9, 0.55];

export function makeBrain(seed: number, index: number, skill: number): BotBrain {
  const r = seeded((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const sloppy = 1 - skill;
  return {
    skill,
    aim: (r() * 2 - 1) * sloppy * 90,
    safety: 1.1 + sloppy * 0.25 + r() * 0.05,
    margin: 60 + sloppy * 80 + r() * 25,
    minClimb: 0.6 + skill * 0.9,
    look: skill > 0.7 ? 6 : skill > 0.45 ? 4 : skill > 0.25 ? 2 : 0,
  };
}

const LOOK_STEP = 2;
const SAFE = 40;

/** Would holding `c` for the next few seconds fly into a bird? (Straight-line guess.) */
function risky(f: Flight, c: Control, look: number): boolean {
  const sky = f.sky;
  const p = POLAR[c];
  const vx = p.fwd - windAt(sky, f.t) * p.drift;
  const vy = (c === CIRCLE ? airAt(sky, f.x, f.y) : 0) - p.sink;
  for (const bird of sky.birds) {
    for (let k = 1; k <= look; k++) {
      const dt = k * LOOK_STEP;
      const b = birdAt(bird, f.t + dt);
      const dx = b.x - (f.x + vx * dt);
      const dy = b.y - (f.y + vy * dt);
      if (dx * dx + dy * dy < SAFE * SAFE) return true;
    }
  }
  return false;
}

export function botControl(f: Flight, brain: BotBrain): Control {
  if (f.landed) return GLIDE;
  const want = plan(f, brain);
  if (brain.look === 0 || !risky(f, want, brain.look)) return want;
  for (const c of [GLIDE, CIRCLE, SPEED] as const) {
    if (c !== want && !risky(f, c, brain.look)) return c;
  }
  return want;
}

function plan(f: Flight, brain: BotBrain): Control {
  const sky = f.sky;
  const wind = windAt(sky, f.t);
  const glideSpeed = Math.max(0.5, POLAR[GLIDE].fwd - wind);
  const glideSlope = POLAR[GLIDE].sink / glideSpeed;
  const speedSlope = POLAR[SPEED].sink / Math.max(0.5, POLAR[SPEED].fwd - wind);

  if (f.inCloud) return SPEED;

  const dist = sky.targetX + brain.aim - f.x;
  const h = f.y - FIELD_ALT;
  if (dist <= 0) return CIRCLE;

  // Can it glide all the way, clearing the hills on the way?
  let clear = h - dist * glideSlope * brain.safety >= 0;
  for (let x = f.x + 100; clear && x < sky.fieldStart; x += 100) {
    const pathY = f.y - (x - f.x) * glideSlope * brain.safety;
    if (groundAt(sky, x) + 30 > pathY) clear = false;
  }
  if (clear) {
    const needed = h / dist;
    if (needed > speedSlope * 1.05) return dist < 450 ? CIRCLE : SPEED;
    if (needed > glideSlope * 1.3) return SPEED;
    return GLIDE;
  }

  // Not high enough: climb in a thermal if this one is worth it.
  const thermal = thermalAt(sky, f.x);
  if (thermal) {
    const climb = airAt(sky, f.x, f.y) - POLAR[CIRCLE].sink;
    const ceiling = thermal.top - 30 - brain.margin;
    const keepGoing = f.control === CIRCLE && climb > 0.15;
    if (f.y < ceiling && (climb >= brain.minClimb || keepGoing)) return CIRCLE;
  }
  return GLIDE;
}

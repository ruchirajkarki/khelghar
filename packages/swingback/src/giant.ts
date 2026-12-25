/**
 * The ground is alive. Everything is worked out as the forest feels it, riding
 * on the giant: a footfall presses you down, and as the back drops away after
 * it you weigh next to nothing for about a second. A lean tips which way is
 * down. Letting go as the weight comes off throws you about twice as far.
 */
import type { Course, Gait, Landing, Lean, Wind } from "./course";
import { TUNING } from "./tuning";
import { smooth, type Vec, vec } from "./vec";

/** Seconds after a footfall: pressed down until, light from, light until, back to normal at. */
export const STEP = { press: 0.34, rise: 0.46, fall: 1.42, still: 1.7 } as const;

/** Weight, as a share of normal, t seconds after a footfall. */
export function weight(t: number, heave: number): number {
  const press = smooth(0, 0.07, t) * (1 - smooth(STEP.press - 0.12, STEP.press, t));
  const light = smooth(STEP.press, STEP.rise, t) * (1 - smooth(STEP.fall, STEP.still, t));
  return 1 + (press * 0.5 - light * 0.66) * heave;
}

/** Letting go now rides the throw. */
export const inThrow = (t: number, every: number, heave: number) =>
  every > 0 && heave > 0.4 && t > STEP.press && t < STEP.fall - 0.42;

/** How high the back stands, t seconds after a footfall (for drawing). */
export function rise(t: number, every: number, heave: number): number {
  if (!every) return 0;
  const p = t / every;
  return heave * (Math.sin(p * Math.PI * 2) * 0.5 + smooth(0, 0.3, t) * Math.exp(-t * 3) * -0.6);
}

export function gaitAt(c: Course, s: number): Gait {
  let g = c.gaits[0];
  for (const x of c.gaits) if (x.from <= s) g = x;
  return g;
}

/** The lean the giant is moving into at s, and the clock for rocking. */
export function leanAt(c: Course, s: number, clock: number): number {
  let by = 0;
  for (const l of c.leans as Lean[]) {
    if (s < l.from || s > l.to) continue;
    by += l.by * (l.rock ? Math.sin(clock * l.rock * Math.PI * 2) : 1);
  }
  return by;
}

export function windAt(o: Vec, c: Course, s: number, clock: number): Vec {
  o.x = o.y = o.z = 0;
  for (const w of c.winds as Wind[]) {
    const k = smooth(w.from - 8, w.from + 4, s) * (1 - smooth(w.to - 4, w.to + 8, s));
    if (k <= 0) continue;
    const g = w.every ? gust(clock, w.every) : 1;
    o.x += w.across * k * g;
    o.y += w.up * k * g;
    o.z += w.along * k * g;
  }
  return o;
}
/** 0 to 1: a gust comes up quickly and dies slowly. */
export function gust(clock: number, every: number): number {
  const t = (clock % every) / every;
  return smooth(0, 0.18, t) * (1 - smooth(0.45, 0.8, t));
}

/** How much water is falling, 0 to 1, t seconds after a footfall. The step shakes it apart. */
export const flowing = (t: number, every: number) =>
  every ? 1 - smooth(0.1, 0.35, t) * (1 - smooth(1.5, 2.1, t)) : 1;

export function landingAt(c: Course, s: number): Landing {
  let into = c.landings[0].into;
  for (const l of c.landings) if (l.from <= s) into = l.into;
  return into;
}

export const down = vec(0, -TUNING.gravity, 0);

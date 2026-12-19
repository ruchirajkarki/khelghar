/**
 * Judging one beat and moving the chariot. Pure functions: the table calls
 * them once per beat with every puller's tap.
 *
 * The idea: the chariot only moves well when everyone pulls together on
 * the beat. Pulling off the beat, missing beats, pulling the wrong rope at
 * a corner, or pulling while helpers lift a wire make the chariot sway.
 * When the sway gets too big the handlers stop everyone and steady it for
 * a few beats, which costs time. The chariot never tips over.
 */
import type { Action, Cue, Difficulty, Judge, Route } from "./protocol";

export interface Level {
  bpm: number;
  /** Timing windows, ms either side of the beat. */
  perfectMs: number;
  goodMs: number;
  /** Taps further than this from a beat don't count for it. */
  windowMs: number;
  /** How much sway mistakes add. */
  sway: number;
  /** Bots hit this share of beats. */
  botSkill: number;
}

export const LEVELS: Record<Difficulty, Level> = {
  easy: { bpm: 84, perfectMs: 70, goodMs: 140, windowMs: 240, sway: 0.65, botSkill: 0.92 },
  normal: { bpm: 96, perfectMs: 50, goodMs: 105, windowMs: 200, sway: 1, botSkill: 0.9 },
  hard: { bpm: 108, perfectMs: 38, goodMs: 80, windowMs: 170, sway: 1.2, botSkill: 0.9 },
};

export const beatMs = (bpm: number) => 60_000 / bpm;

/** Top speed, metres per beat, when everyone pulls perfectly. */
export const VMAX = 1;
/** Beats the handlers take to steady the chariot. */
export const STEADY_BEATS = 4;
/** Beats of hold while helpers lift a low wire. */
export const HOLD_BEATS = 2;
/** Count-in beats before the first pull. */
export const COUNT_IN = 4;

export interface Tap {
  action: Action;
  /** ms from the beat: negative is early. */
  offset: number;
}

export function judgeTap(cue: Cue, tap: Tap | null, level: Level): Judge {
  if (cue === "steady") return "rest";
  if (cue === "hold") return tap ? "jolt" : "held";
  if (!tap) return "miss";
  if (tap.action !== cue) return "wrong";
  const off = Math.abs(tap.offset);
  if (off <= level.perfectMs) return "perfect";
  if (off <= level.goodMs) return "good";
  return "poor";
}

/** How much each judgement pulls, 0 to 1. */
export const QUALITY: Record<Judge, number> = {
  perfect: 1,
  good: 0.75,
  poor: 0.35,
  wrong: 0.3,
  miss: 0,
  jolt: 0,
  held: 1,
  rest: 1,
};

export interface Physics {
  distance: number;
  speed: number;
  sway: number;
  steadyLeft: number;
}

export const START: Physics = { distance: 0, speed: 0, sway: 0, steadyLeft: 0 };

export interface BeatOutcome {
  physics: Physics;
  /** Team timing on this beat, 0 to 1 (null on a steady beat). */
  sync: number | null;
  /** The sway got too big on this beat: a steady pause starts. */
  steadyStarted: boolean;
}

/** Spread of the tappers' timing, in ms (pulling together matters). */
function spreadMs(offsets: number[]) {
  if (offsets.length < 2) return 0;
  const mean = offsets.reduce((a, b) => a + b, 0) / offsets.length;
  const v = offsets.reduce((a, b) => a + (b - mean) ** 2, 0) / offsets.length;
  return Math.sqrt(v);
}

/**
 * Move the chariot by one beat.
 * @param narrow the chariot is in a narrow lane (slower, sways more)
 */
export function stepBeat(
  p: Physics,
  cue: Cue,
  judges: Judge[],
  offsets: number[],
  level: Level,
  narrow: boolean,
): BeatOutcome {
  if (cue === "steady") {
    const steadyLeft = Math.max(0, p.steadyLeft - 1);
    return {
      physics: {
        distance: p.distance,
        speed: 0,
        sway: steadyLeft === 0 ? 0.25 : Math.max(0.25, p.sway - 0.2),
        steadyLeft,
      },
      sync: null,
      steadyStarted: false,
    };
  }

  const n = Math.max(1, judges.length);
  const share = (j: Judge) => judges.filter((x) => x === j).length / n;
  const sync = judges.reduce((a, j) => a + QUALITY[j], 0) / n;
  let speed: number;
  let sway = p.sway;

  if (cue === "hold") {
    // Nobody pulls: the chariot rolls on slowly under the lifted wire.
    speed = Math.max(p.speed * 0.6, 0.15);
    sway += share("jolt") * 0.45 * level.sway;
    if (share("jolt") === 0) sway -= 0.05;
  } else {
    const lane = narrow ? 0.85 : 1;
    speed = p.speed * 0.45 + sync * 0.55 * VMAX * lane;
    const spread = Math.min(0.25, Math.max(0, (spreadMs(offsets) - 30) / 120));
    const up =
      (share("miss") * 0.3 + share("wrong") * 0.3 + share("poor") * 0.1 + spread) *
      level.sway *
      (narrow ? 1.5 : 1);
    const down = sync >= 0.8 ? 0.1 : sync >= 0.6 ? 0.04 : 0;
    sway += up - down;
  }
  sway = Math.min(1, Math.max(0, sway));

  if (sway >= 1) {
    return {
      physics: { distance: p.distance + speed * 0.3, speed: 0, sway: 1, steadyLeft: STEADY_BEATS },
      sync,
      steadyStarted: true,
    };
  }
  return {
    physics: { distance: p.distance + speed, speed, sway, steadyLeft: 0 },
    sync,
    steadyStarted: false,
  };
}

/** Beats a good team needs for the route, and the time limit from it. */
export function idealBeats(route: Route) {
  const wires = route.features.filter((f) => f.kind === "wire").length;
  return Math.ceil(route.length / (VMAX * 0.85)) + wires * HOLD_BEATS;
}

export function limitBeats(route: Route, timer: "relaxed" | "normal" | "tight"): number | null {
  if (timer === "relaxed") return null;
  return Math.ceil(idealBeats(route) * (timer === "normal" ? 1.6 : 1.3));
}

export function stars(arrived: boolean, sync: number, steadies: number) {
  if (!arrived) return 0;
  if (sync >= 0.85 && steadies === 0) return 3;
  if (sync >= 0.7) return 2;
  return 1;
}

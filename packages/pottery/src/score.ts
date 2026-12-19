import type { Profile } from "./shapes";

const SAMPLES = 72;
/** Average radius error that still scores 100 (fingers on a wheel are never exact). */
export const TOLERANCE = 0.02;
/** Error beyond the tolerance that brings the score down to 0. */
export const ZERO_SPAN = 0.22;

/**
 * Average gap between two outlines, sampled up the taller of the two.
 * Where one pot is taller, the other counts as radius 0 there.
 */
export function outlineError(a: Profile, b: Profile): number {
  const top = Math.max(a.height, b.height);
  let sum = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const y = ((i + 0.5) / SAMPLES) * top;
    sum += Math.abs(a.radiusAt(y) - b.radiusAt(y));
  }
  return sum / SAMPLES;
}

/** 0..100: how well the clay matches the order's outline. */
export function shapeScore(clay: Profile, target: Profile): number {
  const err = outlineError(clay, target);
  return Math.round(100 * Math.min(1, Math.max(0, 1 - (err - TOLERANCE) / ZERO_SPAN)));
}

export interface Scores {
  shape: number;
  fire: number;
  paint: number;
}

/** Shape matters most; firing and painting finish the job. */
export function totalScore(s: Scores): number {
  return Math.round(s.shape * 0.7 + s.fire * 0.15 + s.paint * 0.15);
}

/** 0 to 3 stars. */
export function starsFor(total: number): number {
  if (total >= 88) return 3;
  if (total >= 72) return 2;
  if (total >= 50) return 1;
  return 0;
}

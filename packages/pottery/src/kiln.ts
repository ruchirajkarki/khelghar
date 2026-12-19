/**
 * Firing, the way Bhaktapur's potters do it in the open: pots go under a
 * mound of straw and ash, and the fire has to stay steady. You fan the
 * fire to raise the heat; leave it and it cools. Keep the heat in the
 * good band for as long as you can.
 */

export const KILN = {
  /** Seconds the firing lasts. */
  duration: 9,
  /** The first seconds are warm-up and don't count. */
  warmup: 2,
  band: [0.56, 0.8] as const,
  start: 0.12,
  /** Heat change per second while fanning / not fanning. */
  rise: 0.3,
  fall: 0.17,
  /** Over this many seconds too hot and the pot gets scorched. */
  scorchAfter: 1.4,
} as const;

export interface Kiln {
  t: number;
  heat: number;
  /** Seconds in the band, too cold, too hot (after warm-up). */
  inBand: number;
  cold: number;
  hot: number;
  /** Fixed per firing so every gust is the same for the same seed. */
  phase: number;
  done: boolean;
}

export function newKiln(phase = 0): Kiln {
  return { t: 0, heat: KILN.start, inBand: 0, cold: 0, hot: 0, phase, done: false };
}

/** Wind on the straw: a gentle push up and down that you work against. */
export function gust(k: Pick<Kiln, "t" | "phase">): number {
  return 0.07 * Math.sin(k.t * 1.9 + k.phase) + 0.05 * Math.sin(k.t * 0.7 + k.phase * 2.3);
}

export function stepKiln(k: Kiln, dt: number, fanning: boolean): Kiln {
  if (k.done || dt <= 0) return k;
  const step = Math.min(dt, KILN.duration - k.t);
  const rate = (fanning ? KILN.rise : -KILN.fall) + gust(k);
  const heat = Math.min(1, Math.max(0, k.heat + rate * step));
  const t = k.t + step;
  const counts = t > KILN.warmup;
  const inBand = heat >= KILN.band[0] && heat <= KILN.band[1];
  return {
    ...k,
    t,
    heat,
    inBand: k.inBand + (counts && inBand ? step : 0),
    cold: k.cold + (counts && heat < KILN.band[0] ? step : 0),
    hot: k.hot + (counts && heat > KILN.band[1] ? step : 0),
    done: t >= KILN.duration - 1e-9,
  };
}

export type FiringLabel = "perfect" | "good" | "underfired" | "scorched";

export function kilnResult(k: Kiln): { score: number; label: FiringLabel } {
  const counted = KILN.duration - KILN.warmup;
  let score = Math.round(100 * Math.min(1, k.inBand / (counted * 0.85)));
  if (k.hot > KILN.scorchAfter) {
    score = Math.max(0, score - 25);
    return { score, label: "scorched" };
  }
  if (score >= 85) return { score, label: "perfect" };
  if (score >= 55) return { score, label: "good" };
  return { score, label: "underfired" };
}

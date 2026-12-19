import { MAX_H, MAX_R, MIN_H, MIN_R, type Profile } from "./shapes";

/** Rings from the foot to the rim. */
export const RINGS = 48;

/** The lump of clay you start with: a squat cylinder. */
export const START_HEIGHT = 0.9;
export const START_RADIUS = 0.52;

/** How quickly fingers move the clay (per second, at the brush centre). */
export const PRESS_RATE = 7;
export const PULL_RATE = 3.2;
/** Brush size (height units). Smaller on short pots, so a diyo can still get its slope. */
export const BRUSH = 0.085;

export function brushFor(clay: Clay): number {
  return Math.min(BRUSH, clay.height * 0.11);
}

/**
 * The clay on the wheel: its height and the radius at each ring, evenly
 * spaced from the foot (ring 0) to the rim (last ring).
 */
export interface Clay {
  height: number;
  radii: number[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function newClay(): Clay {
  const radii = Array.from({ length: RINGS }, (_, i) => {
    // A slightly domed lump, rounded at the top edge.
    const t = i / (RINGS - 1);
    return START_RADIUS * (t > 0.85 ? Math.sqrt(1 - ((t - 0.85) / 0.15) ** 2 * 0.35) : 1);
  });
  return { height: START_HEIGHT, radii };
}

/** Height of ring i. */
export function ringY(clay: Clay, i: number): number {
  return (clay.height * i) / (RINGS - 1);
}

/** Radius at height y, or 0 above the rim / below the foot. */
export function clayRadiusAt(clay: Clay, y: number): number {
  if (y < 0 || y > clay.height + 1e-9) return 0;
  const f = (y / clay.height) * (RINGS - 1);
  const i = Math.min(RINGS - 2, Math.floor(f));
  const k = f - i;
  return clay.radii[i]! * (1 - k) + clay.radii[i + 1]! * k;
}

/** Clay as a profile, for scoring and drawing. */
export function clayProfile(clay: Clay): Profile {
  return { height: clay.height, radiusAt: (y) => clayRadiusAt(clay, y) };
}

/** Volume of the solid (as if it were not hollow): sum of thin discs. */
export function clayVolume(clay: Clay): number {
  const dy = clay.height / (RINGS - 1);
  let v = 0;
  for (let i = 0; i < RINGS - 1; i++) {
    const a = clay.radii[i]!;
    const b = clay.radii[i + 1]!;
    v += (Math.PI * dy * (a * a + a * b + b * b)) / 3;
  }
  return v;
}

export interface Touch {
  /** Height of the finger on the clay. */
  y: number;
  /** Distance of the finger from the wheel's axis. */
  r: number;
  /** Seconds since the last step. */
  dt: number;
  /** Wheel speed 0..1 (shaping is slower on a slow wheel). */
  speed?: number;
}

/**
 * One step of a finger on the spinning clay. Pressing in (finger inside
 * the wall) moves the wall in quickly; pulling out is slower, as when a
 * potter opens the pot from inside. Neighbouring rings move less.
 */
export function shapeClay(clay: Clay, touch: Touch): Clay {
  const { y, dt } = touch;
  const speed = clamp(touch.speed ?? 1, 0, 1);
  if (!(dt > 0) || !(speed > 0) || !Number.isFinite(y) || !Number.isFinite(touch.r)) return clay;
  const brush = brushFor(clay);
  if (y < -brush * 2 || y > clay.height + brush * 2) return clay;
  const want = clamp(touch.r, MIN_R, MAX_R);
  const radii = clay.radii.slice();
  const weights: number[] = new Array(RINGS).fill(0);
  for (let i = 0; i < RINGS; i++) {
    const d = ringY(clay, i) - y;
    const w = Math.exp(-(d * d) / (2 * brush * brush));
    if (w < 0.02) continue;
    weights[i] = w;
    const cur = radii[i]!;
    const rate = want < cur ? PRESS_RATE : PULL_RATE;
    const k = 1 - Math.exp(-rate * dt * w * speed);
    radii[i] = clamp(cur + (want - cur) * k, MIN_R, MAX_R);
  }
  // Light smoothing where the finger is, so the wall stays a curve, not steps.
  const smoothed = radii.slice();
  for (let i = 1; i < RINGS - 1; i++) {
    const w = weights[i]!;
    if (!w) continue;
    const avg = (radii[i - 1]! + radii[i + 1]!) / 2;
    smoothed[i] = radii[i]! + (avg - radii[i]!) * Math.min(0.5, 6 * dt * w);
  }
  return { height: clay.height, radii: smoothed };
}

/**
 * Pull the clay up taller or press it down shorter. The clay keeps its
 * volume, so a taller pot gets thinner and a shorter one wider (as far as
 * the wheel allows).
 */
export function setClayHeight(clay: Clay, height: number): Clay {
  if (!Number.isFinite(height)) return clay;
  const h = clamp(height, MIN_H, MAX_H);
  if (Math.abs(h - clay.height) < 1e-9) return clay;
  const k = Math.sqrt(clay.height / h);
  return { height: h, radii: clay.radii.map((r) => clamp(r * k, MIN_R, MAX_R)) };
}

/**
 * The pot forms customers order. A form is a side profile: control points
 * of [height fraction 0..1, radius] joined by a smooth curve. Units: the
 * widest a pot can be on the wheel is radius 1; heights run 0..MAX_H.
 */

export const MIN_R = 0.1;
export const MAX_R = 1;
export const MIN_H = 0.3;
export const MAX_H = 2;

export type ShapeId = "katora" | "gamala" | "diyo" | "matka" | "ghaito" | "kalash" | "surahi";

export interface ShapeDef {
  id: ShapeId;
  name: string;
  /** Name in Nepali (Devanagari). */
  nepali: string;
  /** One line about what the pot is for. */
  about: string;
  height: number;
  points: [t: number, r: number][];
  /** 1 easiest .. 5 hardest. */
  difficulty: number;
}

export const SHAPES: Record<ShapeId, ShapeDef> = {
  katora: {
    id: "katora",
    name: "Katora",
    nepali: "कटोरा",
    about: "A small open bowl.",
    height: 0.55,
    points: [
      [0, 0.32],
      [0.35, 0.52],
      [0.7, 0.66],
      [1, 0.74],
    ],
    difficulty: 1,
  },
  gamala: {
    id: "gamala",
    name: "Gamala",
    nepali: "गमला",
    about: "A flower pot with a thick rim.",
    height: 1.05,
    points: [
      [0, 0.36],
      [0.5, 0.48],
      [0.86, 0.58],
      [0.92, 0.68],
      [1, 0.68],
    ],
    difficulty: 2,
  },
  diyo: {
    id: "diyo",
    name: "Diyo",
    nepali: "दियो",
    about: "A small oil lamp, shallow and wide.",
    height: 0.34,
    points: [
      [0, 0.3],
      [0.4, 0.46],
      [0.8, 0.6],
      [1, 0.66],
    ],
    difficulty: 2,
  },
  matka: {
    id: "matka",
    name: "Matka",
    nepali: "मटका",
    about: "A big round pot that keeps water cool.",
    height: 1.3,
    points: [
      [0, 0.34],
      [0.2, 0.7],
      [0.48, 0.88],
      [0.76, 0.68],
      [0.9, 0.46],
      [1, 0.54],
    ],
    difficulty: 3,
  },
  ghaito: {
    id: "ghaito",
    name: "Ghaito",
    nepali: "घैंटो",
    about: "A water pot with a round belly and a narrow neck.",
    height: 1.5,
    points: [
      [0, 0.3],
      [0.18, 0.58],
      [0.42, 0.78],
      [0.62, 0.68],
      [0.8, 0.36],
      [0.9, 0.3],
      [1, 0.42],
    ],
    difficulty: 4,
  },
  kalash: {
    id: "kalash",
    name: "Kalash",
    nepali: "कलश",
    about: "A puja pot with a wide flared mouth.",
    height: 1.35,
    points: [
      [0, 0.28],
      [0.28, 0.66],
      [0.52, 0.72],
      [0.7, 0.42],
      [0.84, 0.32],
      [1, 0.62],
    ],
    difficulty: 4,
  },
  surahi: {
    id: "surahi",
    name: "Surahi",
    nepali: "सुराही",
    about: "A tall water jug with a long thin neck.",
    height: 1.8,
    points: [
      [0, 0.3],
      [0.22, 0.66],
      [0.42, 0.6],
      [0.58, 0.28],
      [0.86, 0.2],
      [1, 0.3],
    ],
    difficulty: 5,
  },
};

export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[];

export interface Profile {
  height: number;
  /** Radius at height y (0 above the top). */
  radiusAt(y: number): number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Smooth curve through the points (Catmull-Rom on the radius, linear in t between points). */
export function curveAt(points: [number, number][], t: number): number {
  const tt = clamp(t, 0, 1);
  let i = 0;
  while (i < points.length - 2 && tt > points[i + 1]![0]) i++;
  const p0 = points[Math.max(0, i - 1)]!;
  const p1 = points[i]!;
  const p2 = points[i + 1]!;
  const p3 = points[Math.min(points.length - 1, i + 2)]!;
  const span = p2[0] - p1[0] || 1;
  const u = (tt - p1[0]) / span;
  const m1 = ((p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0])) * span;
  const m2 = ((p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0])) * span;
  const u2 = u * u;
  const u3 = u2 * u;
  const r =
    (2 * u3 - 3 * u2 + 1) * p1[1] +
    (u3 - 2 * u2 + u) * m1 +
    (-2 * u3 + 3 * u2) * p2[1] +
    (u3 - u2) * m2;
  // Keep the curve between its two neighbouring points' range (no wild overshoot).
  const lo = Math.min(p1[1], p2[1]) - 0.06;
  const hi = Math.max(p1[1], p2[1]) + 0.06;
  return clamp(r, Math.max(MIN_R, lo), Math.min(MAX_R, hi));
}

/** The target outline for a form, optionally a little taller/wider than standard. */
export function shapeProfile(id: ShapeId, heightScale = 1, radiusScale = 1): Profile {
  const def = SHAPES[id];
  const height = clamp(def.height * heightScale, MIN_H, MAX_H);
  return {
    height,
    radiusAt(y: number) {
      if (y < 0 || y > height) return 0;
      return clamp(curveAt(def.points, y / height) * radiusScale, MIN_R, MAX_R);
    },
  };
}

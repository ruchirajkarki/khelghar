import type { Point, Spot } from "./maths";

/** The parts of the valley that come back to life, from the top down. */
export interface Place extends Spot {
  id: string;
  name: string;
  /** How far its green reaches. */
  r: number;
}

export const PLACES = {
  tarn: { id: "tarn", name: "The tarn bowl", x: 1005, z: 420, r: 330 },
  steps: { id: "steps", name: "Farrow Steps", x: 1000, z: 1040, r: 400 },
  pines: { id: "pines", name: "The pine shelf", x: 1230, z: 1560, r: 430 },
  mirror: { id: "mirror", name: "Mirror Lake", x: 860, z: 1640, r: 330 },
  gorge: { id: "gorge", name: "The Narrows", x: 1040, z: 2190, r: 330 },
  farm: { id: "farm", name: "Gorge Farm", x: 1080, z: 2480, r: 230 },
  orchard: { id: "orchard", name: "Orchard Town", x: 1030, z: 2790, r: 430 },
  mills: { id: "mills", name: "Tallowmill", x: 430, z: 3030, r: 310 },
  pass: { id: "pass", name: "The White Pass", x: 1590, z: 2705, r: 300 },
  pan: { id: "pan", name: "The Salt Pan", x: 990, z: 3480, r: 470 },
  delta: { id: "delta", name: "Edgewater", x: 1080, z: 3800, r: 380 },
} satisfies Record<string, Place>;

/** Old shepherds' bells, hung where only a good flier goes. Heights are over the ground. */
const HUNG: readonly (Spot & { up: number; where: string })[] = [
  { x: 1112, z: 718, up: 11, where: "in the notch above the falls" },
  { x: 640, z: 300, up: 9, where: "on the snow shoulder over the tarn" },
  { x: 1282, z: 985, up: 12, where: "over the small terraces" },
  { x: 902, z: 1632, up: 14, where: "low over Mirror Lake" },
  { x: 1470, z: 1520, up: 16, where: "at the top of the pines" },
  { x: 985, z: 2150, up: 12, where: "at the bend of the Narrows" },
  { x: 1088, z: 2302, up: 10, where: "at the foot of the Narrows" },
  { x: 1060, z: 2712, up: 22, where: "among the orchards" },
  { x: 432, z: 2905, up: 15, where: "behind the mills" },
  { x: 1604, z: 2702, up: 8, where: "down in the ravine" },
  { x: 985, z: 3475, up: 12, where: "in the middle of the pan" },
  { x: 1000, z: 4052, up: 45, where: "past the edge, where the river falls" },
];

export interface Bell extends Point {
  where: string;
}

/** Bells hang from the ground up, so they need to know the ground. */
export const hangBells = (ground: (x: number, z: number) => number): Bell[] =>
  HUNG.map((b) => ({ x: b.x, z: b.z, y: Math.max(ground(b.x, b.z), 0) + b.up, where: b.where }));

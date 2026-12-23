/** Built and grown things that stand in the caves: columns, houses, bones, bolts. They take blows and break. */

import type { Mat } from "./materials";
import { len, type V3 } from "./math";
import { reach, type Shape, sdf } from "./shapes";

export interface Solid {
  id: string;
  model: string;
  at: V3;
  s: Shape;
  /** Turn about "up" of the model. */
  spin: number;
  size: number;
  mat: Mat;
  /** Seconds of drilling it can take. Infinity never breaks. */
  hp: number;
  full: number;
  shake: number;
  gone: boolean;
  /** Middle and size, for quick looks. */
  c: V3;
  r: number;
}

export function solid(
  o: Omit<Solid, "hp" | "shake" | "gone" | "c" | "r" | "full" | "spin" | "size"> & {
    hp?: number;
    spin?: number;
    size?: number;
  },
): Solid {
  const { c, r } = reach(o.s);
  const hp = o.hp ?? Number.POSITIVE_INFINITY;
  return { spin: 0, size: 1, ...o, hp, full: hp, shake: 0, gone: false, c, r };
}

export const solidDistance = (s: Solid, p: V3) => {
  const far = Math.hypot(p[0] - s.c[0], p[1] - s.c[1], p[2] - s.c[2]) - s.r;
  return far > 4 ? far : sdf(s.s, p[0], p[1], p[2]);
};
export function solidOut(s: Solid, p: V3): V3 {
  const e = 0.1;
  const g: V3 = [
    sdf(s.s, p[0] + e, p[1], p[2]) - sdf(s.s, p[0] - e, p[1], p[2]),
    sdf(s.s, p[0], p[1] + e, p[2]) - sdf(s.s, p[0], p[1] - e, p[2]),
    sdf(s.s, p[0], p[1], p[2] + e) - sdf(s.s, p[0], p[1], p[2] - e),
  ];
  const l = len(g);
  return l < 1e-6 ? [0, 1, 0] : [g[0] / l, g[1] / l, g[2] / l];
}

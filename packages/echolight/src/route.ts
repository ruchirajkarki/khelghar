/** Finding a way through a cave: used by stalkers, and by the pilot that proves each cave. */
import { type Cave, type Point, STEP } from "./cave";

export interface Route {
  /** Cost to the goal from every node; Infinity where there is no way. */
  cost: Float32Array;
  next: Int32Array;
}

/**
 * Ways to `goal` from everywhere, for a flyer that needs `radius` of space.
 * `toll` makes some places dear, or shut (Infinity).
 */
export function routesTo(
  cave: Cave,
  goal: Point,
  radius: number,
  toll: (x: number, y: number) => number = () => 0,
): Route {
  const { nx, ny, sdf } = cave;
  const cost = new Float32Array(nx * ny).fill(Infinity);
  // What each node costs to enter, worked out once.
  const enter = new Float32Array(nx * ny).fill(-1);
  const next = new Int32Array(nx * ny).fill(-1);
  // Buckets instead of a heap: every step costs at least STEP.
  const buckets: number[][] = [];
  const width = 0.5;
  const put = (n: number, c: number) => {
    const b = Math.floor(c / width);
    buckets[b] ??= [];
    buckets[b].push(n);
  };
  const gi = Math.round(goal.x / STEP);
  const gj = Math.round(goal.y / STEP);
  for (let j = gj - 2; j <= gj + 2; j++) {
    for (let i = gi - 2; i <= gi + 2; i++) {
      const n = j * nx + i;
      if (i < 0 || j < 0 || i >= nx || j >= ny || sdf[n] < radius) continue;
      cost[n] = Math.hypot(i * STEP - goal.x, j * STEP - goal.y);
      put(n, cost[n]);
    }
  }
  for (let b = 0; b < buckets.length; b++) {
    const list = buckets[b];
    if (!list) continue;
    for (let q = 0; q < list.length; q++) {
      const n = list[q];
      if (Math.floor(cost[n] / width) !== b) continue;
      const i = n % nx;
      const j = (n - i) / nx;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i + di;
          const c = j + dj;
          if ((!di && !dj) || a < 0 || c < 0 || a >= nx || c >= ny) continue;
          const m = c * nx + a;
          if (sdf[m] < radius) continue;
          if (enter[m] < 0) {
            // Hugging the walls costs a little, so routes keep to the middle.
            enter[m] = 1 + Math.max(0, 1.1 - sdf[m]) * 0.6 + toll(a * STEP, c * STEP);
          }
          const step = STEP * (di && dj ? Math.SQRT2 : 1) * enter[m];
          if (cost[n] + step < cost[m] - 1e-4) {
            cost[m] = cost[n] + step;
            next[m] = n;
            if (cost[m] < Infinity) put(m, cost[m]);
          }
        }
      }
    }
  }
  return { cost, next };
}

/** The best node to start from near a spot, or -1. */
export function nodeNear(cave: Cave, route: Route, at: Point): number {
  const gi = Math.round(at.x / STEP);
  const gj = Math.round(at.y / STEP);
  let best = -1;
  let least = Infinity;
  for (let j = gj - 2; j <= gj + 2; j++) {
    for (let i = gi - 2; i <= gi + 2; i++) {
      if (i < 0 || j < 0 || i >= cave.nx || j >= cave.ny) continue;
      const n = j * cave.nx + i;
      const c = route.cost[n] + 2 * Math.hypot(i * STEP - at.x, j * STEP - at.y);
      if (c < least) {
        least = c;
        best = n;
      }
    }
  }
  return best;
}

/** The spot `ahead` nodes further along the way, or null if there's no way. */
export function follow(cave: Cave, route: Route, at: Point, ahead: number): Point | null {
  let n = nodeNear(cave, route, at);
  if (n < 0) return null;
  for (let k = 0; k < ahead && route.next[n] >= 0; k++) n = route.next[n];
  const i = n % cave.nx;
  return { x: i * STEP, y: ((n - i) / cave.nx) * STEP };
}

/** How far it is to the goal from here, tolls included. */
export function wayLength(cave: Cave, route: Route, at: Point): number {
  const n = nodeNear(cave, route, at);
  return n < 0 ? Infinity : route.cost[n];
}

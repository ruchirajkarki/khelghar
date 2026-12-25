/**
 * Every place an octopus could be, joined up: used to prove the building can
 * be got through, to set par for the errands, and to steer the simulated
 * players. Points lie near a surface or in water; the graph is worked out as
 * it's searched.
 */
import { BODY, type Pool } from "./octo";
import { touch, type World } from "./solids";
import { add, clone, dist, type V3, v3 } from "./vec";

const CELL = 0.2;

export interface Way {
  points: V3[];
  length: number;
}

export class Ways {
  private spots = new Map<number, V3 | null>();
  private t = touch();
  private m = v3();
  constructor(
    private world: World,
    private pools: Pool[],
    /** Places to stay out of: spinning fans, steam. */
    private avoid: (p: V3) => boolean = () => false,
  ) {}

  forget() {
    this.spots.clear();
  }

  private key(i: number, j: number, k: number) {
    return (i + 1024) * 4194304 + (j + 1024) * 2048 + (k + 1024);
  }

  wet(p: V3) {
    for (const w of this.pools)
      if (
        p.x > w.lo.x &&
        p.x < w.hi.x &&
        p.z > w.lo.z &&
        p.z < w.hi.z &&
        p.y > w.lo.y &&
        p.y < w.hi.y
      )
        return true;
    return false;
  }

  private spot(i: number, j: number, k: number): V3 | null {
    const key = this.key(i, j, k);
    const was = this.spots.get(key);
    if (was !== undefined) return was;
    const p = v3((i + 0.5) * CELL, (j + 0.5) * CELL, (k + 0.5) * CELL);
    let out: V3 | null = null;
    this.world.probe(p, this.t);
    for (let q = 0; q < 6 && this.t.d < BODY.beak + 0.008; q++) {
      add(p, this.t.n, Math.min(0.06, BODY.beak + 0.01 - this.t.d));
      this.world.probe(p, this.t);
    }
    const inside =
      Math.abs(p.x - (i + 0.5) * CELL) < CELL * 0.75 &&
      Math.abs(p.y - (j + 0.5) * CELL) < CELL * 0.75 &&
      Math.abs(p.z - (k + 0.5) * CELL) < CELL * 0.75;
    if (
      inside &&
      this.t.d >= BODY.beak + 0.004 &&
      (this.t.d < 0.3 || this.wet(p)) &&
      !this.avoid(p)
    )
      out = p;
    this.spots.set(key, out);
    return out;
  }

  joined(a: V3, b: V3, steps = 2): boolean {
    for (let q = 1; q <= steps; q++) {
      const t = q / (steps + 1);
      this.m.x = a.x + (b.x - a.x) * t;
      this.m.y = a.y + (b.y - a.y) * t;
      this.m.z = a.z + (b.z - a.z) * t;
      if (this.world.distance(this.m) < BODY.beak - 0.004) return false;
    }
    return true;
  }

  private near(p: V3): [number, number, number] | null {
    const c = [p.x, p.y, p.z].map((v) => Math.floor(v / CELL));
    let best: [number, number, number] | null = null;
    let l = 1.1;
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++)
        for (let k = -3; k <= 3; k++) {
          const s = this.spot(c[0] + i, c[1] + j, c[2] + k);
          if (!s) continue;
          const d = dist(s, p);
          if (d < l && this.joined(p, s)) {
            l = d;
            best = [c[0] + i, c[1] + j, c[2] + k];
          }
        }
    return best;
  }

  /** The way from a to within `close` of b, or null if there isn't one. */
  find(a: V3, b: V3, close = 0.5, limit = 400_000): Way | null {
    const from = this.near(a);
    if (!from) return null;
    const cost = new Map<number, number>();
    const came = new Map<number, number>();
    const at = new Map<number, [number, number, number]>();
    const heap: [number, number][] = [];
    const push = (f: number, k: number) => {
      let i = heap.length;
      heap.push([f, k]);
      while (i) {
        const q = (i - 1) >> 1;
        if (heap[q][0] <= heap[i][0]) break;
        [heap[q], heap[i]] = [heap[i], heap[q]];
        i = q;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop() as [number, number];
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2])
            if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top[1];
    };
    const s = this.key(...from);
    cost.set(s, 0);
    at.set(s, from);
    push(0, s);
    const done = new Set<number>();
    while (heap.length && done.size < limit) {
      const c = pop();
      if (done.has(c)) continue;
      done.add(c);
      const [i, j, k] = at.get(c) as [number, number, number];
      const p = this.spot(i, j, k) as V3;
      const g = cost.get(c) as number;
      if (dist(p, b) < close) {
        const points: V3[] = [];
        for (let q: number | undefined = c; q !== undefined; q = came.get(q)) {
          const [x, y, z] = at.get(q) as [number, number, number];
          points.push(clone(this.spot(x, y, z) as V3));
        }
        points.reverse();
        return { points, length: g };
      }
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (let z = -1; z <= 1; z++) {
            if (!x && !y && !z) continue;
            const q = this.key(i + x, j + y, k + z);
            if (done.has(q)) continue;
            const o = this.spot(i + x, j + y, k + z);
            if (!o || !this.joined(p, o)) continue;
            const n = g + dist(p, o);
            if (n < (cost.get(q) ?? 1e9)) {
              cost.set(q, n);
              came.set(q, c);
              at.set(q, [i + x, j + y, k + z]);
              // Lean toward the goal: a good way found soon beats the best way found late.
              push(n + dist(o, b) * 1.6, q);
            }
          }
    }
    return null;
  }
}

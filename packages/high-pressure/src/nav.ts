/** Finds ways through a place, on foot and through the air, for the pilots. */
import type { Game } from "./game";
import { type Vec, vec } from "./vec";

export const STEP = 0.8;
const WAYS: [number, number, number, number][] = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      if (y && x && z) continue;
      WAYS.push([x, y, z, Math.hypot(x, y, z)]);
    }

export class Nav {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  private open: Uint8Array;
  private cost: Float32Array;
  private from: Int32Array;
  private mark: Int32Array;
  private stamp = 0;
  private soft = new Set<number>();
  private heat: Float32Array;
  private heated: number[] = [];
  private heapK: number[] = [];
  private heapV: number[] = [];

  constructor(private g: Game) {
    const { lo, hi } = g.place;
    this.nx = Math.ceil((hi.x - lo.x) / STEP) + 1;
    this.ny = Math.ceil((hi.y - lo.y) / STEP) + 1;
    this.nz = Math.ceil((hi.z - lo.z) / STEP) + 1;
    const n = this.nx * this.ny * this.nz;
    this.open = new Uint8Array(n);
    this.cost = new Float32Array(n);
    this.from = new Int32Array(n);
    this.mark = new Int32Array(n);
    this.heat = new Float32Array(n);
    this.refresh();
  }

  /** Forget what was open: a floor fell or a door moved. */
  refresh() {
    this.open.fill(0);
    this.soft.clear();
    for (const [id] of this.g.glass) this.soft.add(id);
    for (const d of this.g.doors) {
      if (!d.def.shut) this.soft.add(d.shut.id);
      this.soft.add(d.leaf.id);
    }
  }

  at(p: Vec): number {
    const { lo } = this.g.place;
    const x = Math.min(this.nx - 1, Math.max(0, Math.round((p.x - lo.x) / STEP)));
    const y = Math.min(this.ny - 1, Math.max(0, Math.round((p.y - lo.y) / STEP)));
    const z = Math.min(this.nz - 1, Math.max(0, Math.round((p.z - lo.z) / STEP)));
    return x + this.nx * (y + this.ny * z);
  }

  /** Spread the heat of every flame over the cells round it. */
  private warm() {
    for (const i of this.heated) this.heat[i] = 0;
    this.heated.length = 0;
    const w = vec();
    for (const s of this.g.fire.spots) {
      if (s.flame <= 0) continue;
      const m = this.at(vec(s.p.x, s.p.y - 0.2, s.p.z));
      for (let x = -2; x <= 2; x++)
        for (let y = -2; y <= 2; y++)
          for (let z = -2; z <= 2; z++) {
            const i = this.shift(m, x, y, z);
            if (i < 0) continue;
            const p = this.spot(i);
            w.x = p.x - s.p.x;
            w.y = p.y - s.p.y;
            w.z = p.z - s.p.z;
            const h = 1 - Math.sqrt(w.x * w.x + w.y * w.y * (w.y > 0 ? 0.38 : 2) + w.z * w.z) / 1.6;
            if (h <= 0) continue;
            if (this.heat[i] === 0) this.heated.push(i);
            this.heat[i] += h * s.flame;
          }
    }
  }

  /** Feet position of a cell. */
  spot(i: number): Vec {
    const { lo } = this.g.place;
    const x = i % this.nx;
    const y = Math.floor(i / this.nx) % this.ny;
    const z = Math.floor(i / (this.nx * this.ny));
    return vec(lo.x + x * STEP, lo.y + y * STEP, lo.z + z * STEP);
  }

  /** 1 shut, 2 in the air, 3 with a floor just under it. */
  kind(i: number): number {
    let k = this.open[i];
    if (k) return k;
    const p = this.spot(i);
    const s = this.g.solids;
    const low = vec(p.x, p.y + 0.42, p.z);
    const high = vec(p.x, p.y + 0.85, p.z);
    if (s.blocked(low, 0.33, this.soft) || s.blocked(high, 0.33, this.soft)) k = 1;
    else {
      const f = s.floor(vec(p.x, p.y + 0.4, p.z), 1.35);
      k = f > p.y - 0.85 ? 3 : 2;
    }
    if (this.g.place.sea !== undefined && p.y < this.g.place.sea + 0.3) k = 1;
    this.open[i] = k;
    return k;
  }

  private push(k: number, v: number) {
    const K = this.heapK;
    const V = this.heapV;
    let i = K.length;
    K.push(k);
    V.push(v);
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (K[j] <= k) break;
      K[i] = K[j];
      V[i] = V[j];
      i = j;
    }
    K[i] = k;
    V[i] = v;
  }

  private popKey = 0;
  private pop(): number {
    const K = this.heapK;
    const V = this.heapV;
    const top = V[0];
    this.popKey = K[0];
    const k = K.pop()!;
    const v = V.pop()!;
    const n = K.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let j = i * 2 + 1;
        if (j >= n) break;
        if (j + 1 < n && K[j + 1] < K[j]) j++;
        if (K[j] >= k) break;
        K[i] = K[j];
        V[i] = V[j];
        i = j;
      }
      K[i] = k;
      V[i] = v;
    }
    return top;
  }

  /**
   * Shortest way from `a` to the first cell that will do. `far` is a floor on
   * what is left to go (0 when unknown). Null when there is none.
   */
  seek(
    a: Vec,
    done: (i: number, p: Vec, kind: number) => boolean,
    o: { goal?: Vec; fear?: number; most?: number; short?: number } = {},
  ): Vec[] | null {
    this.stamp++;
    if (o.fear) this.warm();
    this.heapK.length = 0;
    this.heapV.length = 0;
    let start = this.at(vec(a.x, a.y + 0.2, a.z));
    if (this.kind(start) === 1) {
      // Wedged against something: any open neighbour will do.
      let best = -1;
      let near = 1e9;
      for (const [x, y, z] of WAYS) {
        const i = this.shift(start, x, y, z);
        if (i < 0 || this.kind(i) === 1) continue;
        const p = this.spot(i);
        const d = Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
        if (d < near) {
          near = d;
          best = i;
        }
      }
      if (best < 0) return null;
      start = best;
    }
    const goal = o.goal;
    const short = o.short ?? 0;
    const guess = (p: Vec) =>
      goal ? Math.max(0, Math.hypot(p.x - goal.x, p.y - goal.y, p.z - goal.z) - short) : 0;
    this.mark[start] = this.stamp;
    this.cost[start] = 0;
    this.from[start] = -1;
    this.push(guess(this.spot(start)), start);
    let count = 0;
    const most = o.most ?? 60000;
    while (this.heapK.length > 0) {
      const i = this.pop();
      const p = this.spot(i);
      const c = this.cost[i];
      if (this.popKey > c + guess(p) + 1e-3) continue;
      const kind = this.kind(i);
      if (done(i, p, kind)) {
        const path: Vec[] = [];
        for (let j = i; j >= 0; j = this.from[j]) path.push(this.spot(j));
        return path.reverse();
      }
      if (++count > most) return null;
      for (const [x, y, z, l] of WAYS) {
        const j = this.shift(i, x, y, z);
        if (j < 0) continue;
        const k = this.kind(j);
        if (k === 1) continue;
        // Diagonals must not cut corners.
        if (
          x &&
          z &&
          (this.kind(this.shift(i, x, 0, 0)) === 1 || this.kind(this.shift(i, 0, 0, z)) === 1)
        )
          continue;
        if (
          y &&
          (x || z) &&
          this.kind(this.shift(i, 0, y, 0)) === 1 &&
          this.kind(this.shift(i, x, 0, z)) === 1
        )
          continue;
        let w = l * STEP * (k === 3 ? 1 : y < 0 ? 1.05 : y > 0 ? 1.9 : 1.6);
        if (o.fear) {
          const h = this.heat[j];
          if (h > 0.05) w += h * o.fear;
        }
        const q = c + w;
        if (this.mark[j] === this.stamp && this.cost[j] <= q) continue;
        this.mark[j] = this.stamp;
        this.cost[j] = q;
        this.from[j] = i;
        this.push(q + guess(this.spot(j)), j);
      }
    }
    return null;
  }

  private shift(i: number, x: number, y: number, z: number): number {
    const a = (i % this.nx) + x;
    const b = (Math.floor(i / this.nx) % this.ny) + y;
    const c = Math.floor(i / (this.nx * this.ny)) + z;
    if (a < 0 || b < 0 || c < 0 || a >= this.nx || b >= this.ny || c >= this.nz) return -1;
    return a + this.nx * (b + this.ny * c);
  }

  /** Room enough to go straight from a to b? */
  straight(a: Vec, b: Vec): boolean {
    const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const n = Math.ceil(l / 0.35);
    const p = vec();
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      p.x = a.x + (b.x - a.x) * t;
      p.y = a.y + (b.y - a.y) * t + 0.45;
      p.z = a.z + (b.z - a.z) * t;
      if (this.g.solids.blocked(p, 0.36, this.soft)) return false;
      p.y += 0.4;
      if (this.g.solids.blocked(p, 0.36, this.soft)) return false;
    }
    return true;
  }
}

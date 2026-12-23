/** Where a person or a penguin can walk, and the way round the furniture. */
import type { World } from "./solids";
import { type V3, v3 } from "./vec";

const CELL = 0.25;

export class FloorMap {
  private free: Int8Array;
  private w: number;
  private h: number;
  private p = v3();

  constructor(
    private world: World,
    readonly lo: V3,
    readonly hi: V3,
    readonly floor: number,
    private radius: number,
    private heights: number[],
  ) {
    this.w = Math.ceil((hi.x - lo.x) / CELL);
    this.h = Math.ceil((hi.z - lo.z) / CELL);
    this.free = new Int8Array(this.w * this.h).fill(-1);
  }

  /** Is there room to stand, and a floor to stand on? */
  at(i: number, k: number): boolean {
    if (i < 0 || k < 0 || i >= this.w || k >= this.h) return false;
    const c = k * this.w + i;
    if (this.free[c] < 0) {
      this.p.x = this.lo.x + (i + 0.5) * CELL;
      this.p.z = this.lo.z + (k + 0.5) * CELL;
      let ok = true;
      for (const y of this.heights) {
        this.p.y = this.floor + y;
        if (this.world.distance(this.p) < Math.min(this.radius, y - 0.02)) ok = false;
      }
      this.p.y = this.floor + 0.05;
      if (ok && this.world.distance(this.p) > 0.12) ok = false;
      this.free[c] = ok ? 1 : 0;
    }
    return this.free[c] === 1;
  }

  /** Doors have moved: look again. */
  forget() {
    this.free.fill(-1);
  }

  private cell(x: number, z: number): [number, number] {
    return [Math.floor((x - this.lo.x) / CELL), Math.floor((z - this.lo.z) / CELL)];
  }

  private nearest(x: number, z: number): [number, number] | null {
    const [i, k] = this.cell(x, z);
    for (let r = 0; r < 14; r++)
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          if (Math.max(Math.abs(a), Math.abs(b)) === r && this.at(i + a, k + b))
            return [i + a, k + b];
    return null;
  }

  /** Straight from one point to another without bumping into anything? */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const l = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(l / (CELL * 0.6));
    for (let s = 0; s <= n; s++) {
      const t = n ? s / n : 0;
      const [i, k] = this.cell(ax + (bx - ax) * t, az + (bz - az) * t);
      if (!this.at(i, k)) return false;
    }
    return true;
  }

  /** Corners to walk through, ending as near the goal as anyone can stand. */
  path(ax: number, az: number, bx: number, bz: number): [number, number][] {
    const from = this.nearest(ax, az);
    const to = this.nearest(bx, bz);
    if (!from || !to) return [];
    const n = this.w * this.h;
    const came = new Int32Array(n).fill(-1);
    const start = from[1] * this.w + from[0];
    const goal = to[1] * this.w + to[0];
    const cost = new Float32Array(n).fill(1e9);
    cost[start] = 0;
    const open: [number, number][] = [[0, start]];
    while (open.length) {
      let m = 0;
      for (let q = 1; q < open.length; q++) if (open[q][0] < open[m][0]) m = q;
      const [, c] = open.splice(m, 1)[0];
      if (c === goal) break;
      const i = c % this.w;
      const k = (c - i) / this.w;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          if ((!a && !b) || !this.at(i + a, k + b)) continue;
          if (a && b && (!this.at(i + a, k) || !this.at(i, k + b))) continue;
          const q = (k + b) * this.w + i + a;
          const g = cost[c] + (a && b ? Math.SQRT2 : 1);
          if (g < cost[q] - 1e-4) {
            cost[q] = g;
            came[q] = c;
            open.push([g + Math.hypot(i + a - to[0], k + b - to[1]), q]);
          }
        }
    }
    if (goal !== start && came[goal] < 0) return [];
    const cells: [number, number][] = [];
    for (let c = goal; c >= 0; c = came[c]) {
      const i = c % this.w;
      cells.push([this.lo.x + (i + 0.5) * CELL, this.lo.z + ((c - i) / this.w + 0.5) * CELL]);
      if (c === start) break;
    }
    cells.reverse();
    // Cut the corners that can be cut.
    const out: [number, number][] = [];
    let at = 0;
    while (at < cells.length - 1) {
      let far = at + 1;
      for (let j = Math.min(cells.length - 1, at + 30); j > at + 1; j--)
        if (this.clear(cells[at][0], cells[at][1], cells[j][0], cells[j][1])) {
          far = j;
          break;
        }
      out.push(cells[far]);
      at = far;
    }
    return out;
  }
}

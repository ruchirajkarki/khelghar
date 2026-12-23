/**
 * What you can stand on, bump into and spray: boxes (turned any way) and
 * upright cylinders, kept in a grid so that asking about one spot is cheap.
 */
import { type Vec, vec } from "./vec";

export interface Solid {
  id: number;
  shape: "box" | "cyl";
  /** Middle. */
  c: Vec;
  /** Half sizes. A cylinder uses h.x as its radius. */
  h: Vec;
  /** Turned about y, then tipped about its own x. */
  yaw: number;
  tip: number;
  /** Rotation, row by row (local to world). */
  m: number[];
  /** Switched off: a door that is open, a floor that fell. */
  off: boolean;
  /** Things standing on it are carried along at this speed (belts). */
  belt?: Vec;
  /** Lets water, sight and the hose through (netting, railings). */
  thin?: boolean;
  /** A lid only the camera ignores, and nothing burns on. */
  hidden?: boolean;
  /** Moves by itself. Not kept in the grid. */
  moving?: boolean;
  /** Speed it moved with in the last step. */
  v?: Vec;
}

export interface Hit {
  t: number;
  n: Vec;
  solid: Solid;
}

export function rotation(yaw: number, tip: number): number[] {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(tip);
  const sx = Math.sin(tip);
  // Ry * Rx
  return [cy, sy * sx, sy * cx, 0, cx, -sx, -sy, cy * sx, cy * cx];
}

const CELL = 4;
const key = (i: number, j: number, k: number) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);

export class Solids {
  list: Solid[] = [];
  movers: Solid[] = [];
  private grid = new Map<number, Solid[]>();
  private stamp = 0;
  private seen = new Map<number, number>();

  add(s: Omit<Solid, "id" | "m" | "off"> & { off?: boolean }): Solid {
    const solid: Solid = {
      ...s,
      id: this.list.length,
      m: rotation(s.yaw, s.tip),
      off: s.off ?? false,
    };
    this.list.push(solid);
    if (solid.moving) {
      solid.v = vec();
      this.movers.push(solid);
      return solid;
    }
    const e = this.reach(solid);
    for (let i = Math.floor((s.c.x - e.x) / CELL); i <= Math.floor((s.c.x + e.x) / CELL); i++)
      for (let j = Math.floor((s.c.y - e.y) / CELL); j <= Math.floor((s.c.y + e.y) / CELL); j++)
        for (let k = Math.floor((s.c.z - e.z) / CELL); k <= Math.floor((s.c.z + e.z) / CELL); k++) {
          const q = key(i, j, k);
          const cell = this.grid.get(q);
          if (cell) cell.push(solid);
          else this.grid.set(q, [solid]);
        }
    return solid;
  }

  /** Half size of the upright box around it. */
  reach(s: Solid): Vec {
    if (s.shape === "cyl") return vec(s.h.x, s.h.y, s.h.x);
    const { m, h } = s;
    return vec(
      Math.abs(m[0]) * h.x + Math.abs(m[1]) * h.y + Math.abs(m[2]) * h.z,
      Math.abs(m[3]) * h.x + Math.abs(m[4]) * h.y + Math.abs(m[5]) * h.z,
      Math.abs(m[6]) * h.x + Math.abs(m[7]) * h.y + Math.abs(m[8]) * h.z,
    );
  }

  /** Push a ball out of everything. Calls `touch` with the way out for each thing met. */
  push(p: Vec, r: number, touch?: (n: Vec, s: Solid, depth: number) => void): boolean {
    let any = false;
    const i0 = Math.floor((p.x - r) / CELL);
    const i1 = Math.floor((p.x + r) / CELL);
    const j0 = Math.floor((p.y - r) / CELL);
    const j1 = Math.floor((p.y + r) / CELL);
    const k0 = Math.floor((p.z - r) / CELL);
    const k1 = Math.floor((p.z + r) / CELL);
    this.stamp++;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let k = k0; k <= k1; k++) {
          const cell = this.grid.get(key(i, j, k));
          if (!cell) continue;
          for (const s of cell) {
            if (s.off || this.seen.get(s.id) === this.stamp) continue;
            this.seen.set(s.id, this.stamp);
            if (this.skip?.has(s.id)) continue;
            if (this.pushOne(p, r, s, touch)) any = true;
          }
        }
    for (const s of this.movers) if (!s.off && this.pushOne(p, r, s, touch)) any = true;
    return any;
  }

  private n = vec();

  private pushOne(
    p: Vec,
    r: number,
    s: Solid,
    touch?: (n: Vec, s: Solid, depth: number) => void,
  ): boolean {
    const { m, h, c } = s;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const dz = p.z - c.z;
    const n = this.n;
    let depth: number;
    if (s.shape === "cyl") {
      const q = Math.hypot(dx, dz);
      const over = q - h.x;
      const up = Math.abs(dy) - h.y;
      if (over > r || up > r) return false;
      const sy = dy < 0 ? -1 : 1;
      const ux = q > 1e-6 ? dx / q : 1;
      const uz = q > 1e-6 ? dz / q : 0;
      if (over > 0 && up > 0) {
        const l = Math.hypot(over, up);
        if (l > r) return false;
        n.x = (ux * over) / l;
        n.y = (sy * up) / l;
        n.z = (uz * over) / l;
        depth = r - l;
      } else if (over > up) {
        n.x = ux;
        n.y = 0;
        n.z = uz;
        depth = r - over;
      } else {
        n.x = 0;
        n.y = sy;
        n.z = 0;
        depth = r - up;
      }
    } else {
      // Into the box's own space.
      const lx = m[0] * dx + m[3] * dy + m[6] * dz;
      const ly = m[1] * dx + m[4] * dy + m[7] * dz;
      const lz = m[2] * dx + m[5] * dy + m[8] * dz;
      const ax = Math.abs(lx) - h.x;
      const ay = Math.abs(ly) - h.y;
      const az = Math.abs(lz) - h.z;
      if (ax > r || ay > r || az > r) return false;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      if (ax > 0 || ay > 0 || az > 0) {
        const ox = ax > 0 ? ax : 0;
        const oy = ay > 0 ? ay : 0;
        const oz = az > 0 ? az : 0;
        const l = Math.sqrt(ox * ox + oy * oy + oz * oz);
        if (l > r) return false;
        nx = (lx < 0 ? -ox : ox) / l;
        ny = (ly < 0 ? -oy : oy) / l;
        nz = (lz < 0 ? -oz : oz) / l;
        depth = r - l;
      } else if (ay >= ax && ay >= az) {
        ny = ly < 0 ? -1 : 1;
        depth = r - ay;
      } else if (ax > az) {
        nx = lx < 0 ? -1 : 1;
        depth = r - ax;
      } else {
        nz = lz < 0 ? -1 : 1;
        depth = r - az;
      }
      n.x = m[0] * nx + m[1] * ny + m[2] * nz;
      n.y = m[3] * nx + m[4] * ny + m[5] * nz;
      n.z = m[6] * nx + m[7] * ny + m[8] * nz;
    }
    p.x += n.x * depth;
    p.y += n.y * depth;
    p.z += n.z * depth;
    touch?.(n, s, depth);
    return true;
  }

  /** First thing hit going from `o` along unit `d` for at most `max`. */
  ray(o: Vec, d: Vec, max: number, out: Hit, skip?: (s: Solid) => boolean): boolean {
    let best = max;
    let found = false;
    this.stamp++;
    // Walk the grid.
    let i = Math.floor(o.x / CELL);
    let j = Math.floor(o.y / CELL);
    let k = Math.floor(o.z / CELL);
    const si = d.x > 0 ? 1 : -1;
    const sj = d.y > 0 ? 1 : -1;
    const sk = d.z > 0 ? 1 : -1;
    const ix = Math.abs(d.x) < 1e-9 ? 1e9 : CELL / Math.abs(d.x);
    const iy = Math.abs(d.y) < 1e-9 ? 1e9 : CELL / Math.abs(d.y);
    const iz = Math.abs(d.z) < 1e-9 ? 1e9 : CELL / Math.abs(d.z);
    let tx = Math.abs(d.x) < 1e-9 ? 1e9 : ((i + (si > 0 ? 1 : 0)) * CELL - o.x) / d.x;
    let ty = Math.abs(d.y) < 1e-9 ? 1e9 : ((j + (sj > 0 ? 1 : 0)) * CELL - o.y) / d.y;
    let tz = Math.abs(d.z) < 1e-9 ? 1e9 : ((k + (sk > 0 ? 1 : 0)) * CELL - o.z) / d.z;
    let t = 0;
    while (t <= best) {
      const cell = this.grid.get(key(i, j, k));
      if (cell)
        for (const s of cell) {
          if (s.off || this.seen.get(s.id) === this.stamp) continue;
          this.seen.set(s.id, this.stamp);
          if (skip?.(s)) continue;
          const q = this.rayOne(o, d, best, s, out.n);
          if (q >= 0) {
            best = q;
            out.solid = s;
            found = true;
          }
        }
      if (tx < ty && tx < tz) {
        t = tx;
        tx += ix;
        i += si;
      } else if (ty < tz) {
        t = ty;
        ty += iy;
        j += sj;
      } else {
        t = tz;
        tz += iz;
        k += sk;
      }
    }
    for (const s of this.movers) {
      if (s.off || skip?.(s)) continue;
      const q = this.rayOne(o, d, best, s, out.n);
      if (q >= 0) {
        best = q;
        out.solid = s;
        found = true;
      }
    }
    out.t = best;
    return found;
  }

  private rayOne(o: Vec, d: Vec, max: number, s: Solid, n: Vec): number {
    const { m, h, c } = s;
    const dx = o.x - c.x;
    const dy = o.y - c.y;
    const dz = o.z - c.z;
    if (s.shape === "cyl") {
      let t0 = -1e9;
      let t1 = 1e9;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      const a = d.x * d.x + d.z * d.z;
      const b = dx * d.x + dz * d.z;
      const e = dx * dx + dz * dz - h.x * h.x;
      if (a < 1e-9) {
        if (e > 0) return -1;
      } else {
        const q = b * b - a * e;
        if (q < 0) return -1;
        const w = Math.sqrt(q);
        t0 = (-b - w) / a;
        t1 = (-b + w) / a;
        nx = (dx + d.x * t0) / h.x;
        nz = (dz + d.z * t0) / h.x;
      }
      if (Math.abs(d.y) < 1e-9) {
        if (Math.abs(dy) > h.y) return -1;
      } else {
        const u = (-h.y - dy) / d.y;
        const v = (h.y - dy) / d.y;
        const near = Math.min(u, v);
        if (near > t0) {
          t0 = near;
          nx = 0;
          nz = 0;
          ny = d.y > 0 ? -1 : 1;
        }
        t1 = Math.min(t1, Math.max(u, v));
      }
      if (t0 > t1 || t0 < 0 || t0 > max) return -1;
      n.x = nx;
      n.y = ny;
      n.z = nz;
      return t0;
    }
    let t0 = -1e9;
    let t1 = 1e9;
    let axis = 0;
    let sign = 1;
    for (let a = 0; a < 3; a++) {
      const p = m[a] * dx + m[3 + a] * dy + m[6 + a] * dz;
      const v = m[a] * d.x + m[3 + a] * d.y + m[6 + a] * d.z;
      const e = a === 0 ? h.x : a === 1 ? h.y : h.z;
      if (Math.abs(v) < 1e-9) {
        if (Math.abs(p) > e) return -1;
        continue;
      }
      let u = (-e - p) / v;
      let w = (e - p) / v;
      let g = -1;
      if (u > w) {
        const x = u;
        u = w;
        w = x;
        g = 1;
      }
      if (u > t0) {
        t0 = u;
        axis = a;
        sign = g;
      }
      if (w < t1) t1 = w;
      if (t0 > t1) return -1;
    }
    if (t0 < 0 || t0 > max) return -1;
    n.x = m[axis] * sign;
    n.y = m[3 + axis] * sign;
    n.z = m[6 + axis] * sign;
    return t0;
  }

  private hit: Hit = { t: 0, n: vec(), solid: null as unknown as Solid };
  private way = vec();

  /** Can `a` see `b`? */
  clear(a: Vec, b: Vec, skip?: (s: Solid) => boolean): boolean {
    const w = this.way;
    w.x = b.x - a.x;
    w.y = b.y - a.y;
    w.z = b.z - a.z;
    const l = Math.sqrt(w.x * w.x + w.y * w.y + w.z * w.z);
    if (l < 1e-6) return true;
    w.x /= l;
    w.y /= l;
    w.z /= l;
    return !this.ray(a, w, l, this.hit, skip);
  }

  /** Height of the first floor under a spot, or -Infinity. */
  floor(p: Vec, max = 100): number {
    this.way.x = 0;
    this.way.y = -1;
    this.way.z = 0;
    return this.ray(p, this.way, max, this.hit) ? p.y - this.hit.t : Number.NEGATIVE_INFINITY;
  }

  /** How steep the floor under a spot is, radians. */
  slope(p: Vec): number {
    const f = this.floor({ x: p.x, y: p.y + 0.4, z: p.z }, 1.4);
    return f === Number.NEGATIVE_INFINITY ? 0 : Math.abs(this.hit.solid.tip);
  }

  /** Is this spot within r of something solid? */
  blocked(p: Vec, r: number, skip?: Set<number>): boolean {
    this.skip = skip;
    this.probe.x = p.x;
    this.probe.y = p.y;
    this.probe.z = p.z;
    const hit = this.push(this.probe, r);
    this.skip = undefined;
    return hit;
  }
  private probe = vec();
  private skip: Set<number> | undefined;
}

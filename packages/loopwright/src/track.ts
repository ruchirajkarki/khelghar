import type { Head } from "./head";
import { DS } from "./tuning";

/** What a stretch of rails is, beyond its shape. */
export const FLAG = {
  AIR: 1,
  GATE: 2,
  TWIST_END: 4,
  STATION: 8,
  HOOP: 16,
  LOST: 32,
  OLD: 64,
} as const;

const FIELDS = [
  "x",
  "y",
  "z",
  "fx",
  "fy",
  "fz",
  "wx",
  "wy",
  "wz",
  "ux",
  "uy",
  "uz",
  "kx",
  "ky",
  "kz",
  "bank",
  "v",
  "s",
  "l",
  "base",
  "clear",
] as const;
type Field = (typeof FIELDS)[number];

/** Rails already laid, as a sample every half metre. Grows, and can be torn back. */
export class Track {
  n = 0;
  private room = 0;
  x!: Float64Array;
  y!: Float64Array;
  z!: Float64Array;
  fx!: Float64Array;
  fy!: Float64Array;
  fz!: Float64Array;
  wx!: Float64Array;
  wy!: Float64Array;
  wz!: Float64Array;
  ux!: Float64Array;
  uy!: Float64Array;
  uz!: Float64Array;
  kx!: Float64Array;
  ky!: Float64Array;
  kz!: Float64Array;
  bank!: Float64Array;
  /** Speed the train was expected to have here when the rails were laid. */
  v!: Float64Array;
  s!: Float64Array;
  l!: Float64Array;
  /** Ground or water under it, and room to the nearest solid thing. */
  base!: Float64Array;
  clear!: Float64Array;
  flag = new Uint8Array(0);
  /** Nearest solid's number, or -1; and which gate or hoop, plus one. */
  near = new Int32Array(0);
  mark = new Uint16Array(0);

  constructor(room = 6000) {
    this.grow(room);
  }

  private grow(room: number) {
    this.room = room;
    const me = this as unknown as Record<Field, Float64Array>;
    for (const k of FIELDS) {
      const a = new Float64Array(room);
      if (me[k]) a.set(me[k]);
      me[k] = a;
    }
    const f = new Uint8Array(room);
    f.set(this.flag);
    this.flag = f;
    const n = new Int32Array(room);
    n.set(this.near);
    this.near = n;
    const m = new Uint16Array(room);
    m.set(this.mark);
    this.mark = m;
  }

  /** Metres of rail. */
  get end(): number {
    return (this.n - 1) * DS;
  }

  push(h: Head, base: number, clear: number, near: number, flag: number, mark: number, v: number) {
    if (this.n === this.room) this.grow(this.room * 2);
    const i = this.n++;
    this.x[i] = h.x;
    this.y[i] = h.y;
    this.z[i] = h.z;
    this.fx[i] = h.fx;
    this.fy[i] = h.fy;
    this.fz[i] = h.fz;
    this.wx[i] = h.wx;
    this.wy[i] = h.wy;
    this.wz[i] = h.wz;
    this.ux[i] = h.ux;
    this.uy[i] = h.uy;
    this.uz[i] = h.uz;
    this.kx[i] = h.kx;
    this.ky[i] = h.ky;
    this.kz[i] = h.kz;
    this.bank[i] = h.bank;
    this.v[i] = v;
    this.s[i] = h.s;
    this.l[i] = h.l;
    this.base[i] = base;
    this.clear[i] = clear;
    this.near[i] = near;
    this.flag[i] = flag;
    this.mark[i] = mark;
  }

  /** Put a railhead back where sample i is. */
  headAt(i: number, h: Head) {
    h.x = this.x[i];
    h.y = this.y[i];
    h.z = this.z[i];
    h.fx = this.fx[i];
    h.fy = this.fy[i];
    h.fz = this.fz[i];
    h.wx = this.wx[i];
    h.wy = this.wy[i];
    h.wz = this.wz[i];
    h.ux = this.ux[i];
    h.uy = this.uy[i];
    h.uz = this.uz[i];
    h.bank = this.bank[i];
    h.s = this.s[i];
    h.l = this.l[i];
    h.cx = h.cy = h.roll = h.loop = 0;
    h.twistAt = h.twistLen = 0;
    h.air = (this.flag[i] & FLAG.AIR) !== 0;
  }

  /** Slope at a distance, for the train's weight. */
  slope(d: number): number {
    const i = Math.max(0, Math.min(this.n - 1, d / DS));
    const a = Math.floor(i);
    const b = Math.min(this.n - 1, a + 1);
    return this.fy[a] + (this.fy[b] - this.fy[a]) * (i - a);
  }

  /** Push along the seats' up, in g, at sample i and speed v. 1 is standing still. */
  feel(i: number, v: number): number {
    const v2 = (v * v) / 9.81;
    return (
      (this.kx[i] * this.ux[i] + this.ky[i] * this.uy[i] + this.kz[i] * this.uz[i]) * v2 +
      this.uy[i]
    );
  }
}

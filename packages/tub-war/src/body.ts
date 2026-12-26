/**
 * Anything that floats: ships, ducks, ice, corks. A hull is a handful of
 * points, each a small column that the water lifts, tips and drags on its own,
 * so pitching, rolling, surfing, listing, grounding and capsizing all come out
 * of the water by themselves.
 *
 * A hull's own axes: bow at +z, y up, port at +x.
 */
import { clamp } from "./random";
import { G, type Sample, type Water } from "./water";

export interface Hull {
  /** Length, width, and how deep it sits when dry and still. */
  long: number;
  wide: number;
  draft: number;
  /** Keel to deck edge. Water over that edge gets in. */
  deep: number;
  /** Height of the weight above the keel. High is tippy. */
  heft: number;
  /** How strongly it swings back upright, like a toy with lead in its keel. */
  right: number;
  /** 0 a box, 1 a sharp bow. */
  sharp: number;
  /** How hard the water grips it lengthways and sideways. */
  slip: number;
  grip: number;
  /** Weight compared with the water it pushes aside at rest; 1 for ships. */
  mass?: number;
  /** Can take water in and sink. */
  sinks: boolean;
}

const ALONG = 5;
const ACROSS = 3;
/** How fast water over the deck gets in. */
const FILL = 0.62;
export const POINTS = ALONG * ACROSS;

const s: Sample = { eta: 0, rise: 0, sx: 0, sz: 0, u: 0, w: 0, depth: 0 };

export class Body {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Which way it faces, as a quaternion. */
  qx = 0;
  qy = 0;
  qz = 0;
  qw = 1;
  /** Spin, about the world's axes. */
  wx = 0;
  wy = 0;
  wz = 0;
  /** Water inside, 0 to 1. At 1 it goes down. */
  flood = 0;
  /** How readily it ships water; 1 is normal. */
  thirst = 1;
  /** Water still to come in through holes. */
  leak = 0;
  sunk = false;
  /** Seconds since it sank. */
  under = 0;
  /** How much of the keel is on the bottom, 0 to 1. */
  aground = 0;
  /** Water over the deck this step. */
  swamped = 0;
  /** How much of the hull is wet, 0 to 1. */
  wet = 1;
  readonly m: number;
  private readonly ix: number;
  private readonly iy: number;
  private readonly iz: number;
  private readonly px = new Float64Array(POINTS);
  private readonly pz = new Float64Array(POINTS);
  private readonly share = new Float64Array(POINTS);
  /** The turn matrix, kept fresh by spin(). */
  readonly r = new Float64Array(9);

  constructor(
    readonly hull: Hull,
    x: number,
    z: number,
    heading: number,
    y = 0,
  ) {
    let sum = 0;
    for (let a = 0; a < ALONG; a++)
      for (let b = 0; b < ACROSS; b++) {
        const t = (a / (ALONG - 1)) * 2 - 1;
        const i = a * ACROSS + b;
        const taper = 1 - hull.sharp * (t > 0 ? t * t * 0.62 : t * t * 0.22);
        this.pz[i] = t * hull.long * 0.43;
        this.px[i] = (b - 1) * hull.wide * 0.4 * taper;
        this.share[i] = taper * (b === 1 ? 1.25 : 1);
        sum += this.share[i];
      }
    for (let i = 0; i < POINTS; i++) this.share[i] /= sum;
    this.m = hull.long * hull.wide * hull.draft * 0.7 * (hull.mass ?? 1);
    const { long: L, wide: B, deep: D } = hull;
    // Weight sits towards the middle of a toy, so it answers waves briskly.
    this.ix = (L * L + D * D) / 13;
    this.iy = (L * L + B * B) / 13;
    this.iz = (B * B + D * D) / 9;
    this.x = x;
    this.z = z;
    this.y = y + hull.heft - hull.draft;
    this.qy = Math.sin(heading / 2);
    this.qw = Math.cos(heading / 2);
    this.turn();
  }

  /** Refresh the turn matrix from the quaternion. Columns are port, up, bow. */
  turn() {
    const { qx, qy, qz, qw, r } = this;
    r[0] = 1 - 2 * (qy * qy + qz * qz);
    r[1] = 2 * (qx * qy - qz * qw);
    r[2] = 2 * (qx * qz + qy * qw);
    r[3] = 2 * (qx * qy + qz * qw);
    r[4] = 1 - 2 * (qx * qx + qz * qz);
    r[5] = 2 * (qy * qz - qx * qw);
    r[6] = 2 * (qx * qz - qy * qw);
    r[7] = 2 * (qy * qz + qx * qw);
    r[8] = 1 - 2 * (qx * qx + qy * qy);
  }

  /** 1 upright, 0 on its side, -1 upside down. */
  get upright() {
    return this.r[4];
  }
  /** Lean: positive with the port side up. */
  get roll() {
    return this.r[3];
  }
  /** Positive with the bow up. */
  get pitch() {
    return this.r[5];
  }
  get heading() {
    return Math.atan2(this.r[2], this.r[8]);
  }
  get speed() {
    return Math.sqrt(this.vx * this.vx + this.vz * this.vz);
  }

  /** Speed up (per unit of weight) at a spot given from the centre. */
  kick(fx: number, fy: number, fz: number, ax: number, ay: number, az: number) {
    this.vx += fx;
    this.vy += fy;
    this.vz += fz;
    // Turning force in the hull's own axes, where its resistance is simple.
    const tx = ay * fz - az * fy;
    const ty = az * fx - ax * fz;
    const tz = ax * fy - ay * fx;
    this.twist(tx, ty, tz);
  }

  twist(tx: number, ty: number, tz: number) {
    const { r } = this;
    const a = (r[0] * tx + r[3] * ty + r[6] * tz) / this.ix;
    const b = (r[1] * tx + r[4] * ty + r[7] * tz) / this.iy;
    const c = (r[2] * tx + r[5] * ty + r[8] * tz) / this.iz;
    this.wx += r[0] * a + r[1] * b + r[2] * c;
    this.wy += r[3] * a + r[4] * b + r[5] * c;
    this.wz += r[6] * a + r[7] * b + r[8] * c;
  }

  step(dt: number, water: Water) {
    const { hull, r, px, pz, share } = this;
    this.vy -= G * dt;
    const lift = (G * dt) / hull.draft / (hull.mass ?? 1);
    const low = -hull.heft;
    let fx = 0;
    let fy = 0;
    let fz = 0;
    let tx = 0;
    let ty = 0;
    let tz = 0;
    let wet = 0;
    let floor = 0;
    let over = 0;
    for (let i = 0; i < POINTS; i++) {
      const lx = px[i];
      const lz = pz[i];
      // The keel point, from the centre of weight, in the world's axes.
      const ax = r[0] * lx + r[1] * low + r[2] * lz;
      const ay = r[3] * lx + r[4] * low + r[5] * lz;
      const az = r[6] * lx + r[7] * low + r[8] * lz;
      const wx = this.x + ax;
      const wy = this.y + ay;
      const wz = this.z + az;
      water.sample(wx, wz, s);
      // Upside down, the deck is the lowest part.
      const tall = hull.deep * r[4];
      const base = tall < 0 ? wy + tall : wy;
      const size = Math.max(0.25 * hull.wide, Math.abs(tall));
      const sub = clamp(s.eta - base, 0, size);
      const m = share[i];
      let gx = 0;
      let gy = 0;
      let gz = 0;
      if (sub > 0) {
        const full = sub / size;
        wet += m * full;
        const up = sub * m * lift * (this.sunk ? 0.4 : 1);
        gy += up;
        // The slope of a wave carries what floats on it.
        const slope = Math.sqrt(s.sx * s.sx + s.sz * s.sz);
        const cap = slope > 1.1 ? 1.1 / slope : 1;
        gx -= up * s.sx * cap;
        gz -= up * s.sz * cap;
        // Drag against the water, light along the keel and heavy across it.
        const vx = this.vx + this.wy * az - this.wz * ay - s.u;
        const vy = this.vy + this.wz * ax - this.wx * az - s.rise;
        const vz = this.vz + this.wx * ay - this.wy * ax - s.w;
        const along = vx * r[2] + vz * r[8];
        const side = vx * r[0] + vz * r[6];
        const k1 = m * dt * full * (hull.slip + 0.12 * Math.abs(along));
        const k2 = m * dt * full * (hull.grip + 0.25 * Math.abs(side));
        gx -= r[2] * along * k1 + r[0] * side * k2;
        gz -= r[8] * along * k1 + r[6] * side * k2;
        gy -= clamp(vy, -8, 8) * m * dt * full * 2.6;
      }
      if (sub > 0 && !this.sunk && lx !== 0) {
        const edge = s.eta - (wy + hull.deep * r[4]);
        if (edge > 0) over += m * Math.min(edge, 0.8);
      }
      const bed = water.bedAt(wx, wz);
      const deep = bed - base;
      if (deep > 0) {
        const vx = this.vx + this.wy * az - this.wz * ay;
        const vy = this.vy + this.wz * ax - this.wx * az;
        const vz = this.vz + this.wx * ay - this.wy * ax;
        const stop = m * clamp(Math.min(deep, 0.6) * 260 * dt - vy * 9 * dt, 0, 3);
        gy += stop;
        // Slide off whatever is under the keel, and rub against it.
        const e = 0.35;
        const nx = clamp((water.bedAt(wx - e, wz) - water.bedAt(wx + e, wz)) / (2 * e), -1.4, 1.4);
        const nz = clamp((water.bedAt(wx, wz - e) - water.bedAt(wx, wz + e)) / (2 * e), -1.4, 1.4);
        gx += stop * nx * 0.55;
        gz += stop * nz * 0.55;
        const rub = Math.min(stop * 0.75, m * 0.4);
        const v = Math.sqrt(vx * vx + vz * vz) + 0.05;
        gx -= (vx / v) * Math.min(rub, v * m);
        gz -= (vz / v) * Math.min(rub, v * m);
        floor += m;
      }
      fx += gx;
      fy += gy;
      fz += gz;
      // Buoyancy acts half way up the wet part.
      const by = ay + sub * 0.5;
      tx += by * gz - az * gy;
      ty += az * gx - ax * gz;
      tz += ax * gy - by * gx;
    }
    // Water inside runs to the low side and weighs it down.
    if (this.flood > 0 && !this.sunk) {
      const load = this.flood * G * dt * ((hull.deep - hull.draft) / hull.draft) * 0.92;
      const lean = clamp(r[3] * 3.5, -1, 1) * hull.wide * 0.2;
      const trim = clamp(r[5] * 3.5, -1, 1) * hull.long * 0.14;
      const ax = -r[0] * lean - r[2] * trim;
      const az = -r[6] * lean - r[8] * trim;
      fy -= load;
      tx += az * load;
      tz -= ax * load;
    }
    this.vx += fx;
    this.vy += fy;
    this.vz += fz;
    this.twist(tx, ty, tz);
    if (!this.sunk && wet > 0) {
      // Lead in the keel. The more water inside, the less it helps.
      const k = hull.right * dt * Math.min(1, wet * 2) * (1 - 0.75 * this.flood);
      const flip = r[4] < -0.9 ? 0.3 : 0;
      this.wx += -(r[7] + flip * r[2]) * k;
      this.wz += (r[1] + flip * r[8]) * k;
    }
    this.wet = wet;
    this.aground = floor;
    this.swamped = over;
    const spin = 1 - dt * (0.35 + wet * 1.9);
    this.wx *= spin;
    this.wz *= spin;
    this.wy *= 1 - dt * (0.3 + wet * 1.7);
    const w2 = this.wx * this.wx + this.wy * this.wy + this.wz * this.wz;
    if (w2 > 49) {
      const k = 7 / Math.sqrt(w2);
      this.wx *= k;
      this.wy *= k;
      this.wz *= k;
    }
    this.takeOn(dt, over);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    this.spin(dt);
    this.walls(water);
  }

  private takeOn(dt: number, over: number) {
    if (!this.hull.sinks) return;
    if (this.sunk) {
      this.under += dt;
      return;
    }
    const tipped = this.r[4] < 0.25 && this.wet > 0.1 ? (0.25 - this.r[4]) * 0.55 : 0;
    let more = (over * FILL + tipped) * this.thirst;
    if (this.leak > 0) {
      const d = Math.min(this.leak, dt * 0.05);
      this.leak -= d;
      this.flood += d;
    } else if (more <= 0) this.flood = Math.max(0, this.flood - dt * 0.011);
    if (more > 0.9) more = 0.9;
    this.flood += more * dt;
    if (this.flood >= 1) {
      this.flood = 1;
      this.sunk = true;
    }
  }

  private spin(dt: number) {
    const { wx, wy, wz, qx, qy, qz, qw } = this;
    const k = dt * 0.5;
    const a = qx + k * (wx * qw + wy * qz - wz * qy);
    const b = qy + k * (wy * qw + wz * qx - wx * qz);
    const c = qz + k * (wz * qw + wx * qy - wy * qx);
    const d = qw - k * (wx * qx + wy * qy + wz * qz);
    const n = 1 / Math.sqrt(a * a + b * b + c * c + d * d);
    this.qx = a * n;
    this.qy = b * n;
    this.qz = c * n;
    this.qw = d * n;
    this.turn();
  }

  /** Bow and stern each keep half a beam from the walls. */
  private walls(water: Water) {
    const { hull, r } = this;
    const reach = Math.max(0, hull.long * 0.5 - hull.wide * 0.4);
    const round = hull.wide * 0.42 + 0.2;
    for (let e = -1; e <= 1; e += 2) {
      const ax = r[2] * reach * e;
      const az = r[8] * reach * e;
      const x = this.x + ax;
      const z = this.z + az;
      const d = water.roomAt(x, z);
      if (d >= round) continue;
      const q = 0.5;
      let nx = water.roomAt(x + q, z) - water.roomAt(x - q, z);
      let nz = water.roomAt(x, z + q) - water.roomAt(x, z - q);
      const n = Math.sqrt(nx * nx + nz * nz);
      if (n < 1e-4) {
        // Fully inside a wall: head for the middle.
        const l = Math.sqrt(x * x + z * z) + 1e-6;
        nx = -x / l;
        nz = -z / l;
      } else {
        nx /= n;
        nz /= n;
      }
      const push = round - d;
      this.x += nx * push * 0.6;
      this.z += nz * push * 0.6;
      const vx = this.vx + this.wy * az;
      const vz = this.vz - this.wy * ax;
      const v = vx * nx + vz * nz;
      if (v < 0) this.kick(-nx * v * 0.7, 0, -nz * v * 0.7, ax, 0, az);
    }
  }
}

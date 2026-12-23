/**
 * The building as distance fields: how far is this point from the nearest
 * thing, and which way is out? An octopus can stick to anything at any angle,
 * so that one question answers walking, squeezing, gripping, sight and camera.
 */
import { set, type V3, v3 } from "./vec";

export type Shape = "box" | "cyl" | "ball";

export interface SolidDef {
  shape: Shape;
  at: [number, number, number];
  /** Half sizes. A cylinder stands on its local y: [radius, half height, radius]. */
  half: [number, number, number];
  /** Rounding of the edges. */
  round?: number;
  /** Turn about x, then y, then z, in radians. */
  rot?: [number, number, number];
  /** Which skin the octopus takes on here (a layer of the material textures). */
  mat: number;
  /** Colour painted over the material. */
  tint?: number;
  area: string;
  tag?: string;
  /** Light, eyes and the camera go through. */
  clear?: boolean;
  /** Can move or vanish while playing. */
  live?: boolean;
  /** Only stops people and arms, not drawn as part of the shell. */
  ghost?: boolean;
}

export interface Solid extends SolidDef {
  id: number;
  round: number;
  pos: V3;
  /** Rotation, world to local, row by row. */
  m: Float64Array | null;
  /** How far it reaches from its middle. */
  reach: number;
  on: boolean;
  /** Speed of a moving thing, so whoever holds on goes along. */
  vel: V3;
  /** Turning speed about y. */
  spin: number;
}

/** What `World.probe` found. */
export interface Touch {
  d: number;
  n: V3;
  solid: Solid | null;
}

export const FAR = 1.5;
const CELL = 1;
/** How softly two surfaces blend where they meet. */
const BLEND = 0.055;

export const touch = (): Touch => ({ d: FAR, n: v3(0, 1, 0), solid: null });

export function matrix(rot: [number, number, number]): Float64Array {
  const [a, b, c] = rot;
  const [sa, ca, sb, cb, sc, cc] = [
    Math.sin(a),
    Math.cos(a),
    Math.sin(b),
    Math.cos(b),
    Math.sin(c),
    Math.cos(c),
  ];
  // Local to world is Rz Ry Rx; kept transposed, so it takes the world into the solid.
  return Float64Array.of(
    cc * cb,
    sc * cb,
    -sb,
    cc * sb * sa - sc * ca,
    sc * sb * sa + cc * ca,
    cb * sa,
    cc * sb * ca + sc * sa,
    sc * sb * ca - cc * sa,
    cb * ca,
  );
}

const G = v3();
const NONE: Solid[] = [];
/** Distance from a point to one solid; its outward direction is left in `g`. */
export function distanceTo(s: Solid, x: number, y: number, z: number, g: V3): number {
  let px = x - s.pos.x;
  let py = y - s.pos.y;
  let pz = z - s.pos.z;
  const m = s.m;
  if (m) {
    const a = m[0] * px + m[1] * py + m[2] * pz;
    const b = m[3] * px + m[4] * py + m[5] * pz;
    const c = m[6] * px + m[7] * py + m[8] * pz;
    px = a;
    py = b;
    pz = c;
  }
  const r = s.round;
  let d: number;
  let gx: number;
  let gy: number;
  let gz: number;
  if (s.shape === "box") {
    const sx = px < 0 ? -1 : 1;
    const sy = py < 0 ? -1 : 1;
    const sz = pz < 0 ? -1 : 1;
    const qx = px * sx - s.half[0] + r;
    const qy = py * sy - s.half[1] + r;
    const qz = pz * sz - s.half[2] + r;
    if (qx <= 0 && qy <= 0 && qz <= 0) {
      const top = Math.max(qx, qy, qz);
      d = top - r;
      gx = top === qx ? sx : 0;
      gy = top === qx ? 0 : top === qy ? sy : 0;
      gz = top === qx || top === qy ? 0 : sz;
    } else {
      const mx = Math.max(qx, 0);
      const my = Math.max(qy, 0);
      const mz = Math.max(qz, 0);
      const l = Math.sqrt(mx * mx + my * my + mz * mz);
      d = l - r;
      gx = (mx / l) * sx;
      gy = (my / l) * sy;
      gz = (mz / l) * sz;
    }
  } else if (s.shape === "cyl") {
    const l = Math.sqrt(px * px + pz * pz);
    const ux = l > 1e-9 ? px / l : 1;
    const uz = l > 1e-9 ? pz / l : 0;
    const sy = py < 0 ? -1 : 1;
    const qr = l - s.half[0] + r;
    const qy = py * sy - s.half[1] + r;
    if (qr <= 0 && qy <= 0) {
      if (qr > qy) {
        d = qr - r;
        gx = ux;
        gy = 0;
        gz = uz;
      } else {
        d = qy - r;
        gx = 0;
        gy = sy;
        gz = 0;
      }
    } else {
      const mr = Math.max(qr, 0);
      const my = Math.max(qy, 0);
      const k = Math.sqrt(mr * mr + my * my);
      d = k - r;
      gx = (mr / k) * ux;
      gy = (my / k) * sy;
      gz = (mr / k) * uz;
    }
  } else {
    // An egg; exact enough near its skin.
    const [a, b, c] = s.half;
    const k0 = Math.sqrt((px / a) ** 2 + (py / b) ** 2 + (pz / c) ** 2);
    gx = px / (a * a);
    gy = py / (b * b);
    gz = pz / (c * c);
    const k1 = Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (k1 < 1e-9) {
      d = -Math.min(a, b, c);
      gx = 0;
      gy = 1;
      gz = 0;
    } else {
      d = (k0 * (k0 - 1)) / k1;
      gx /= k1;
      gy /= k1;
      gz /= k1;
    }
  }
  if (m)
    set(
      g,
      m[0] * gx + m[3] * gy + m[6] * gz,
      m[1] * gx + m[4] * gy + m[7] * gz,
      m[2] * gx + m[5] * gy + m[8] * gz,
    );
  else set(g, gx, gy, gz);
  return d;
}

export class World {
  readonly solids: Solid[] = [];
  readonly live: Solid[] = [];
  /** Coarse cells know everything near; fine ones, made when first asked for, only what can matter. */
  private cells = new Map<number, Solid[]>();
  private fine = new Map<number, Solid[]>();
  private nd = new Float64Array(64);
  private ng: V3[] = Array.from({ length: 64 }, () => v3());
  private ns: Solid[] = [];
  private tags = new Map<string, Solid>();

  constructor(defs: SolidDef[]) {
    for (const def of defs) {
      const s: Solid = {
        ...def,
        id: this.solids.length,
        round: Math.min(
          def.round ?? 0.02,
          ...(def.shape === "cyl" ? [def.half[0], def.half[1]] : def.half),
        ),
        pos: v3(...def.at),
        m: def.rot?.some((a) => a !== 0) ? matrix(def.rot) : null,
        reach: Math.hypot(def.half[0], def.half[1], def.shape === "cyl" ? 0 : def.half[2]),
        on: true,
        vel: v3(),
        spin: 0,
      };
      this.solids.push(s);
      if (s.tag) this.tags.set(s.tag, s);
      if (s.live) this.live.push(s);
      else this.file(s);
    }
  }

  tag(name: string): Solid {
    const s = this.tags.get(name);
    if (!s) throw new Error(`No solid called ${name}`);
    return s;
  }

  has(name: string) {
    return this.tags.has(name);
  }

  private key(i: number, j: number, k: number) {
    return ((i + 128) << 19) | ((j + 64) << 10) | (k + 256);
  }

  private around(p: V3): Solid[] {
    const i = Math.floor(p.x * 2);
    const j = Math.floor(p.y * 2);
    const k = Math.floor(p.z * 2);
    const key = this.key(i, j, k);
    const was = this.fine.get(key);
    if (was) return was;
    const all = this.cells.get(this.key(i >> 1, j >> 1, k >> 1));
    let out = NONE;
    if (all) {
      const d = all.map((s) => distanceTo(s, i / 2 + 0.25, j / 2 + 0.25, k / 2 + 0.25, G));
      const top = Math.min(...d) + 0.87 + 0.25;
      out = all.filter((_s, q) => d[q] < top);
      // What eyes and the camera look through can hide what stands behind it.
      if (out.some((s) => s.clear)) out = all;
    }
    this.fine.set(key, out);
    return out;
  }

  /** Put a solid in every cell it might matter to. */
  private file(s: Solid) {
    const m = s.m;
    const h = s.half;
    const e = m
      ? [0, 1, 2].map(
          (i) => Math.abs(m[i]) * h[0] + Math.abs(m[3 + i]) * h[1] + Math.abs(m[6 + i]) * h[2],
        )
      : h;
    const lo = [s.pos.x - e[0], s.pos.y - e[1], s.pos.z - e[2]].map((v) =>
      Math.floor((v - FAR) / CELL),
    );
    const hi = [s.pos.x + e[0], s.pos.y + e[1], s.pos.z + e[2]].map((v) =>
      Math.floor((v + FAR) / CELL),
    );
    const g = v3();
    for (let i = lo[0]; i <= hi[0]; i++)
      for (let j = lo[1]; j <= hi[1]; j++)
        for (let k = lo[2]; k <= hi[2]; k++) {
          if (distanceTo(s, i + 0.5, j + 0.5, k + 0.5, g) > FAR + 0.87) continue;
          const key = this.key(i, j, k);
          const list = this.cells.get(key);
          if (list) list.push(s);
          else this.cells.set(key, [s]);
        }
  }

  /** The nearest surface: distance, a softly blended way out, and whose it is. */
  probe(p: V3, out: Touch, clearToo = true, blend = BLEND): Touch {
    let n = 0;
    let best = FAR;
    let who: Solid | null = null;
    const list = this.around(p);
    for (let pass = 0; pass < 2; pass++) {
      const from = pass ? this.live : list;
      for (let i = 0; i < from.length; i++) {
        const s = from[i];
        if (!s.on || (!clearToo && s.clear)) continue;
        if (pass) {
          const r = s.reach + FAR;
          const dx = p.x - s.pos.x;
          const dy = p.y - s.pos.y;
          const dz = p.z - s.pos.z;
          if (dx * dx + dy * dy + dz * dz > r * r) continue;
        }
        const d = distanceTo(s, p.x, p.y, p.z, G);
        if (d < best) {
          best = d;
          who = s;
        }
        if (d < best + 0.25 && n < 64) {
          this.nd[n] = d;
          this.ns[n] = s;
          set(this.ng[n++], G.x, G.y, G.z);
        }
      }
    }
    out.d = best;
    out.solid = who;
    if (!who) {
      set(out.n, 0, 1, 0);
      return out;
    }
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.exp((best - this.nd[i]) / blend);
      if (w < 0.01) continue;
      x += this.ng[i].x * w;
      y += this.ng[i].y * w;
      z += this.ng[i].z * w;
    }
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l > 0.05) set(out.n, x / l, y / l, z / l);
    else
      for (let i = 0; i < n; i++)
        if (this.ns[i] === who) set(out.n, this.ng[i].x, this.ng[i].y, this.ng[i].z);
    return out;
  }

  /** Every surface within reach: its way out and whose it is. */
  near(p: V3, far: number, out: Touch[]): number {
    let n = 0;
    const list = this.around(p);
    for (let i = 0; i < list.length + this.live.length && n < out.length; i++) {
      const s = i < list.length ? list[i] : this.live[i - list.length];
      if (!s.on) continue;
      const d = distanceTo(s, p.x, p.y, p.z, G);
      if (d > far) continue;
      const o = out[n++];
      o.d = d;
      o.solid = s;
      set(o.n, G.x, G.y, G.z);
    }
    return n;
  }

  private rt = touch();
  private rp = v3();
  /** March along a ray. Returns how far it got, up to `max`. */
  ray(from: V3, dir: V3, max: number, clearToo = false, skin = 0.02): number {
    let t = 0;
    for (let i = 0; i < 90 && t < max; i++) {
      set(this.rp, from.x + dir.x * t, from.y + dir.y * t, from.z + dir.z * t);
      const d = this.distance(this.rp, clearToo) - skin;
      if (d < 0.004) return t;
      t += Math.max(d, 0.01);
    }
    return Math.min(t, max);
  }

  /** Only the distance, for rays. */
  distance(p: V3, clearToo = true): number {
    let best = FAR;
    const list = this.around(p);
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s.on || (!clearToo && s.clear)) continue;
      const d = distanceTo(s, p.x, p.y, p.z, G);
      if (d < best) best = d;
    }
    for (let i = 0; i < this.live.length; i++) {
      const s = this.live[i];
      if (!s.on || (!clearToo && s.clear)) continue;
      const r = s.reach + FAR;
      const dx = p.x - s.pos.x;
      const dy = p.y - s.pos.y;
      const dz = p.z - s.pos.z;
      if (dx * dx + dy * dy + dz * dz > r * r) continue;
      const d = distanceTo(s, p.x, p.y, p.z, G);
      if (d < best) best = d;
    }
    return best;
  }

  /** Can a see b, with nothing solid between? */
  sees(a: V3, b: V3, slack = 0.25): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < slack) return true;
    set(this.rt.n, dx / l, dy / l, dz / l);
    return this.ray(a, this.rt.n, l - slack, false, 0) >= l - slack - 0.01;
  }
}

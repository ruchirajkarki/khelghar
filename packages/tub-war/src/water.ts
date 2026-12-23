/**
 * Real moving water: the shallow water equations on a grid. Each cell holds a
 * depth of water over a bed; each side between two cells holds a speed. Waves
 * reflect, cross, add up, steepen in the shallows and break; the bath can be
 * filled, drained and left dry. No water is made or lost except on purpose.
 *
 * x runs across, z along (the player sits at +z), y up. Still water is y = 0.
 */
import { clamp } from "./random";

export const G = 10;
export const CELL = 0.5;
/** A bed this high is a wall. */
export const WALL = 50;
const TOP = 9;

export interface Shape {
  /** Cells across and along, with a ring of wall round the outside. */
  nx: number;
  nz: number;
  /** Height of the bed at a spot; WALL or more is outside. */
  bed: (x: number, z: number) => number;
}

export interface Sample {
  /** Height of the surface, how fast it rises, its slope, its speed. */
  eta: number;
  rise: number;
  sx: number;
  sz: number;
  u: number;
  w: number;
  depth: number;
}

export class Water {
  readonly nx: number;
  readonly nz: number;
  readonly n: number;
  readonly bed: Float32Array;
  /** Depth of water in each cell. */
  readonly h: Float32Array;
  /** Speed through the +x and +z side of each cell. */
  u: Float32Array;
  w: Float32Array;
  readonly foam: Float32Array;
  /** How fast the surface rises. */
  readonly rise: Float32Array;
  /** 1 where water can pass the +x / +z side. */
  private readonly openU: Uint8Array;
  private readonly openW: Uint8Array;
  readonly wall: Uint8Array;
  /** How far each cell is from a wall. */
  readonly room: Float32Array;
  /** Something pressing on the water this step, as a height. */
  private readonly press_: Float32Array;
  private pressed = false;
  private u2: Float32Array;
  private w2: Float32Array;
  private foam2: Float32Array;
  private readonly give: Float32Array;
  readonly x0: number;
  readonly z0: number;
  /** Water that left through the plughole, and came from a tap. */
  drained = 0;
  /** Work out the foam too. It's only for looking at, so tests leave it off. */
  foamy = true;
  /** Waves swallowed near the far edge (the open sea), 0 to 1 a second. */
  readonly calm: Float32Array;
  calmed = false;

  constructor(shape: Shape) {
    const { nx, nz } = shape;
    this.nx = nx;
    this.nz = nz;
    const n = nx * nz;
    this.n = n;
    this.x0 = (-nx * CELL) / 2;
    this.z0 = (-nz * CELL) / 2;
    const f = () => new Float32Array(n);
    this.bed = f();
    this.h = f();
    this.u = f();
    this.w = f();
    this.u2 = f();
    this.w2 = f();
    this.foam = f();
    this.foam2 = f();
    this.give = f();
    this.rise = f();
    this.press_ = f();
    this.room = f();
    this.calm = f();
    this.openU = new Uint8Array(n);
    this.openW = new Uint8Array(n);
    this.wall = new Uint8Array(n);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = k * nx + i;
        const edge = i === 0 || k === 0 || i === nx - 1 || k === nz - 1;
        const b = edge ? WALL : shape.bed(this.x(i), this.z(k));
        this.wall[c] = b >= WALL ? 1 : 0;
        this.bed[c] = b >= WALL ? 0 : b;
        this.h[c] = b >= WALL ? 0 : Math.max(0, -b);
      }
    for (let c = 0; c < n; c++) {
      this.openU[c] = c + 1 < n && !this.wall[c] && !this.wall[c + 1] ? 1 : 0;
      this.openW[c] = c + nx < n && !this.wall[c] && !this.wall[c + nx] ? 1 : 0;
    }
    this.measureRoom();
    // Walls take their neighbours' level, so the picture runs smoothly under the rim.
    this.fillWalls();
  }

  x(i: number) {
    return this.x0 + (i + 0.5) * CELL;
  }
  z(k: number) {
    return this.z0 + (k + 0.5) * CELL;
  }

  private measureRoom() {
    const { nx, nz, room, wall } = this;
    for (let c = 0; c < this.n; c++) room[c] = wall[c] ? 0 : 1e3;
    const D = CELL;
    const E = CELL * Math.SQRT2;
    const relax = (c: number, o: number, d: number) => {
      if (room[o] + d < room[c]) room[c] = room[o] + d;
    };
    for (let round = 0; round < 2; round++) {
      for (let k = 1; k < nz - 1; k++)
        for (let i = 1; i < nx - 1; i++) {
          const c = k * nx + i;
          relax(c, c - 1, D);
          relax(c, c - nx, D);
          relax(c, c - nx - 1, E);
          relax(c, c - nx + 1, E);
        }
      for (let k = nz - 2; k > 0; k--)
        for (let i = nx - 2; i > 0; i--) {
          const c = k * nx + i;
          relax(c, c + 1, D);
          relax(c, c + nx, D);
          relax(c, c + nx + 1, E);
          relax(c, c + nx - 1, E);
        }
    }
  }

  /** Give the wall cells beside water a level to draw. */
  fillWalls() {
    const { nx, nz, wall, h, bed } = this;
    for (let k = 1; k < nz - 1; k++)
      for (let i = 1; i < nx - 1; i++) {
        const c = k * nx + i;
        if (!wall[c]) continue;
        let sum = 0;
        let m = 0;
        for (const o of [c - 1, c + 1, c - nx, c + nx])
          if (!wall[o]) {
            sum += h[o] + bed[o];
            m++;
          }
        if (m) h[c] = sum / m - bed[c];
      }
  }

  /** Push the water within `r` of a spot towards a speed. `k` is 0 to 1. */
  push(x: number, z: number, vx: number, vz: number, r: number, k: number) {
    const { nx, u, w } = this;
    const i0 = Math.max(1, Math.floor((x - r - this.x0) / CELL));
    const i1 = Math.min(nx - 2, Math.ceil((x + r - this.x0) / CELL));
    const k0 = Math.max(1, Math.floor((z - r - this.z0) / CELL));
    const k1 = Math.min(this.nz - 2, Math.ceil((z + r - this.z0) / CELL));
    const v2 = vx * vx + vz * vz + 1e-6;
    for (let q = k0; q <= k1; q++)
      for (let i = i0; i <= i1; i++) {
        const c = q * nx + i;
        const dx = this.x(i) - x;
        const dz = this.z(q) - z;
        const d = (dx * dx + dz * dz) / (r * r);
        if (d >= 1) continue;
        const f = (1 - d) * (1 - d) * k;
        // Only ever adds speed the way the push goes: a hand can't brake a wave by following it.
        const along = (u[c] * vx + w[c] * vz) / v2;
        if (along >= 1) continue;
        if (this.openU[c]) u[c] += (1 - along) * vx * f;
        if (this.openW[c]) w[c] += (1 - along) * vz * f;
      }
  }

  /** Lean on the water: a dent `deep` high, `r` across. Lasts one step. */
  press(x: number, z: number, r: number, deep: number) {
    const { nx, press_ } = this;
    const i0 = Math.max(1, Math.floor((x - r - this.x0) / CELL));
    const i1 = Math.min(nx - 2, Math.ceil((x + r - this.x0) / CELL));
    const k0 = Math.max(1, Math.floor((z - r - this.z0) / CELL));
    const k1 = Math.min(this.nz - 2, Math.ceil((z + r - this.z0) / CELL));
    for (let q = k0; q <= k1; q++)
      for (let i = i0; i <= i1; i++) {
        const dx = this.x(i) - x;
        const dz = this.z(q) - z;
        const d = (dx * dx + dz * dz) / (r * r);
        if (d < 1) press_[q * nx + i] += deep * (1 - d) * (1 - d);
      }
    this.pressed = true;
  }

  /** Pour in (or take out) `volume` of water round a spot. Returns what really moved. */
  pour(x: number, z: number, r: number, volume: number): number {
    const { nx, h, wall } = this;
    const i0 = Math.max(1, Math.floor((x - r - this.x0) / CELL));
    const i1 = Math.min(nx - 2, Math.ceil((x + r - this.x0) / CELL));
    const k0 = Math.max(1, Math.floor((z - r - this.z0) / CELL));
    const k1 = Math.min(this.nz - 2, Math.ceil((z + r - this.z0) / CELL));
    let sum = 0;
    for (let pass = 0; pass < 2; pass++) {
      let moved = 0;
      for (let q = k0; q <= k1; q++)
        for (let i = i0; i <= i1; i++) {
          const c = q * nx + i;
          if (wall[c]) continue;
          const dx = this.x(i) - x;
          const dz = this.z(q) - z;
          const f = 1 - (dx * dx + dz * dz) / (r * r);
          if (f <= 0) continue;
          if (pass === 0) sum += f;
          else {
            const d = Math.max(-h[c], (volume * f) / sum / (CELL * CELL));
            h[c] += d;
            moved += d * CELL * CELL;
          }
        }
      if (sum <= 0) return 0;
      if (pass === 1) return moved;
    }
    return 0;
  }

  step(dt: number, stir = 0.05) {
    const { nx, nz, n, h, bed, openU, openW, press_, rise, wall, calm } = this;
    let { u, w } = this;
    const q = dt / CELL;
    // Carry the speeds along with the flow.
    const u2 = this.u2;
    const w2 = this.w2;
    for (let k = 1; k < nz - 1; k++)
      for (let i = 1; i < nx - 1; i++) {
        const c = k * nx + i;
        if (openU[c]) {
          const a = u[c];
          const b = (w[c] + w[c + 1] + w[c - nx] + w[c + 1 - nx]) * 0.25;
          u2[c] = a * a + b * b < 0.01 ? a : lerpAt(u, nx, i - a * q, k - b * q);
        } else u2[c] = 0;
        if (openW[c]) {
          const b = w[c];
          const a = (u[c] + u[c + nx] + u[c - 1] + u[c - 1 + nx]) * 0.25;
          w2[c] = a * a + b * b < 0.01 ? b : lerpAt(w, nx, i - a * q, k - b * q);
        } else w2[c] = 0;
      }
    this.u2 = u;
    this.w2 = w;
    this.u = u = u2;
    this.w = w = w2;
    // Downhill, and away from whatever presses.
    const s = (G * dt) / CELL;
    const most = 0.45 / q;
    const drag = 1 - stir * dt;
    for (let c = nx; c < n - nx; c++) {
      if (wall[c]) continue;
      const e = h[c] + bed[c];
      if (openU[c]) {
        const o = c + 1;
        const eo = h[o] + bed[o];
        // Dry ground higher than the water beside it stops the flow.
        if ((h[c] < 0.02 && bed[c] >= eo) || (h[o] < 0.02 && bed[o] >= e)) u[c] = 0;
        else {
          const v = (u[c] - s * (eo + press_[o] - e - press_[c])) * drag;
          const deep = (h[c] + h[o]) * 0.5;
          u[c] = settle(deep < 0.6 ? v * (1 - dt * (0.6 - deep) * 2.2) : v, most);
        }
      }
      if (openW[c]) {
        const o = c + nx;
        const eo = h[o] + bed[o];
        if ((h[c] < 0.02 && bed[c] >= eo) || (h[o] < 0.02 && bed[o] >= e)) w[c] = 0;
        else {
          const v = (w[c] - s * (eo + press_[o] - e - press_[c])) * drag;
          const deep = (h[c] + h[o]) * 0.5;
          w[c] = settle(deep < 0.6 ? v * (1 - dt * (0.6 - deep) * 2.2) : v, most);
        }
      }
    }
    if (this.pressed) {
      press_.fill(0);
      this.pressed = false;
    }
    // Move the water. Two passes so no cell gives more than it has.
    const give = this.give;
    give.fill(0);
    for (let c = nx; c < n - nx; c++) {
      if (u[c] > 0) give[c] += u[c];
      else give[c + 1] -= u[c];
      if (w[c] > 0) give[c] += w[c];
      else give[c + nx] -= w[c];
    }
    // give * q is the share of a cell's water that wants to leave.
    for (let c = 0; c < n; c++) give[c] = give[c] * q > 0.9 ? 0.9 / (give[c] * q) : 1;
    rise.fill(0);
    for (let c = nx; c < n - nx; c++) {
      if (openU[c]) {
        const f = u[c] > 0 ? u[c] * h[c] * give[c] : u[c] * h[c + 1] * give[c + 1];
        rise[c] -= f;
        rise[c + 1] += f;
      }
      if (openW[c]) {
        const f = w[c] > 0 ? w[c] * h[c] * give[c] : w[c] * h[c + nx] * give[c + nx];
        rise[c] -= f;
        rise[c + nx] += f;
      }
    }
    const inv = 1 / CELL;
    for (let c = nx; c < n - nx; c++) {
      if (wall[c]) continue;
      rise[c] *= inv;
      h[c] = Math.max(0, h[c] + rise[c] * dt);
      if (h[c] > TOP) h[c] = TOP;
    }
    this.breakers();
    if (this.foamy) this.froth(dt, q);
    if (this.calmed)
      for (let c = 0; c < n; c++) {
        if (!calm[c]) continue;
        const m = 1 - calm[c] * dt;
        u[c] *= m;
        w[c] *= m;
        h[c] += (Math.max(0, -bed[c]) - h[c]) * calm[c] * dt;
      }
  }

  /** Waves that stand too steep fall over: only the steepest part, so big ones break but keep going. */
  private breakers() {
    const { nx, n, h, bed, openU, openW } = this;
    const most = 0.75 * CELL;
    for (let c = nx + 1; c < n - nx - 1; c++) {
      if (openU[c]) {
        const g = h[c + 1] + bed[c + 1] - h[c] - bed[c];
        const over = g > most ? g - most : g < -most ? g + most : 0;
        if (over !== 0) this.fall(c, c + 1, over * 0.12);
      }
      if (openW[c]) {
        const g = h[c + nx] + bed[c + nx] - h[c] - bed[c];
        const over = g > most ? g - most : g < -most ? g + most : 0;
        if (over !== 0) this.fall(c, c + nx, over * 0.12);
      }
    }
  }

  private fall(a: number, b: number, d: number) {
    const { h } = this;
    // Only water gives way, and only as much as is there.
    if (d > 0 ? h[b] < 0.1 + d : h[a] < 0.1 - d) return;
    h[a] += d;
    h[b] -= d;
  }

  private froth(dt: number, q: number) {
    const { nx, nz, h, bed, u, w, openU, openW, wall, foam, foam2 } = this;
    const inv = 1 / CELL;
    const fade = 1 - 0.42 * dt;
    foam2.fill(0);
    for (let k = 1; k < nz - 1; k++)
      for (let i = 1; i < nx - 1; i++) {
        const c = k * nx + i;
        if (wall[c]) continue;
        const a = (u[c] + u[c - 1]) * 0.5;
        const b = (w[c] + w[c - nx]) * 0.5;
        let f = a * a + b * b < 1e-3 ? foam[c] : lerpAt(foam, nx, i - a * q, k - b * q);
        const e = h[c] + bed[c];
        const gx = openU[c] ? h[c + 1] + bed[c + 1] - e : 0;
        const gz = openW[c] ? h[c + nx] + bed[c + nx] - e : 0;
        const steep = Math.sqrt(gx * gx + gz * gz) * inv;
        if (steep > 0.34 && h[c] > 0.05) f += (steep - 0.34) * 9 * dt;
        foam2[c] = f > 1.4 ? 1.4 : f < 1e-4 ? 0 : f * fade;
      }
    foam.set(foam2);
  }

  /** What the water is doing at a spot. */
  sample(x: number, z: number, out: Sample) {
    const { nx, h, rise, u, w } = this;
    const fx = clamp((x - this.x0) / CELL - 0.5, 0.01, nx - 1.01);
    const fz = clamp((z - this.z0) / CELL - 0.5, 0.01, this.nz - 1.01);
    const i = Math.floor(fx);
    const k = Math.floor(fz);
    const a = fx - i;
    const b = fz - k;
    const c = k * nx + i;
    const wa = (1 - a) * (1 - b);
    const wb = a * (1 - b);
    const wc = (1 - a) * b;
    const wd = a * b;
    // A wall beside us counts as level with the water, not as a cliff.
    const e = this.level(c, c + 1, c + nx, c + nx + 1);
    const eb = this.level(c + 1, c, c + nx + 1, c + nx);
    const ec = this.level(c + nx, c + nx + 1, c, c + 1);
    const ed = this.level(c + nx + 1, c + nx, c + 1, c);
    out.eta = e * wa + eb * wb + ec * wc + ed * wd;
    out.sx = ((eb - e) * (1 - b) + (ed - ec) * b) / CELL;
    out.sz = ((ec - e) * (1 - a) + (ed - eb) * a) / CELL;
    out.rise = rise[c] * wa + rise[c + 1] * wb + rise[c + nx] * wc + rise[c + nx + 1] * wd;
    out.depth = h[c] * wa + h[c + 1] * wb + h[c + nx] * wc + h[c + nx + 1] * wd;
    // Speeds live on the sides of cells: close enough to read them half a cell off.
    const left = c > 0 ? c - 1 : c;
    const up = c >= nx ? c - nx : c;
    out.u = (u[c] + u[left]) * 0.5 * (1 - a) + (u[c + 1] + u[c]) * 0.5 * a;
    out.w = (w[c] + w[up]) * 0.5 * (1 - b) + (w[c + nx] + w[c]) * 0.5 * b;
  }

  private level(c: number, a: number, b: number, d: number): number {
    const { wall, h, bed } = this;
    if (!wall[c]) return h[c] + bed[c];
    if (!wall[a]) return h[a] + bed[a];
    if (!wall[b]) return h[b] + bed[b];
    if (!wall[d]) return h[d] + bed[d];
    return 0;
  }

  bedAt(x: number, z: number): number {
    return lerpAt(
      this.bed,
      this.nx,
      clamp((x - this.x0) / CELL - 0.5, 0.01, this.nx - 1.01),
      clamp((z - this.z0) / CELL - 0.5, 0.01, this.nz - 1.01),
    );
  }

  /** Distance to the nearest wall; 0 at the wall. */
  roomAt(x: number, z: number): number {
    return lerpAt(
      this.room,
      this.nx,
      clamp((x - this.x0) / CELL - 0.5, 0.01, this.nx - 1.01),
      clamp((z - this.z0) / CELL - 0.5, 0.01, this.nz - 1.01),
    );
  }

  volume(): number {
    let v = 0;
    for (let c = 0; c < this.n; c++) if (!this.wall[c]) v += this.h[c];
    return v * CELL * CELL;
  }

  /** How rough it is: the mean square height of the waves. */
  roughness(level = 0): number {
    let v = 0;
    let m = 0;
    for (let c = 0; c < this.n; c++)
      if (!this.wall[c] && this.h[c] > 0.05) {
        const e = this.h[c] + this.bed[c] - level;
        v += e * e;
        m++;
      }
    return v / Math.max(1, m);
  }
}

function lerpAt(f: Float32Array, nx: number, x: number, z: number): number {
  const i = Math.floor(x);
  const k = Math.floor(z);
  const a = x - i;
  const b = z - k;
  const c = k * nx + i;
  if (c < 0 || c + nx + 1 >= f.length) return 0;
  return (f[c] * (1 - a) + f[c + 1] * a) * (1 - b) + (f[c + nx] * (1 - a) + f[c + nx + 1] * a) * b;
}

/** Vanishing speeds become nothing: numbers near zero are very slow to add up. */
const settle = (v: number, most: number) =>
  v < 1e-7 && v > -1e-7 ? 0 : v > most ? most : v < -most ? -most : v;

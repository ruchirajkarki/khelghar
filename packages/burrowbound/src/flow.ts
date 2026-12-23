/**
 * Water, lava and loose sand. Every cell holds some; it runs to wherever the
 * planet's pull and the weight behind it say, a little at a time. Only cells
 * that something has disturbed are worked on.
 */
import { BLOCK, blockKey, CELL, Ground, LOOSE, SPAN } from "./ground";
import { MAT } from "./materials";
import type { V3 } from "./math";

const STEP = 127 / 2.5;
const HALF = SPAN / 2;
/** How hard squeezed cells push back. */
const SQUEEZE = 5;
const NEXT = [1, -1, SPAN, -SPAN, SPAN * SPAN, -SPAN * SPAN];
const DIR: V3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export interface Steam {
  at: V3;
  power: number;
}

export class Flow {
  /** Cells to work on. Each block remembers how long its cells have been still. */
  private list: number[] = [];
  private flip = false;
  private beat = 0;
  /** Where water met lava since last asked. */
  steam: Steam[] = [];
  /** Watch the current round one place, to push what floats there. */
  focus: V3 = [0, 0, 0];
  push: V3 = [0, 0, 0];
  /** Water moving near the focus, for the sound of it. */
  rush = 0;
  /** Sand moving near the focus. */
  hiss = 0;

  constructor(readonly ground: Ground) {
    ground.onChange = (cell) => this.wake(cell);
  }

  get busy() {
    return this.list.length;
  }

  wake(cell: number) {
    this.stir(cell, 1);
    for (const n of NEXT) this.stir(cell + n, 1);
  }
  /** Put a cell on the list. `still` is how long it is taken to have been still, plus one. */
  private stir(cell: number, still: number) {
    const x = cell % SPAN;
    const y = Math.floor(cell / SPAN) % SPAN;
    const z = Math.floor(cell / (SPAN * SPAN));
    if (!Ground.inside(x, y, z)) return;
    const b = this.ground.block(blockKey(x >> 4, y >> 4, z >> 4));
    const i = (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
    // Nothing here that could move.
    if (!b.t?.[i] && b.m[i] !== MAT.sand) return;
    if (!b.live) b.live = new Uint8Array(BLOCK ** 3);
    this.stirIn(b.live, i, cell, still);
  }
  private stirIn(live: Uint8Array, i: number, cell: number, still: number) {
    const was = live[i];
    if (was === 0) this.list.push(cell);
    if (was === 0 || still < was) live[i] = still;
  }
  clear() {
    for (const b of this.ground.blocks) if (b?.live) b.live = undefined;
    this.list.length = 0;
    this.steam.length = 0;
  }

  private cap(d: number) {
    const c = 0.5 - d / STEP / CELL;
    return c < 0 ? 0 : Math.min(c , 1);
  }

  /** One beat of the current: call 20 times a second. */
  step() {
    const { ground } = this;
    this.flip = !this.flip;
    this.beat++;
    this.push = [0, 0, 0];
    this.rush *= 0.8;
    this.hiss *= 0.8;
    const cells = this.list;
    this.list = [];
    const lavaTurn = this.beat % 2 === 0;
    // Go through them one way on one beat and the other way on the next.
    for (let n = 0; n < cells.length; n++) {
      const c = cells[this.flip ? cells.length - 1 - n : n];
      const x = c % SPAN;
      const y = Math.floor(c / SPAN) % SPAN;
      const z = Math.floor(c / (SPAN * SPAN));
      const b = ground.block(blockKey(x >> 4, y >> 4, z >> 4));
      const i = (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
      if (!b.live) b.live = new Uint8Array(BLOCK ** 3);
      const still = b.live[i];
      // Off the list now; it goes back on below if there is more to do.
      b.live[i] = 0;
      const wx = (x - HALF) * CELL;
      const wy = (y - HALF) * CELL;
      const wz = (z - HALF) * CELL;
      const r = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1;

      // Packed sand lets go when there is room beside or under it.
      if (b.d[i] > 0 && b.m[i] === MAT.sand) {
        for (let k = 0; k < 6; k++) {
          const e = DIR[k];
          if ((e[0] * wx + e[1] * wy + e[2] * wz) / r > 0.35) continue;
          if (ground.depth(x + e[0], y + e[1], z + e[2]) < -0.35) {
            if (!b.w || !b.t) {
              b.w = new Float32Array(BLOCK ** 3);
              b.t = new Uint8Array(BLOCK ** 3);
            }
            b.d[i] = -Math.round(CELL * 0.5 * STEP);
            b.w[i] = 1;
            b.t[i] = LOOSE.sand;
            ground.touch(c);
            this.wake(c);
            break;
          }
        }
      }
      const kind = b.t?.[i] ?? 0;
      if (!kind || !b.w || !b.t) {
        this.rest(b.live, i, c, still);
        continue;
      }
      if (kind === LOOSE.lava && !lavaTurn) {
        this.stirIn(b.live, i, c, still);
        continue;
      }
      let m = b.w[i];
      const capA = Math.max(0.12, this.cap(b.d[i]));
      let moved = false;
      for (let k = 0; k < 6 && m > 0.001; k++) {
        const e = DIR[k];
        const nx = x + e[0];
        const ny = y + e[1];
        const nz = z + e[2];
        const nb =
          (nx ^ x) < 16 && (ny ^ y) < 16 && (nz ^ z) < 16
            ? b
            : ground.block(blockKey(nx >> 4, ny >> 4, nz >> 4));
        const j = (nx & 15) + BLOCK * ((ny & 15) + BLOCK * (nz & 15));
        const capB = this.cap(nb.d[j]);
        if (capB < 0.12) continue;
        const other = nb.t?.[j] ?? 0;
        let mb = nb.w?.[j] ?? 0;
        if (other && other !== kind && mb > 0.02) {
          if (kind === LOOSE.sand) {
            // Sand sinks through water and lava.
            const down = (e[0] * wx + e[1] * wy + e[2] * wz) / r;
            if (down < -0.4 && nb.w && nb.t && b.w && b.t) {
              nb.w[j] = m;
              nb.t[j] = kind;
              b.w[i] = Math.min(mb, 1);
              b.t[i] = other;
              ground.touch(c);
              ground.touch(c + NEXT[k]);
              this.wake(c);
              this.wake(c + NEXT[k]);
              m = 0;
              moved = true;
              break;
            }
            continue;
          }
          if (other === LOOSE.sand) continue;
          // Water on lava: the lava goes to stone and the water to steam.
          const lava = kind === LOOSE.lava ? c : c + NEXT[k];
          const water = kind === LOOSE.lava ? c + NEXT[k] : c;
          this.steam.push({ at: this.pos(lava), power: Math.min(1, m) });
          if (water === c) {
            m = Math.max(0, m - 0.35);
            b.w[i] = m;
            if (m <= 0) b.t[i] = 0;
          } else if (nb.w && nb.t) {
            nb.w[j] = Math.max(0, mb - 0.35);
            if (nb.w[j] <= 0) nb.t[j] = 0;
          }
          ground.harden(lava, MAT.basalt);
          moved = true;
          if (lava === c) {
            m = 0;
            break;
          }
          continue;
        }
        if (mb <= 0.02) mb = Math.max(0, mb);
        const ox = wx + e[0] * CELL;
        const oy = wy + e[1] * CELL;
        const oz = wz + e[2] * CELL;
        const rn = Math.sqrt(ox * ox + oy * oy + oz * oz);
        const fa = m / capA;
        const fb = mb / capB;
        const ha = r / CELL + (fa <= 1 ? fa : 1 + SQUEEZE * (fa - 1));
        const hb = rn / CELL + (fb <= 1 ? fb : 1 + SQUEEZE * (fb - 1));
        const over = ha - hb;
        let q: number;
        if (kind === LOOSE.sand) {
          if (over < 0.72) continue;
          q = Math.min(m, capB - mb, (over - 0.4) * 0.5);
        } else {
          if (over < (kind === LOOSE.lava ? 0.06 : 0.012)) continue;
          const down = (rn - r) / CELL;
          if (down < -0.3 && fb < 1.4) {
            // Falling: as much as there is room for and a little over, which drives on what's below.
            q = Math.min(m, Math.max(0.02, (capB * 1.4 - mb) * 0.95), over * 0.8);
          } else {
            q =
              (Math.min(capA, capB) * over * 0.55) /
              ((fa > 1 ? SQUEEZE : 1) + (fb > 1 ? SQUEEZE : 1));
          }
          if (kind === LOOSE.lava) q *= 0.3;
          q = Math.min(q, m);
        }
        if (q < 0.003) continue;
        if (!nb.w || !nb.t) {
          nb.w = new Float32Array(BLOCK ** 3);
          nb.t = new Uint8Array(BLOCK ** 3);
        }
        nb.w[j] = mb + q;
        nb.t[j] = kind;
        m -= q;
        if (q > 0.007) {
          moved = true;
          if (!nb.live) nb.live = new Uint8Array(BLOCK ** 3);
          this.stirIn(nb.live, j, c + NEXT[k], 1);
          ground.markCell(nx, ny, nz, nb);
          const dx = wx - this.focus[0];
          const dy = wy - this.focus[1];
          const dz = wz - this.focus[2];
          const far = dx * dx + dy * dy + dz * dz;
          if (far < 25 && kind === LOOSE.water) {
            const s = q * (1 - far / 25);
            this.push[0] += e[0] * s;
            this.push[1] += e[1] * s;
            this.push[2] += e[2] * s;
          }
          if (far < 900) {
            if (kind === LOOSE.water) this.rush += q / (4 + far * 0.1);
            if (kind === LOOSE.sand) this.hiss += q / (4 + far * 0.1);
          }
        }
      }
      if (m > 0 && m < 0.012 && kind !== LOOSE.sand) {
        m = 0;
        moved = true;
      }
      // Loosened sand left as a dusting packs down to nothing.
      if (kind === LOOSE.sand && m < 0.03) m = 0;
      if (b.t[i] === kind) {
        b.w[i] = m;
        if (m <= 0) b.t[i] = 0;
      }
      if (moved) {
        ground.markCell(x, y, z, b);
        this.stirIn(b.live, i, c, 1);
        // What is above or beside may now run in.
        for (let k = 0; k < 6; k++) this.stir(c + NEXT[k], 5);
      } else this.rest(b.live, i, c, still);
    }
  }

  private rest(live: Uint8Array, i: number, c: number, still: number) {
    if (still < 9) this.stirIn(live, i, c, still + 1);
  }
  private pos(c: number): V3 {
    return [
      ((c % SPAN) - HALF) * CELL,
      ((Math.floor(c / SPAN) % SPAN) - HALF) * CELL,
      (Math.floor(c / (SPAN * SPAN)) - HALF) * CELL,
    ];
  }

  /** Suck up water or sand near a line. Returns how much, in cells. */
  drink(a: V3, b: V3, r: number, kind: number, most: number): number {
    let got = 0;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / CELL));
    const seen = new Set<number>();
    for (let s = 0; s <= n; s++) {
      const k = s / n;
      const cx = Math.round((a[0] + (b[0] - a[0]) * k) / CELL + HALF);
      const cy = Math.round((a[1] + (b[1] - a[1]) * k) / CELL + HALF);
      const cz = Math.round((a[2] + (b[2] - a[2]) * k) / CELL + HALF);
      const q = Math.ceil(r / CELL);
      for (let z = cz - q; z <= cz + q; z++)
        for (let y = cy - q; y <= cy + q; y++)
          for (let x = cx - q; x <= cx + q; x++) {
            if (got >= most) return got;
            if ((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 > (r / CELL) ** 2) continue;
            if (!Ground.inside(x, y, z)) continue;
            const c = Ground.cell(x, y, z);
            if (seen.has(c)) continue;
            seen.add(c);
            const blk = this.ground.block(blockKey(x >> 4, y >> 4, z >> 4));
            const i = (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
            if (!blk.t || !blk.w || blk.t[i] !== kind || blk.w[i] <= 0) continue;
            const take = Math.min(blk.w[i], most - got, 0.5);
            blk.w[i] -= take;
            got += take;
            if (blk.w[i] <= 0.001) blk.t[i] = 0;
            blk.changed = true;
            this.ground.touch(c);
            this.wake(c);
          }
    }
    return got;
  }

  /** Total of one kind within a ball, in cells. */
  amount(c: V3, r: number, kind: number): number {
    let sum = 0;
    const q = Math.ceil(r / CELL);
    const cx = Math.round(c[0] / CELL + HALF);
    const cy = Math.round(c[1] / CELL + HALF);
    const cz = Math.round(c[2] / CELL + HALF);
    for (let z = cz - q; z <= cz + q; z++)
      for (let y = cy - q; y <= cy + q; y++)
        for (let x = cx - q; x <= cx + q; x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 > q * q || !Ground.inside(x, y, z))
            continue;
          const b = this.ground.block(blockKey(x >> 4, y >> 4, z >> 4));
          const i = (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
          if (b.t?.[i] === kind && b.w) sum += b.w[i];
        }
    return sum;
  }
}

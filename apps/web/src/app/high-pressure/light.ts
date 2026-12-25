/**
 * Light and dirt, in boxes of air. The place is cut into cells about 1.2 m
 * wide, and two small 3D textures say what each cell is like:
 *
 *  - still: how much lamp light gets there, and how much open sky it sees;
 *  - live: how much fire light, soot and wet there is, changed as you play.
 *
 * Walls, furniture and people all look themselves up in the same boxes, so one
 * fire lights everything round it, soot stays on the walls, and none of it
 * costs a real light.
 */
import type { Game, Solids, Spot, Vec } from "@khelghar/high-pressure";
import * as THREE from "three";
import { linear } from "./surfaces";

const CELL = 1.2;
const U8 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

export class LightBox {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly lo: THREE.Vector3;
  readonly size: THREE.Vector3;
  readonly still: THREE.Data3DTexture;
  readonly live: THREE.Data3DTexture;
  private stillData: Uint8Array;
  private liveData: Uint8Array;
  /** Way open to the next cell along x, y, z. */
  private open: Uint8Array;
  private soot: Float32Array;
  private wet: Float32Array;
  private glow: Float32Array;
  private reachOf = new Map<number, { at: Int32Array; k: Float32Array }>();
  private solids: Solids;
  private count: number;

  constructor(private game: Game) {
    const { lo, hi } = game.place;
    this.solids = game.solids;
    this.nx = Math.ceil((hi.x - lo.x + 4) / CELL);
    this.ny = Math.ceil((hi.y - lo.y + 3) / CELL);
    this.nz = Math.ceil((hi.z - lo.z + 4) / CELL);
    this.lo = new THREE.Vector3(lo.x - 2, lo.y - 1.2, lo.z - 2);
    this.size = new THREE.Vector3(this.nx * CELL, this.ny * CELL, this.nz * CELL);
    this.count = this.nx * this.ny * this.nz;
    this.stillData = new Uint8Array(this.count * 4);
    this.liveData = new Uint8Array(this.count * 4);
    this.open = new Uint8Array(this.count);
    this.soot = new Float32Array(this.count);
    this.wet = new Float32Array(this.count);
    this.glow = new Float32Array(this.count);
    const make = (data: Uint8Array) => {
      const t = new THREE.Data3DTexture(data as Uint8Array<ArrayBuffer>, this.nx, this.ny, this.nz);
      t.format = THREE.RGBAFormat;
      t.type = THREE.UnsignedByteType;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      return t;
    };
    this.still = make(this.stillData);
    this.live = make(this.liveData);
  }

  private index(x: number, y: number, z: number) {
    return x + this.nx * (y + this.ny * z);
  }

  private middle(x: number, y: number, z: number, o: Vec): Vec {
    o.x = this.lo.x + (x + 0.5) * CELL;
    o.y = this.lo.y + (y + 0.5) * CELL;
    o.z = this.lo.z + (z + 0.5) * CELL;
    return o;
  }

  cellAt(p: Vec): number {
    const x = Math.floor((p.x - this.lo.x) / CELL);
    const y = Math.floor((p.y - this.lo.y) / CELL);
    const z = Math.floor((p.z - this.lo.z) / CELL);
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return -1;
    return this.index(x, y, z);
  }

  /** Work out the still light. Gives the page a breath every few milliseconds. */
  async bake(pause: () => Promise<void>) {
    const { nx, ny, nz, open, solids } = this;
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 0, y: 0, z: 0 };
    let t = performance.now();
    const breathe = async () => {
      if (performance.now() - t < 14) return;
      await pause();
      t = performance.now();
    };
    // Glass lets light by, and so does anything thin.
    const skip = (s: { id: number; thin?: boolean; moving?: boolean }) =>
      !!s.thin || !!s.moving || this.game.glass.has(s.id);
    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const i = this.index(x, y, z);
          this.middle(x, y, z, a);
          let o = 0;
          if (x + 1 < nx && solids.clear(a, this.middle(x + 1, y, z, b), skip)) o |= 1;
          if (y + 1 < ny && solids.clear(a, this.middle(x, y + 1, z, b), skip)) o |= 2;
          if (z + 1 < nz && solids.clear(a, this.middle(x, y, z + 1, b), skip)) o |= 4;
          open[i] = o;
        }
      await breathe();
    }
    // Open sky: straight down first, then seeping sideways.
    let sky = new Float32Array(this.count);
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        let s = 1;
        for (let y = ny - 1; y >= 0; y--) {
          const i = this.index(x, y, z);
          if (y < ny - 1 && !(open[i] & 2)) s = 0;
          sky[i] = s;
        }
      }
    await breathe();
    const down = sky;
    for (let pass = 0; pass < 9; pass++) {
      sky = this.seep(sky, 0.9);
      for (let i = 0; i < sky.length; i++) sky[i] = Math.max(sky[i], down[i] * 0.62);
      await breathe();
    }
    // Lamps: straight lines first, then seeping.
    let r = new Float32Array(this.count);
    let g = new Float32Array(this.count);
    let l = new Float32Array(this.count);
    for (const lamp of this.game.place.lamps) {
      const c = linear(lamp.colour);
      const reach = 8.5 * Math.sqrt(lamp.power);
      const m = Math.ceil(reach / CELL);
      const cx = Math.floor((lamp.at.x - this.lo.x) / CELL);
      const cy = Math.floor((lamp.at.y - this.lo.y) / CELL);
      const cz = Math.floor((lamp.at.z - this.lo.z) / CELL);
      for (let z = Math.max(0, cz - m); z <= Math.min(nz - 1, cz + m); z++)
        for (let y = Math.max(0, cy - m); y <= Math.min(ny - 1, cy + m); y++)
          for (let x = Math.max(0, cx - m); x <= Math.min(nx - 1, cx + m); x++) {
            this.middle(x, y, z, a);
            const d = Math.hypot(a.x - lamp.at.x, a.y - lamp.at.y, a.z - lamp.at.z);
            if (d > reach) continue;
            const f = 1 - d / reach;
            let k = (lamp.power * 1.5 * f * f) / (0.55 + d * d * 0.16);
            if (d > 0.5 && !solids.clear(a, lamp.at, skip)) k *= 0.07;
            const i = this.index(x, y, z);
            r[i] += k * c[0];
            g[i] += k * c[1];
            l[i] += k * c[2];
          }
      await breathe();
    }
    for (let pass = 0; pass < 2; pass++) {
      r = this.seep(r, 0.5);
      g = this.seep(g, 0.5);
      l = this.seep(l, 0.5);
      await breathe();
    }
    for (let i = 0; i < this.count; i++) {
      this.stillData[i * 4] = U8(Math.sqrt(r[i] * 0.5));
      this.stillData[i * 4 + 1] = U8(Math.sqrt(g[i] * 0.5));
      this.stillData[i * 4 + 2] = U8(Math.sqrt(l[i] * 0.5));
      this.stillData[i * 4 + 3] = U8(sky[i]);
    }
    this.still.needsUpdate = true;
  }

  /** Each cell evens out with the ones it is open to. */
  private seep(f: Float32Array<ArrayBuffer>, much: number): Float32Array<ArrayBuffer> {
    const { nx, ny, nz, open } = this;
    const out = new Float32Array(f.length);
    const dy = nx;
    const dz = nx * ny;
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const i = this.index(x, y, z);
          let s = f[i];
          let n = 1;
          if (open[i] & 1) {
            s += f[i + 1];
            n++;
          }
          if (open[i] & 2) {
            s += f[i + dy];
            n++;
          }
          if (open[i] & 4) {
            s += f[i + dz];
            n++;
          }
          if (x > 0 && open[i - 1] & 1) {
            s += f[i - 1];
            n++;
          }
          if (y > 0 && open[i - dy] & 2) {
            s += f[i - dy];
            n++;
          }
          if (z > 0 && open[i - dz] & 4) {
            s += f[i - dz];
            n++;
          }
          out[i] = f[i] + (s / n - f[i]) * much;
        }
    return out;
  }

  /** The cells a flame lights: spreads through open air, not walls. Kept once worked out. */
  private lit(s: Spot) {
    let q = this.reachOf.get(s.id);
    if (q) return q;
    const from = this.cellAt({
      x: s.p.x + s.n.x * 0.6,
      y: s.p.y + s.n.y * 0.6 + 0.3,
      z: s.p.z + s.n.z * 0.6,
    });
    const at: number[] = [];
    const k: number[] = [];
    if (from >= 0) {
      const seen = new Set<number>([from]);
      let ring = [from];
      const { nx, ny, nz, open } = this;
      const dy = nx;
      const dz = nx * ny;
      const p = { x: 0, y: 0, z: 0 };
      for (let step = 0; step <= 6 && ring.length > 0; step++) {
        const next: number[] = [];
        for (const i of ring) {
          const x = i % nx;
          const y = Math.floor(i / nx) % ny;
          const z = Math.floor(i / dz);
          this.middle(x, y, z, p);
          const d = Math.hypot(p.x - s.p.x, p.y - s.p.y - 0.4, p.z - s.p.z);
          const f = Math.max(0, 1 - d / 7.2);
          if (f <= 0.02) continue;
          at.push(i);
          k.push((f * f * 0.62) / (0.5 + d * 0.62));
          const go = (j: number) => {
            if (!seen.has(j)) {
              seen.add(j);
              next.push(j);
            }
          };
          if (open[i] & 1) go(i + 1);
          if (open[i] & 2) go(i + dy);
          if (open[i] & 4) go(i + dz);
          if (x > 0 && open[i - 1] & 1) go(i - 1);
          if (y > 0 && open[i - dy] & 2) go(i - dy);
          if (z > 0 && open[i - dz] & 4) go(i - dz);
        }
        ring = next;
      }
      void nz;
    }
    q = { at: Int32Array.from(at), k: Float32Array.from(k) };
    this.reachOf.set(s.id, q);
    return q;
  }

  /** Water landed here. */
  splash(p: Vec, much = 0.1) {
    const i = this.cellAt(p);
    if (i < 0) return;
    this.wet[i] = Math.min(1, this.wet[i] + much);
    for (const d of [1, -1, this.nx * this.ny, -this.nx * this.ny, -this.nx]) {
      const j = i + d;
      if (j >= 0 && j < this.count) this.wet[j] = Math.min(1, this.wet[j] + much * 0.35);
    }
  }

  /** Something went bang: a big scorch. */
  scorch(p: Vec, r: number) {
    const n = Math.ceil(r / CELL);
    for (let x = -n; x <= n; x++)
      for (let y = -n; y <= n; y++)
        for (let z = -n; z <= n; z++) {
          const i = this.cellAt({ x: p.x + x * CELL, y: p.y + y * CELL, z: p.z + z * CELL });
          const d = Math.hypot(x, y, z) * CELL;
          if (i >= 0 && d < r) this.soot[i] = Math.min(1, this.soot[i] + 0.7 * (1 - d / r));
        }
  }

  /** Bring fire light, soot and wet up to date. `dt` is the time since the last call. */
  update(dt: number) {
    const { glow, soot, wet, liveData } = this;
    glow.fill(0);
    for (const s of this.game.fire.spots) {
      if (s.flame <= 0.02 && s.heat < 0.4) continue;
      const { at, k } = this.lit(s);
      const f = s.flame > 0 ? 0.35 + s.flame * 0.75 : (s.heat - 0.35) * 0.12;
      for (let i = 0; i < at.length; i++) glow[at[i]] += f * k[i];
      if (s.flame > 0.1) {
        const c = this.cellAt(s.p);
        if (c >= 0) {
          soot[c] = Math.min(1, soot[c] + dt * 0.1 * s.flame);
          // Soot climbs.
          const u = c + this.nx;
          const w = c + this.nx * 2;
          if (u < this.count) soot[u] = Math.min(0.92, soot[u] + dt * 0.055 * s.flame);
          if (w < this.count) soot[w] = Math.min(0.75, soot[w] + dt * 0.03 * s.flame);
        }
      }
    }
    const dry = dt * 0.02;
    for (let i = 0; i < this.count; i++) {
      const j = i * 4;
      if (wet[i] > 0) wet[i] = Math.max(0, wet[i] - dry * (1 + glow[i] * 5));
      liveData[j] = U8(Math.sqrt(glow[i] * 0.4));
      liveData[j + 1] = U8(soot[i]);
      liveData[j + 2] = U8(wet[i]);
    }
    this.live.needsUpdate = true;
  }

  /** Light of one kind at a spot, for things drawn without the surface shader. */
  at(p: Vec): { fire: number; sky: number } {
    const i = this.cellAt(p);
    if (i < 0) return { fire: 0, sky: 1 };
    return { fire: this.glow[i], sky: this.stillData[i * 4 + 3] / 255 };
  }

  dispose() {
    this.still.dispose();
    this.live.dispose();
  }
}

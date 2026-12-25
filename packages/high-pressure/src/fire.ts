/**
 * The fire. Everything that can burn has a scatter of spots on its surface;
 * a burning spot heats its neighbours (upwards and downwind most), eats its
 * fuel, and smokes. Water takes the flame down, then cools the embers. Leave
 * the embers hot and dry and they come back.
 */
import type { RoomDef } from "./place";
import { clamp, dist2, type Rng, type Vec, vec } from "./vec";

export type Fuel = "wood" | "cloth" | "paper" | "paint" | "oil" | "powder";

export interface FuelKind {
  /** How fast it passes fire on. */
  spread: number;
  /** Heat it can take before it catches. */
  holds: number;
  /** Seconds it burns for. */
  lasts: number;
  /** How much water a flame takes. */
  tough: number;
  /** Flame height, metres. */
  tall: number;
  smoke: number;
}

export const FUELS: Record<Fuel, FuelKind> = {
  wood: { spread: 1, holds: 1, lasts: 85, tough: 1, tall: 1.9, smoke: 1 },
  cloth: { spread: 1.9, holds: 0.55, lasts: 30, tough: 0.65, tall: 2.3, smoke: 0.9 },
  paper: { spread: 1.6, holds: 0.6, lasts: 28, tough: 0.6, tall: 1.6, smoke: 0.7 },
  paint: { spread: 1.7, holds: 0.7, lasts: 40, tough: 1.25, tall: 2.1, smoke: 1.5 },
  oil: { spread: 1.2, holds: 0.7, lasts: 120, tough: 1, tall: 1.7, smoke: 1.9 },
  powder: { spread: 1.2, holds: 0.8, lasts: 14, tough: 0.7, tall: 1.4, smoke: 0.8 },
};

export const FIRE = {
  /** Heat a full flame gives a neighbour one metre away, per second. */
  pass: 0.072,
  /** How far a flame reaches its neighbours. */
  reach: 1.95,
  up: 1.5,
  down: 0.45,
  wind: 0.05,
  grow: 0.3,
  cool: 0.02,
  /** What one parcel of water does to the flame under it. */
  douse: 0.15,
  soak: 0.11,
  chill: 0.11,
  /** Embers hotter than this come back... */
  ember: 0.42,
  /** ...after about this long. */
  sulk: 6,
  dry: 0.022,
} as const;

export interface Spot {
  id: number;
  p: Vec;
  n: Vec;
  fuel: Fuel;
  solid: number;
  room: number;
  /** Seconds of burning left, out of `lasts`. */
  left: number;
  /** 0 to 1: how big the flame is. */
  flame: number;
  heat: number;
  wet: number;
  foam: number;
  /** Seconds it has been smouldering. */
  sulk: number;
  /** Has burned at some point. */
  burnt: boolean;
  near: { to: number; k: number }[];
  /** Goes bang: index of the shell. */
  shell: number;
}

export interface Room extends RoomDef {
  smoke: number;
  /** Doors and broken windows open now, added up. */
  open: number;
  heat: number;
}

export type FireEvent = { do: "catch" | "out" | "back" | "spit"; spot: Spot };

const CELL = 2;
const key = (x: number, y: number, z: number) =>
  (Math.floor(x / CELL) + 512) * 1048576 +
  (Math.floor(y / CELL) + 512) * 1024 +
  (Math.floor(z / CELL) + 512);

export class Fire {
  spots: Spot[] = [];
  rooms: Room[];
  events: FireEvent[] = [];
  /** Spots with a flame, and spots still hot. Kept up to date by step(). */
  burning = 0;
  embers = 0;
  private grid = new Map<number, Spot[]>();
  private total = 0;

  constructor(
    rooms: RoomDef[],
    private wind: Vec,
    private rng: Rng,
    private pace = 1,
  ) {
    this.rooms = rooms.map((r) => ({ ...r, smoke: 0, open: 0, heat: 0 }));
  }

  roomAt(p: Vec): number {
    for (let i = 0; i < this.rooms.length; i++) {
      const { lo, hi } = this.rooms[i];
      if (p.x >= lo.x && p.x <= hi.x && p.y >= lo.y && p.y <= hi.y && p.z >= lo.z && p.z <= hi.z)
        return i;
    }
    return -1;
  }

  add(p: Vec, n: Vec, fuel: Fuel, solid: number, shell = -1): Spot {
    const s: Spot = {
      id: this.spots.length,
      p,
      n,
      fuel,
      solid,
      room: this.roomAt(vec(p.x + n.x * 0.3, p.y + n.y * 0.3, p.z + n.z * 0.3)),
      left: FUELS[fuel].lasts,
      flame: 0,
      heat: 0,
      wet: 0,
      foam: 0,
      sulk: 0,
      burnt: false,
      near: [],
      shell,
    };
    this.spots.push(s);
    this.total += s.left;
    const k = key(p.x, p.y, p.z);
    const cell = this.grid.get(k);
    if (cell) cell.push(s);
    else this.grid.set(k, [s]);
    return s;
  }

  /** Work out who can set light to whom. `clear` says whether nothing solid is between. */
  link(clear: (a: Vec, b: Vec) => boolean) {
    const a = vec();
    const b = vec();
    for (const s of this.spots) {
      this.around(s.p, FIRE.reach, (o) => {
        if (o.id <= s.id) return;
        const d = Math.sqrt(dist2(s.p, o.p));
        a.x = s.p.x + s.n.x * 0.25;
        a.y = s.p.y + s.n.y * 0.25;
        a.z = s.p.z + s.n.z * 0.25;
        b.x = o.p.x + o.n.x * 0.25;
        b.y = o.p.y + o.n.y * 0.25;
        b.z = o.p.z + o.n.z * 0.25;
        if (s.solid !== o.solid && !clear(a, b)) return;
        s.near.push({ to: o.id, k: this.pull(s.p, o.p, d) });
        o.near.push({ to: s.id, k: this.pull(o.p, s.p, d) });
      });
    }
  }

  private pull(from: Vec, to: Vec, d: number): number {
    const l = d || 1;
    const up = (to.y - from.y) / l;
    const w = ((to.x - from.x) * this.wind.x + (to.z - from.z) * this.wind.z) / l;
    const lift = up > 0 ? 1 + up * FIRE.up : 1 + up * (1 - FIRE.down);
    return Math.max(0.1, (lift * (1 + w * FIRE.wind)) / Math.max(0.7, d));
  }

  around(p: Vec, r: number, f: (s: Spot) => void) {
    const r2 = r * r;
    for (let x = Math.floor((p.x - r) / CELL); x <= Math.floor((p.x + r) / CELL); x++)
      for (let y = Math.floor((p.y - r) / CELL); y <= Math.floor((p.y + r) / CELL); y++)
        for (let z = Math.floor((p.z - r) / CELL); z <= Math.floor((p.z + r) / CELL); z++) {
          const cell = this.grid.get((x + 512) * 1048576 + (y + 512) * 1024 + (z + 512));
          if (!cell) continue;
          for (const s of cell) if (dist2(s.p, p) <= r2) f(s);
        }
  }

  light(s: Spot, flame = 0.3) {
    if (s.left <= 0) return;
    if (s.flame <= 0) this.events.push({ do: s.burnt ? "back" : "catch", spot: s });
    s.burnt = true;
    s.flame = Math.max(s.flame, flame);
    s.heat = Math.max(s.heat, 1);
    s.sulk = 0;
  }

  /** A parcel of water (or foam) lands here. Returns how much flame it met. */
  pour(p: Vec, r: number, amount: number, foam: boolean): number {
    let met = 0;
    this.around(p, r, (s) => {
      const near = 1 - (Math.sqrt(dist2(s.p, p)) / r) * 0.65;
      const q = amount * near;
      if (foam) s.foam = Math.min(1, s.foam + q * 0.12);
      if (s.flame > 0) {
        met += s.flame * near;
        if (s.fuel === "oil" && !foam) {
          // Water sinks under burning oil, boils and throws it about.
          s.flame = Math.min(1.25, s.flame + q * 0.02);
          if (this.rng.next() < q * 0.012 && s.near.length > 0) {
            const o = this.spots[this.rng.pick(s.near).to];
            if (o.flame <= 0 && o.wet < 0.6 && o.foam < 0.3) {
              this.light(o, 0.35);
              this.events.push({ do: "spit", spot: s });
            }
          }
          return;
        }
        s.flame -= (q * FIRE.douse) / FUELS[s.fuel].tough;
        if (s.flame <= 0) {
          s.flame = 0;
          s.heat = Math.min(s.heat, 0.8);
          s.sulk = 0;
          this.events.push({ do: "out", spot: s });
        }
      } else {
        s.heat = Math.max(0, s.heat - q * FIRE.chill);
        s.wet = Math.min(1, s.wet + q * FIRE.soak);
      }
    });
    return met;
  }

  step(dt: number) {
    let burning = 0;
    let embers = 0;
    for (const r of this.rooms) r.heat = 0;
    for (const s of this.spots) {
      if (s.wet > 0) s.wet = Math.max(0, s.wet - FIRE.dry * dt);
      if (s.foam > 0) s.foam = Math.max(0, s.foam - 0.012 * dt);
      if (s.flame > 0) {
        const kind = FUELS[s.fuel];
        const room = s.room >= 0 ? this.rooms[s.room] : null;
        const air = room ? 0.45 + 0.75 * clamp(room.air + room.open, 0, 1) : 1;
        s.left -= dt * s.flame * air * (0.35 + 0.65 * this.pace);
        if (s.left <= 0) {
          s.left = 0;
          s.flame = 0;
          s.heat = 0;
          this.events.push({ do: "out", spot: s });
          continue;
        }
        burning++;
        if (room) {
          room.heat += s.flame;
          room.smoke += dt * s.flame * kind.smoke * 0.012;
        }
        s.flame = Math.min(
          Math.max(1, s.flame - dt * 0.05),
          s.flame + dt * FIRE.grow * air * (s.flame + 0.15),
        );
        const give = s.flame * kind.spread * air * FIRE.pass * this.pace * dt;
        for (const { to, k } of s.near) {
          const o = this.spots[to];
          if (o.flame > 0 || o.left <= 0) continue;
          const q = give * k;
          if (o.wet > 0) {
            o.wet = Math.max(0, o.wet - q * 1.2);
            continue;
          }
          o.heat += q * (1 - o.foam);
          if (o.heat >= FUELS[o.fuel].holds) this.light(o, 0.18);
        }
      } else if (s.heat > 0) {
        if (s.burnt && s.left > 0 && s.heat > FIRE.ember) {
          embers++;
          if (s.wet < 0.3 && s.foam < 0.2) {
            s.sulk += dt * (0.7 + 0.6 * s.heat);
            if (s.sulk > FIRE.sulk) this.light(s, 0.2);
          } else s.heat -= dt * 0.08;
        } else s.heat = Math.max(0, s.heat - FIRE.cool * dt);
      }
    }
    for (const r of this.rooms) {
      const vent = 0.02 + 0.11 * clamp(r.air + r.open, 0, 1.4);
      r.smoke = clamp(r.smoke - r.smoke * vent * dt, 0, 1);
    }
    this.burning = burning;
    this.embers = embers;
  }

  /** What would be left if nobody came. Set by foresee(). */
  private worst = 0;

  /** Burn it all down in our heads, then put everything back. */
  foresee(later: { time: number; fires: { at: Vec; r: number }[] }[] = []) {
    const was = this.spots.map((s) => [s.left, s.flame, s.heat, s.sulk, s.burnt ? 1 : 0]);
    const rooms = this.rooms.map((r) => [r.smoke, r.heat]);
    this.step(0);
    let next = 0;
    for (let i = 0; i < 1600 && (this.burning > 0 || next < later.length); i++) {
      const w = later[next];
      if (w && i * 0.3 >= w.time) {
        next++;
        for (const f of w.fires)
          this.around(f.at, f.r, (s) => {
            if (s.shell < 0) this.light(s, 0.5);
          });
      }
      this.step(0.3);
    }
    let left = 0;
    for (const s of this.spots) left += s.left;
    this.worst = Math.min(0.9, left / Math.max(1, this.total));
    this.spots.forEach((s, i) => {
      [s.left, s.flame, s.heat, s.sulk] = was[i];
      s.burnt = was[i][4] === 1;
    });
    this.rooms.forEach((r, i) => {
      [r.smoke, r.heat] = rooms[i];
    });
    this.events.length = 0;
  }

  /** Share still standing of all that this fire could take. */
  standing(): number {
    let left = 0;
    for (const s of this.spots) left += s.left;
    return this.total > 0 ? clamp((left / this.total - this.worst) / (1 - this.worst), 0, 1) : 1;
  }

  /** How hot it is at a spot, 0 to about 1 and up. */
  warmth(p: Vec, r = 1.7): number {
    let h = 0;
    this.around(p, r, (s) => {
      if (s.flame <= 0) return;
      // Flames stand up: being above one is hotter than being under it.
      const dy = p.y - s.p.y;
      const d = Math.sqrt(
        (p.x - s.p.x) ** 2 + (p.z - s.p.z) ** 2 + (dy > 0 ? dy * 0.62 : dy * 1.4) ** 2,
      );
      h += s.flame * Math.max(0, 1 - d / r);
    });
    return h;
  }
}

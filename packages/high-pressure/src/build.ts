/** Writes a place: walls with holes in them, floors, roofs, furniture. */
import type { Fuel } from "./fire";
import { MODELS, type ModelName } from "./models";
import type { DoorDef, Look, Mat, Place, SolidDef } from "./place";
import { type Vec, vec } from "./vec";

export type P3 = [number, number, number];
export type P2 = [number, number];

export interface BoxOpt {
  tint?: string;
  fuel?: Fuel;
  burns?: string;
  yaw?: number;
  tip?: number;
  name?: string;
  thin?: boolean;
  belt?: P3;
  unseen?: boolean;
  glass?: boolean;
}

export interface Hole {
  /** Distance along the wall to its middle. */
  at: number;
  wide: number;
  /** From the foot of the wall. */
  low: number;
  tall: number;
  fill?: "glass" | "open" | "door" | "shutter" | "hatch";
  door?: Partial<DoorDef>;
}

const v3 = (p: P3): Vec => vec(p[0], p[1], p[2]);

export class Build {
  place: Place;

  constructor(
    id: string,
    name: string,
    about: string,
    rest: Pick<Place, "sky" | "par" | "keep"> & {
      lo: P3;
      hi: P3;
      wind?: P2;
      start: P3;
      yaw?: number;
      sea?: number;
      pace?: number;
    },
  ) {
    this.place = {
      id,
      name,
      about,
      lo: v3(rest.lo),
      hi: v3(rest.hi),
      sky: rest.sky,
      wind: vec(rest.wind?.[0] ?? 0, 0, rest.wind?.[1] ?? 0),
      start: { at: v3(rest.start), yaw: rest.yaw ?? 0 },
      sea: rest.sea,
      pace: rest.pace,
      par: rest.par,
      keep: rest.keep,
      solids: [],
      props: [],
      rooms: [],
      doors: [],
      wheels: [],
      tanks: [],
      weak: [],
      movers: [],
      folk: [],
      loose: [],
      push: [],
      shells: [],
      glimpses: [],
      gusts: [],
      waves: [],
      lines: [],
      hydrants: [],
      foam: [],
      blanket: [],
      lamps: [],
      fires: [],
    };
  }

  private look(mat: Mat, o: BoxOpt): Look {
    const l: Look = { mat };
    if (o.tint) l.tint = o.tint;
    if (o.unseen) l.unseen = true;
    return l;
  }

  solid(d: SolidDef) {
    this.place.solids.push(d);
    return this;
  }

  /** A box from corner to corner. */
  box(mat: Mat, a: P3, b: P3, o: BoxOpt = {}) {
    return this.solid({
      shape: "box",
      c: vec((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
      h: vec(Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, Math.abs(b[2] - a[2]) / 2),
      yaw: o.yaw ?? 0,
      tip: o.tip ?? 0,
      look: this.look(mat, o),
      fuel: o.fuel,
      burns: o.burns,
      belt: o.belt ? v3(o.belt) : undefined,
      thin: o.thin,
      name: o.name,
      glass: o.glass,
    });
  }

  cyl(mat: Mat, at: P3, r: number, tall: number, o: BoxOpt = {}) {
    return this.solid({
      shape: "cyl",
      c: vec(at[0], at[1] + tall / 2, at[2]),
      h: vec(r, tall / 2, r),
      yaw: 0,
      tip: 0,
      look: this.look(mat, o),
      fuel: o.fuel,
      burns: o.burns,
      name: o.name,
      thin: o.thin,
    });
  }

  /** A straight wall along x or z with holes for windows and doors. */
  wall(
    mat: Mat,
    a: P2,
    b: P2,
    y: number,
    tall: number,
    holes: Hole[] = [],
    o: BoxOpt & { thick?: number } = {},
  ) {
    const t = (o.thick ?? 0.3) / 2;
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    const long = alongX ? b[0] - a[0] : b[1] - a[1];
    const dir = Math.sign(long) || 1;
    const L = Math.abs(long);
    const piece = (
      u0: number,
      u1: number,
      y0: number,
      y1: number,
      m = mat,
      opt: BoxOpt = o,
      half = t,
    ) => {
      if (u1 - u0 < 0.02 || y1 - y0 < 0.02) return;
      if (alongX)
        this.box(m, [a[0] + dir * u0, y0, a[1] - half], [a[0] + dir * u1, y1, a[1] + half], opt);
      else this.box(m, [a[0] - half, y0, a[1] + dir * u0], [a[0] + half, y1, a[1] + dir * u1], opt);
    };
    let u = 0;
    for (const q of [...holes].sort((m, n) => m.at - n.at)) {
      const u0 = q.at - q.wide / 2;
      const u1 = q.at + q.wide / 2;
      piece(u, u0, y, y + tall);
      piece(u0, u1, y, y + q.low);
      piece(u0, u1, y + q.low + q.tall, y + tall);
      const fill = q.fill ?? "glass";
      if (fill === "glass")
        piece(u0, u1, y + q.low, y + q.low + q.tall, "tiles", { glass: true, unseen: true }, 0.04);
      else if (fill === "door" || fill === "shutter" || fill === "hatch") {
        const x = alongX ? a[0] + dir * u0 : a[0];
        const z = alongX ? a[1] : a[1] + dir * u0;
        // Yaw so that the leaf reaches from its hinge along the wall.
        const yaw = alongX ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        this.place.doors.push({
          at: vec(x, y + q.low, z),
          yaw,
          wide: q.wide,
          tall: q.tall,
          open: false,
          rooms: [],
          look: fill,
          ...q.door,
        });
      }
      if (fill !== "open" || q.low > 0)
        this.frame(
          alongX ? a[0] + dir * q.at : a[0],
          y + q.low,
          alongX ? a[1] : a[1] + dir * q.at,
          q,
          alongX,
        );
      u = u1;
    }
    piece(u, L, y, y + tall);
    return this;
  }

  private frame(x: number, y: number, z: number, q: Hole, alongX: boolean) {
    this.place.props.push({
      model: `frame:${q.fill ?? "glass"}:${q.wide}:${q.tall}`,
      at: vec(x, y, z),
      yaw: alongX ? 0 : Math.PI / 2,
      scale: 1,
    });
  }

  /** Four walls round a rectangle. Holes per side: s (front, +z), n, w, e. */
  shell(
    mat: Mat,
    a: P2,
    b: P2,
    y: number,
    tall: number,
    holes: { s?: Hole[]; n?: Hole[]; w?: Hole[]; e?: Hole[] } = {},
    o: BoxOpt & { thick?: number } = {},
  ) {
    const t = (o.thick ?? 0.3) / 2;
    this.wall(mat, [a[0], b[1] - t], [b[0], b[1] - t], y, tall, holes.s, o);
    this.wall(mat, [a[0], a[1] + t], [b[0], a[1] + t], y, tall, holes.n, o);
    this.wall(mat, [a[0] + t, a[1] + t * 2], [a[0] + t, b[1] - t * 2], y, tall, holes.w, o);
    this.wall(mat, [b[0] - t, a[1] + t * 2], [b[0] - t, b[1] - t * 2], y, tall, holes.e, o);
    return this;
  }

  /** A floor with a rectangular hole in it (a stairwell). */
  floor(mat: Mat, a: P2, b: P2, y: number, hole?: [P2, P2], o: BoxOpt & { thick?: number } = {}) {
    const d = o.thick ?? 0.25;
    if (!hole) return this.box(mat, [a[0], y - d, a[1]], [b[0], y, b[1]], o);
    const [p, q] = hole;
    if (p[1] > a[1]) this.box(mat, [a[0], y - d, a[1]], [b[0], y, p[1]], o);
    if (q[1] < b[1]) this.box(mat, [a[0], y - d, q[1]], [b[0], y, b[1]], o);
    if (p[0] > a[0]) this.box(mat, [a[0], y - d, p[1]], [p[0], y, q[1]], o);
    if (q[0] < b[0]) this.box(mat, [q[0], y - d, p[1]], [b[0], y, q[1]], o);
    return this;
  }

  /** A sloping slab from one edge middle to another. */
  ramp(mat: Mat, a: P3, b: P3, wide: number, o: BoxOpt & { thick?: number } = {}) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const run = Math.hypot(dx, dz);
    const long = Math.hypot(run, dy);
    const thick = o.thick ?? 0.2;
    const yaw = Math.atan2(-dx, -dz);
    const tip = Math.atan2(dy, run);
    // Lower it so its top face goes through the points.
    const down = thick / 2;
    const ux = Math.sin(yaw) * Math.sin(tip);
    const uz = Math.cos(yaw) * Math.sin(tip);
    return this.solid({
      shape: "box",
      c: vec(
        (a[0] + b[0]) / 2 - ux * down,
        (a[1] + b[1]) / 2 - Math.cos(tip) * down,
        (a[2] + b[2]) / 2 - uz * down,
      ),
      h: vec(wide / 2, thick / 2, long / 2),
      yaw,
      tip,
      look: this.look(mat, o),
      fuel: o.fuel,
      burns: o.burns ?? "Y",
      name: o.name,
    });
  }

  /** Stairs: you walk up a slope, you see steps. */
  stairs(mat: Mat, a: P3, b: P3, wide: number, o: BoxOpt = {}) {
    this.ramp(mat, a, b, wide, { ...o, unseen: true });
    this.place.props.push({
      model: `stairs:${mat}:${wide}:${Math.hypot(b[0] - a[0], b[2] - a[2]).toFixed(2)}:${(b[1] - a[1]).toFixed(2)}`,
      at: v3(a),
      yaw: Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])),
      scale: 1,
      tint: o.tint,
    });
    return this;
  }

  /** Two slopes meeting at a ridge along x or z. */
  gable(mat: Mat, a: P2, b: P2, y: number, rise: number, along: "x" | "z", o: BoxOpt = {}) {
    const over = 0.35;
    if (along === "x") {
      const m = (a[1] + b[1]) / 2;
      const w = b[0] - a[0] + over * 2;
      const x = (a[0] + b[0]) / 2;
      const s = rise / (m - a[1]);
      this.ramp(mat, [x, y - over * s, a[1] - over], [x, y + rise, m], w, o);
      this.ramp(mat, [x, y - over * s, b[1] + over], [x, y + rise, m], w, o);
    } else {
      const m = (a[0] + b[0]) / 2;
      const w = b[1] - a[1] + over * 2;
      const z = (a[1] + b[1]) / 2;
      const s = rise / (m - a[0]);
      this.ramp(mat, [a[0] - over, y - over * s, z], [m, y + rise, z], w, o);
      this.ramp(mat, [b[0] + over, y - over * s, z], [m, y + rise, z], w, o);
    }
    // The triangle at each end, in steps you can't see past.
    return this;
  }

  /** The filled triangle under a gable, in courses. */
  gableEnd(mat: Mat, a: P2, b: P2, y: number, rise: number, o: BoxOpt = {}) {
    this.place.props.push({
      model: `gable:${mat}:${Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(2)}:${rise}`,
      at: vec((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2),
      yaw: Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 0 : Math.PI / 2,
      scale: 1,
      tint: o.tint,
    });
    const rows = 4;
    const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    const L = alongX ? b[0] - a[0] : b[1] - a[1];
    for (let i = 0; i < rows; i++) {
      const cut = ((i + 0.6) / rows) * (L / 2);
      const y0 = y + (i / rows) * rise;
      const y1 = y + ((i + 1) / rows) * rise;
      if (alongX)
        this.box(mat, [a[0] + cut, y0, a[1] - 0.14], [b[0] - cut, y1, a[1] + 0.14], {
          ...o,
          unseen: true,
        });
      else
        this.box(mat, [a[0] - 0.14, y0, a[1] + cut], [a[0] + 0.14, y1, b[1] - cut], {
          ...o,
          unseen: true,
        });
    }
    return this;
  }

  /** Furniture and street things. yaw in quarter turns unless `turn` is given. */
  put(
    model: ModelName,
    x: number,
    y: number,
    z: number,
    quarter = 0,
    o: { turn?: number; scale?: number; tint?: string; bare?: boolean; fuel?: Fuel | null } = {},
  ) {
    const d = MODELS[model];
    const yaw = o.turn ?? (quarter * Math.PI) / 2;
    const k = o.scale ?? 1;
    this.place.props.push({ model, at: vec(x, y, z), yaw, scale: k, tint: o.tint });
    if (d.shape === "none" || o.bare) return this;
    const q = d.core ?? d.h;
    this.solid({
      shape: d.shape === "cyl" ? "cyl" : "box",
      c: vec(x, y + q[1] * k, z),
      h: vec(q[0] * k, q[1] * k, q[2] * k),
      yaw,
      tip: 0,
      look: { mat: "planks", unseen: true },
      fuel: o.fuel === null ? undefined : (o.fuel ?? d.fuel),
      burns: d.burns,
      thin: d.thin,
    });
    return this;
  }

  room(name: string, a: P3, b: P3, air = 0.25) {
    this.place.rooms.push({ name, lo: v3(a), hi: v3(b), air });
    return this;
  }

  lamp(x: number, y: number, z: number, colour = "#ffb46b", power = 1) {
    this.place.lamps.push({ at: vec(x, y, z), colour, power });
    return this;
  }

  fire(x: number, y: number, z: number, r = 1.4) {
    this.place.fires.push({ at: vec(x, y, z), r });
    return this;
  }

  /** Later trouble: [x, y, z, r] for each new fire. */
  wave(
    saved: number,
    time: number,
    line: string,
    fires: [number, number, number, number][],
    bang?: P3,
  ) {
    this.place.waves.push({
      saved,
      time,
      line,
      fires: fires.map(([x, y, z, r]) => ({ at: vec(x, y, z), r })),
      bang: bang ? v3(bang) : undefined,
    });
    return this;
  }

  hydrant(x: number, y: number, z: number, hose = 40) {
    this.place.hydrants.push({ at: vec(x, y, z), hose });
    this.place.props.push({ model: "hydrant", at: vec(x, y, z), yaw: 0, scale: 1 });
    return this;
  }

  track(...pts: P3[]) {
    this.place.blanket = pts.map(v3);
    return this;
  }

  done(): Place {
    // Doors know which rooms they join.
    for (const d of this.place.doors) {
      if (d.rooms.length > 0) continue;
      const mx = d.at.x + (Math.cos(d.yaw) * d.wide) / 2;
      const mz = d.at.z - (Math.sin(d.yaw) * d.wide) / 2;
      const nx = Math.sin(d.yaw) * 0.7;
      const nz = Math.cos(d.yaw) * 0.7;
      for (const s of [1, -1]) {
        const p = vec(mx + nx * s, d.at.y + 1, mz + nz * s);
        for (const r of this.place.rooms)
          if (
            p.x > r.lo.x &&
            p.x < r.hi.x &&
            p.y > r.lo.y &&
            p.y < r.hi.y &&
            p.z > r.lo.z &&
            p.z < r.hi.z
          )
            d.rooms.push(r.name);
      }
    }
    return this.place;
  }
}

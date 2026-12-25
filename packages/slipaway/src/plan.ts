/** What a building is made of, and the tools for drawing one up. */
import type { Mat } from "./materials";
import type { Pool } from "./octo";
import type { SolidDef } from "./solids";
import { type V3, v3 } from "./vec";

export const AREAS = [
  "hall",
  "kitchen",
  "vents",
  "penguins",
  "shop",
  "plant",
  "tank",
  "roof",
] as const;
export type AreaId = (typeof AREAS)[number];

/** A modelled thing standing somewhere; its collision is in the solids. */
export interface Prop {
  model: string;
  area: AreaId;
  at: [number, number, number];
  yaw: number;
  size: [number, number, number];
  tint?: number;
  /** Moves or vanishes with this solid. */
  tag?: string;
}

export interface Lamp {
  area: AreaId;
  at: [number, number, number];
  color: number;
  /** Watts, as the bake and the game both read them. */
  power: number;
  /** A glowing panel of this size, facing `aim`. */
  size: [number, number];
  aim: [number, number, number];
}

export type JobKind =
  /** Unscrew or turn until it's done. */
  | "twist"
  /** Pull once and it stays. */
  | "pull"
  /** Works only while an arm holds it. */
  | "hold";

export interface Fixture {
  id: string;
  kind: JobKind;
  model: string;
  area: AreaId;
  at: V3;
  /** Which way it faces. */
  n: V3;
  secs: number;
  /** Needs this in hand. */
  needs?: string;
  /** Must all be held or done at the same time. */
  with?: string[];
  label: string;
}

export type ItemKind = "keys" | "fish" | "shoe" | "bowl" | "spoon" | "duck" | "jar" | "coin";

export interface ItemDef {
  id: string;
  kind: ItemKind;
  area: AreaId;
  at: V3;
}

/** A thing it can turn itself into, if it hides beside one. */
export interface Double {
  id: string;
  area: AreaId;
  at: V3;
  shape: "coral" | "pot" | "sign" | "plush" | "snow" | "valve" | "cap";
}

export interface Walk {
  id: string;
  area: AreaId;
  /** x, z, seconds to stop, and where to look (a turn), if it matters. */
  points: [number, number, number, number?][];
  floor: number;
}

export interface Room {
  area: AreaId;
  lo: V3;
  hi: V3;
}

export interface Building {
  solids: SolidDef[];
  props: Prop[];
  pools: Pool[];
  lamps: Lamp[];
  fixtures: Fixture[];
  items: ItemDef[];
  doubles: Double[];
  walks: Walk[];
  rooms: Room[];
  /** Places an arm loves to swing from. */
  hooks: V3[];
  /** Coins people threw in or lost: three hard-to-reach ones in each area. */
  coins: { area: AreaId; at: V3 }[];
  /** Hiding places for the nightly errand. */
  spots: { area: AreaId; at: V3 }[];
}

type P3 = [number, number, number];
interface Extra {
  tint?: number;
  tag?: string;
  clear?: boolean;
  live?: boolean;
  round?: number;
  rot?: P3;
  ghost?: boolean;
}
/** A hole in a wall, in the wall's own two directions. */
export interface Hole {
  u: [number, number];
  v: [number, number];
}

export class Plan implements Building {
  solids: SolidDef[] = [];
  props: Prop[] = [];
  pools: Pool[] = [];
  lamps: Lamp[] = [];
  fixtures: Fixture[] = [];
  items: ItemDef[] = [];
  doubles: Double[] = [];
  walks: Walk[] = [];
  rooms: Room[] = [];
  hooks: V3[] = [];
  coins: { area: AreaId; at: V3 }[] = [];
  spots: { area: AreaId; at: V3 }[] = [];
  area: AreaId = "hall";

  in(area: AreaId) {
    this.area = area;
    return this;
  }

  /** A box from corner to corner. */
  box(mat: Mat, a: P3, b: P3, x: Extra = {}) {
    this.solids.push({
      shape: "box",
      at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      half: [Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, Math.abs(b[2] - a[2]) / 2],
      mat,
      area: this.area,
      ...x,
    });
    return this;
  }

  /** An upright cylinder from its foot. */
  post(mat: Mat, foot: P3, r: number, h: number, x: Extra = {}) {
    this.solids.push({
      shape: "cyl",
      at: [foot[0], foot[1] + h / 2, foot[2]],
      half: [r, h / 2, r],
      mat,
      area: this.area,
      ...x,
    });
    return this;
  }

  /** A pipe between two points along one axis. */
  pipe(mat: Mat, a: P3, b: P3, r: number, x: Extra = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d);
    const rot: P3 =
      Math.abs(d[0]) > 0.7 * l
        ? [0, 0, Math.PI / 2]
        : Math.abs(d[2]) > 0.7 * l
          ? [Math.PI / 2, 0, 0]
          : [0, 0, 0];
    this.solids.push({
      shape: "cyl",
      at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      half: [r, l / 2, r],
      mat,
      area: this.area,
      rot,
      ...x,
    });
    return this;
  }

  ball(mat: Mat, at: P3, half: P3, x: Extra = {}) {
    this.solids.push({ shape: "ball", at, half, mat, area: this.area, ...x });
    return this;
  }

  /** A wall with holes. `axis` is the way it faces; `at` its two faces along that axis. */
  wall(
    mat: Mat,
    axis: "x" | "y" | "z",
    at: [number, number],
    u: [number, number],
    v: [number, number],
    holes: Hole[] = [],
    x: Extra = {},
  ) {
    const us = [...new Set([u[0], u[1], ...holes.flatMap((h) => h.u)])]
      .filter((k) => k >= u[0] && k <= u[1])
      .sort((p, q) => p - q);
    const vs = [...new Set([v[0], v[1], ...holes.flatMap((h) => h.v)])]
      .filter((k) => k >= v[0] && k <= v[1])
      .sort((p, q) => p - q);
    const open = (a: number, b: number) =>
      holes.some((h) => a > h.u[0] && a < h.u[1] && b > h.v[0] && b < h.v[1]);
    for (let i = 0; i + 1 < us.length; i++) {
      // Join cells up the wall, so a plain stretch is one solid.
      let from = -1;
      for (let j = 0; j + 1 < vs.length + 1; j++) {
        const solid = j + 1 < vs.length && !open((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2);
        if (solid && from < 0) from = j;
        if (!solid && from >= 0) {
          const [a, b, c, d] = [us[i], us[i + 1], vs[from], vs[j]];
          const lo: P3 =
            axis === "x" ? [at[0], c, a] : axis === "y" ? [a, at[0], c] : [a, c, at[0]];
          const hi: P3 =
            axis === "x" ? [at[1], d, b] : axis === "y" ? [b, at[1], d] : [b, d, at[1]];
          this.box(mat, lo, hi, { round: 0.004, ...x });
          from = -1;
        }
      }
    }
    return this;
  }

  /** Floor, ceiling and four walls round an empty room. */
  shell(
    lo: P3,
    hi: P3,
    mats: {
      floor: Mat;
      ceil: Mat;
      wall: Mat;
      tint?: number;
      floorTint?: number;
      ceilTint?: number;
    },
    holes: Partial<Record<"west" | "east" | "north" | "south" | "floor" | "ceil", Hole[]>> = {},
    thick = 0.15,
  ) {
    const t = thick;
    this.rooms.push({ area: this.area, lo: v3(...lo), hi: v3(...hi) });
    this.wall(
      mats.floor,
      "y",
      [lo[1] - t, lo[1]],
      [lo[0] - t, hi[0] + t],
      [lo[2] - t, hi[2] + t],
      holes.floor,
      { tint: mats.floorTint },
    );
    this.wall(
      mats.ceil,
      "y",
      [hi[1], hi[1] + t],
      [lo[0] - t, hi[0] + t],
      [lo[2] - t, hi[2] + t],
      holes.ceil,
      { tint: mats.ceilTint },
    );
    this.wall(
      mats.wall,
      "x",
      [lo[0] - t, lo[0]],
      [lo[2] - t, hi[2] + t],
      [lo[1], hi[1]],
      holes.west,
      { tint: mats.tint },
    );
    this.wall(
      mats.wall,
      "x",
      [hi[0], hi[0] + t],
      [lo[2] - t, hi[2] + t],
      [lo[1], hi[1]],
      holes.east,
      { tint: mats.tint },
    );
    this.wall(mats.wall, "z", [lo[2] - t, lo[2]], [lo[0], hi[0]], [lo[1], hi[1]], holes.north, {
      tint: mats.tint,
    });
    this.wall(mats.wall, "z", [hi[2], hi[2] + t], [lo[0], hi[0]], [lo[1], hi[1]], holes.south, {
      tint: mats.tint,
    });
    return this;
  }

  /** Ducts: rooms-in-a-row joined into one hollow, with holes in floor or ceiling. */
  ducts(
    mat: Mat,
    rects: [number, number, number, number][],
    y: [number, number],
    floor: [number, number, number, number][] = [],
    doors: [number, number, number, number][] = [],
    thick = 0.05,
  ) {
    const xs = [...new Set([...rects, ...floor].flatMap((r) => [r[0], r[1]]))].sort(
      (a, b) => a - b,
    );
    const zs = [...new Set([...rects, ...floor].flatMap((r) => [r[2], r[3]]))].sort(
      (a, b) => a - b,
    );
    const inside = (list: [number, number, number, number][], i: number, k: number) => {
      const x = (xs[i] + xs[i + 1]) / 2;
      const z = (zs[k] + zs[k + 1]) / 2;
      return list.some((r) => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
    };
    const t = thick;
    const e = { round: 0.004 };
    for (let k = 0; k + 1 < zs.length; k++) {
      for (const level of [0, 1]) {
        let from = -1;
        for (let i = 0; i < xs.length; i++) {
          const on =
            i + 1 < xs.length && inside(rects, i, k) && !(level === 0 && inside(floor, i, k));
          if (on && from < 0) from = i;
          if (!on && from >= 0) {
            const [a, b] = level ? [y[1], y[1] + t] : [y[0] - t, y[0]];
            this.box(mat, [xs[from], a, zs[k]], [xs[i], b, zs[k + 1]], e);
            from = -1;
          }
        }
      }
    }
    const open = (x: number, z: number) =>
      doors.some((r) => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
    for (let i = 0; i + 1 < xs.length; i++)
      for (let k = 0; k + 1 < zs.length; k++) {
        if (!inside(rects, i, k)) continue;
        const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[k], zs[k + 1]];
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        if ((i === 0 || !inside(rects, i - 1, k)) && !open(x0, mz))
          this.box(mat, [x0 - t, y[0], z0], [x0, y[1], z1], e);
        if ((i + 2 >= xs.length || !inside(rects, i + 1, k)) && !open(x1, mz))
          this.box(mat, [x1, y[0], z0], [x1 + t, y[1], z1], e);
        if ((k === 0 || !inside(rects, i, k - 1)) && !open(mx, z0))
          this.box(mat, [x0, y[0], z0 - t], [x1, y[1], z0], e);
        if ((k + 2 >= zs.length || !inside(rects, i, k + 1)) && !open(mx, z1))
          this.box(mat, [x0, y[0], z1], [x1, y[1], z1 + t], e);
      }
    return this;
  }

  /** An upright shaft: four thin walls round a square hole. */
  shaft(mat: Mat, x: [number, number], z: [number, number], y: [number, number], t = 0.05) {
    const e = { round: 0.004 };
    this.box(mat, [x[0] - t, y[0], z[0] - t], [x[0], y[1], z[1] + t], e);
    this.box(mat, [x[1], y[0], z[0] - t], [x[1] + t, y[1], z[1] + t], e);
    this.box(mat, [x[0], y[0], z[0] - t], [x[1], y[1], z[0]], e);
    this.box(mat, [x[0], y[0], z[1]], [x[1], y[1], z[1] + t], e);
    return this;
  }

  /** An open tub: four sides and a floor. */
  tub(mat: Mat, lo: P3, hi: P3, side: number, floor: number, x: Extra = {}) {
    this.box(mat, lo, [hi[0], lo[1] + floor, hi[2]], x);
    this.box(mat, [lo[0], lo[1], lo[2]], [lo[0] + side, hi[1], hi[2]], x);
    this.box(mat, [hi[0] - side, lo[1], lo[2]], [hi[0], hi[1], hi[2]], x);
    this.box(mat, [lo[0] + side, lo[1], lo[2]], [hi[0] - side, hi[1], lo[2] + side], x);
    this.box(mat, [lo[0] + side, lo[1], hi[2] - side], [hi[0] - side, hi[1], hi[2]], x);
    return this;
  }

  prop(model: string, at: P3, size: P3, yaw = 0, x: { tint?: number; tag?: string } = {}) {
    this.props.push({ model, area: this.area, at, yaw, size, ...x });
    return this;
  }

  water(id: string, lo: P3, hi: P3, home = false) {
    this.pools.push({ id, area: this.area, lo: v3(...lo), hi: v3(...hi), home });
    return this;
  }

  lamp(at: P3, color: number, power: number, size: [number, number], aim: P3 = [0, -1, 0]) {
    this.lamps.push({ area: this.area, at, color, power, size, aim });
    return this;
  }

  fix(
    id: string,
    kind: JobKind,
    model: string,
    at: P3,
    n: P3,
    secs: number,
    label: string,
    x: { needs?: string; with?: string[] } = {},
  ) {
    this.fixtures.push({
      id,
      kind,
      model,
      area: this.area,
      at: v3(...at),
      n: v3(...n),
      secs,
      label,
      ...x,
    });
    return this;
  }

  item(id: string, kind: ItemKind, at: P3) {
    this.items.push({ id, kind, area: this.area, at: v3(...at) });
    return this;
  }

  double(id: string, shape: Double["shape"], at: P3) {
    this.doubles.push({ id, area: this.area, at: v3(...at), shape });
    return this;
  }

  walk(id: string, points: Walk["points"], floor = 0) {
    this.walks.push({ id, area: this.area, points, floor });
    return this;
  }

  hook(...at: P3[]) {
    for (const p of at) this.hooks.push(v3(...p));
    return this;
  }

  coin(...at: P3[]) {
    for (const p of at) this.coins.push({ area: this.area, at: v3(...p) });
    return this;
  }

  spot(...at: P3[]) {
    for (const p of at) this.spots.push({ area: this.area, at: v3(...p) });
    return this;
  }
}

import { KINDS } from "./kinds";
import { bounds, distance, placed, type Shape } from "./shape";

/**
 * A course: a wide, bending corridor through a place. Things are laid out by
 * how far along they are (s), how far to the right of the middle (l) and how
 * high (y). The player's rails may go anywhere in it.
 */

export type PlaceId =
  "seaside" | "factory" | "canyon" | "storm" | "clouds" | "launchpad" | "homecoming";

export interface Prop {
  kind: string;
  s: number;
  l: number;
  /** Above the ground, or above zero with `abs`. */
  y?: number;
  abs?: boolean;
  /** Turned from the corridor's direction, radians. */
  yaw?: number;
  scale?: number;
}

/** A ring of magnets that throws the train forward. Also where you start again. */
export interface Gate {
  s: number;
  l: number;
  /** Height of the middle, above zero. */
  y: number;
  speed: number;
}

/** A bonus hoop. */
export interface Hoop {
  s: number;
  l: number;
  y: number;
  r: number;
}

/** No rails can be laid here: fly it. */
export interface Gap {
  s0: number;
  s1: number;
  /** Height of the lip. */
  y: number;
  l: number;
  half: number;
  lo: number;
  hi: number;
}

/** Someone waiting to be scooped up. */
export interface Stop {
  s: number;
  l: number;
  y: number;
  who: number;
}

export interface Place {
  id: PlaceId;
  name: string;
  /** Straights and bends: metres, and degrees to the right over them. */
  legs: { len: number; turn: number }[];
  /** Room each side of the middle, and above the ground. */
  half: number;
  roof: number;
  ground: (s: number, l: number) => number;
  /** Height of the sea, if there is one. */
  water: number | null;
  props: Prop[];
  /** Middles of doorways and other holes to aim for. */
  holes: { s: number; l: number; y: number }[];
  gates: Gate[];
  hoops: Hoop[];
  gaps: Gap[];
  stops: Stop[];
  /** Where the platform is. The rails must end inside its mouth. */
  station: { s: number; l: number; y: number };
  aboard: number[];
  start: { y: number; l: number; speed: number };
}

/** A spot the rails are drawn towards. */
export interface Aim {
  s: number;
  x: number;
  y: number;
  z: number;
  must: boolean;
  /** Draws the rails in. The lip of a jump has its own, stronger pull. */
  pulls: boolean;
}

export interface Solid {
  shape: Shape;
  prop: number;
  s: number;
  reach: number;
}

const STEP = 2;
const BUCKET = 20;

export class Course {
  readonly place: Place;
  readonly length: number;
  /** Middle line every two metres. */
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly h: Float64Array;
  readonly solids: Solid[] = [];
  private buckets: number[][] = [];
  /** Which solid the last `clear` found nearest. */
  nearest = -1;

  constructor(place: Place) {
    this.place = place;
    const total = place.legs.reduce((a, b) => a + b.len, 0);
    // A run-out past the end and a run-up before the start, so nothing falls off the map.
    const n = Math.ceil(total / STEP) + 1;
    this.length = total;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.h = new Float64Array(n);
    let x = 0;
    let z = 0;
    let h = 0;
    let leg = 0;
    let left = place.legs[0].len;
    for (let i = 0; i < n; i++) {
      this.x[i] = x;
      this.z[i] = z;
      this.h[i] = h;
      const L = place.legs[Math.min(leg, place.legs.length - 1)];
      const total = (L.turn * Math.PI) / 180;
      // Ease in and out of each bend.
      const p = 1 - left / L.len;
      h += (total * STEP * Math.PI * Math.sin(p * Math.PI)) / (2 * L.len);
      x += Math.sin(h) * STEP;
      z -= Math.cos(h) * STEP;
      left -= STEP;
      if (left <= 0) {
        leg++;
        left += place.legs[Math.min(leg, place.legs.length - 1)].len;
      }
    }
    place.props.forEach((p, i) => {
      const kind = KINDS[p.kind];
      if (!kind) throw new Error(`No kind ${p.kind}`);
      const w = this.world(p.s, p.l);
      const y = (p.abs ? 0 : this.floor(p.s, p.l)) + (p.y ?? 0);
      for (const shape of kind.solids)
        this.add(placed(shape, w.x, y, w.z, w.h + (p.yaw ?? 0), p.scale ?? 1), i, p.s);
    });
    for (const g of place.gates) {
      const w = this.world(g.s, g.l);
      this.add({ t: "hoop", c: [w.x, g.y, w.z], R: GATE_R, r: 0.5, yaw: w.h }, -1, g.s);
    }
    const { station: st } = place;
    for (const a of [
      ...place.gates.map((g) => ({ ...g, must: true })),
      ...place.holes.map((g) => ({ ...g, must: true })),
      ...place.hoops.map((g) => ({ ...g, must: false })),
      ...place.stops.map((g) => ({ ...g, must: true })),
      ...place.gaps.map((g) => ({ ...g, s: g.s0, must: true })),
      { s: st.s - DOCK, l: st.l, y: st.y, must: true },
    ].sort((a, b) => a.s - b.s)) {
      const w = this.world(a.s, a.l);
      this.aims.push({ s: a.s, x: w.x, y: a.y, z: w.z, must: a.must, pulls: !("s0" in a) });
    }
  }

  private aims: Aim[] = [];

  /** The next place with no rails, if any. */
  gapAfter(s: number): Gap | null {
    for (const g of this.place.gaps) if (g.s0 > s) return g;
    return null;
  }

  /** The next thing worth aiming for after s. */
  aim(s: number): Aim | null {
    for (const a of this.aims) if (a.s > s + 1) return a;
    return null;
  }

  private add(shape: Shape, prop: number, s: number) {
    const b = bounds(shape);
    const near = this.locate(b.x, b.z, s);
    const at = near.s;
    this.solids.push({ shape, prop, s: at, reach: b.r });
    const id = this.solids.length - 1;
    const pad = b.r + 12;
    const from = Math.max(0, Math.floor((at - pad) / BUCKET));
    const to = Math.max(0, Math.floor((at + pad) / BUCKET));
    for (let k = from; k <= to; k++) {
      this.buckets[k] ??= [];
      this.buckets[k].push(id);
    }
  }

  /** Heading of the corridor, radians, 0 is towards -z and right is positive. */
  heading(s: number): number {
    const i = Math.min(this.h.length - 1, Math.max(0, Math.round(s / STEP)));
    return this.h[i];
  }

  world(s: number, l: number): { x: number; z: number; h: number } {
    const n = this.x.length;
    const k = s / STEP;
    const i = Math.min(n - 2, Math.max(0, Math.floor(k)));
    const t = k - i;
    const h = this.h[i];
    // Beyond either end it carries straight on.
    const x = this.x[i] + Math.sin(this.h[i]) * t * STEP;
    const z = this.z[i] - Math.cos(this.h[i]) * t * STEP;
    return { x: x + Math.cos(h) * l, z: z + Math.sin(h) * l, h };
  }

  /** Where a spot is along the corridor. `near`: a guess to search round. */
  locate(x: number, z: number, near: number): { s: number; l: number } {
    const n = this.x.length;
    let best = -1;
    let d = Infinity;
    const mid = Math.round(near / STEP);
    const a = Math.max(0, Math.min(n - 1, mid - 30));
    const b = Math.min(n - 1, Math.max(0, mid + 30));
    for (let i = a; i <= b; i++) {
      const q = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (q < d) {
        d = q;
        best = i;
      }
    }
    const h = this.h[best];
    const dx = x - this.x[best];
    const dz = z - this.z[best];
    return {
      s: best * STEP + dx * Math.sin(h) - dz * Math.cos(h),
      l: dx * Math.cos(h) + dz * Math.sin(h),
    };
  }

  floor(s: number, l: number): number {
    return this.place.ground(s, l);
  }

  /** Ground or water, whichever is higher. */
  base(s: number, l: number): number {
    const g = this.place.ground(s, l);
    return this.place.water === null ? g : Math.max(g, this.place.water);
  }

  /** Distance to the nearest solid thing, up to about 12 m. */
  clear(x: number, y: number, z: number, s: number): number {
    let best = 12;
    this.nearest = -1;
    const list = this.buckets[Math.max(0, Math.floor(s / BUCKET))];
    if (!list) return best;
    for (const id of list) {
      const q = this.solids[id];
      const d = distance(q.shape, x, y, z);
      if (d < best) {
        best = d;
        this.nearest = id;
      }
    }
    return best;
  }
}

export const GATE_R = 7;
/** The rails join the platform by themselves from this far out, metres. */
export const DOCK = 84;

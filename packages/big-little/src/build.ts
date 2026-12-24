/** Laying out the town: every solid thing and every model standing in it, from one list. */
import { block, box, cyl, F, type Shape, slope, type Water, type Wind } from "./world";

/** A model to draw: its name, where, how it is turned, and how big. */
export interface Prop {
  m: string;
  x: number;
  y: number;
  z: number;
  /** Radians, anticlockwise from above. */
  t: number;
  s: number;
  /** A tint or variant number. */
  c?: number;
  /** Which part of the world it belongs to. */
  at: string;
}

export interface House {
  id: string;
  /** Middle of the footprint, and which way the front faces. */
  x: number;
  z: number;
  /** Width along the street, and depth back from it. */
  w: number;
  d: number;
  /** Floor level, height to the eaves, height of the ridge above them. */
  y: number;
  eaves: number;
  ridge: number;
  /** Turn: 0 has its front to +z. */
  t: number;
  floors: number;
  style: "plaster" | "brick" | "stone" | "board";
  tint: number;
  shop?: string;
  chimneys: number[];
}

/** A solid thing that keeps moving by itself, worked out from the time alone. */
export interface Motion {
  shape: Shape;
  /** Model to draw with it. */
  m: string;
  s?: number;
  /** Sets x, y (its bottom), z and, if it turns, the angle. */
  path(t: number, out: Pose): void;
  /** Bowls people over. */
  knocks?: boolean;
  at: string;
}
export interface Pose {
  x: number;
  y: number;
  z: number;
  turn: number;
  /** For drawing only: rolling about its own length. */
  roll: number;
}

/** A brass button, hidden for the curious. */
export interface Button {
  x: number;
  y: number;
  z: number;
  /** The biggest size that can pick it up. */
  max: 0 | 1 | 2;
}

export class Builder {
  motions: Motion[] = [];
  buttons: Button[] = [];
  shapes: Shape[] = [];
  props: Prop[] = [];
  houses: House[] = [];
  waters: Water[] = [];
  winds: Wind[] = [];
  at = "town";

  box(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    flags: number = F.CLIMB,
    tag?: string,
  ) {
    const s = box(x0, x1, y0, y1, z0, z1, flags, tag);
    s.area = this.at;
    this.shapes.push(s);
    return s;
  }
  block(
    x: number,
    z: number,
    w: number,
    d: number,
    y0: number,
    y1: number,
    turn = 0,
    flags: number = F.CLIMB,
    tag?: string,
  ) {
    const s = block(x, z, w, d, y0, y1, turn, flags, tag);
    s.area = this.at;
    this.shapes.push(s);
    return s;
  }
  cyl(
    x: number,
    z: number,
    r: number,
    y0: number,
    y1: number,
    flags: number = F.CLIMB,
    tag?: string,
  ) {
    const s = cyl(x, z, r, y0, y1, flags, tag);
    s.area = this.at;
    this.shapes.push(s);
    return s;
  }
  slope(
    x: number,
    z: number,
    w: number,
    d: number,
    y0: number,
    top: number,
    end: number,
    turn = 0,
    flags: number = F.CLIMB,
    tag?: string,
  ) {
    const s = slope(x, z, w, d, y0, top, end, turn, flags, tag);
    s.area = this.at;
    this.shapes.push(s);
    return s;
  }
  prop(m: string, x: number, y: number, z: number, t = 0, s = 1, c?: number) {
    this.props.push({ m, x, y, z, t, s, ...(c === undefined ? {} : { c }), at: this.at });
  }

  move(shape: Shape, m: string, path: Motion["path"], more: Partial<Motion> = {}) {
    this.motions.push({ shape, m, path, at: this.at, ...more });
    return shape;
  }
  button(x: number, y: number, z: number, max: 0 | 1 | 2) {
    this.buttons.push({ x, y, z, max });
  }
  /** A flat floor with square holes in it: [x, z, half width]. Holes must not share a strip of x. */
  holed(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    holes: [number, number, number][],
    flags: number = F.CLIMB,
    tag?: string,
  ) {
    let x = x0;
    for (const [hx, hz, r] of [...holes].sort((a, b) => a[0] - b[0])) {
      this.box(x, hx - r, y0, y1, z0, z1, flags, tag);
      this.box(hx - r, hx + r, y0, y1, z0, hz - r, flags, tag);
      this.box(hx - r, hx + r, y0, y1, hz + r, z1, flags, tag);
      x = hx + r;
    }
    this.box(x, x1, y0, y1, z0, z1, flags, tag);
  }

  /** A terraced house: a body, two pitches of roof with the ridge along the street, chimneys. */
  house(h: House) {
    this.houses.push(h);
    const top = h.y + h.eaves;
    const tag = `house:${h.id}`;
    this.block(h.x, h.z, h.w, h.d, h.y - 3, top, h.t, F.CLIMB, tag);
    const half = h.d / 2 + 0.22;
    const q = half / 2;
    const c = Math.cos(h.t);
    const s = Math.sin(h.t);
    // Front pitch falls towards +z of the house, back pitch towards -z.
    this.slope(
      h.x + s * q,
      h.z + c * q,
      h.w,
      half,
      top - 0.12,
      top + h.ridge,
      top,
      h.t,
      F.CLIMB,
      tag,
    );
    this.slope(
      h.x - s * q,
      h.z - c * q,
      h.w,
      half,
      top - 0.12,
      top,
      top + h.ridge,
      h.t,
      F.CLIMB,
      tag,
    );
    for (const u of h.chimneys) {
      const px = u * (h.w / 2 - 0.45);
      // Behind the ridge, so the ridge itself is a clear run.
      this.block(
        h.x + c * px - s * 0.95,
        h.z - s * px - c * 0.95,
        0.8,
        0.62,
        top,
        top + h.ridge + 0.95,
        h.t,
        F.CLIMB,
        tag,
      );
    }
  }

  // Small street things: the shape and the model together.
  barrel(x: number, y: number, z: number, t = 0) {
    this.cyl(x, z, 0.3, y, y + 0.88, F.CLIMB | F.MINOR | F.LOOSE, "barrel");
    this.prop("barrel", x, y, z, t);
  }
  crate(x: number, y: number, z: number, t = 0, s = 1) {
    this.block(x, z, 0.72 * s, 0.72 * s, y, y + 0.66 * s, t, F.CLIMB | F.MINOR | F.LOOSE, "crate");
    this.prop("crate", x, y, z, t, s);
  }
  lamp(x: number, y: number, z: number, t = 0) {
    this.cyl(x, z, 0.09, y, y + 3.5, F.CLIMB | F.MINOR | F.CLEAR, "lamp");
    this.prop("lamp", x, y, z, t);
  }
  bench(x: number, y: number, z: number, t = 0) {
    this.block(x, z, 1.7, 0.5, y + 0.38, y + 0.45, t, F.CLIMB | F.MINOR | F.CLEAR, "bench");
    this.prop("bench", x, y, z, t);
  }
  stall(x: number, y: number, z: number, t = 0, c = 0) {
    this.block(x, z, 2.4, 1.1, y + 0.72, y + 0.86, t, F.CLIMB | F.MINOR, "stall");
    const co = Math.cos(t);
    const si = Math.sin(t);
    for (const [a, b] of [
      [-1.1, -0.48],
      [1.1, -0.48],
      [-1.1, 0.48],
      [1.1, 0.48],
    ])
      this.block(
        x + a * co + b * si,
        z - a * si + b * co,
        0.07,
        0.07,
        y,
        y + 2.1,
        t,
        F.CLIMB | F.MINOR | F.CLEAR,
      );
    this.block(
      x,
      z,
      2.7,
      1.7,
      y + 2.1,
      y + 2.2,
      t,
      F.CLIMB | F.MINOR | F.CLEAR | F.BOUNCE,
      "awning",
    );
    this.prop("stall", x, y, z, t, 1, c);
  }
  bollard(x: number, y: number, z: number) {
    this.cyl(x, z, 0.17, y, y + 0.55, F.CLIMB | F.MINOR, "bollard");
    this.prop("bollard", x, y, z);
  }
  tub(x: number, y: number, z: number, c = 0) {
    this.cyl(x, z, 0.33, y, y + 0.42, F.CLIMB | F.MINOR, "tub");
    this.prop("flowertub", x, y, z, x * 3, 1, c);
  }
}

import { type Course, GATE_R } from "./course";
import { newHead } from "./head";
import { FLAG, Track } from "./track";
import { DS } from "./tuning";

/**
 * A finished coaster as a short code. The rails are walked in equal strides;
 * each stride says how it turns from the last one and how far the rails are
 * rolled. Small numbers are common, so they are squeezed with a coder that
 * learns as it goes. Rounding never adds up: each stride aims at the real
 * rails from wherever the last one landed.
 */
const STRIDE = 7;
const STEPS = 48;
const WIDEST = 1.15;
const ROLLS = 32;
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// --- A small range coder ---------------------------------------------------------

class Odds {
  n: number[];
  sum: number;
  constructor(size: number, middle: number) {
    // Start out expecting small numbers.
    this.n = Array.from({ length: size }, (_, i) =>
      Math.max(1, Math.round(14 / (1 + Math.abs(i - middle)))),
    );
    this.sum = this.n.reduce((a, b) => a + b, 0);
  }
  learn(i: number) {
    this.n[i] += 18;
    this.sum += 18;
    if (this.sum > 6000) {
      this.sum = 0;
      for (let k = 0; k < this.n.length; k++) this.sum += this.n[k] = (this.n[k] + 1) >> 1;
    }
  }
}

const TOP = 2 ** 24;
const FULL = 2 ** 32;

class Writer {
  private low = 0;
  private range = FULL - 1;
  private cache = 0;
  private wait = 0;
  private first = true;
  bytes: number[] = [];
  put(o: Odds, i: number) {
    let below = 0;
    for (let k = 0; k < i; k++) below += o.n[k];
    const r = Math.floor(this.range / o.sum);
    this.low += r * below;
    this.range = r * o.n[i];
    while (this.range < TOP) {
      this.range *= 256;
      this.shift();
    }
    o.learn(i);
  }
  private shift() {
    if (this.low < 0xff000000 || this.low >= FULL) {
      const carry = this.low >= FULL ? 1 : 0;
      if (!this.first) this.bytes.push((this.cache + carry) & 255);
      this.first = false;
      for (; this.wait > 0; this.wait--) this.bytes.push((255 + carry) & 255);
      this.cache = Math.floor(this.low / TOP) & 255;
    } else this.wait++;
    this.low = (this.low % TOP) * 256;
  }
  end(): number[] {
    for (let i = 0; i < 5; i++) this.shift();
    while (this.bytes.length && this.bytes[this.bytes.length - 1] === 0) this.bytes.pop();
    return this.bytes;
  }
}

class Reader {
  private range = FULL - 1;
  private code = 0;
  private at = 0;
  constructor(private bytes: number[]) {
    for (let i = 0; i < 4; i++) this.code = this.code * 256 + this.next();
  }
  private next() {
    return this.bytes[this.at++] ?? 0;
  }
  get(o: Odds): number {
    const r = Math.floor(this.range / o.sum);
    let want = Math.min(o.sum - 1, Math.floor(this.code / r));
    let i = 0;
    let below = 0;
    while (want >= o.n[i]) {
      want -= o.n[i];
      below += o.n[i];
      i++;
    }
    this.code -= r * below;
    this.range = r * o.n[i];
    while (this.range < TOP) {
      this.range *= 256;
      this.code = this.code * 256 + this.next();
    }
    o.learn(i);
    return i;
  }
}

const text = (b: number[]) => {
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += ABC[(n >> 18) & 63] + ABC[(n >> 12) & 63];
    if (i + 1 < b.length) out += ABC[(n >> 6) & 63];
    if (i + 2 < b.length) out += ABC[n & 63];
  }
  return out;
};
const bytes = (t: string): number[] | null => {
  const out: number[] = [];
  let bits = 0;
  let n = 0;
  for (const c of t) {
    const k = ABC.indexOf(c);
    if (k < 0) return null;
    n = ((n << 6) | k) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((n >> bits) & 255);
    }
  }
  return out;
};

// --- Walking the rails --------------------------------------------------------------

type P = [number, number, number];
interface Frame {
  p: P;
  f: P;
  /** Up, carried along without roll. */
  w: P;
}
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P, b: P): P => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: P): P => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** Take one stride: turn by two whole numbers, then step. */
function stride(q: Frame, a: number, b: number) {
  const r = cross(q.f, q.w);
  const x = ((a - STEPS) / STEPS) * WIDEST;
  const y = ((b - STEPS) / STEPS) * WIDEST;
  const f = unit([0, 1, 2].map((k) => q.f[k] + r[k] * x + q.w[k] * y) as P);
  const d = dot(q.w, f);
  q.w = unit([0, 1, 2].map((k) => q.w[k] - f[k] * d) as P);
  q.f = f;
  q.p = [0, 1, 2].map((k) => q.p[k] + f[k] * STRIDE) as P;
}

const start = (course: Course, cars: number): Frame => {
  const { place } = course;
  const w = course.world(0, place.start.l);
  const back = (cars + 1) * 2.9;
  return {
    p: [w.x - Math.sin(w.h) * back, place.start.y, w.z + Math.cos(w.h) * back],
    f: [Math.sin(w.h), 0, -Math.cos(w.h)],
    w: [0, 1, 0],
  };
};

export interface Shared {
  /** Place number, or -1 for a daily ride. */
  place: number;
  day: number;
  cars: number;
  /** Who is aboard, by number. */
  who: number[];
}

export function encode(info: Shared, course: Course, track: Track): string {
  const out = new Writer();
  const flat = (size: number) => new Odds(size, -99);
  out.put(flat(8), 1);
  out.put(flat(16), info.place + 1);
  let day = Math.max(0, info.day);
  for (let i = 0; i < 4; i++) {
    out.put(flat(16), day & 15);
    day >>= 4;
  }
  out.put(flat(8), info.cars);
  for (let i = 0; i < 6; i++) out.put(flat(2), info.who.includes(i) ? 1 : 0);
  const A = new Odds(STEPS * 2 + 1, STEPS);
  const B = new Odds(STEPS * 2 + 1, STEPS);
  const R = new Odds(ROLLS, 0);
  const more = new Odds(2, 1);
  const q = start(course, info.cars);
  let a0 = STEPS;
  let b0 = STEPS;
  let roll0 = 0;
  let i = 0;
  while (true) {
    // The first spot on the rails a stride away from where we stand.
    let j = i;
    while (
      j < track.n &&
      Math.hypot(track.x[j] - q.p[0], track.y[j] - q.p[1], track.z[j] - q.p[2]) < STRIDE
    )
      j++;
    if (j >= track.n) break;
    out.put(more, 1);
    i = j;
    const to = unit([track.x[j] - q.p[0], track.y[j] - q.p[1], track.z[j] - q.p[2]]);
    const ahead = Math.max(0.25, dot(to, q.f));
    const clip = (x: number) =>
      Math.min(STEPS * 2, Math.max(0, Math.round((x / WIDEST) * STEPS) + STEPS));
    const a = clip(dot(to, cross(q.f, q.w)) / ahead);
    const b = clip(dot(to, q.w) / ahead);
    // Bends last, so say how each differs from the one before.
    out.put(A, wrap(a - a0));
    out.put(B, wrap(b - b0));
    a0 = a;
    b0 = b;
    stride(q, a, b);
    const u: P = [track.ux[j], track.uy[j], track.uz[j]];
    const roll = Math.atan2(dot(u, cross(q.f, q.w)), dot(u, q.w));
    const k = (Math.round((roll / (2 * Math.PI)) * ROLLS) + ROLLS) % ROLLS;
    out.put(R, (k - roll0 + ROLLS) % ROLLS);
    roll0 = k;
  }
  out.put(more, 0);
  return text(out.end());
}

const SPAN = STEPS * 2 + 1;
/** Differences run round in a circle, centred on no change. */
const wrap = (d: number) => (((d + STEPS) % SPAN) + SPAN) % SPAN;
const unwrap = (k: number, from: number) => (((k - STEPS + from) % SPAN) + SPAN) % SPAN;

/** What a code says, or null if it isn't one. `find` gives the course it was built on. */
export function decode(
  code: string,
  find: (info: Shared) => Course | null,
): { info: Shared; course: Course; track: Track } | null {
  if (code.length < 12 || code.length > 4000) return null;
  const b = bytes(code);
  if (!b) return null;
  const inp = new Reader(b);
  const flat = (size: number) => new Odds(size, -99);
  if (inp.get(flat(8)) !== 1) return null;
  const place = inp.get(flat(16)) - 1;
  let day = 0;
  for (let i = 0; i < 4; i++) day += inp.get(flat(16)) << (4 * i);
  const cars = inp.get(flat(8));
  const who: number[] = [];
  for (let i = 0; i < 6; i++) if (inp.get(flat(2))) who.push(i);
  if (cars < 2 || cars > 5) return null;
  const info = { place, day, cars, who };
  const course = find(info);
  if (!course) return null;
  const A = new Odds(SPAN, STEPS);
  const B = new Odds(SPAN, STEPS);
  const R = new Odds(ROLLS, 0);
  const more = new Odds(2, 1);
  const q = start(course, cars);
  const nodes: { p: P; f: P; u: P }[] = [{ p: q.p, f: q.f, u: [0, 1, 0] }];
  let a0 = STEPS;
  let b0 = STEPS;
  let roll = 0;
  while (inp.get(more)) {
    if (nodes.length > 900) return null;
    a0 = unwrap(inp.get(A), a0);
    b0 = unwrap(inp.get(B), b0);
    stride(q, a0, b0);
    roll = (roll + inp.get(R)) % ROLLS;
    const t = (roll / ROLLS) * 2 * Math.PI;
    const r = cross(q.f, q.w);
    nodes.push({
      p: q.p,
      f: q.f,
      u: [0, 1, 2].map((k) => q.w[k] * Math.cos(t) + r[k] * Math.sin(t)) as P,
    });
  }
  if (nodes.length < 30) return null;
  return { info, course, track: rails(course, nodes) };
}

/** Smooth rails through the nodes, sampled as the game wants them. */
function rails(course: Course, nodes: { p: P; f: P; u: P }[]): Track {
  const track = new Track(Math.ceil((nodes.length * STRIDE * 1.2) / DS));
  const { place } = course;
  const at = (i: number) => nodes[Math.max(0, Math.min(nodes.length - 1, i))];
  // First a fine line, then even steps along it.
  const line: { p: P; u: P }[] = [];
  const FINE = 24;
  for (let i = 0; i < nodes.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)].map((n) => n.p);
    for (let k = 0; k < FINE; k++) {
      const t = k / FINE;
      const p = [0, 1, 2].map(
        (c) =>
          0.5 *
          (2 * p1[c] +
            (p2[c] - p0[c]) * t +
            (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t +
            (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t),
      ) as P;
      const e = t * t * (3 - 2 * t);
      line.push({
        p,
        u: unit([0, 1, 2].map((c) => at(i).u[c] * (1 - e) + at(i + 1).u[c] * e) as P),
      });
    }
  }
  line.push({ p: at(nodes.length - 1).p, u: at(nodes.length - 1).u });
  const even: { p: P; u: P }[] = [line[0]];
  let need = DS;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const L = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
    let done = 0;
    while (L - done >= need) {
      done += need;
      const t = done / L;
      const m = (x: P, y: P) => [0, 1, 2].map((c) => x[c] + (y[c] - x[c]) * t) as P;
      even.push({ p: m(a.p, b.p), u: m(a.u, b.u) });
      need = DS;
    }
    need -= L - done;
  }
  const h = newHead(0, 0, 0, 0, 0, 0);
  let gate = 0;
  let gap = 0;
  let s = -20;
  let v = place.start.speed;
  for (let i = 0; i < even.length; i++) {
    const a = even[Math.max(0, i - 2)].p;
    const b = even[Math.min(even.length - 1, i + 2)].p;
    const f = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    let u = even[i].u;
    const d = dot(u, f);
    u = unit([u[0] - f[0] * d, u[1] - f[1] * d, u[2] - f[2] * d]);
    const a2 = even[Math.max(0, i - 4)].p;
    const b2 = even[Math.min(even.length - 1, i + 4)].p;
    const w2 = (4 * DS) ** 2;
    const inner = i >= 4 && i < even.length - 4;
    const [x, y, z] = even[i].p;
    Object.assign(h, {
      x,
      y,
      z,
      fx: f[0],
      fy: f[1],
      fz: f[2],
      ux: u[0],
      uy: u[1],
      uz: u[2],
      wx: u[0],
      wy: u[1],
      wz: u[2],
      kx: inner ? (a2[0] + b2[0] - 2 * x) / w2 : 0,
      ky: inner ? (a2[1] + b2[1] - 2 * y) / w2 : 0,
      kz: inner ? (a2[2] + b2[2] - 2 * z) / w2 : 0,
    });
    const was = s;
    const l = course.locate(x, z, s);
    s = l.s;
    h.s = l.s;
    h.l = l.l;
    let flag = 0;
    let mark = 0;
    const g = place.gates[gate];
    if (g && was < g.s && s >= g.s) {
      gate++;
      const w = course.world(g.s, g.l);
      flag = FLAG.GATE;
      mark = gate * 2 + (Math.hypot(x - w.x, y - g.y, z - w.z) < GATE_R ? 1 : 0);
      v = g.speed;
    }
    const q = place.gaps[gap];
    if (q && s >= q.s0) {
      if (s < q.s1) flag |= FLAG.AIR;
      else gap++;
    }
    if (s >= place.station.s - 30) flag |= FLAG.STATION;
    const clear = course.clear(x + u[0] * 0.9, y + u[1] * 0.9, z + u[2] * 0.9, s);
    track.push(h, course.base(h.s, h.l), clear, course.nearest, flag, mark, v);
  }
  return track;
}

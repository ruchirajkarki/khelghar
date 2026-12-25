/**
 * A soft body: a wobbly block of jelly (two rows of points joined by springs)
 * with two-bone legs driven by muscles, a tail, and eyes that watch the path.
 * Physics runs in a flat slice (x forward, y up); left and right legs are both
 * in it, and the picture spreads them apart.
 *
 * Only + - * / and sqrt are used on moving parts, with a fixed step, so the
 * same creature on the same course always runs the same race.
 */
import { type Course, groundAt, START, STEP, WATER_LEVEL, zoneAt } from "./course";
import { type Genome, type Traits, traitsOf } from "./genes";
import { cosTurn, sinTurn } from "./random";

/** Physics steps a second, and how many small steps each one is cut into. */
export const FPS = 60;
export const SUBSTEPS = 8;
const DT = 1 / (FPS * SUBSTEPS);
const G = 9.8;
export const COLS = 4;
const MAX_SPEED = 25;

export interface Leg {
  /** 0 rearmost .. sets-1 front. */
  set: number;
  /** 0 left, 1 right. */
  side: number;
  /** Body column the hip sits on, and how far towards the next one. */
  col: number;
  mix: number;
  knee: number;
  foot: number;
  thigh: number;
  shin: number;
  swing: number;
  lean: number;
  phase: number;
}

interface Spring {
  a: number;
  b: number;
  rest: number;
  k: number;
  c: number;
  /** +1 top edge, -1 bottom edge, 0 not moved by the body's own wave. */
  wave: number;
  /** Which stretch of the body, for the wave to travel along. */
  at: number;
}

/** What it is trying to do: walk, stand quietly, show off, or dangle from a hand. */
export type Mood = "walk" | "rest" | "proud" | "held";

export interface Body {
  traits: Traits;
  n: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  mass: Float64Array;
  /** Point sizes, for touching the ground. */
  r: Float64Array;
  springs: Spring[];
  legs: Leg[];
  /** First tail point, or -1. */
  tail: number;
  totalMass: number;
  time: number;
  mood: Mood;
  /** Hand holding it: a point it hangs from. */
  grip: { node: number; x: number; y: number } | null;
  /** How hard each foot is on the ground this step (0 off it). */
  press: Float64Array;
  egg: { x: number; y: number; vx: number; vy: number; on: boolean; strain: number } | null;
  /** Resting size of each cell of jelly. */
  cells: number[];
  /** Height of the body at each column. */
  tall: number[];
  /** Standing height of the hips when it was made. */
  hip: number;
}

export const top = (col: number) => col * 2;
export const bottom = (col: number) => col * 2 + 1;

/** Body height at column i (0 rear, COLS-1 front), a little fuller in the middle. */
export function girth(t: Traits, u: number): number {
  return (t.rump + (t.chest - t.rump) * u) * (0.86 + 0.56 * u * (1 - u));
}

export function makeBody(genome: Genome, startX = 0, startY = 0, egg = false): Body {
  const t = traitsOf(genome);
  const legCount = t.legSets * 2;
  const tailNodes = t.tail > 0.12 ? 2 : 0;
  const n = COLS * 2 + legCount * 2 + tailNodes;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const mass = new Float64Array(n);
  const r = new Float64Array(n);
  const springs: Spring[] = [];
  const legs: Leg[] = [];

  const legLong = (set: number) =>
    t.legSets === 1
      ? (t.legFront + t.legRear) / 2
      : t.legRear + ((t.legFront - t.legRear) * set) / (t.legSets - 1);
  let hip = 0;
  for (let s = 0; s < t.legSets; s++) hip = Math.max(hip, legLong(s));
  hip = hip * 0.97 + t.foot;

  // The block of jelly.
  for (let i = 0; i < COLS; i++) {
    const u = i / (COLS - 1);
    const h = girth(t, u);
    const px = startX + (u - 0.5) * t.length;
    x[top(i)] = px;
    x[bottom(i)] = px;
    y[bottom(i)] = startY + hip;
    y[top(i)] = startY + hip + h;
    // Weight goes with side area; ends share half a cell.
    const share = (h * (t.length / (COLS - 1)) * (i === 0 || i === COLS - 1 ? 0.7 : 1)) / 2;
    mass[top(i)] = mass[bottom(i)] = 0.12 + share * t.density * 3.2;
    r[top(i)] = r[bottom(i)] = 0.06;
  }
  const dist = (a: number, b: number) => {
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    return Math.sqrt(dx * dx + dy * dy);
  };
  const firm = 2600 - 1900 * t.jelly;
  const join = (a: number, b: number, k: number, wave = 0, at = 0) => {
    const m = (mass[a] * mass[b]) / (mass[a] + mass[b]);
    springs.push({ a, b, rest: dist(a, b), k, c: 0.35 * Math.sqrt(k * m), wave, at });
  };
  for (let i = 0; i < COLS; i++) {
    join(top(i), bottom(i), firm);
    if (i === COLS - 1) break;
    join(top(i), top(i + 1), firm, 1, i);
    join(bottom(i), bottom(i + 1), firm, -1, i);
    join(top(i), bottom(i + 1), firm * 0.55);
    join(bottom(i), top(i + 1), firm * 0.55);
  }

  let at = COLS * 2;
  for (let set = 0; set < t.legSets; set++) {
    const u = t.legSets === 1 ? 0.5 : 0.5 + (set / (t.legSets - 1) - 0.5) * t.spread;
    const pos = u * (COLS - 1);
    const col = Math.min(COLS - 2, Math.floor(pos));
    const front = t.legSets === 1 ? 0.5 : set / (t.legSets - 1);
    const long = legLong(set);
    const shin = long * t.shin;
    for (let side = 0; side < 2; side++) {
      const knee = at++;
      const foot = at++;
      x[knee] = x[foot] = startX + (u - 0.5) * t.length;
      y[knee] = startY + hip - (long - shin);
      y[foot] = startY + hip - long;
      mass[knee] = 0.1 + long * 0.12;
      mass[foot] = 0.08 + t.foot * 1.4;
      r[knee] = 0.05;
      r[foot] = t.foot;
      legs.push({
        set,
        side,
        col,
        mix: pos - col,
        knee,
        foot,
        thigh: long - shin,
        shin,
        swing: t.swingRear + (t.swingFront - t.swingRear) * front,
        lean: t.leanRear + (t.leanFront - t.leanRear) * front,
        phase: side * t.stagger + set * t.lag,
      });
    }
  }

  let tail = -1;
  if (tailNodes) {
    tail = at;
    const h = girth(t, 0);
    for (let i = 0; i < 2; i++) {
      x[at] = x[0] - (t.tail * (i + 1)) / 2;
      y[at] = startY + hip + h * (0.72 + 0.12 * i);
      mass[at] = 0.1 + t.tail * 0.16;
      r[at] = 0.05;
      at++;
    }
    join(top(0), tail, 420);
    join(bottom(0), tail, 420);
    join(tail, tail + 1, 420);
    join(top(0), tail + 1, 90);
    join(bottom(0), tail + 1, 90);
  }

  const tall = Array.from({ length: COLS }, (_, i) => girth(t, i / (COLS - 1)));
  const cells = tall.slice(1).map((h, i) => ((h + tall[i]) / 2) * (t.length / (COLS - 1)));
  let totalMass = 0;
  for (let i = 0; i < n; i++) totalMass += mass[i];
  return {
    traits: t,
    n,
    x,
    y,
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    mass,
    r,
    springs,
    legs,
    tail,
    totalMass,
    time: 0,
    mood: "walk",
    grip: null,
    press: new Float64Array(n),
    egg: egg
      ? { x: startX, y: startY + hip + girth(t, 0.5) + 0.2, vx: 0, vy: 0, on: true, strain: 0 }
      : null,
    cells,
    tall,
    hip,
  };
}

/** The middle of the jelly: where the creature "is". */
export function centre(b: Body): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (let i = 0; i < COLS * 2; i++) {
    x += b.x[i];
    y += b.y[i];
  }
  return { x: x / (COLS * 2), y: y / (COLS * 2) };
}

const fx = new Float64Array(64);
const fy = new Float64Array(64);

/** Turn a two-point limb towards a direction: a push on the end, the reverse on the root. */
function twist(turnForce: number, ax: number, ay: number, len: number, node: number) {
  // Perpendicular to the limb, times torque / length.
  const f = turnForce / len;
  const px = (-ay / len) * f;
  const py = (ax / len) * f;
  fx[node] += px;
  fy[node] += py;
  return { px, py };
}

/** Move one creature on by 1/60 s. */
export function stepBody(b: Body, course: Course): void {
  b.press.fill(0);
  for (let s = 0; s < SUBSTEPS; s++) substep(b, course);
}

function substep(b: Body, course: Course) {
  const { x, y, vx, vy, mass, n, traits: t } = b;
  b.time += DT;
  for (let i = 0; i < n; i++) {
    fx[i] = 0;
    fy[i] = -G * mass[i];
  }
  const walking = b.mood === "walk";
  const beat = b.time * (walking ? t.tempo : b.mood === "held" ? 1.7 : 0.28);
  const waveSize = walking ? t.wave : b.mood === "held" ? 0.05 : 0.018;

  for (const s of b.springs) {
    const dx = x[s.b] - x[s.a];
    const dy = y[s.b] - y[s.a];
    const d = Math.sqrt(dx * dx + dy * dy) + 1e-9;
    let rest = s.rest;
    if (s.wave) rest *= 1 + s.wave * waveSize * sinTurn(beat + t.wavePhase + s.at * 0.16);
    const ux = dx / d;
    const uy = dy / d;
    const speed = (vx[s.b] - vx[s.a]) * ux + (vy[s.b] - vy[s.a]) * uy;
    const f = s.k * (d - rest) + s.c * speed;
    fx[s.a] += ux * f;
    fy[s.a] += uy * f;
    fx[s.b] -= ux * f;
    fy[s.b] -= uy * f;
  }

  // Each cell of jelly pushes back when squashed, so a body never turns inside out.
  for (let i = 0; i < COLS - 1; i++) {
    const a = bottom(i);
    const c = bottom(i + 1);
    const d = top(i + 1);
    const e = top(i);
    const area =
      0.5 *
      (x[a] * y[c] -
        x[c] * y[a] +
        x[c] * y[d] -
        x[d] * y[c] +
        x[d] * y[e] -
        x[e] * y[d] +
        x[e] * y[a] -
        x[a] * y[e]);
    const rest = b.cells[i];
    const p = 900 * Math.max(-0.5, Math.min(1.5, 1 - area / rest)) * 0.5;
    // Pressure on the four sides, gathered at the corners.
    const h = p * 0.5;
    fx[a] += (y[c] - y[e]) * h;
    fy[a] -= (x[c] - x[e]) * h;
    fx[c] += (y[d] - y[a]) * h;
    fy[c] -= (x[d] - x[a]) * h;
    fx[d] += (y[e] - y[c]) * h;
    fy[d] -= (x[e] - x[c]) * h;
    fx[e] += (y[a] - y[d]) * h;
    fy[e] -= (x[a] - x[d]) * h;
  }

  // Which way the whole body points.
  const rx = (x[0] + x[1]) / 2;
  const ry = (y[0] + y[1]) / 2;
  const hx = (x[top(COLS - 1)] + x[bottom(COLS - 1)]) / 2;
  const hy = (y[top(COLS - 1)] + y[bottom(COLS - 1)]) / 2;
  const bl = Math.sqrt((hx - rx) * (hx - rx) + (hy - ry) * (hy - ry)) + 1e-9;

  // Legs: a hip muscle and a knee muscle each, with a limit to their strength.
  for (const leg of b.legs) {
    const ph = beat + leg.phase;
    let swing: number;
    let bend: number;
    if (walking) {
      swing = leg.lean + leg.swing * sinTurn(ph);
      bend = 0.02 + t.lift * Math.max(0, sinTurn(ph + t.liftPhase));
    } else if (b.mood === "held") {
      swing = 0.07 * sinTurn(ph);
      bend = 0.07 + 0.06 * sinTurn(ph + 0.3);
    } else {
      swing = (leg.set / Math.max(1, t.legSets - 1) - 0.5) * 0.03 * (leg.side ? 1 : -1);
      bend = 0.02;
    }
    const i0 = bottom(leg.col);
    const i1 = bottom(leg.col + 1);
    const m1 = leg.mix;
    const m0 = 1 - m1;
    const px = x[i0] * m0 + x[i1] * m1;
    const py = y[i0] * m0 + y[i1] * m1;
    const pvx = vx[i0] * m0 + vx[i1] * m1;
    const pvy = vy[i0] * m0 + vy[i1] * m1;
    const { knee, foot } = leg;

    // Hip to knee: a stiff bone.
    let dx = x[knee] - px;
    let dy = y[knee] - py;
    let d = Math.sqrt(dx * dx + dy * dy) + 1e-9;
    let ux = dx / d;
    let uy = dy / d;
    let speed = (vx[knee] - pvx) * ux + (vy[knee] - pvy) * uy;
    let f = 5200 * (d - leg.thigh) + 22 * speed;
    f = Math.max(-900, Math.min(900, f));
    fx[knee] -= ux * f;
    fy[knee] -= uy * f;
    fx[i0] += ux * f * m0;
    fy[i0] += uy * f * m0;
    fx[i1] += ux * f * m1;
    fy[i1] += uy * f * m1;

    // Hip muscle. Down is a quarter turn below the body; forward swing is positive.
    const strength = 9 + 11 * b.totalMass * (leg.thigh + leg.shin) * (0.55 / Math.sqrt(t.legSets));
    const sw = sinTurn(swing);
    const cw = cosTurn(swing);
    const fwdX = (hx - rx) / bl;
    const fwdY = (hy - ry) / bl;
    // down = (fwdY, -fwdX)
    const tx = fwdY * cw + fwdX * sw;
    const ty = -fwdX * cw + fwdY * sw;
    const err = ux * ty - uy * tx;
    const far = ux * tx + uy * ty < 0 ? (err < 0 ? -1 : 1) : err;
    const spin = ((vy[knee] - pvy) * ux - (vx[knee] - pvx) * uy) / d;
    let torque = strength * 3.2 * far - strength * 0.11 * spin;
    torque = Math.max(-strength, Math.min(strength, torque));
    let push = twist(torque, dx, dy, d, knee);
    fx[i0] -= push.px * m0;
    fy[i0] -= push.py * m0;
    fx[i1] -= push.px * m1;
    fy[i1] -= push.py * m1;
    // The body feels the reverse twist.
    const couple = torque / bl;
    const cx = -fwdY * couple * 0.5;
    const cy = fwdX * couple * 0.5;
    fx[top(COLS - 1)] -= cx;
    fy[top(COLS - 1)] -= cy;
    fx[bottom(COLS - 1)] -= cx;
    fy[bottom(COLS - 1)] -= cy;
    fx[0] += cx;
    fy[0] += cy;
    fx[1] += cx;
    fy[1] += cy;

    // Knee to foot.
    const kx = ux;
    const ky = uy;
    const thighNow = d;
    dx = x[foot] - x[knee];
    dy = y[foot] - y[knee];
    d = Math.sqrt(dx * dx + dy * dy) + 1e-9;
    ux = dx / d;
    uy = dy / d;
    speed = (vx[foot] - vx[knee]) * ux + (vy[foot] - vy[knee]) * uy;
    f = 5200 * (d - leg.shin) + 16 * speed;
    f = Math.max(-900, Math.min(900, f));
    fx[knee] += ux * f;
    fy[knee] += uy * f;
    fx[foot] -= ux * f;
    fy[foot] -= uy * f;

    // Knee muscle: the shin folds back from the line of the thigh.
    const sb = sinTurn(-bend);
    const cb = cosTurn(-bend);
    const qx = kx * cb - ky * sb;
    const qy = kx * sb + ky * cb;
    const kerr = ux * qy - uy * qx;
    const kfar = ux * qx + uy * qy < 0 ? (kerr < 0 ? -1 : 1) : kerr;
    const kspin = ((vy[foot] - vy[knee]) * ux - (vx[foot] - vx[knee]) * uy) / d;
    const kstrong = strength * 0.7;
    torque = kstrong * 3.2 * kfar - kstrong * 0.07 * kspin;
    torque = Math.max(-kstrong, Math.min(kstrong, torque));
    push = twist(torque, dx, dy, d, foot);
    fx[knee] -= push.px;
    fy[knee] -= push.py;
    // Reverse twist on the thigh.
    const back = -torque / thighNow;
    const bx = -ky * back;
    const by = kx * back;
    fx[knee] += bx;
    fy[knee] += by;
    fx[i0] -= bx * m0;
    fy[i0] -= by * m0;
    fx[i1] -= bx * m1;
    fy[i1] -= by * m1;
  }

  // Standing about, it finds its feet again.
  if (!walking && b.mood !== "held") {
    const flip = (hy - ry) / bl;
    const up = hx > rx ? 1 : -1;
    const tipping = (vy[top(COLS - 1)] + vy[bottom(COLS - 1)] - vy[0] - vy[1]) / 2;
    const right = b.totalMass * ((up > 0 ? -flip * 17 : 9) - tipping * 2.2);
    const f = right / 2;
    fy[top(COLS - 1)] += f;
    fy[bottom(COLS - 1)] += f;
    fy[0] -= f;
    fy[1] -= f;
  }

  world(b, course);

  if (b.grip) {
    const i = b.grip.node;
    const pull = b.totalMass * 130;
    fx[i] += pull * (b.grip.x - x[i]) - b.totalMass * 13 * vx[i];
    fy[i] += pull * (b.grip.y - y[i]) - b.totalMass * 13 * vy[i] + G * b.totalMass;
  }
  if (b.egg) carryEgg(b, course);

  for (let i = 0; i < n; i++) {
    vx[i] += (fx[i] / mass[i]) * DT;
    vy[i] += (fy[i] / mass[i]) * DT;
    const v2 = vx[i] * vx[i] + vy[i] * vy[i];
    if (v2 > MAX_SPEED * MAX_SPEED) {
      const k = MAX_SPEED / Math.sqrt(v2);
      vx[i] *= k;
      vy[i] *= k;
    }
  }
  touch(b, course);
  for (let i = 0; i < n; i++) {
    x[i] += vx[i] * DT;
    y[i] += vy[i] * DT;
  }
}

/** Water and wind. */
function world(b: Body, course: Course) {
  const { x, y, vx, vy, mass, n, traits: t } = b;
  const jelly = COLS * 2;
  for (let i = 0; i < n; i++) {
    fx[i] -= vx[i] * mass[i] * 0.06;
    fy[i] -= vy[i] * mass[i] * 0.06;
  }
  for (const z of course.zones) {
    if (z.kind === "stream") {
      if (x[1] > z.to + 3 || x[bottom(COLS - 1)] < z.from - 3) continue;
      for (let i = 0; i < n; i++) {
        if (x[i] < z.from || x[i] > z.to) continue;
        const under = Math.min(1, Math.max(0, (WATER_LEVEL - y[i]) / 0.3 + 0.5));
        if (under <= 0) continue;
        if (i < jelly) {
          fy[i] += ((mass[i] * G) / t.density) * under * 1.05;
          fx[i] -= vx[i] * mass[i] * 1.5 * under;
          fy[i] -= vy[i] * mass[i] * 3.2 * under;
        } else {
          fy[i] += mass[i] * G * 0.8 * under;
          // Webbed feet spread on the push back and fold on the way forward.
          const web = r2(b.r[i]) * (vx[i] < 0 ? 1500 : 90);
          fx[i] -= vx[i] * web * under;
          fy[i] -= vy[i] * r2(b.r[i]) * 200 * under;
        }
      }
    } else if (z.kind === "wind") {
      if (x[1] > z.to || x[bottom(COLS - 1)] < z.from) continue;
      const gust = z.size * (1 + 0.35 * sinTurn(b.time * 0.31) + 0.15 * sinTurn(b.time * 1.13));
      for (let i = 0; i < jelly; i++) {
        if (x[i] < z.from || x[i] > z.to) continue;
        // Stronger the higher you stand; the push goes with size, not weight.
        const high = Math.min(1.6, Math.max(0.1, y[i] - groundAt(course, x[i])));
        fx[i] -= gust * high * b.tall[i >> 1] * 1.25;
      }
    }
  }
}
const r2 = (r: number) => r * r;

/** Ground, sand, logs and roofs. */
function touch(b: Body, course: Course) {
  const { x, y, vx, vy, mass, n, r } = b;
  const { heights, slopes, tunnels } = course;
  const last = heights.length - 2;
  for (let i = 0; i < n; i++) {
    const at = Math.max(0, (x[i] - START) / STEP);
    const cell = Math.min(last, Math.floor(at));
    const part = Math.min(1, at - cell);
    const h = heights[cell] * (1 - part) + heights[cell + 1] * part;
    if (y[i] - r[i] < h + 0.6) {
      const slope = slopes[cell] * (1 - part) + slopes[cell + 1] * part;
      const ny = 1 / Math.sqrt(1 + slope * slope);
      const nx = -slope * ny;
      const deep = (h - y[i]) * ny + r[i];
      if (deep > 0) {
        const vn = vx[i] * nx + vy[i] * ny;
        const stop = Math.max(0, -vn);
        vx[i] += nx * stop;
        vy[i] += ny * stop;
        // Ease it out of the ground without adding speed.
        const ease = Math.min(0.02, deep * 0.25);
        x[i] += nx * ease;
        y[i] += ny * ease;
        b.press[i] += (stop * mass[i]) / SUBSTEPS;
        const tx = ny;
        const ty = -nx;
        const vt = vx[i] * tx + vy[i] * ty;
        // Feet grip better than tummies; bigger feet better still, most of all on sand.
        const footed = i >= COLS * 2 && r[i] > 0.0501;
        const zone = zoneAt(course, x[i]);
        let grip = footed ? 0.85 + r[i] * 2.4 : 0.42;
        if (zone?.kind === "dune") grip *= footed ? 0.55 + r[i] * 3.6 : 0.7;
        const hold = Math.min(Math.abs(vt), grip * (stop + 0.002));
        const s = vt > 0 ? -hold : hold;
        vx[i] += tx * s;
        vy[i] += ty * s;
      }
    }
    for (const z of tunnels) {
      if (x[i] < z.from - r[i] || x[i] > z.to) continue;
      const over = y[i] + r[i] - z.size;
      if (over <= 0) continue;
      const into = x[i] + r[i] - z.from;
      if (into < over) {
        // The front lip: pushed back out.
        if (vx[i] > 0) vx[i] = 0;
        vx[i] -= Math.min(2, into * 30);
      } else {
        if (vy[i] > 0) vy[i] = 0;
        y[i] -= Math.min(0.02, over * 0.2);
        vx[i] -= Math.max(-0.02, Math.min(0.02, vx[i] * 0.25));
      }
    }
  }
}

/** How far the egg can lean out of its nest before it hops off. */
export const EGG_LIMIT = 0.3;

function carryEgg(b: Body, course: Course) {
  const e = b.egg;
  if (!e) return;
  const { x, y, vx, vy } = b;
  const a = top(1);
  const c = top(2);
  if (e.on) {
    // It sits in a dip in the middle of the back, on a soft spring.
    const dx = x[c] - x[a];
    const dy = y[c] - y[a];
    const d = Math.sqrt(dx * dx + dy * dy) + 1e-9;
    const px = (x[a] + x[c]) / 2 - (dy / d) * 0.16;
    const py = (y[a] + y[c]) / 2 + (dx / d) * 0.16;
    const ax = (px - e.x) * 170 - (e.vx - (vx[a] + vx[c]) / 2) * 9;
    const ay = (py - e.y) * 170 - (e.vy - (vy[a] + vy[c]) / 2) * 9;
    e.vx += ax * DT;
    e.vy += ay * DT;
    fx[a] -= ax * 0.06;
    fx[c] -= ax * 0.06;
    fy[a] -= ay * 0.06;
    fy[c] -= ay * 0.06;
    const off = Math.sqrt((px - e.x) * (px - e.x) + (py - e.y) * (py - e.y));
    // Tipping over spills it as surely as shaking does.
    const tip = dx / d < 0.35 ? 1 : 0;
    e.strain = Math.max(off / EGG_LIMIT, tip);
    if (e.strain >= 1) {
      e.on = false;
      e.vy += 1.5;
    }
  } else {
    e.vy -= G * DT;
    const h = groundAt(course, e.x) + 0.15;
    if (e.y < h) {
      e.y = h;
      e.vy = Math.abs(e.vy) * 0.3;
      e.vx *= 0.99;
    }
  }
  e.x += e.vx * DT;
  e.y += e.vy * DT;
}

/** False if any number has gone bad. */
export function isSound(b: Body): boolean {
  for (let i = 0; i < b.n; i++) {
    if (!Number.isFinite(b.x[i] + b.y[i] + b.vx[i] + b.vy[i])) return false;
  }
  return true;
}

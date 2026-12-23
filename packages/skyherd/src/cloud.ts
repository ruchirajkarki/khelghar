/**
 * Clouds are shy animals. Each has a body of water, a mood and a temper; the
 * flock keeps together by itself, and the bird moves it only by where she flies.
 */
import type { Bird } from "./bird";
import { clamp, ease, lerp, type Point, smooth } from "./maths";
import { LAKES, lakeAt, type Valley } from "./valley";

export type Kind = "lamb" | "fleece" | "grey" | "thunder";

export interface Temper {
  /** Flat-out speed, and how slow it is to change its mind. */
  speed: number;
  heavy: number;
  /** Water it carries when full. */
  full: number;
  /** How early it minds the bird: 1 is ordinary. */
  shy: number;
}

export const TEMPERS: Record<Kind, Temper> = {
  lamb: { speed: 27, heavy: 0.42, full: 1.6, shy: 1.2 },
  fleece: { speed: 23, heavy: 0.8, full: 4, shy: 1 },
  grey: { speed: 17, heavy: 1.7, full: 11, shy: 0.72 },
  thunder: { speed: 18, heavy: 1.3, full: 9, shy: 0.85 },
};

/** The most water one cloud can grow to. */
export const FULLEST = 18;

export interface Cloud extends Point {
  id: number;
  kind: Kind;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  /** Where it is trotting to: a push lasts a few seconds after she has gone. */
  runX: number;
  runZ: number;
  water: number;
  /** Radius, from its water. */
  r: number;
  /** 0 calm, 1 frightened. */
  fear: number;
  /** 0 warm, 1 turned to snow. */
  cold: number;
  /** Thunder only: at 1 it strikes. */
  charge: number;
  /** Seconds of downpour left. */
  pour: number;
  /** Caught on a hillside, losing water. */
  snag: number;
  /** Head down in a lake. */
  drink: number;
  /** The one the others follow. */
  leads: boolean;
  /** Held by a rustler's net (its id), or being swallowed. */
  held: number;
  swallowed: number;
  /** Pressed against another cloud for this long. */
  press: number;
  /** Dust in its fleece. */
  dust: number;
  /** Which way it is looking. */
  yaw: number;
  /** Its own rhythm, so no two graze alike. */
  beat: number;
  age: number;
}

export const girth = (water: number) => 7.6 * (Math.max(0, water) + 0.3) ** 0.36;

export function cloudOf(
  id: number,
  kind: Kind,
  at: Point,
  water: number,
  leads = false,
  beat = 0,
): Cloud {
  return {
    id,
    kind,
    ...at,
    px: at.x,
    py: at.y,
    pz: at.z,
    vx: 0,
    vy: 0,
    vz: 0,
    runX: 0,
    runZ: 0,
    water,
    r: girth(water),
    fear: 0,
    cold: 0,
    charge: 0,
    pour: 0,
    snag: 0,
    drink: 0,
    leads,
    held: 0,
    swallowed: 0,
    press: 0,
    dust: 0,
    yaw: beat * 6,
    beat,
    age: 0,
  };
}

export interface Warm {
  x: number;
  z: number;
  r: number;
  /** How fast it lifts, metres a second. */
  up: number;
  /** It lifts no higher than this. */
  top: number;
}

export interface Air {
  windX: number;
  windZ: number;
  /** The wind drops south of here. */
  still: number;
  warm: readonly Warm[];
  /** Water a cloud loses a second under this sky. */
  sun: number;
  /** Clouds higher than this turn to snow. */
  frost: number;
  time: number;
}

/** How far she is felt: further when she is quick, and when she beats. */
export const reach = (b: Bird) => 36 + b.speed * 0.58 + b.effort * 10;

/** How strongly a cloud feels her, 0 to 1. */
export function feels(c: Cloud, b: Bird): number {
  // High over their heads she hardly troubles them, so she can cross to the far side.
  const dy = b.y > c.y ? (b.y - c.y) * 1.9 : c.y - b.y;
  const gap = Math.hypot(c.x - b.x, dy, c.z - b.z) - c.r;
  return clamp((1 - gap / (reach(b) * TEMPERS[c.kind].shy)) * 1.55, 0, 1);
}

/** How high it likes to float over what's beneath. */
const FLOAT = 30;

export function graze(
  c: Cloud,
  flock: readonly Cloud[],
  leader: Cloud | null,
  bird: Bird,
  air: Air,
  valley: Valley,
  dry: (lake: string) => boolean,
  dt: number,
) {
  c.px = c.x;
  c.py = c.y;
  c.pz = c.z;
  c.age += dt;
  const t = TEMPERS[c.kind];
  c.r += (girth(c.water) - c.r) * ease(dt, 0.6);
  if (c.held || c.swallowed) return;

  const s = feels(c, bird);
  c.fear += (Math.max(s * 0.85, 0) - c.fear) * ease(dt, s > c.fear ? 0.35 : 2.6);

  let wx = 0;
  let wy = 0;
  let wz = 0;
  if (s > 0) {
    // Away from her, and along with her: it goes where she is flying.
    let dx = c.x - bird.x;
    let dy = (c.y - bird.y) * 0.85;
    let dz = c.z - bird.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const fx = Math.sin(bird.yaw);
    const fz = -Math.cos(bird.yaw);
    const with_ = clamp(dx * fx + dz * fz, 0, 1) * 0.75;
    let nx = dx + fx * with_;
    let nz = dz + fz * with_;
    const n = Math.hypot(nx, nz) || 1;
    const side = Math.min(1, Math.hypot(dx, dz) * 1.3);
    nx = (nx / n) * side;
    nz = (nz / n) * side;
    const go = t.speed * (0.5 + 0.5 * s);
    const k = ease(dt, 0.28);
    c.runX += (nx * go - c.runX) * k;
    c.runZ += (nz * go - c.runZ) * k;
    wy += dy * go * 0.95;
  } else {
    const k = 1 - ease(dt, 2.6 + t.heavy);
    c.runX *= k;
    c.runZ *= k;
  }
  wx += c.runX;
  wz += c.runZ;

  // Leave each other room when calm; bunch when frightened.
  let press = 0;
  let mx = 0;
  let mz = 0;
  let mates = 0;
  for (const o of flock) {
    if (o === c || o.held || o.swallowed) continue;
    const dx = o.x - c.x;
    const dz = o.z - c.z;
    const l = Math.hypot(dx, dz) || 0.01;
    const touch = (c.r + o.r) * lerp(1.12, 0.74, c.fear);
    if (l < touch && Math.abs(o.y - c.y) < touch) {
      const k = (1 - l / touch) * 11;
      wx -= (dx / l) * k;
      wz -= (dz / l) * k;
      press = Math.max(press, 1 - l / (c.r + o.r));
    } else if (l < 190) {
      mx += dx / l;
      mz += dz / l;
      mates++;
    }
  }
  if (mates) {
    const l = Math.max(1, Math.hypot(mx, mz));
    const k = lerp(1.2, 5.5, c.fear);
    wx += (mx / l) * k;
    wz += (mz / l) * k;
  }
  if (leader && leader !== c && !leader.held) {
    const dx = leader.x - c.x;
    const dz = leader.z - c.z;
    const l = Math.hypot(dx, dz);
    if (l < 230 && l > (c.r + leader.r) * 1.15) {
      const k = 3.2 + Math.hypot(leader.vx, leader.vz) * 0.3;
      wx += (dx / l) * k;
      wz += (dz / l) * k;
    }
  }

  const calm = 1 - c.fear;
  // Drift with the wind and amble about.
  const a = c.beat * 40 + air.time * (0.11 + c.beat * 0.07);
  const blow = (0.35 + 0.3 * calm) * smooth(air.still + 120, air.still - 120, c.z);
  wx += air.windX * blow + Math.sin(a) * 1.7 * calm;
  wz += air.windZ * blow + Math.cos(a * 1.31) * 1.7 * calm;

  // They slide off steep hillsides, back towards the valley.
  const sx = (valley.ground(c.x + 45, c.z) - valley.ground(c.x - 45, c.z)) / 90;
  const sz = (valley.ground(c.x, c.z + 45) - valley.ground(c.x, c.z - 45)) / 90;
  const steep = smooth(0.5, 1.1, Math.hypot(sx, sz)) * 5.5;
  if (steep > 0) {
    const l = Math.hypot(sx, sz);
    wx -= (sx / l) * steep;
    wz -= (sz / l) * steep;
  }

  // Water and warmth both draw them.
  const under = valley.ground(c.x, c.z);
  let bed = Math.max(under, 0);
  let float = FLOAT + c.r;
  c.drink += (0 - c.drink) * ease(dt, 0.5);
  const lake = lakeAt(valley, c.x, c.z);
  if (lake && !dry(lake.name)) {
    bed = lake.level;
    if (c.water < t.full * 1.35 && c.fear < 0.6) {
      float = c.r * 0.72 + 1;
      if (c.y - bed < c.r + 10) {
        c.drink += (1 - c.drink) * ease(dt, 0.25);
        c.water += dt * 0.42 * (c.kind === "lamb" ? 0.6 : 1);
        c.cold *= 1 - dt * 0.1;
      }
    }
  } else if (c.water < t.full * 0.6 && c.fear < 0.35) {
    for (const l of LAKES) {
      const d = Math.hypot(l.x - c.x, l.z - c.z);
      if (d < 420 && !dry(l.name)) {
        wx += ((l.x - c.x) / d) * 3.2;
        wz += ((l.z - c.z) / d) * 3.2;
      }
    }
  }
  let rise = 0;
  for (const w of air.warm) {
    const d = Math.hypot(w.x - c.x, w.z - c.z);
    if (d > w.r * 4.5) continue;
    if (d > w.r * 0.4) {
      wx += ((w.x - c.x) / d) * 3.4 * (0.4 + 0.6 * calm);
      wz += ((w.z - c.z) / d) * 3.4 * (0.4 + 0.6 * calm);
    }
    if (d < w.r * 1.2 && c.y < w.top) rise = Math.max(rise, w.up * smooth(w.r * 1.2, w.r * 0.5, d));
  }

  // A hill ahead: it climbs, but slowly. She can lift it faster from beneath.
  const ahead = Math.max(bed, valley.ground(c.x + c.vx * 2.2, c.z + c.vz * 2.2));
  const gap = ahead + float - c.y;
  wy += clamp(gap * 0.32, rise > 0 ? 0 : -3.2, 4.2) + rise;

  // Caught on rock: held back, and combed for its water.
  const room = c.y - bed;
  const caught = smooth(c.r * 0.72, c.r * 0.35, room) * (lake && !dry(lake.name) ? 0 : 1);
  c.snag += (caught - c.snag) * ease(dt, 0.3);
  if (caught > 0) {
    wx *= 1 - caught * 0.62;
    wz *= 1 - caught * 0.62;
    wy = Math.max(wy, 2.4 * caught);
  }

  const k = ease(dt, t.heavy * (0.75 + 0.25 * Math.sqrt(c.water / t.full)));
  c.vx += (wx - c.vx) * k;
  c.vz += (wz - c.vz) * k;
  c.vy += (clamp(wy, -9, 13) - c.vy) * ease(dt, 0.5 + t.heavy * 0.3);
  const v = Math.hypot(c.vx, c.vz);
  const most = t.speed * 1.12 + (c.fear > 0.95 ? 3 : 0);
  if (v > most) {
    const q = 1 - (1 - most / v) * ease(dt, 0.4);
    c.vx *= q;
    c.vz *= q;
  }
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  c.z += c.vz * dt;
  const least = bed + c.r * 0.3;
  if (c.y < least) {
    c.y = least;
    c.vy = Math.max(0, c.vy);
  }

  // Sun, cold and thunder.
  if (air.sun > 0 && c.drink < 0.1) c.water -= air.sun * dt * (0.5 + 0.5 * Math.sqrt(c.water));
  if (c.y > air.frost) c.cold = Math.min(1, c.cold + dt * 0.4);
  else c.cold = Math.max(0, c.cold - dt / 55);
  if (c.kind === "thunder") c.charge = clamp(c.charge + (c.fear > 0.8 ? 0.05 : -0.035) * dt, 0, 1);
  c.press = press > 0.33 && c.fear > 0.3 ? c.press + dt : Math.max(0, c.press - dt * 2);
  if (v > 1.2) {
    const to = Math.atan2(c.vx, -c.vz);
    let d = to - c.yaw;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    c.yaw += d * ease(dt, 0.55 + t.heavy * 0.3);
  }
}

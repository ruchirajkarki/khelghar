/** What goes wrong in the sky: fire, rustlers, dust, and the wind that eats clouds. */
import type { Bird } from "./bird";
import type { Cloud } from "./cloud";
import { apart, clamp, ease, flat, type Point, type Spot, turnOf } from "./maths";
import type { Valley } from "./valley";

/* Fire ----------------------------------------------------------------------- */

export interface Fire extends Spot {
  y: number;
  /** 0 out, 1 roaring. */
  heat: number;
  /** 1 when there is nothing left to burn. */
  burnt: number;
}

export const FIRE = { grow: 0.06, burn: 1 / 110, jump: 104, spread: 0.05 / 32, quench: 1.9 };

/** `spread` below 1 is a gentler wind. */
export function burn(fires: Fire[], dt: number, spread = 1) {
  for (const f of fires) {
    if (f.heat <= 0) continue;
    if (f.burnt >= 1) {
      f.heat = Math.max(0, f.heat - dt * 0.25);
      continue;
    }
    f.heat = Math.min(1, f.heat + FIRE.grow * dt);
    f.burnt = Math.min(1, f.burnt + FIRE.burn * f.heat * dt);
    if (f.heat < 0.75) continue;
    for (const o of fires)
      if (o.heat === 0 && o.burnt < 0.05 && flat(f, o) < FIRE.jump) {
        // Warming up shows as smoke before it catches.
        o.burnt += FIRE.spread * spread * dt;
        if (o.burnt >= 0.05) o.heat = 0.12;
      }
  }
}

/* Rustlers --------------------------------------------------------------------- */

export type Mood = "hunt" | "aim" | "tow" | "spin" | "flee" | "gone";

export interface Rustler extends Point {
  id: number;
  px: number;
  py: number;
  pz: number;
  yaw: number;
  mood: Mood;
  timer: number;
  /** Cuts it can take before it gives up. */
  nerve: number;
  /** The cloud it is after. */
  prey: number;
  lair: Spot;
  /** Whirling round after a cut or a clap. */
  whirl: number;
}

export const RUSTLER = { speed: 12, tow: 9, range: 56, aim: 1.9, rope: 24, cut: 7.5 };

export function rustlerOf(id: number, at: Point, lair: Spot, nerve = 2): Rustler {
  return {
    id,
    ...at,
    px: at.x,
    py: at.y,
    pz: at.z,
    yaw: 0,
    mood: "hunt",
    timer: 3,
    nerve,
    prey: 0,
    lair,
    whirl: 0,
  };
}

/** Shortest way from a point to the rope between ship and cloud. */
export function toRope(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const l = dx * dx + dy * dy + dz * dz || 1;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l, 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t, p.z - a.z - dz * t);
}

export type RustlerNews = "aim" | "net" | "cut" | "stolen" | "away" | null;

export function rustle(
  r: Rustler,
  clouds: Cloud[],
  bird: Bird,
  valley: Valley,
  dt: number,
): RustlerNews {
  r.px = r.x;
  r.py = r.y;
  r.pz = r.z;
  if (r.mood === "gone") return null;
  r.timer -= dt;
  let news: RustlerNews = null;
  let to: Spot = r.lair;
  let speed = RUSTLER.speed;
  let high = r.y;
  const prey = clouds.find((c) => c.id === r.prey && !c.swallowed);
  if (r.mood === "hunt") {
    let best: Cloud | null = null;
    let near = 1e9;
    for (const c of clouds) {
      if (c.held || c.swallowed) continue;
      const d = flat(c, r);
      if (d < near) {
        near = d;
        best = c;
      }
    }
    r.prey = best?.id ?? 0;
    if (best) {
      to = best;
      high = best.y + best.r + 13;
      if (near < RUSTLER.range && Math.abs(best.y - r.y) < 40 && r.timer <= 0) {
        r.mood = "aim";
        r.timer = RUSTLER.aim;
        news = "aim";
      }
    } else speed = 0;
  } else if (r.mood === "aim") {
    if (!prey || prey.held || flat(prey, r) > RUSTLER.range * 1.5) {
      r.mood = "hunt";
      r.timer = 1;
    } else {
      to = prey;
      speed = 7;
      high = prey.y + prey.r + 12;
      if (r.timer <= 0) {
        r.mood = "tow";
        prey.held = r.id;
        prey.fear = 1;
        r.timer = 0.8;
        news = "net";
      }
    }
  } else if (r.mood === "tow") {
    speed = RUSTLER.tow;
    high = valley.ground(r.x, r.z) + 105;
    if (!prey) r.mood = "hunt";
    else {
      // The cloud hangs back on the rope.
      const dx = prey.x - r.x;
      const dy = prey.y - r.y;
      const dz = prey.z - r.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      const rest = RUSTLER.rope + prey.r;
      prey.px = prey.x;
      prey.py = prey.y;
      prey.pz = prey.z;
      const k = ease(dt, 0.4) * clamp((l - rest) / l, 0, 1);
      prey.x -= dx * k;
      prey.y -= dy * k - Math.sin(r.timer * 5) * 0.03;
      prey.z -= dz * k;
      prey.fear = 1;
      const least = valley.ground(prey.x, prey.z) + prey.r;
      if (prey.y < least) prey.y = least;
      if (r.timer < 0 && toRope(bird, r, prey) < RUSTLER.cut && bird.speed > 12) {
        prey.held = 0;
        r.nerve--;
        r.whirl = 1;
        r.timer = 4.5;
        r.mood = r.nerve > 0 ? "spin" : "flee";
        news = "cut";
      } else if (flat(r, r.lair) < 60) news = "stolen";
    }
  } else if (r.mood === "spin") {
    speed = 3;
    if (r.timer <= 0) {
      r.mood = "hunt";
      r.timer = 2;
    }
  } else if (r.mood === "flee") {
    speed = 19;
    high = r.y + 20;
    if (flat(r, r.lair) < 60) {
      r.mood = "gone";
      news = "away";
    }
  }
  r.whirl *= 1 - ease(dt, 1.4);
  const want = Math.atan2(to.x - r.x, -(to.z - r.z));
  const d = turnOf(want - r.yaw);
  r.yaw = turnOf(r.yaw + clamp(d, -0.9, 0.9) * dt * 1.2 + r.whirl * dt * 7);
  const go = speed * (r.mood === "hunt" || r.mood === "aim" ? clamp(1.2 - Math.abs(d), 0.2, 1) : 1);
  if (r.mood !== "aim" || (prey && flat(prey, r) > 26)) {
    r.x += Math.sin(r.yaw) * go * dt;
    r.z -= Math.cos(r.yaw) * go * dt;
  }
  high = Math.max(high, valley.ground(r.x, r.z) + 38);
  r.y += clamp(high - r.y, -7, 7) * dt;
  return news;
}

/* The hungry wind ------------------------------------------------------------------ */

export interface Hunger extends Spot {
  px: number;
  pz: number;
  /** 1 at its worst, 0 blown out. */
  power: number;
  mood: "sleep" | "chase" | "swallow" | "reel" | "gone";
  timer: number;
  /** Clouds inside it. */
  belly: Cloud[];
  /** The next power at which it coughs clouds up. */
  cough: number;
}

export const HUNGER = { speed: 9.5, soak: 0.26, mouth: 24 };

export const maw = (h: Hunger) => HUNGER.mouth * (0.65 + 0.6 * h.power);

export function hungerOf(at: Spot): Hunger {
  return {
    ...at,
    px: at.x,
    pz: at.z,
    power: 1,
    mood: "sleep",
    timer: 9,
    belly: [],
    cough: 0.68,
  };
}

export type HungerNews = "wake" | "gulp" | "cough" | "beaten" | null;

export function hunger(
  h: Hunger,
  clouds: Cloud[],
  valley: Valley,
  home: Spot,
  dt: number,
): HungerNews {
  h.px = h.x;
  h.pz = h.z;
  if (h.mood === "gone") return null;
  h.timer -= dt;
  let news: HungerNews = null;
  if (h.mood === "sleep") {
    if (h.timer <= 0) {
      h.mood = "chase";
      news = "wake";
    }
    return news;
  }
  if (h.power <= 0) {
    h.mood = "gone";
    return "beaten";
  }
  // Too much of a good thing comes up again.
  const stuffed = h.belly.length >= 4 && h.mood === "chase";
  if (stuffed) h.power -= 0.14;
  if (stuffed || h.power < h.cough) {
    h.cough = Math.min(h.cough, h.power) - 0.3;
    h.mood = "reel";
    h.timer = 6;
    return "cough";
  }
  let to: Spot | null = null;
  let near = 1e9;
  for (const c of clouds) {
    if (c.held || c.swallowed) continue;
    const d = flat(c, h);
    const m = maw(h);
    if (h.mood !== "reel" && d < m * 2.6) {
      // Drawn in and round.
      const k = (1 - d / (m * 2.6)) * 13 * dt;
      const dx = (h.x - c.x) / (d || 1);
      const dz = (h.z - c.z) / (d || 1);
      c.vx += (dx - dz * 0.7) * k;
      c.vz += (dz + dx * 0.7) * k;
      c.fear = Math.max(c.fear, 0.7);
      if (d < m * 0.55 && c.y < valley.ground(h.x, h.z) + 118) {
        c.swallowed = 0.01;
        h.belly.push(c);
        h.mood = "swallow";
        h.timer = 3.2;
        news = "gulp";
      }
    }
    if (d < near) {
      near = d;
      to = c;
    }
  }
  if (h.mood === "swallow" && h.timer <= 0) h.mood = "chase";
  if (h.mood === "reel" && h.timer <= 0) h.mood = "chase";
  let speed = HUNGER.speed * (0.8 + 0.2 * h.power);
  if (h.mood === "swallow") speed = 0;
  let goal: Spot = to ?? home;
  if (h.mood === "reel") {
    goal = home;
    speed *= 1.4;
  }
  const dx = goal.x - h.x;
  const dz = goal.z - h.z;
  const l = Math.hypot(dx, dz);
  if (l > 4) {
    // It weaves as it comes.
    const w = Math.sin(h.timer * 0.9) * 0.5;
    const nx = h.x + ((dx - dz * w) / l) * speed * dt;
    const nz = h.z + ((dz + dx * w) / l) * speed * dt;
    // Too heavy to climb out of its basin.
    if (Math.hypot(nx - home.x, nz - home.z) < 560) {
      h.x = nx;
      h.z = nz;
    }
  }
  return news;
}

/* Dust ------------------------------------------------------------------------- */

/** A wall of dust coming down the gorge. */
export interface Dust {
  z: number;
  speed: number;
  from: number;
  until: number;
  wait: number;
}

export const distance = apart;

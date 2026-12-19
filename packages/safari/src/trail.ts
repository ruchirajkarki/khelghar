/**
 * A safari trail: which animals show up, when and where, for one ride.
 *
 * The scene is VIEW_W x VIEW_H scene units, seen from the jeep. The jeep
 * drives on, so the jungle slides from right to left at SCROLL units a
 * second; each animal also moves a little on its own. Everything comes
 * from a seed, so the same seed gives the same trail on every phone and on
 * the server, which judges photos with the same functions.
 */
import { SPECIES, getSpecies, type Habitat, type Rarity, type SpeciesId } from "./species";
import { between, seededRandom } from "./random";

export const VIEW_W = 1000;
export const VIEW_H = 600;
/** How fast the jungle slides past (scene units per second). */
export const SCROLL = 140;

/** Vertical bands of the scene (animal centre y). */
export const BANDS: Record<Habitat, [number, number]> = {
  trees: [140, 190],
  grass: [285, 390],
  river: [470, 535],
};

/** How fade in and out takes (ms). */
export const FADE_MS = 300;

export interface Sighting {
  /** Index in the trail. */
  id: number;
  species: SpeciesId;
  /** When it enters at the right edge (ms into the ride). */
  t0: number;
  /** When it has left at the left edge. */
  t1: number;
  /** Centre y, and own speed (units per second). */
  y: number;
  speed: number;
  /** Faces left (true) or right. */
  facingLeft: boolean;
  /** Size multiplier from depth (further back is smaller). */
  scale: number;
  /** Visible from..to (ms into the ride). */
  showAt: number;
  hideAt: number;
  /** The best moment, ms into the ride. */
  peakAt: number;
}

export interface Trail {
  seed: string;
  lengthMs: number;
  sightings: Sighting[];
}

/** Chance a trail has a tiger in it ("maybe a tiger if you're lucky"). */
export const TIGER_CHANCE = 0.4;

const WEIGHT: Record<Rarity, number> = {
  common: 10,
  uncommon: 5,
  rare: 1.4,
  "very-rare": 0,
};

/** Depth scale: animals higher up in their band are further away. */
function depthScale(habitat: Habitat, y: number) {
  const [lo, hi] = BANDS[habitat];
  const u = hi === lo ? 0.5 : (y - lo) / (hi - lo);
  return habitat === "trees" ? 1 : 0.8 + 0.35 * u;
}

function makeSighting(
  rand: () => number,
  id: number,
  species: SpeciesId,
  enterAt: number,
): Sighting {
  const sp = getSpecies(species);
  const [lo, hi] = BANDS[sp.habitat];
  const y = Math.round(between(rand, lo, hi));
  const speed = Math.round(between(rand, sp.speed[0], sp.speed[1]));
  const scale = depthScale(sp.habitat, y);
  const halfW = (sp.w * scale) / 2;
  const rel = SCROLL - speed; // how fast it crosses the screen
  const t0 = Math.round(enterAt);
  const t1 = Math.round(t0 + ((VIEW_W + 2 * halfW) / rel) * 1000);
  let showAt = t0;
  let hideAt = t1;
  if (sp.peek) {
    // Steps out somewhere in the middle of the screen, then is gone.
    const len = between(rand, sp.peek[0], sp.peek[1]);
    const mid = between(rand, 0.35, 0.6);
    const centre = t0 + (t1 - t0) * mid;
    showAt = Math.round(centre - len / 2);
    hideAt = Math.round(centre + len / 2);
  }
  const usable = hideAt - showAt;
  const peakAt = Math.round(showAt + usable * between(rand, 0.35, 0.7));
  return {
    id,
    species,
    t0,
    t1,
    y,
    speed,
    facingLeft: speed < 0 || (speed === 0 && rand() < 0.5),
    scale,
    showAt,
    hideAt,
    peakAt,
  };
}

/** Pick an animal for a habitat that isn't crowded right now. */
function pick(rand: () => number, avoid: Set<Habitat>): SpeciesId {
  const pool = SPECIES.filter((s) => WEIGHT[s.rarity] > 0 && !avoid.has(s.habitat));
  const list = pool.length ? pool : SPECIES.filter((s) => WEIGHT[s.rarity] > 0);
  const total = list.reduce((n, s) => n + WEIGHT[s.rarity], 0);
  let r = rand() * total;
  for (const s of list) {
    r -= WEIGHT[s.rarity];
    if (r <= 0) return s.id;
  }
  return list[list.length - 1].id;
}

/** Build the trail for a seed. lengthMs is how long the ride lasts. */
export function makeTrail(seed: string, lengthMs: number): Trail {
  const rand = seededRandom(`safari:${seed}`);
  const sightings: Sighting[] = [];
  /** When each band is free again (so animals don't pile up in one spot). */
  const busyUntil: Record<Habitat, number> = { trees: 0, grass: 0, river: 0 };
  const lastEnter = lengthMs - 3500;
  let t = 1200;
  while (t < lastEnter) {
    const avoid = new Set(
      (Object.keys(busyUntil) as Habitat[]).filter((h) => busyUntil[h] > t),
    );
    const species = pick(rand, avoid);
    const s = makeSighting(rand, sightings.length, species, t);
    sightings.push(s);
    const sp = getSpecies(species);
    // A band is crowded until this animal is a third of the way across.
    busyUntil[sp.habitat] = Math.max(busyUntil[sp.habitat], s.t0 + (s.t1 - s.t0) * 0.33);
    t += between(rand, 1700, 3100);
  }

  // Maybe a tiger, somewhere in the middle of the ride.
  if (rand() < TIGER_CHANCE) {
    const at = lengthMs * between(rand, 0.3, 0.7);
    // Replace the grass animal nearest that time so the grass isn't crowded.
    let best = -1;
    for (let i = 0; i < sightings.length; i++) {
      if (getSpecies(sightings[i].species).habitat !== "grass") continue;
      if (best < 0 || Math.abs(sightings[i].t0 - at) < Math.abs(sightings[best].t0 - at)) best = i;
    }
    const enter = best >= 0 ? sightings[best].t0 : at;
    const tiger = makeSighting(rand, 0, "tiger", enter);
    if (best >= 0) sightings[best] = tiger;
    else sightings.push(tiger);
  }

  // Every safari shows at least one rhino.
  if (!sightings.some((s) => s.species === "rhino")) {
    const i = sightings.findIndex(
      (s) => getSpecies(s.species).habitat === "grass" && getSpecies(s.species).rarity === "common",
    );
    const enter = i >= 0 ? sightings[i].t0 : lengthMs * 0.2;
    const rhino = makeSighting(rand, 0, "rhino", enter);
    if (i >= 0) sightings[i] = rhino;
    else sightings.push(rhino);
  }

  sightings.sort((a, b) => a.t0 - b.t0);
  sightings.forEach((s, i) => (s.id = i));
  return { seed, lengthMs, sightings };
}

export interface Placed {
  /** Centre in scene units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0..1, for fading in and out. */
  alpha: number;
  /** 0..1, how close to the best moment (1 = right on it). */
  pose: number;
  /** 0..1 across the screen, for walk cycles. */
  progress: number;
}

/** How good the moment is at time t (1 at the peak). */
export function poseAt(s: Sighting, t: number): number {
  const width = getSpecies(s.species).poseMs;
  const d = (t - s.peakAt) / width;
  return Math.exp(-d * d * 2);
}

/** Where a sighting is at time t, or null when it is off screen or hidden. */
export function placeAt(s: Sighting, t: number): Placed | null {
  if (t < s.t0 || t > s.t1 || t < s.showAt || t > s.hideAt) return null;
  const sp = getSpecies(s.species);
  const w = sp.w * s.scale;
  const h = sp.h * s.scale;
  const sec = (t - s.t0) / 1000;
  const x = VIEW_W + w / 2 - (SCROLL - s.speed) * sec;
  const fade = Math.min(t - s.showAt, s.hideAt - t);
  const alpha = s.showAt === s.t0 && s.hideAt === s.t1 ? 1 : Math.min(1, fade / FADE_MS);
  return {
    x,
    y: s.y,
    w,
    h,
    alpha,
    pose: poseAt(s, t),
    progress: (t - s.t0) / (s.t1 - s.t0),
  };
}

/** Every animal on screen at time t. */
export function visibleAt(trail: Trail, t: number): { sighting: Sighting; at: Placed }[] {
  const out: { sighting: Sighting; at: Placed }[] = [];
  for (const s of trail.sightings) {
    const at = placeAt(s, t);
    if (at) out.push({ sighting: s, at });
  }
  return out;
}

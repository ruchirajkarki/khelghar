/**
 * The sky over the Pokhara valley for one flight: the ground from the
 * Sarangkot launch down to the landing field by Phewa Lake, thermals
 * (rising warm air, each topped by a cumulus cloud), sink (sinking air),
 * and birds. Everything comes from a seed, so every player and the server
 * get exactly the same sky.
 *
 * Units are metres and seconds of game time ("world" time). Heights are
 * metres above sea level. x runs from the launch (0) towards the lake.
 */
import { BIRDS, COURSES, cleanOptions, type FlightOptions, WINDS } from "./options";
import { seeded } from "./random";

/** Sarangkot launch, roughly (the ridge top is about 1,600 m). */
export const LAUNCH_ALT = 1600;
/** The landing field by the lake shore. */
export const FIELD_ALT = 745;
/** Phewa Lake's surface (about 742 m). */
export const LAKE_ALT = 742;
/** The steep hillside below launch ends here (m from launch). */
export const HILL_END = 700;
const VALLEY_TOP = 1080;
const VALLEY_LOW = 820;
/** Ground before the target that still counts as the landing field. */
export const FIELD_BEFORE = 300;
/** Past the target this far, you're in the lake. */
export const FIELD_AFTER = 90;
/** How far into a bird counts as hitting it, in metres. */
export const BIRD_HIT_RADIUS = 22;
/** Lift fades to nothing this far above a thermal's top. */
export const THERMAL_FADE = 100;

export interface Thermal {
  x: number;
  /** Lift is strongest at x and stops this far either side. */
  halfWidth: number;
  /** Lift at the core, m/s. */
  strength: number;
  /** Lift fades above this height. */
  top: number;
}

export interface Cloud {
  x: number;
  halfWidth: number;
  bottom: number;
  top: number;
}

export interface SinkZone {
  x0: number;
  x1: number;
  /** Sinking air at the middle, m/s (positive number). */
  rate: number;
}

export interface Ridge {
  x: number;
  halfWidth: number;
  height: number;
}

export type Bird =
  | {
      kind: "circling";
      /** Vultures and kites circle in thermals. */
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      /** Turn rate, radians per second (sign = direction). */
      w: number;
      phase: number;
    }
  | {
      kind: "crossing";
      /** Flies back and forth between x0 and x1. */
      x0: number;
      x1: number;
      y: number;
      speed: number;
      phase: number;
      bob: number;
    };

export interface Sky {
  seed: number;
  options: FlightOptions;
  /** The target in the middle of the landing field, m from launch. */
  targetX: number;
  fieldStart: number;
  lakeStart: number;
  /** Steady headwind, m/s. */
  wind: number;
  windPhase: number;
  ridges: Ridge[];
  thermals: Thermal[];
  clouds: Cloud[];
  sinks: SinkZone[];
  birds: Bird[];
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (k: number) => (k < 0 ? 0 : k > 1 ? 1 : k);
const smooth = (k: number) => {
  const u = clamp01(k);
  return u * u * (3 - 2 * u);
};
const between = (r: () => number, lo: number, hi: number) => lo + (hi - lo) * r();

export function makeSky(seed: number, options?: Partial<FlightOptions>): Sky {
  const opts = cleanOptions(options);
  const r = seeded(seed);
  const length = COURSES[opts.course].length;
  const density = BIRDS[opts.birds].density;
  const fieldStart = length - FIELD_BEFORE;
  const sky: Sky = {
    seed: seed >>> 0,
    options: opts,
    targetX: length,
    fieldStart,
    lakeStart: length + FIELD_AFTER,
    wind: WINDS[opts.wind].headwind,
    windPhase: r() * Math.PI * 2,
    ridges: [],
    thermals: [],
    clouds: [],
    sinks: [],
    birds: [],
  };

  // Foothills between the launch hill and the lake.
  for (let x = 1200 + r() * 400; x < fieldStart - 900; x += between(r, 1200, 1900)) {
    sky.ridges.push({ x, halfWidth: between(r, 200, 340), height: between(r, 50, 140) });
  }

  // Thermals: a house thermal off the launch hill, then one every km or so.
  let tx = between(r, 800, 1000);
  while (tx < fieldStart - 450) {
    const near = sky.ridges.find((g) => Math.abs(g.x - tx) < g.halfWidth);
    const thermal: Thermal = {
      x: near ? lerp(tx, near.x, 0.6) : tx,
      halfWidth: between(r, 75, 115),
      strength: between(r, 3.6, 5.2),
      top: between(r, 1720, 2080),
    };
    sky.thermals.push(thermal);
    sky.clouds.push({
      x: thermal.x,
      halfWidth: thermal.halfWidth * 2.1,
      bottom: thermal.top - 30,
      top: thermal.top + 110,
    });
    tx += between(r, 850, 1350);
  }

  // Sinking air in some of the gaps between thermals.
  const edges = [HILL_END, ...sky.thermals.map((t) => t.x), fieldStart - 200];
  for (let i = 1; i < edges.length - 1; i++) {
    const gapStart = edges[i] + 180;
    const gapEnd = edges[i + 1] - 180;
    if (gapEnd - gapStart < 200 || r() < 0.35) continue;
    const width = Math.min(gapEnd - gapStart, between(r, 160, 320));
    const x0 = between(r, gapStart, gapEnd - width);
    sky.sinks.push({ x0, x1: x0 + width, rate: between(r, 1.0, 2.1) });
  }

  // Vultures circling in thermals.
  for (const t of sky.thermals) {
    const count = Math.floor(r() * 2 * density + 0.25 * density);
    for (let i = 0; i < count; i++) {
      sky.birds.push({
        kind: "circling",
        cx: t.x + between(r, -30, 30),
        cy: t.top - between(r, 90, 420),
        rx: between(r, 50, 85),
        ry: between(r, 16, 28),
        w: (r() < 0.5 ? -1 : 1) * between(r, 0.17, 0.27),
        phase: r() * Math.PI * 2,
      });
    }
  }

  // Kites and eagles crossing the valley.
  const crossers = Math.round((length / 1400) * density);
  for (let i = 0; i < crossers; i++) {
    const x0 = between(r, 500, fieldStart - 700);
    const x1 = x0 + between(r, 300, 650);
    const floor = Math.max(groundAt(sky, x0), groundAt(sky, x1), groundAt(sky, (x0 + x1) / 2));
    sky.birds.push({
      kind: "crossing",
      x0,
      x1,
      y: Math.max(floor + 140, between(r, 950, 1650)),
      speed: between(r, 6, 9),
      phase: r() * 1000,
      bob: between(r, 6, 16),
    });
  }
  return sky;
}

function valleyFloor(sky: Sky, x: number) {
  const approach = sky.fieldStart - 400;
  if (x <= approach)
    return lerp(VALLEY_TOP, VALLEY_LOW, clamp01((x - HILL_END) / (approach - HILL_END)));
  return lerp(VALLEY_LOW, FIELD_ALT, smooth((x - approach) / 400));
}

/** Ground (or lake) height at x. */
export function groundAt(sky: Sky, x: number): number {
  if (x <= 0) return LAUNCH_ALT;
  if (x < HILL_END) return lerp(LAUNCH_ALT, VALLEY_TOP, smooth(x / HILL_END));
  if (x >= sky.lakeStart) return LAKE_ALT;
  if (x >= sky.fieldStart) return FIELD_ALT;
  let g = valleyFloor(sky, x);
  for (const ridge of sky.ridges) {
    const u = (x - ridge.x) / ridge.halfWidth;
    if (u > -1 && u < 1) g += (ridge.height * (1 + Math.cos(Math.PI * u))) / 2;
  }
  return g;
}

export const isLake = (sky: Sky, x: number) => x >= sky.lakeStart;
export const isField = (sky: Sky, x: number) => x >= sky.fieldStart && x < sky.lakeStart;

/** Vertical air movement at a point, m/s (up is positive). */
export function airAt(sky: Sky, x: number, y: number): number {
  let air = 0;
  for (const t of sky.thermals) {
    const dx = (x - t.x) / t.halfWidth;
    if (dx <= -1 || dx >= 1) continue;
    let lift = t.strength * (1 - dx * dx);
    if (y > t.top) lift *= Math.max(0, 1 - (y - t.top) / THERMAL_FADE);
    air += lift;
  }
  for (const s of sky.sinks) {
    if (x <= s.x0 || x >= s.x1) continue;
    const u = (x - s.x0) / (s.x1 - s.x0);
    air -= s.rate * Math.min(1, 4 * u, 4 * (1 - u));
  }
  return air;
}

/** The thermal you're in at x, if any. */
export function thermalAt(sky: Sky, x: number): Thermal | null {
  return sky.thermals.find((t) => Math.abs(x - t.x) < t.halfWidth) ?? null;
}

/** Headwind at game time t, m/s, with slow gusts. */
export function windAt(sky: Sky, t: number): number {
  if (sky.wind === 0) return 0;
  return sky.wind * (1 + 0.2 * Math.sin(t * 0.05 + sky.windPhase));
}

export interface BirdPos {
  x: number;
  y: number;
  /** 1 = flying towards the lake. */
  facing: 1 | -1;
}

export function birdAt(bird: Bird, t: number): BirdPos {
  if (bird.kind === "circling") {
    const a = bird.w * t + bird.phase;
    return {
      x: bird.cx + bird.rx * Math.cos(a),
      y: bird.cy + bird.ry * Math.sin(a),
      facing: -Math.sin(a) * bird.w >= 0 ? 1 : -1,
    };
  }
  const span = bird.x1 - bird.x0;
  const p = (((t * bird.speed + bird.phase) % (2 * span)) + 2 * span) % (2 * span);
  const out = p < span;
  return {
    x: out ? bird.x0 + p : bird.x1 - (p - span),
    y: bird.y + bird.bob * Math.sin(t * 0.4 + bird.phase),
    facing: out ? 1 : -1,
  };
}

export function inCloud(sky: Sky, x: number, y: number): boolean {
  return sky.clouds.some((c) => Math.abs(x - c.x) < c.halfWidth && y > c.bottom && y < c.top);
}

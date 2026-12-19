/**
 * Dandi biyo, the village stick-and-peg game, as pure functions.
 *
 * How a turn (an innings) goes, after the common Nepali way of playing:
 * 1. Flick: the biyo (a short peg) lies across the dulo (a small hole). The
 *    striker flicks it out with the dandi (the long stick). Fielders standing
 *    in the right spot may catch it: a catch ends the turn with nothing.
 * 2. Throw back: a fielder throws the biyo back at the dulo. If it lands
 *    within one dandi length of the hole the striker is out. The striker may
 *    swing at the throw (a guard) to knock it away.
 * 3. Strike: from where the biyo lies, the striker taps one pointed end so it
 *    pops up, then whacks it while it's in the air, up to three times.
 * 4. Score: the distance from the dulo in dandi lengths, times the number of
 *    hits in the air (the village rule), or the distance alone.
 *
 * Every tap is judged on a timing meter: a needle sweeps back and forth and
 * the closer to the middle you tap, the cleaner the hit.
 *
 * Distances are in dandi lengths (one dandi is about 60 cm).
 */

/** One dandi length in metres (the stick is about 2 feet long). */
export const DANDI_M = 0.6;

export type Lane = "left" | "centre" | "right";
export const LANES: readonly Lane[] = ["left", "centre", "right"];

export type Depth = "near" | "mid" | "far";
export const DEPTHS: readonly Depth[] = ["near", "mid", "far"];

/** Where a fielder stands: one of 9 spots on the field. */
export type Zone = `${Lane}-${Depth}`;
export const ZONES: readonly Zone[] = DEPTHS.flatMap((d) => LANES.map((l) => `${l}-${d}` as Zone));

/** Up to this many dandi lengths from the dulo is "near"; up to MID_MAX "mid"; beyond, "far". */
export const NEAR_MAX = 7;
export const MID_MAX = 14;

export function depthOf(dist: number): Depth {
  return dist < NEAR_MAX ? "near" : dist < MID_MAX ? "mid" : "far";
}

export function zoneOf(lane: Lane, dist: number): Zone {
  return `${lane}-${depthOf(dist)}`;
}

export function isLane(x: unknown): x is Lane {
  return typeof x === "string" && (LANES as readonly string[]).includes(x);
}

export function isZone(x: unknown): x is Zone {
  return typeof x === "string" && (ZONES as readonly string[]).includes(x);
}

export function splitZone(z: Zone): { lane: Lane; depth: Depth } {
  const [lane, depth] = z.split("-") as [Lane, Depth];
  return { lane, depth };
}

// ---- the timing meter ---------------------------------------------------------

export type MeterKind = "launch" | "throw" | "guard" | "pop" | "hit1" | "hit2" | "hit3";

/**
 * How long the needle takes to sweep there and back, in ms. Later hits in
 * the air are faster: the biyo is falling.
 */
export const METER_PERIOD: Record<MeterKind, number> = {
  launch: 1500,
  throw: 1300,
  guard: 900,
  pop: 1100,
  hit1: 950,
  hit2: 800,
  hit3: 650,
};

export const HIT_METERS: readonly MeterKind[] = ["hit1", "hit2", "hit3"];

/** Needle position 0..1 at ms after the meter started (starts at 0, sweeps to 1 and back). */
export function meterPos(ms: number, period: number): number {
  const phase = (((ms % period) + period) % period) / period;
  return phase < 0.5 ? phase * 2 : 2 - phase * 2;
}

/** 1 in the middle of the meter, 0 at either end. A negative ms (no tap) is 0. */
export function meterAccuracy(ms: number, period: number): number {
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.max(0, 1 - Math.abs(meterPos(ms, period) - 0.5) * 2);
}

export type Quality = "perfect" | "good" | "ok" | "miss";

export function qualityOf(acc: number): Quality {
  return acc >= 0.9 ? "perfect" : acc >= 0.7 ? "good" : acc >= 0.45 ? "ok" : "miss";
}

/** The tap time that gives this accuracy (for bots and tests). side: before (-1) or after (1) the middle. */
export function msForAccuracy(acc: number, period: number, side: 1 | -1 = 1, cycle = 0): number {
  const a = Math.min(1, Math.max(0, acc));
  const pos = 0.5 + (side * (1 - a)) / 2;
  return Math.round((cycle + pos / 2) * period);
}

// ---- house rules ---------------------------------------------------------------

export interface DandiOptions {
  /** How many turns each player bats. */
  innings: 1 | 3 | 5;
  /** A fielder catching the biyo in the air ends the turn with no points. */
  catchOut: boolean;
  /** After the flick, a fielder throws the biyo back at the dulo. */
  throwBack: boolean;
  /** Hits in the air allowed in the strike. */
  maxHits: 1 | 2 | 3;
  /** hits: distance x hits in the air (village rule). distance: distance only. */
  scoring: "hits" | "distance";
  /** Hard rule: thrown out at the dulo loses every point so far, not just this turn's. */
  holeOutLosesAll: boolean;
}

export const DEFAULT_OPTIONS: DandiOptions = {
  innings: 3,
  catchOut: true,
  throwBack: true,
  maxHits: 3,
  scoring: "hits",
  holeOutLosesAll: false,
};

export const INNINGS_CHOICES = [1, 3, 5] as const;
export const HITS_CHOICES = [1, 2, 3] as const;

/** Options from anything (a message, saved settings), falling back to the defaults. */
export function cleanOptions(x: unknown, base: DandiOptions = DEFAULT_OPTIONS): DandiOptions {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const pick = <T>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  return {
    innings: pick(o.innings, INNINGS_CHOICES, base.innings),
    catchOut: bool(o.catchOut, base.catchOut),
    throwBack: bool(o.throwBack, base.throwBack),
    maxHits: pick(o.maxHits, HITS_CHOICES, base.maxHits),
    scoring: pick(o.scoring, ["hits", "distance"] as const, base.scoring),
    holeOutLosesAll: bool(o.holeOutLosesAll, base.holeOutLosesAll),
  };
}

// ---- flight and fielding -------------------------------------------------------

type Rng = () => number;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** How far the flick sends the biyo: a clean flick 15 to 19 dandi, a scuffed one barely out. */
export function launchDistance(acc: number, rng: Rng): number {
  const a = Math.min(1, Math.max(0, acc));
  return round1(Math.max(1, 1.5 + 16.5 * a ** 1.6 + (rng() - 0.5) * 1.2));
}

/** A shaky hit can fly off to the next lane. */
export function driftLane(lane: Lane, acc: number, rng: Rng): Lane {
  if (acc >= 0.7 || rng() >= (0.7 - acc) * 1.2) return lane;
  if (lane === "centre") return rng() < 0.5 ? "left" : "right";
  return "centre";
}

/**
 * Chance that a fielder standing where the biyo comes down catches it.
 * A clean hit is a low, fast drive and hard to hold.
 */
export function catchChance(q: Quality, kind: "launch" | "strike"): number {
  const table =
    kind === "launch"
      ? { perfect: 0.2, good: 0.4, ok: 0.6, miss: 0.8 }
      : { perfect: 0.1, good: 0.25, ok: 0.4, miss: 0.55 };
  return table[q];
}

/** Thrown back within this many dandi lengths of the dulo is out. */
export const HOLE_OUT = 1;

/** Where a throw from `fromDist` lands, in dandi lengths from the dulo. Longer throws are harder. */
export function throwLanding(fromDist: number, acc: number, rng: Rng): number {
  const a = Math.min(1, Math.max(0, acc));
  const spread = (1 - a) * 7 + fromDist * 0.04;
  return round1(Math.max(0.2, spread * (0.6 + 0.8 * rng())));
}

/** How far a guard swing knocks the thrown biyo away (0 if it missed). */
export function guardKnock(acc: number): number {
  return qualityOf(acc) === "miss" ? 0 : round1(2 + 5 * acc);
}

/** Extra distance from a hit in the air; the 2nd and 3rd hits add less. */
export function hitDistance(acc: number, n: number): number {
  const scale = [1, 0.65, 0.45][n] ?? 0.45;
  return round1((3 + 15 * Math.min(1, Math.max(0, acc)) ** 1.5) * scale);
}

/** How many hits the pop allows: a fumbled pop none, a weak one just one. */
export function hitsAllowed(pop: Quality, maxHits: number): number {
  return pop === "miss" ? 0 : pop === "ok" ? Math.min(1, maxHits) : maxHits;
}

/** Points for a turn that ended with the biyo `dist` from the dulo after `hits` hits in the air. */
export function scoreInnings(dist: number, hits: number, scoring: DandiOptions["scoring"]): number {
  const d = Math.max(0, Math.round(dist));
  return scoring === "hits" ? d * Math.max(1, hits) : d;
}

/** Dandi lengths in metres, for records. */
export function toMetres(dist: number): number {
  return round1(dist * DANDI_M);
}

/**
 * Points for a finished flight.
 *
 * Land in the field: up to 500 for landing on the target (0 at 120 m off),
 * 200 for making the field, up to 400 for time. Splash into Phewa Lake: 100
 * plus half the time points. Land short (or run out of time): up to 300 for
 * how far you got. Every bird you hit costs 60, every game second in a cloud
 * costs 8, and a landing on the speed bar (too fast) costs 100.
 */
import { type Landing, type LandingKind, parTime } from "./flight";
import type { Sky } from "./sky";

export const SCORING = {
  accuracyMax: 500,
  /** Metres from the target where accuracy points reach 0. */
  accuracyRange: 120,
  madeField: 200,
  timeMax: 400,
  lakeBase: 100,
  distanceMax: 300,
  perBird: 60,
  perCloudSecond: 8,
  hardLanding: 100,
} as const;

export interface Score {
  kind: LandingKind;
  total: number;
  accuracy: number;
  made: number;
  time: number;
  distance: number;
  birds: number;
  cloud: number;
  hard: number;
  /** Signed: negative = landed before the target. */
  metresFromTarget: number;
  /** Game seconds in the air. */
  seconds: number;
}

export function timePoints(sky: Sky, seconds: number): number {
  const k = 2 - seconds / parTime(sky);
  return Math.round(SCORING.timeMax * Math.max(0, Math.min(1, k)));
}

export function scoreFlight(
  sky: Sky,
  landing: Landing,
  birdsHit: number,
  cloudTime: number,
): Score {
  const off = landing.x - sky.targetX;
  const s: Score = {
    kind: landing.kind,
    total: 0,
    accuracy: 0,
    made: 0,
    time: 0,
    distance: 0,
    birds: birdsHit * SCORING.perBird,
    cloud: Math.round(cloudTime * SCORING.perCloudSecond),
    hard: landing.hard && landing.kind !== "timeout" ? SCORING.hardLanding : 0,
    metresFromTarget: Math.round(off),
    seconds: Math.round(landing.t),
  };
  if (landing.kind === "field") {
    s.accuracy = Math.round(
      SCORING.accuracyMax * Math.max(0, 1 - Math.abs(off) / SCORING.accuracyRange),
    );
    s.made = SCORING.madeField;
    s.time = timePoints(sky, landing.t);
  } else if (landing.kind === "lake") {
    s.made = SCORING.lakeBase;
    s.time = Math.round(timePoints(sky, landing.t) / 2);
  } else {
    s.distance = Math.round(
      SCORING.distanceMax * Math.max(0, Math.min(1, landing.x / sky.targetX)),
    );
  }
  s.total = Math.max(0, s.accuracy + s.made + s.time + s.distance - s.birds - s.cloud - s.hard);
  return s;
}

/** Order for results: more points first, then the earlier landing. */
export function compareScores(a: Score, b: Score): number {
  return b.total - a.total || a.seconds - b.seconds;
}

export const LANDING_WORDS: Record<LandingKind, string> = {
  field: "Landed in the field",
  lake: "Splashed into Phewa Lake",
  short: "Landed short",
  timeout: "Ran out of time",
};

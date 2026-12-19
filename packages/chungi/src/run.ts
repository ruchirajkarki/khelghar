/**
 * One chungi run: keep the rubber-band ball in the air with kicks until it
 * drops. Pure and time-based: the game passes in milliseconds since the run
 * started, so the same taps always give the same result (and tests can
 * replay a run exactly).
 *
 * How it plays:
 * - The run opens with a toss. The ball then comes down to foot height at
 *   `contactAt`. Kick inside the window around that moment to send it up.
 * - Each kick makes the next flight a little shorter, so the rhythm speeds up.
 * - Three kicks: a plain inside kick, a knee juggle (shorter flight) and a
 *   heel kick behind the back (higher flight). Tricks score more but their
 *   windows are tighter.
 * - Now and then the game calls a trick ("Heel!"). Land the called trick
 *   on the next contact for a big bonus.
 * - One swing per contact. A tap outside the kick's window is a whiff and
 *   the ball drops, so mashing fails. Taps just after a kick are ignored, so
 *   an accidental double tap is forgiven.
 * - Off-centre ("good" but not perfect) kicks push the ball sideways; a
 *   perfect kick pulls it back. Drift too far and it flies out of reach.
 */
import { mulberry32 } from "./rng";

export type KickKind = "kick" | "knee" | "heel";

export const KICK_KINDS: KickKind[] = ["kick", "knee", "heel"];

export interface KickSpec {
  label: string;
  /** Half-width of the window around contact for a good kick, ms. */
  goodMs: number;
  /** Half-width for a perfect kick, ms. */
  perfectMs: number;
  /** Next flight time relative to a plain kick. */
  flightScale: number;
  /** Points before the multiplier. */
  points: number;
}

export const KICKS: Record<KickKind, KickSpec> = {
  kick: { label: "Kick", goodMs: 110, perfectMs: 45, flightScale: 1, points: 10 },
  knee: { label: "Knee", goodMs: 95, perfectMs: 40, flightScale: 0.75, points: 20 },
  heel: { label: "Heel kick", goodMs: 80, perfectMs: 32, flightScale: 1.2, points: 35 },
};

/** The opening toss: first contact this long after the run starts. */
export const TOSS_MS = 1200;
/** First plain-kick flight, ms. */
export const BASE_FLIGHT_MS = 1000;
/** Shortest flight a plain kick can have, ms. */
export const MIN_FLIGHT_MS = 460;
/** Each kick multiplies the plain flight by this. */
export const SPEEDUP = 0.988;
/** Taps this soon after the ball leaves the foot are ignored (double taps), ms. */
export const IGNORE_AFTER_LAUNCH_MS = 150;
/** Extra points for a perfect kick (before the multiplier). */
export const PERFECT_BONUS = 5;
/** A called trick, landed, is worth this many times its points. */
export const CALLED_TRICK_FACTOR = 3;
/** Sideways drift at which the ball is out of reach. */
export const MAX_DRIFT = 4;
/** Gravity used for the ball's height, m/s². */
export const GRAVITY = 9.8;

export type Grade = "perfect" | "good";

export type RunEvent =
  | {
      type: "kick";
      kind: KickKind;
      grade: Grade;
      /** Tap time minus ideal contact, ms (negative = early). */
      offsetMs: number;
      points: number;
      /** True if this kick landed the trick the game called. */
      called: boolean;
      kicks: number;
      multiplier: number;
    }
  | { type: "whiff"; kind: KickKind }
  | { type: "call"; kind: Exclude<KickKind, "kick"> }
  | { type: "end"; reason: EndReason };

export type EndReason = "dropped" | "whiffed" | "away";

export interface RunResult {
  score: number;
  kicks: number;
  perfects: number;
  tricks: number;
  calledLanded: number;
  bestPerfectStreak: number;
  reason: EndReason;
}

/** Plain-kick flight after `kicks` kicks, ms. */
export function plainFlight(kicks: number) {
  return Math.max(MIN_FLIGHT_MS, BASE_FLIGHT_MS * Math.pow(SPEEDUP, kicks));
}

/** Score multiplier for a perfect streak. */
export function multiplierFor(perfectStreak: number) {
  if (perfectStreak >= 30) return 4;
  if (perfectStreak >= 15) return 3;
  if (perfectStreak >= 5) return 2;
  return 1;
}

/** Highest point of a flight of `flightMs`, metres above the foot. */
export function apexMetres(flightMs: number) {
  const half = flightMs / 2000;
  return (GRAVITY * half * half) / 2;
}

export class ChungiRun {
  /** Time the ball last left the foot (or the toss). */
  launchAt = 0;
  /** Time the ball comes back to foot height. */
  contactAt = TOSS_MS;
  score = 0;
  kicks = 0;
  perfects = 0;
  tricks = 0;
  calledLanded = 0;
  perfectStreak = 0;
  bestPerfectStreak = 0;
  /** Sideways drift, whole steps; negative = left. */
  drift = 0;
  /** The trick the game wants on the next contact, if any. */
  called: Exclude<KickKind, "kick"> | null = null;
  /** Kicks left until the next call. */
  private untilCall: number;
  /** The player swung and missed at this contact. */
  whiffed = false;
  private rand: () => number;
  ended: EndReason | null = null;

  constructor(seed = 1) {
    this.rand = mulberry32(seed);
    this.untilCall = 5 + Math.floor(this.rand() * 3);
  }

  get multiplier() {
    return multiplierFor(this.perfectStreak);
  }

  get flightMs() {
    return this.contactAt - this.launchAt;
  }

  /** Would a tap at `t` be judged (not ignored)? */
  canKick(t: number) {
    return !this.ended && !this.whiffed && t >= this.launchAt + IGNORE_AFTER_LAUNCH_MS;
  }

  /**
   * Move time forward. Ends the run if the ball has passed the foot with no
   * kick. Call this every frame and before reading the state.
   */
  update(t: number): RunEvent[] {
    if (this.ended) return [];
    const lateLimit = this.contactAt + this.goodWindow();
    if (t > lateLimit) {
      this.ended = this.whiffed ? "whiffed" : "dropped";
      return [{ type: "end", reason: this.ended }];
    }
    return [];
  }

  /** The widest window any kick has at this contact (for drop timing). */
  private goodWindow() {
    return Math.max(...KICK_KINDS.map((k) => KICKS[k].goodMs));
  }

  /** The player kicks with `kind` at time `t`. */
  kick(t: number, kind: KickKind): RunEvent[] {
    const out = this.update(t);
    if (!this.canKick(t)) return out;
    const spec = KICKS[kind];
    const offset = t - this.contactAt;
    if (offset < -spec.goodMs || offset > spec.goodMs) {
      // Too early (or outside this kick's tighter window): a whiff. The
      // foot has swung, so this contact is lost and the ball will drop.
      this.whiffed = true;
      this.perfectStreak = 0;
      out.push({ type: "whiff", kind });
      return out;
    }

    const grade: Grade = Math.abs(offset) <= spec.perfectMs ? "perfect" : "good";
    if (grade === "perfect") {
      this.perfects++;
      this.perfectStreak++;
      this.bestPerfectStreak = Math.max(this.bestPerfectStreak, this.perfectStreak);
      this.drift -= Math.sign(this.drift);
    } else {
      this.perfectStreak = 0;
      this.drift += offset < 0 ? -1 : 1;
    }

    const landedCall = this.called !== null && this.called === kind;
    if (kind !== "kick") this.tricks++;
    if (landedCall) this.calledLanded++;

    let base = spec.points * (landedCall ? CALLED_TRICK_FACTOR : 1);
    if (grade === "perfect") base += PERFECT_BONUS;
    this.kicks++;
    const mult = this.multiplier;
    const points = base * mult;
    this.score += points;

    out.push({
      type: "kick",
      kind,
      grade,
      offsetMs: Math.round(offset),
      points,
      called: landedCall,
      kicks: this.kicks,
      multiplier: mult,
    });

    if (Math.abs(this.drift) >= MAX_DRIFT) {
      this.ended = "away";
      out.push({ type: "end", reason: "away" });
      return out;
    }

    // Launch again from the moment of the kick.
    this.launchAt = t;
    this.contactAt = t + plainFlight(this.kicks) * spec.flightScale;

    // A call lasts one contact.
    this.called = null;
    this.untilCall--;
    if (this.untilCall <= 0) {
      this.called = this.rand() < 0.5 ? "knee" : "heel";
      this.untilCall = 4 + Math.floor(this.rand() * 4);
      out.push({ type: "call", kind: this.called });
    }
    return out;
  }

  /**
   * Ball height above the foot at time `t`, metres. Goes below zero after
   * contact (falling towards the ground).
   */
  heightAt(t: number) {
    const T = this.flightMs / 1000;
    const s = (t - this.launchAt) / 1000;
    const v0 = (GRAVITY * T) / 2;
    return v0 * s - (GRAVITY * s * s) / 2;
  }

  /** Where the run stands, for showing at the end. */
  result(): RunResult {
    return {
      score: this.score,
      kicks: this.kicks,
      perfects: this.perfects,
      tricks: this.tricks,
      calledLanded: this.calledLanded,
      bestPerfectStreak: this.bestPerfectStreak,
      reason: this.ended ?? "dropped",
    };
  }
}

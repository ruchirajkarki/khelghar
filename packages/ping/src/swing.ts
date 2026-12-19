/**
 * The swing itself: beat timing, judging taps and how high the ping goes.
 *
 * Times are milliseconds from the start of the run (t = 0 is the first beat,
 * right after the count-in). The run lasts RUN_MS. There is a beat every
 * 60000 / bpm ms, and the swing is at the end of its arc on every beat, so a
 * tap on the beat is a pump at the top of the swing, like on a real ping.
 *
 * Everything here is deterministic: the same taps always give the same
 * score. The browser uses it for instant feedback and the game server
 * replays every player's taps with it, so the server's score is the one
 * that counts.
 */

export const RUN_MS = 30_000;

/** A tap this close to a beat is perfect; up to GOOD_MS it still counts. */
export const PERFECT_MS = 70;
export const GOOD_MS = 140;

/** Rope length in metres. Height of the seat above its lowest point = L(1 - cos angle). */
export const ROPE_M = 8;
/** The swing starts with a small sway and can't go past this angle. */
export const START_DEG = 8;
export const MAX_DEG = 120;

/** How much each kind of beat changes the swing's angle, in degrees. */
export const ANGLE_CHANGE = {
  /** Pumped right on the beat. */
  perfect: 2.5,
  /** Pumped a little early or late. */
  good: 1.5,
  /** A tap that hit no beat (or a second tap on the same beat). */
  offbeat: -3,
  /** A beat that went by with no tap. */
  skipped: -2,
} as const;

export type Judgement = keyof typeof ANGLE_CHANGE;

export function beatInterval(bpm: number): number {
  return 60_000 / bpm;
}

/** Beat times in the run: 0, one interval, two ... up to and including RUN_MS. */
export function beatTimes(bpm: number, runMs = RUN_MS): number[] {
  const step = beatInterval(bpm);
  const out: number[] = [];
  for (let k = 0; k * step <= runMs + 1e-6; k++) out.push(k * step);
  return out;
}

export function heightM(deg: number): number {
  return ROPE_M * (1 - Math.cos((deg * Math.PI) / 180));
}

export function heightCm(deg: number): number {
  return Math.round(heightM(deg) * 100);
}

/** What a tap did. */
export interface TapResult {
  /** False when the tap was refused (outside the run, or older than what was already judged). */
  accepted: boolean;
  judgement?: "perfect" | "good" | "offbeat";
  /** Index of the beat it hit, if any. */
  beat?: number;
  /** Tap time minus beat time, for the nearest beat (negative = early). */
  offsetMs?: number;
}

export interface RunResult {
  /** Highest point the seat reached, in centimetres. This is the score. */
  peakCm: number;
  peakDeg: number;
  /** When the highest swing was reached (ms into the run). */
  peakAtMs: number;
  finalDeg: number;
  perfect: number;
  good: number;
  offbeat: number;
  skipped: number;
  bestStreak: number;
  taps: number;
}

/**
 * One player's run. Feed it taps in time order with tap(t), and let time
 * pass with advance(t) so beats that went by untapped count against you.
 */
export class SwingRun {
  readonly bpm: number;
  readonly interval: number;
  readonly beats: number[];
  readonly runMs: number;
  /** Current amplitude in degrees. */
  deg = START_DEG;
  peakDeg = START_DEG;
  peakAtMs = 0;
  /** Everything before this time has been judged. */
  time = -Infinity;
  streak = 0;
  bestStreak = 0;
  counts = { perfect: 0, good: 0, offbeat: 0, skipped: 0 };
  /** Accepted taps, in order. */
  readonly taps: number[] = [];
  private hit: boolean[];
  /** First beat whose window hasn't closed yet. */
  private open = 0;
  private finished = false;

  constructor(bpm: number, runMs = RUN_MS) {
    if (!(bpm > 0)) throw new Error("bpm must be positive");
    this.bpm = bpm;
    this.interval = beatInterval(bpm);
    this.runMs = runMs;
    this.beats = beatTimes(bpm, runMs);
    this.hit = this.beats.map(() => false);
  }

  /** Last moment a tap can still count: the last beat's window. */
  get endMs(): number {
    return this.beats[this.beats.length - 1] + GOOD_MS;
  }

  get done(): boolean {
    return this.finished;
  }

  /** Let time pass up to t: beats whose window closed with no tap are skipped. */
  advance(t: number): Judgement[] {
    const events: Judgement[] = [];
    if (this.finished) return events;
    while (this.open < this.beats.length && this.beats[this.open] + GOOD_MS < t) {
      if (!this.hit[this.open]) {
        this.change("skipped", this.beats[this.open] + GOOD_MS);
        events.push("skipped");
      }
      this.open++;
    }
    if (t > this.time) this.time = t;
    return events;
  }

  tap(t: number): TapResult {
    if (this.finished || !Number.isFinite(t) || t < -GOOD_MS || t > this.endMs || t < this.time) {
      return { accepted: false };
    }
    this.advance(t);
    this.taps.push(t);
    const k = Math.min(this.beats.length - 1, Math.max(0, Math.round(t / this.interval)));
    const offsetMs = t - this.beats[k];
    const off = Math.abs(offsetMs);
    if (off <= GOOD_MS && !this.hit[k]) {
      this.hit[k] = true;
      const judgement = off <= PERFECT_MS ? "perfect" : "good";
      this.change(judgement, t);
      return { accepted: true, judgement, beat: k, offsetMs };
    }
    this.change("offbeat", t);
    return { accepted: true, judgement: "offbeat", offsetMs };
  }

  /** Close the run: every remaining beat is judged. */
  finish(): RunResult {
    if (!this.finished) {
      this.advance(this.endMs + 1);
      this.finished = true;
    }
    return this.result();
  }

  result(): RunResult {
    return {
      peakCm: heightCm(this.peakDeg),
      peakDeg: this.peakDeg,
      peakAtMs: this.peakAtMs,
      finalDeg: this.deg,
      perfect: this.counts.perfect,
      good: this.counts.good,
      offbeat: this.counts.offbeat,
      skipped: this.counts.skipped,
      bestStreak: this.bestStreak,
      taps: this.taps.length,
    };
  }

  /**
   * Where the seat is at time t, as an angle in degrees (+ forward, - back),
   * for drawing. The swing reaches its end on every beat.
   */
  angleAt(t: number, deg = this.deg): number {
    return deg * Math.cos((Math.PI * t) / this.interval);
  }

  private change(j: Judgement, t: number) {
    this.counts[j]++;
    if (j === "perfect" || j === "good") {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
    } else {
      this.streak = 0;
    }
    this.deg = Math.min(MAX_DEG, Math.max(0, this.deg + ANGLE_CHANGE[j]));
    if (this.deg > this.peakDeg) {
      this.peakDeg = this.deg;
      this.peakAtMs = t;
    }
  }
}

/** Replay a whole list of taps (ms into the run) and score it. */
export function scoreTaps(taps: readonly number[], bpm: number, runMs = RUN_MS): RunResult {
  const run = new SwingRun(bpm, runMs);
  for (const t of [...taps].sort((a, b) => a - b)) run.tap(t);
  return run.finish();
}

/** Ranking: higher swing first, then more perfect beats, then whoever got there first. */
export function compareResults(a: RunResult, b: RunResult): number {
  return b.peakCm - a.peakCm || b.perfect - a.perfect || a.peakAtMs - b.peakAtMs;
}

/** "11.4 m" */
export function formatHeight(cm: number): string {
  return `${(cm / 100).toFixed(1)} m`;
}

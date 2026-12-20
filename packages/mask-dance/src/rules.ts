/**
 * One dancer's run through a song: timing judgment, score, combo, the
 * crowd's mood and the dance move each hit makes. Pure logic, no clocks:
 * callers pass song time in ms (0 = the music starts).
 *
 * A run is a plain object that these functions update in place, so the
 * browser and the game server can both drive it cheaply.
 */
import type { Lane, Note } from "./songs";

export type Judgment = "perfect" | "good" | "ok" | "miss";
export const JUDGMENTS: readonly Judgment[] = ["perfect", "good", "ok", "miss"];

/** How far off the beat (ms, either side) still counts as each judgment. */
export const WINDOWS = { perfect: 45, good: 90, ok: 135 } as const;
/** A tap this early before a note (beyond ok) counts as missing it, so mashing doesn't pay. */
export const EARLY_MISS = 210;

const POINTS: Record<Judgment, number> = { perfect: 300, good: 200, ok: 100, miss: 0 };
const ACCURACY: Record<Judgment, number> = { perfect: 1, good: 0.8, ok: 0.5, miss: 0 };
const CROWD_STEP: Record<Judgment, number> = { perfect: 2.5, good: 1.5, ok: 0.3, miss: -6 };

export const CROWD_START = 50;
export const CROWD_MAX = 100;

export function judge(offsetMs: number): Judgment {
  const d = Math.abs(offsetMs);
  if (d <= WINDOWS.perfect) return "perfect";
  if (d <= WINDOWS.good) return "good";
  if (d <= WINDOWS.ok) return "ok";
  return "miss";
}

/** Points multiplier for the current combo: x1, then +0.5 every 10 up to x3. */
export function multiplier(combo: number): number {
  return 1 + Math.min(4, Math.floor(combo / 10)) * 0.5;
}

export type Move = "stepLeft" | "stepRight" | "maskToss" | "spin" | "leap" | "stumble";

export type CrowdMood = "quiet" | "watching" | "cheering" | "wild";

export function crowdMood(crowd: number): CrowdMood {
  if (crowd >= 80) return "wild";
  if (crowd >= 55) return "cheering";
  if (crowd >= 30) return "watching";
  return "quiet";
}

export interface HitEvent {
  noteId: number;
  lane: Lane;
  judgment: Judgment;
  /** Tap time minus note time (ms); null for a note that went by untapped. */
  offset: number | null;
  move: Move;
  combo: number;
  points: number;
}

export interface Run {
  notes: Note[];
  /** Judgment per note id, null until judged. */
  results: (Judgment | null)[];
  /** Per lane, the first note not yet judged (index into `byLane`). */
  cursor: Record<Lane, number>;
  byLane: Record<Lane, number[]>;
  score: number;
  combo: number;
  maxCombo: number;
  crowd: number;
  counts: Record<Judgment, number>;
  /** Drum steps alternate feet. */
  foot: "left" | "right";
  /** Song time of the last judged note or advance. */
  clock: number;
  finished: boolean;
}

export function createRun(notes: Note[]): Run {
  const byLane: Record<Lane, number[]> = { drum: [], cymbal: [] };
  for (const n of notes) byLane[n.lane].push(n.id);
  return {
    notes,
    results: notes.map(() => null),
    cursor: { drum: 0, cymbal: 0 },
    byLane,
    score: 0,
    combo: 0,
    maxCombo: 0,
    crowd: CROWD_START,
    counts: { perfect: 0, good: 0, ok: 0, miss: 0 },
    foot: "left",
    clock: -Infinity,
    finished: false,
  };
}

/** Combo milestones that make the dancer leap. */
export const LEAP_EVERY = 16;

/** The move a judged note makes the dancer do. */
export function danceMove(run: Run, note: Note, judgment: Judgment, comboAfter: number): Move {
  if (judgment === "miss") return "stumble";
  if (comboAfter > 0 && comboAfter % LEAP_EVERY === 0) return "leap";
  if (note.pair !== null && run.results[note.pair] !== null && run.results[note.pair] !== "miss")
    return "spin";
  if (note.lane === "cymbal") return "maskToss";
  return run.foot === "left" ? "stepLeft" : "stepRight";
}

function settle(run: Run, note: Note, judgment: Judgment, offset: number | null): HitEvent {
  run.results[note.id] = judgment;
  run.counts[judgment]++;
  let points = 0;
  if (judgment === "miss") {
    run.combo = 0;
  } else {
    run.combo++;
    run.maxCombo = Math.max(run.maxCombo, run.combo);
    points = Math.round(POINTS[judgment] * multiplier(run.combo - 1));
    run.score += points;
  }
  run.crowd = Math.max(0, Math.min(CROWD_MAX, run.crowd + CROWD_STEP[judgment]));
  const move = danceMove(run, note, judgment, run.combo);
  if (move === "stepLeft") run.foot = "right";
  if (move === "stepRight") run.foot = "left";
  return { noteId: note.id, lane: note.lane, judgment, offset, move, combo: run.combo, points };
}

function nextInLane(run: Run, lane: Lane): Note | null {
  const ids = run.byLane[lane];
  while (run.cursor[lane] < ids.length && run.results[ids[run.cursor[lane]]] !== null)
    run.cursor[lane]++;
  const id = ids[run.cursor[lane]];
  return id === undefined ? null : run.notes[id];
}

/** Mark every note that is now too late to tap as missed. */
export function advance(run: Run, songTime: number): HitEvent[] {
  if (run.finished) return [];
  const events: HitEvent[] = [];
  run.clock = Math.max(run.clock, songTime);
  for (const lane of ["drum", "cymbal"] as const) {
    for (
      let n = nextInLane(run, lane);
      n && n.time + WINDOWS.ok < songTime;
      n = nextInLane(run, lane)
    ) {
      events.push(settle(run, n, "miss", null));
    }
  }
  return events.sort((a, b) => run.notes[a.noteId].time - run.notes[b.noteId].time);
}

export interface TapResult {
  /** Notes that went by untapped before this tap. */
  missed: HitEvent[];
  /** The note this tap judged, or null for a tap on nothing. */
  hit: HitEvent | null;
}

/** A tap on one lane at a song time. */
export function tap(run: Run, lane: Lane, songTime: number): TapResult {
  if (run.finished) return { missed: [], hit: null };
  const missed = advance(run, songTime);
  const note = nextInLane(run, lane);
  if (!note) return { missed, hit: null };
  const offset = songTime - note.time;
  if (Math.abs(offset) <= WINDOWS.ok)
    return { missed, hit: settle(run, note, judge(offset), offset) };
  if (offset < 0 && -offset <= EARLY_MISS)
    return { missed, hit: settle(run, note, "miss", offset) };
  return { missed, hit: null };
}

/** The song is over: anything left untapped is missed. */
export function finish(run: Run): HitEvent[] {
  const events = advance(run, Infinity);
  run.finished = true;
  return events;
}

export function judgedCount(run: Run) {
  return run.counts.perfect + run.counts.good + run.counts.ok + run.counts.miss;
}

/** 0..100, over the notes judged so far (100 before any). */
export function accuracy(run: Run): number {
  const judged = judgedCount(run);
  if (judged === 0) return 100;
  const sum = JUDGMENTS.reduce((s, j) => s + run.counts[j] * ACCURACY[j], 0);
  return Math.round((sum / judged) * 1000) / 10;
}

export type Grade = "S" | "A" | "B" | "C" | "D";

export function grade(run: Run): Grade {
  const a = accuracy(run);
  if (a >= 95 && run.counts.miss === 0) return "S";
  if (a >= 85) return "A";
  if (a >= 70) return "B";
  if (a >= 55) return "C";
  return "D";
}

/** The most a perfect run of this chart can score. */
export function maxScore(notes: Note[]): number {
  let score = 0;
  for (let i = 0; i < notes.length; i++) score += Math.round(POINTS.perfect * multiplier(i));
  return score;
}

export interface RunSummary {
  score: number;
  maxCombo: number;
  accuracy: number;
  grade: Grade;
  counts: Record<Judgment, number>;
  crowd: number;
}

export function summarize(run: Run): RunSummary {
  return {
    score: run.score,
    maxCombo: run.maxCombo,
    accuracy: accuracy(run),
    grade: grade(run),
    counts: { ...run.counts },
    crowd: Math.round(run.crowd),
  };
}

/** Dance-off result: higher score wins, then longer best combo; else a draw. */
export function danceOffWinner(a: RunSummary, b: RunSummary): 0 | 1 | null {
  if (a.score !== b.score) return a.score > b.score ? 0 : 1;
  if (a.maxCombo !== b.maxCombo) return a.maxCombo > b.maxCombo ? 0 : 1;
  return null;
}

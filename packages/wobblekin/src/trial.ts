/** One creature's go at a course, from the start line to the flag or a sit-down. */
import { type Body, centre, FPS, isSound, makeBody, stepBody } from "./body";
import type { Course } from "./course";
import type { Genome } from "./genes";

/** Longest a go can last. */
export const TIME_LIMIT = 40;
/** This long without getting any further, and it sits down for a rest. */
export const PATIENCE = 6;
const PATIENCE_STEP = 0.4;

export type Ending = "home" | "tired" | "time" | "egg";

export interface Trial {
  course: Course;
  body: Body;
  steps: number;
  /** Furthest forward it has been, 0 to the course length. */
  far: number;
  farMark: number;
  farMarkStep: number;
  done: Ending | null;
  /** Seconds to the flag, if it got there. */
  time: number | null;
}

export function startTrial(genome: Genome, course: Course): Trial {
  return {
    course,
    body: makeBody(genome, 0, 0.02, course.egg),
    steps: 0,
    far: 0,
    farMark: 0,
    farMarkStep: 0,
    done: null,
    time: null,
  };
}

/** Move a go on by 1/60 s. After the end the body carries on, for show. */
export function stepTrial(t: Trial): void {
  stepBody(t.body, t.course);
  if (t.done) return;
  t.steps++;
  if (!isSound(t.body)) throw new Error("wobblekin physics gave a bad number");
  const { x } = centre(t.body);
  if (x > t.far) t.far = Math.min(x, t.course.length);
  if (t.far > t.farMark + PATIENCE_STEP) {
    t.farMark = t.far;
    t.farMarkStep = t.steps;
  }
  if (t.course.egg && t.body.egg && !t.body.egg.on) end(t, "egg");
  else if (t.far >= t.course.length) {
    t.time = t.steps / FPS;
    end(t, "home");
  } else if (t.steps >= TIME_LIMIT * FPS) end(t, "time");
  else if (t.steps - t.farMarkStep >= PATIENCE * FPS) end(t, "tired");
}

function end(t: Trial, how: Ending) {
  t.done = how;
  t.body.mood = how === "home" ? "proud" : "rest";
}

export interface Result {
  far: number;
  time: number | null;
  ending: Ending;
}

export const resultOf = (t: Trial): Result => ({
  far: t.far,
  time: t.time,
  ending: t.done ?? "time",
});

export function runTrial(genome: Genome, course: Course): Result {
  const t = startTrial(genome, course);
  while (!t.done) stepTrial(t);
  return resultOf(t);
}

/** Higher is better: further first, then faster. */
export function score(r: Result): number {
  return r.time === null ? r.far : 1000 + TIME_LIMIT - r.time;
}

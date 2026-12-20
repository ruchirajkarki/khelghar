/**
 * Shared types for Chariot Pull: options, what each player sees, and the
 * messages between the browser and whatever runs the table (the game
 * server online, or the page itself in solo).
 */
import type { LobbyInfo, LobbyJoinOptions } from "@khelghar/lobby";

export const ROOM_NAME = "chariot-pull";
export const MAX_TEAM = 8;
export const NAME_MAX = 16;

/** Which rope you pull on a beat. Left and right steer at corners. */
export type Action = "left" | "pull" | "right";
export const ACTIONS: readonly Action[] = ["left", "pull", "right"];
export const isAction = (x: unknown): x is Action =>
  typeof x === "string" && (ACTIONS as readonly string[]).includes(x);

/**
 * What the team should do on a beat.
 * - pull / left / right: pull that rope on the beat,
 * - hold: don't pull (helpers are lifting a low wire over the spire),
 * - steady: the handlers are steadying the chariot; taps don't count.
 */
export type Cue = Action | "hold" | "steady";

export type RouteChoice = "short" | "festival" | "full";
export type Difficulty = "easy" | "normal" | "hard";
export type TimerChoice = "relaxed" | "normal" | "tight";
export const TEAM_CHOICES = [2, 4, 6, 8] as const;
export type TeamSize = (typeof TEAM_CHOICES)[number];

export interface PullOptions {
  route: RouteChoice;
  difficulty: Difficulty;
  timer: TimerChoice;
  /** Pullers on the ropes, people plus bots. */
  team: TeamSize;
}

export const DEFAULT_OPTIONS: PullOptions = {
  route: "festival",
  difficulty: "normal",
  timer: "normal",
  team: 6,
};

export const ROUTE_CHOICES: readonly { id: RouteChoice; label: string }[] = [
  { id: "short", label: "Short (2 stops)" },
  { id: "festival", label: "Festival (4 stops)" },
  { id: "full", label: "Full route (7 stops)" },
];
export const DIFFICULTY_CHOICES: readonly { id: Difficulty; label: string }[] = [
  { id: "easy", label: "Easy" },
  { id: "normal", label: "Normal" },
  { id: "hard", label: "Hard" },
];
export const TIMER_CHOICES: readonly { id: TimerChoice; label: string }[] = [
  { id: "relaxed", label: "No timer" },
  { id: "normal", label: "Normal" },
  { id: "tight", label: "Tight" },
];

const pick = <T>(list: readonly { id: T }[], x: unknown, fallback: T): T =>
  list.some((c) => c.id === x) ? (x as T) : fallback;

/** Options from anywhere (a join message, the host), with bad values replaced. */
export function cleanOptions(x: unknown, base: PullOptions = DEFAULT_OPTIONS): PullOptions {
  const o = (x && typeof x === "object" ? x : {}) as Partial<Record<keyof PullOptions, unknown>>;
  return {
    route: pick(ROUTE_CHOICES, o.route, base.route),
    difficulty: pick(DIFFICULTY_CHOICES, o.difficulty, base.difficulty),
    timer: pick(TIMER_CHOICES, o.timer, base.timer),
    team: (TEAM_CHOICES as readonly unknown[]).includes(o.team) ? (o.team as TeamSize) : base.team,
  };
}

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

/** How one puller did on one beat. */
export type Judge =
  | "perfect"
  | "good"
  | "poor"
  /** Pulled the wrong rope (or pulled straight at a corner). */
  | "wrong"
  | "miss"
  /** Pulled on a hold beat: jolts the chariot. */
  | "jolt"
  /** Held still on a hold beat, as asked. */
  | "held"
  /** A steady beat: nothing to do. */
  | "rest";

export interface SeatStats {
  perfect: number;
  good: number;
  poor: number;
  wrong: number;
  miss: number;
  jolt: number;
  held: number;
}

export interface SeatView {
  name: string;
  kind: "human" | "bot";
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
  /** How this puller did on the last beat that was judged. */
  judge: Judge | null;
  /** Which rope they pulled on that beat, if any. */
  action: Action | null;
  stats: SeatStats;
}

export type PullEventKind = "stop" | "wire" | "steady" | "steadied" | "corner" | "lane";

export interface PullEvent {
  /** The beat it happened on. */
  beat: number;
  kind: PullEventKind;
  text: string;
}

export interface RunResult {
  arrived: boolean;
  /** Metres pulled, and the last stop reached. */
  distance: number;
  lastStop: string;
  beats: number;
  seconds: number;
  /** Average team timing, 0 to 1. */
  sync: number;
  /** How many times the handlers had to steady the chariot. */
  steadies: number;
  /** 0 to 3. */
  stars: number;
}

export interface RunView {
  /** The last beat judged (-1 before the first). */
  beat: number;
  distance: number;
  /** Metres per beat. */
  speed: number;
  /** 0 calm to 1: at 1 the handlers stop to steady the chariot. */
  sway: number;
  /** Beats left in a steady pause. */
  steadyLeft: number;
  /** Cues for the next beats, so everyone sees what's coming. */
  cues: { beat: number; cue: Cue }[];
  /** Recent events, newest last. */
  events: PullEvent[];
  /** The last beat of the run, or null with no timer. */
  limitBeats: number | null;
  result: RunResult | null;
}

export type Phase = "lobby" | "countdown" | "running" | "results";

export interface Feature {
  kind: "left" | "right" | "narrow" | "wire";
  /** Metres along the route. A wire has from = to. */
  from: number;
  to: number;
}

export interface Route {
  length: number;
  stops: { name: string; at: number }[];
  features: Feature[];
}

export interface TableView {
  code: string;
  phase: Phase;
  options: PullOptions;
  bpm: number;
  /** Beats of count-in before beat 0. */
  countIn: number;
  /** One spot per puller on the ropes (team size); null is an empty spot. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  /**
   * Ms from when this was sent until beat 0 (the first pull). Only in
   * countdown and running; negative once running.
   */
  startsInMs?: number;
  route: Route;
  run: RunView | null;
  /** Shared lobby info, online only. */
  lobby: LobbyInfo | null;
  /** Runs number, from 1. */
  round: number;
}

export interface JoinOptions extends LobbyJoinOptions {
  name?: string;
  options?: Partial<PullOptions>;
}

export interface ClientMessages {
  /** Host only, before a run. */
  setOptions: Partial<PullOptions>;
  /** Host only: start the run. Bots take the empty spots on the ropes. */
  start: Record<string, never>;
  /** A pull, as ms into the run by the player's own clock (beat 0 = 0 ms). */
  tap: { t: number; action: Action };
  /** Host only: back to the start for another run. */
  again: Record<string, never>;
}

export interface ServerMessages {
  table: TableView;
  oops: { text: string };
}

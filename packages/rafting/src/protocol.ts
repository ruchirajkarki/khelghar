/**
 * Messages between the game server (or the in-browser table) and the
 * rafting screens. Nothing is hidden in this game: everyone in the raft
 * sees the same river.
 *
 * The river itself is never sent: only its seed and grade. Both sides
 * build the same course from them with makeCourse().
 */

import type { GuideCall, SideCall } from "./bots";
import type { Grade, Medal } from "./course";
import type { Dir, RaftEvent } from "./physics";

export const ROOM_NAME = "rafting";

/** Room codes: same shape as the other games (4 letters, no I or O). */
export const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_LENGTH = 4;

export function normalizeCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, CODE_LENGTH);
}

export const NAME_MAX = 16;
export const CHAT_MAX = 120;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export interface JoinOptions {
  name: string;
  /** Only used when creating a room. */
  grade?: Grade;
}

export interface SeatView {
  name: string;
  kind: "human" | "bot";
  /** False while a human has dropped (a bot paddles for them meanwhile). */
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
}

export interface ChatLine {
  id: number;
  seat: number | null;
  name: string;
  text: string;
}

export interface SeatResult {
  name: string;
  kind: "human" | "bot";
  strokes: number;
  /** Strokes that landed together with the other side. */
  synced: number;
  swims: number;
  rescues: number;
}

export interface RunResult {
  grade: Grade;
  /** Race clock plus penalties, s. */
  time: number;
  raceTime: number;
  penalty: number;
  medal: Medal;
  bumps: number;
  /** True if the run hit the time limit instead of the finish. */
  outOfTime: boolean;
  seats: SeatResult[];
}

export type Phase = "lobby" | "countdown" | "running" | "finished";

/** The table as one player sees it. Sent as "table" whenever it changes (not every tick). */
export interface TableView {
  code: string;
  phase: Phase;
  grade: Grade;
  /** Always 4 entries; null is an empty seat in the lobby. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  /** River seed for this run (with grade, gives the course). */
  seed: number | null;
  result: RunResult | null;
}

/** One paddler in a snapshot. */
export interface PaddlerSnap {
  inRaft: boolean;
  /** Swimmer position (meaningless while in the raft). */
  x: number;
  y: number;
  /** Seconds since their last stroke (99 if a long time). */
  since: number;
  /** Seconds out of the raft. */
  out: number;
}

/** The moving parts, sent as "snap" every tick during a run. */
export interface Snap {
  /** Race clock, s. Negative during the countdown. */
  t: number;
  raft: { x: number; y: number; vx: number; vy: number; heading: number; spin: number };
  paddlers: PaddlerSnap[];
  /** What happened since the last snap (strokes, knocks, splashes...). */
  events: RaftEvent[];
  guide: { call: GuideCall; left: SideCall; right: SideCall; aimX: number; aimY: number };
  bumps: number;
  penalty: number;
  /** Seats of swimmers the raft can pull in right now. */
  reach: number[];
}

/** Browser to server. */
export type ClientMessages = {
  setGrade: { grade: Grade };
  start: Record<string, never>;
  /** Paddle once (forward or back). In the water, a stroke swims toward the raft. */
  stroke: { dir: Dir };
  /** Grab a swimmer within reach. */
  pull: Record<string, never>;
  chat: { text: string };
  playAgain: Record<string, never>;
};

/** Server to browser. */
export type ServerMessages = {
  table: TableView;
  snap: Snap;
  chat: ChatLine;
  chatHistory: ChatLine[];
  oops: { text: string };
};

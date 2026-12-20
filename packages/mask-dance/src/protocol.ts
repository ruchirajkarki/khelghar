/**
 * Messages between the game server and the mask dance screens for the
 * online dance-off. Two dancers play the same song at the same moment.
 *
 * Each browser times its own taps against its own music (song ms), so a
 * slower connection doesn't cost anyone points. The server judges every
 * tap with the shared rules and keeps the real scores.
 */
import type { Grade, Judgment, Move, RunSummary } from "./rules";
import type { Difficulty, Lane } from "./songs";

export const ROOM_NAME = "mask-dance";
export const SEATS = 2;

/** Countdown from Start to the first drum beat. */
export const LEAD_IN_MS = 4000;
/** The server waits this long for late taps before calling a note missed. */
export const LATE_GRACE_MS = 800;
/** After the music ends, the result shows after this pause. */
export const END_GRACE_MS = 1500;
/** Most taps in one message. Browsers send a batch every ~150 ms. */
export const TAP_BATCH_MAX = 48;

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

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export interface JoinOptions {
  name: string;
  /** Only used when creating a room. */
  song?: string;
  difficulty?: Difficulty;
}

/** One dancer's live numbers during the song. */
export interface DancerLive {
  score: number;
  combo: number;
  crowd: number;
  accuracy: number;
  /** The latest judged note: changes `seq` so screens can animate it once. */
  last: { judgment: Judgment; move: Move; seq: number } | null;
}

export interface SeatView {
  name: string;
  kind: "human" | "bot";
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
  live: DancerLive | null;
}

export interface TableView {
  code: string;
  stage: "lobby" | "playing" | "results";
  song: string;
  difficulty: Difficulty;
  /** Always SEATS entries; null is an empty seat in the lobby. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  /** When the music starts, on the server's clock (ms since epoch). */
  startAt: number | null;
  /** The server's clock when this view was sent, to line up with yours. */
  serverNow: number;
  /** Per seat, once the song is over. */
  results: (RunSummary | null)[] | null;
  /** Seat that won the dance-off, or null for a draw. */
  winner: 0 | 1 | null;
}

export interface TapMsg {
  lane: Lane;
  /** Song ms by the player's own music clock. */
  t: number;
}

/** Browser to server. */
export type ClientMessages = {
  setSong: { song: string; difficulty: Difficulty };
  start: Record<string, never>;
  taps: { taps: TapMsg[] };
  playAgain: Record<string, never>;
};

/** Server to browser. */
export type ServerMessages = {
  table: TableView;
  oops: { text: string };
};

export type { Grade };

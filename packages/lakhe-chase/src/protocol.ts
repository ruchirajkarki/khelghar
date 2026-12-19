/**
 * Messages between the game server (or the in-browser table) and the
 * Lakhe chase screens. Shared so both sides agree on the shapes.
 *
 * Nothing is secret in this game: everyone sees the whole street. Two kinds
 * of update go out:
 * - "table": seats, host, settings, phase and results. Sent when they change.
 * - "snap": where everyone is, about 20 times a second while running.
 */
import type { GameEvent, GameSummary, Phase, RoundResult, Settings, SweetKind } from "./rules";

export const ROOM_NAME = "lakhe-chase";
/** Most players at one table (the host picks 4, 6 or 8). */
export const SEATS = 8;
/** The server moves the game on this often. */
export const TICK_MS = 50;

export const NAME_MAX = 16;
export const CHAT_MAX = 120;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

/** Options the browser sends when it creates or joins a room. */
export interface JoinOptions {
  name?: string;
  /** Shared lobby: "solo", "private" or "quick". */
  mode?: "solo" | "private" | "quick";
  /** Starting settings for a new table. */
  settings?: Partial<Settings>;
}

export interface SeatView {
  name: string;
  kind: "human" | "bot";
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

export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  seats: (SeatView | null)[];
  mySeat: number | null;
  hostSeat: number;
  settings: Settings;
  phase: Phase | null;
  /** 0-based. */
  round: number;
  /** Who started this round as the Lakhe (seat numbers). */
  starters: number[];
  /** Points so far, by seat (null for empty seats). */
  scores: (number | null)[];
  lastResult: RoundResult | null;
  /** Once the game is finished. */
  summary: GameSummary | null;
  /** Table clock now, and when the current phase ends (same clock). */
  now: number;
  deadline: number | null;
}

/** One runner in a snapshot. */
export interface RunnerSnap {
  /** Seat. */
  i: number;
  x: number;
  y: number;
  /** Facing, radians. */
  f: number;
  /** 0 kid, 1 Lakhe. */
  l: 0 | 1;
  /** 1 if they started the round as the Lakhe. */
  s: 0 | 1;
  /** Ms until they can move again (mask going on, or the head start). */
  z: number;
  /** Ms of dash left. */
  d: number;
  /** Ms until their dash is ready. */
  r: number;
  /** Stick, for smoothing between snapshots. */
  sx: number;
  sy: number;
}

export interface Snapshot {
  /** Table clock. */
  t: number;
  ph: Phase;
  /** When this phase ends (table clock). */
  end: number;
  run: RunnerSnap[];
  /** Sweets: id, x, y, kind. */
  sw: [number, number, number, SweetKind][];
  ev: GameEvent[];
}

/** Browser to server. */
export interface ClientMessages {
  start: Record<string, never>;
  /** Host only, before the game starts. */
  settings: Partial<Settings>;
  /** Joystick or keys: x and y from -1 to 1. */
  stick: { x: number; y: number };
  dash: Record<string, never>;
  chat: { text: string };
  playAgain: Record<string, never>;
}

/** Server to browser. */
export interface ServerMessages {
  table: TableView;
  snap: Snapshot;
  chat: ChatLine;
  chatHistory: ChatLine[];
  oops: { text: string };
}

/**
 * Messages between the game server and the browser for a quiz room.
 * Shared so both sides agree on the shapes.
 */
import type { Category, CategoryChoice } from "./questions";
import type { QuizView } from "./view";

export const ROOM_NAME = "quiz";

export const NAME_MAX = 16;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

/** Room codes are 4 letters (shared with the other games' rooms). */
export function normalizeCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 4);
}

/** Options the browser sends when it creates or joins a room. */
export interface JoinOptions {
  name: string;
  /** Only used when creating a room. */
  category?: CategoryChoice;
}

export interface PlayerLine {
  id: string;
  name: string;
  isHost: boolean;
  isYou: boolean;
  /** False while they've dropped and may come back. */
  connected: boolean;
}

/** The room as one player sees it. Sent as "room" on every change. */
export interface RoomView {
  code: string;
  stage: "lobby" | "playing";
  category: CategoryChoice;
  /** Questions available per category, so the lobby can grey out thin ones. */
  counts: Record<Category | "mixed", number>;
  players: PlayerLine[];
  you: string;
  /** Null in the lobby. */
  game: QuizView | null;
  /** When the current step ends (ms since epoch), if it does. */
  deadline: number | null;
  /** Server clock at send time, so browsers can correct their countdown. */
  serverNow: number;
}

/** Browser to server. */
export type ClientMessages = {
  setCategory: { category: CategoryChoice };
  start: Record<string, never>;
  answer: { index: number; choice: number };
  playAgain: Record<string, never>;
};

/** Server to browser. */
export type ServerMessages = {
  room: RoomView;
  /** A refused action, in words for the player. */
  oops: { text: string };
};

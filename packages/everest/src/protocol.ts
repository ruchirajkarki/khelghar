/**
 * Messages between the game server (or the in-browser table) and the
 * Everest screens. Shared so both sides agree on the shapes.
 *
 * Seats are roles: seat 0 oxygen carrier, 1 rope fixer, 2 medic, 3 guide.
 * The weather beyond today is secret: only the guide's view carries the
 * forecast (see viewFor in rules.ts).
 */
import type { DayChoice, GameView, Role } from "./rules";

export const ROOM_NAME = "everest";
export const SEATS = 4;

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

/** Options the browser sends when it creates or joins a room. */
export interface JoinOptions {
  name: string;
  /** The role this person would like, if free. */
  role?: Role;
}

export interface SeatView {
  name: string;
  kind: "human" | "bot";
  role: Role;
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
}

export interface ChatLine {
  id: number;
  /** Seat that spoke, or null for a note from the table. */
  seat: number | null;
  name: string;
  text: string;
}

/**
 * The whole table as one player sees it. Sent as "table" on every change.
 * In `game`, climber ids are String(seat).
 */
export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  /** Always SEATS entries, in role order; null is an empty seat in the lobby. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  game: GameView | null;
  /** When planning closes or the report moves on (ms since epoch), if timed. */
  deadline: number | null;
  /** Seats that pressed Continue on the day's report. */
  continued: number[];
}

/** Browser to server. */
export type ClientMessages = {
  /** In the lobby: move to this role's seat, if free. */
  takeRole: { role: Role };
  start: Record<string, never>;
  choose: DayChoice;
  ready: { ready: boolean };
  /** Done reading the day's report. */
  continue: Record<string, never>;
  chat: { text: string };
  playAgain: Record<string, never>;
};

/** Server to browser. */
export type ServerMessages = {
  table: TableView;
  chat: ChatLine;
  chatHistory: ChatLine[];
  oops: { text: string };
};

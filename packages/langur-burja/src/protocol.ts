/**
 * Messages between the game server (or the in-browser table) and the
 * Langur Burja screens. Shared so both sides agree on the shapes.
 *
 * Nothing in Langur Burja is secret before the roll: everyone sees the
 * board and each other's bets, like round a real mat. The roll itself is
 * made on the server only when betting closes.
 */
import type { Face, GameState } from "./rules";

export const ROOM_NAME = "langur-burja";
export const SEATS = 4;

export const ROUND_CHOICES = [5, 10, 15] as const;
export type RoundChoice = (typeof ROUND_CHOICES)[number];
export const DEFAULT_ROUNDS: RoundChoice = 10;

export function isRoundChoice(n: unknown): n is RoundChoice {
  return (ROUND_CHOICES as readonly unknown[]).includes(n);
}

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
  /** Only used when creating a room. */
  rounds?: RoundChoice;
}

export interface SeatView {
  name: string;
  kind: "human" | "bot";
  /** False while a human has dropped and may come back. */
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
 * In `game`, player i is seat i (its id is String(i)).
 */
export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  rounds: RoundChoice;
  /** Always SEATS entries; null is an empty seat in the lobby. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  game: GameState | null;
  /** When betting closes or the result moves on (ms since epoch). */
  deadline: number | null;
}

/** Browser to server. */
export type ClientMessages = {
  setRounds: { rounds: RoundChoice };
  start: Record<string, never>;
  /** Add (or with a negative amount, take back) points on one face. */
  bet: { face: Face; amount: number };
  clearBets: Record<string, never>;
  /** Lock in this round's bets (false unlocks while betting is open). */
  ready: { ready: boolean };
  chat: { text: string };
  playAgain: Record<string, never>;
};

/** Server to browser. */
export type ServerMessages = {
  table: TableView;
  chat: ChatLine;
  /** Recent chat, sent once on join or reconnect. */
  chatHistory: ChatLine[];
  /** A refused action, in words for the player. */
  oops: { text: string };
};

/**
 * Messages between the game server (or the in-browser table) and the Ludo
 * screens. The board is public; only the die is decided by whoever runs the
 * table (the server, online), and only when the player rolls.
 */
import type { LobbyInfo, LobbyJoinOptions } from "@khelghar/lobby";
import type { GameState, LudoRules } from "./rules";

export const ROOM_NAME = "ludo";
export const SEATS = 4;

export const NAME_MAX = 16;
export const CHAT_MAX = 120;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

/**
 * Options the browser sends when it creates or joins a room. `mode` comes
 * from the shared lobby: solo, private (code) or quick (strangers).
 */
export interface JoinOptions extends LobbyJoinOptions {
  /** House rules; only used when creating a private room. */
  rules?: Partial<LudoRules>;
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
  /** Seat that spoke, or null for a note from the table. */
  seat: number | null;
  name: string;
  text: string;
}

/**
 * The whole table as one player sees it. Sent as "table" on every change.
 * In `game`, player i is seat i.
 */
export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  /** Quick play: standard rules, nobody can change them. */
  quick: boolean;
  rules: LudoRules;
  /** Always SEATS entries; null is an empty seat. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  game: GameState | null;
  /** The last roll or move is still being shown until this time (ms since epoch). */
  busyUntil: number | null;
  /** When the current player's turn is played for them (ms since epoch), if there is a clock. */
  deadline: number | null;
  /** The shared lobby's status (quick-play countdown and so on). Null in a game run in the browser. */
  lobby: LobbyInfo | null;
}

/** Browser to server. */
export type ClientMessages = {
  setRules: { rules: Partial<LudoRules> };
  start: Record<string, never>;
  roll: Record<string, never>;
  move: { token: number };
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

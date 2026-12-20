/**
 * Messages between the game server and the browser for an online room.
 * Shared so both sides agree on the shapes.
 */
import type { LobbyInfo, LobbyJoinOptions } from "@khelghar/lobby";
import type { RoundChoice } from "./rules";
import type { PlayerView } from "./view";

export const ROOM_NAME = "rmcs";

/** Room codes: 4 letters, no I or O so they're easy to read aloud. */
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
export interface JoinOptions extends LobbyJoinOptions {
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

/** The whole table as one player sees it. Sent as "table" on every change. */
export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  rounds: RoundChoice;
  /** Always 4 entries; null is an empty seat in the lobby. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  /** Null in the lobby. */
  game: PlayerView | null;
  /** When the current step times out (ms since epoch), if it does. */
  deadline: number | null;
  /** Solo, private room or quick play, and quick play's wait for bots. */
  lobby: LobbyInfo;
}

/** Browser to server. */
export type ClientMessages = {
  setRounds: { rounds: RoundChoice };
  start: Record<string, never>;
  call: Record<string, never>;
  guess: { seat: number };
  chat: { text: string };
  next: Record<string, never>;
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

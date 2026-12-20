/**
 * Messages between the game server (or the in-browser table) and the
 * carrom screens. Nothing in carrom is hidden: everyone sees the board.
 */
import type { LobbyInfo, LobbyJoinOptions } from "@khelghar/lobby";
import type { GameState, Shot } from "./game";
import type { CarromRules } from "./rules";

export const ROOM_NAME = "carrom";
export const MAX_SEATS = 4;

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
export interface JoinOptions extends LobbyJoinOptions {
  name: string;
  /** Only used when creating a private room. Quick play uses the default rules. */
  rules?: Partial<CarromRules>;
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

/** Where the player on turn is aiming, so everyone can watch. */
export interface AimView {
  seat: number;
  t: number;
  dx: number;
  dy: number;
  /** 0 while just placing the striker; up to 1 while pulling back. */
  pull: number;
}

export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  rules: CarromRules;
  /** Quick-play rooms keep the default rules. */
  rulesLocked: boolean;
  /** MAX_SEATS entries; only the first rules.seats are used. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  game: GameState | null;
  /** When the current shot clock runs out (ms since epoch). */
  deadline: number | null;
  /** While a shot is rolling, when it will have settled. */
  rollingUntil: number | null;
  /** The shared lobby's state (online tables); null when playing in the browser. */
  lobby: LobbyInfo | null;
}

/** Browser to server. */
export type ClientMessages = {
  setRules: { rules: Partial<CarromRules> };
  start: Record<string, never>;
  shoot: { shot: Shot };
  aim: { t: number; dx: number; dy: number; pull: number };
  chat: { text: string };
  playAgain: Record<string, never>;
  /** Shared lobby (handled by the server's Lobby, not the table). */
  startWithBots: Record<string, never>;
  report: { name: string; reason: string };
};

/** Server to browser. */
export type ServerMessages = {
  table: TableView;
  aim: AimView;
  chat: ChatLine;
  chatHistory: ChatLine[];
  oops: { text: string };
};

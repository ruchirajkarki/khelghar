/**
 * Messages between the browser and the game server for an antakshari table.
 * There is nothing secret in antakshari, so everyone gets the same table
 * (with their own seat marked).
 */
import type { LobbyInfo, LobbyJoinOptions } from "@khelghar/lobby";
import type { GameState, Settings } from "./rules";

export const ROOM_NAME = "antakshari";
/** People at one table: singers and voters. */
export const MAX_SEATS = 8;
export const NAME_MAX = 16;

export function cleanName(input: unknown): string {
  return typeof input === "string" ? input.replace(/\s+/g, " ").trim().slice(0, NAME_MAX) : "";
}

export interface JoinOptions extends LobbyJoinOptions {
  /** The host's settings when making the room. */
  settings?: Partial<Settings>;
}

export interface SeatView {
  name: string;
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
  /** Singing in the current game (people who join mid-game only vote). */
  inGame: boolean;
  /** Left during this game (kept so the scores still show their name). */
  gone: boolean;
}

export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  settings: Settings;
  seats: (SeatView | null)[];
  mySeat: number | null;
  game: GameState | null;
  /** When the current step times out, ms since epoch. */
  deadline: number | null;
  /** What just happened, newest last. */
  log: string[];
  lobby: LobbyInfo;
}

export type ClientMessages = {
  /** Host, before the game: change the rules. */
  settings: Partial<Settings>;
  /** Host: start the game (2 or more people at the table). */
  start: Record<string, never>;
  /** Singer: "I'm singing", with the chosen letter when there's a choice. */
  sing: { letter?: string };
  /** Singer: done, and the letter the song ended on (null if unsure). */
  done: { letter: string | null };
  vote: { yes: boolean };
  /** Host: stop the game now and show the scores. */
  end: Record<string, never>;
  /** Host, after a game: back to the lobby. */
  playAgain: Record<string, never>;
};

export type ServerMessages = {
  table: TableView;
  oops: { text: string };
};

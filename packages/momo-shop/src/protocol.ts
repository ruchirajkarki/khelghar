/**
 * Messages between the game server and the browser for an online kitchen.
 * The server runs the kitchen; browsers send actions and draw what they get.
 */
import type { Action } from "./rules";
import type { GameState } from "./types";

export const ROOM_NAME = "momo-shop";

export const NAME_MAX = 16;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export function isLevelId(x: unknown): x is 1 | 2 | 3 {
  return x === 1 || x === 2 || x === 3;
}

/** Options the browser sends when it creates or joins a room. */
export interface JoinOptions {
  name: string;
  /** Only used when creating a room. */
  level?: number;
}

export interface SeatView {
  name: string;
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
}

/** The room as one player sees it. Sent as "room" whenever it changes. */
export interface RoomView {
  code: string;
  stage: "lobby" | "playing";
  level: number;
  /** Always 4 entries; null is an empty seat. */
  seats: (SeatView | null)[];
  mySeat: number | null;
}

export interface ClientMessages {
  setLevel: { level: number };
  start: Record<string, never>;
  act: Action;
  /** Back to the lobby after a round. */
  again: Record<string, never>;
}

export interface ServerMessages {
  room: RoomView;
  /** The whole kitchen, about 10 times a second while playing. */
  game: GameState;
  oops: { text: string };
}

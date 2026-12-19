/**
 * Messages between the game server and the browser for an online Baghchal
 * table. Nothing is hidden in Baghchal, so every player gets the same view.
 */
import type { LobbyInfo, LobbyJoinOptions } from "@khelghar/lobby";
import type { Level } from "./ai";
import type { GameState, Move, Side } from "./rules";

export const ROOM_NAME = "baghchal";

/** Options the browser sends when it creates or joins a table. */
export interface JoinOptions extends LobbyJoinOptions {
  /** Side the room's creator wants; the friend gets the other one. */
  side?: Side | "random";
  /** How strong the computer is when it takes a seat. */
  level?: Level;
}

export interface SideView {
  name: string;
  kind: "human" | "bot";
  connected: boolean;
  isYou: boolean;
}

export interface BaghchalTable {
  code: string;
  /** waiting: seats still open. playing: game on. over: someone won. */
  stage: "waiting" | "playing" | "over";
  players: Record<Side, SideView | null>;
  /** Your side, or null if you're watching. */
  mySide: Side | null;
  state: GameState;
  lastMove: Move | null;
  lobby: LobbyInfo;
}

/** Browser to server. */
export type ClientMessages = {
  move: { move: Move };
  /** After a game: play again with sides swapped. */
  playAgain: Record<string, never>;
};

/** Server to browser. */
export type ServerMessages = {
  table: BaghchalTable;
  oops: { text: string };
};

/** Messages between the browser and the game server for the map pin race. */
import type { LobbyInfo, LobbyJoinOptions } from "@khelghar/lobby";
import type { LonLat } from "./geo";
import type { Settings } from "./rules";
import type { RaceView } from "./table";

export interface JoinOptions extends LobbyJoinOptions {
  name?: string;
  /** The host's rules, when opening a table. */
  settings?: Partial<Settings>;
}

export type TableView = RaceView & {
  lobby: LobbyInfo;
  /** Server clock when sent, so browsers can correct their own clock. */
  sentAt: number;
};

export type ServerMessages = {
  table: TableView;
  oops: { text: string };
};

export type ClientMessages = {
  /** Drop your pin on the open place. */
  pin: { at: LonLat };
  /** Host only, before a game: change the rules. */
  settings: Partial<Settings>;
  /** Host only: start with the people here. */
  start: Record<string, never>;
  /** Host only, after a game: back to the table for another. */
  again: Record<string, never>;
};

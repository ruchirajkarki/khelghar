/**
 * Messages between the game server (or the in-browser table) and the
 * lukamari screens. Shared so both sides agree on the shapes.
 *
 * Secret: where the hiders are. The seeker's view lists every prop in the
 * courtyard the same way, decoy or player, with no names or ids, and gets
 * nothing at all while the hiders are hiding.
 */
import type { Kind } from "./map";
import type { Phase, Rustle } from "./rules";

export const ROOM_NAME = "lukamari";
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
  /** The shared lobby's way in (same as LobbyJoinOptions.mode): private by default. */
  mode?: "solo" | "private" | "quick";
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
  seat: number | null;
  name: string;
  text: string;
}

/** One thing standing in the courtyard, as this player sees it. */
export interface PropView {
  spot: number;
  kind: Kind;
  /** Seat of the player inside. Only for the hiders' own side, never for the seeker. */
  who?: number;
}

export interface FoundView {
  spot: number;
  kind: Kind;
  seat: number;
  at: number;
}

export interface ResultView {
  seekerSeat: number;
  allFound: boolean;
  /** Points this round, by seat. */
  points: number[];
  /** Where everyone hid. */
  hiders: { seat: number; spot: number; kind: Kind; found: boolean }[];
}

export interface GameView {
  round: number;
  totalRounds: number;
  phase: Phase;
  seekerSeat: number;
  role: "seeker" | "hider" | "watcher";
  /** Empty for the seeker while the hiders hide (eyes closed). */
  props: PropView[];
  rustles: Rustle[];
  /** Spots the seeker tapped that were only props. */
  misses: number[];
  finds: FoundView[];
  hidersLeft: number;
  hidersTotal: number;
  hideEndsAt: number;
  seekStartedAt: number | null;
  seekEndsAt: number | null;
  /** This player's own hiding place, when they are a hider. */
  me: { spot: number | null; kind: Kind | null; found: boolean; nextSneakAt: number } | null;
  /** Total points by seat. */
  scores: number[];
  lastResult: ResultView | null;
}

/** The whole table as one player sees it. Sent as "table" on every change. */
export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  seats: (SeatView | null)[];
  mySeat: number | null;
  game: GameView | null;
  /** The table's clock when this view was made, so screens can count down in step. */
  now: number;
  /** When the current phase ends (ms, table clock). */
  deadline: number | null;
}

/** Browser to server. */
export type ClientMessages = {
  start: Record<string, never>;
  hide: { spot: number; kind: Kind };
  guess: { spot: number };
  sneak: { spot: number; kind: Kind };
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

/**
 * Messages between a dandi biyo table (on the game server, or in the browser
 * for solo play) and the screens. Shared so both sides agree.
 */
import type { DandiOptions, Lane, Quality, Zone } from "./rules";

export const ROOM_NAME = "dandi-biyo";
export const SEATS = 4;

export const NAME_MAX = 16;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export interface JoinOptions {
  name?: string;
  /** Shared lobby mode: solo, private or quick. */
  mode?: "solo" | "private" | "quick";
  /** House rules for a new room (the host can still change them in the lobby). */
  options?: Partial<DandiOptions>;
}

export type Phase = "launch" | "throw" | "strike" | "result" | "finished";

/** What happened in the current turn, in order, for the screens to animate. */
export type PlayEvent =
  | {
      kind: "launch";
      seat: number;
      aimed: Lane;
      lane: Lane;
      quality: Quality;
      /** Where the biyo came down, in dandi lengths from the dulo. */
      dist: number;
      caughtBy: number | null;
    }
  | {
      kind: "throw";
      by: number;
      from: number;
      quality: Quality;
      /** Where the throw came down. */
      landed: number;
      guard: Quality | null;
      /** How far the striker's guard knocked it on (0 for none). */
      knocked: number;
      /** Where the biyo now lies. */
      rest: number;
      out: boolean;
    }
  | {
      kind: "strike";
      seat: number;
      lane: Lane;
      from: number;
      pop: Quality;
      hits: Quality[];
      dist: number;
      caughtBy: number | null;
    }
  | {
      kind: "score";
      seat: number;
      points: number;
      dist: number;
      hits: number;
      out: "caught" | "hole" | null;
    };

export interface PlayerView {
  seat: number;
  name: string;
  kind: "human" | "bot";
  connected: boolean;
  isYou: boolean;
  isHost: boolean;
  total: number;
  /** Points per turn so far (null for turns not batted yet). */
  innings: (number | null)[];
  /** Longest distance this game, in dandi lengths. */
  best: number;
}

export interface FielderView {
  seat: number;
  /** Where they stand. Hidden (null) from the striker while the striker is choosing a shot. */
  zone: Zone | null;
  /** Has picked a spot for this shot. */
  ready: boolean;
}

export interface GameView {
  phase: Phase;
  /** Current turn, from 1. */
  inning: number;
  innings: number;
  striker: number;
  /** The fielder throwing back, in the throw phase. */
  thrower: number | null;
  /** Where the biyo lies now, in dandi lengths from the dulo. */
  ballAt: number;
  fielders: FielderView[];
  /** Seats the table is waiting on. */
  waitingFor: number[];
  /** Time left to act, ms; null waits as long as needed. */
  msLeft: number | null;
  /** This turn so far. */
  events: PlayEvent[];
  /** Counts up with every new event across the game, so screens know what's new. */
  seq: number;
  /** Only when finished. */
  winners: number[];
}

export interface TableView {
  code: string;
  stage: "lobby" | "playing";
  /** Your seat, or null for a watcher. */
  you: number | null;
  hostSeat: number | null;
  players: PlayerView[];
  options: DandiOptions;
  game: GameView | null;
}

export interface ClientMessages {
  /** Host, before the game: change the house rules. */
  setOptions: Partial<DandiOptions>;
  /** Host, before the game: add or remove a bot. */
  addBot: Record<string, never>;
  removeBot: Record<string, never>;
  /** Host: start with whoever is seated. */
  start: Record<string, never>;
  /** Striker: flick. ms is when you tapped, from when your launch meter started. */
  launch: { lane: Lane; ms: number };
  /** Fielder: where to stand for this shot. */
  field: { zone: Zone };
  /** Thrower: throw back at the dulo (ms on the throw meter). */
  throw: { ms: number };
  /** Striker: swing at the throw (ms on the guard meter). */
  guard: { ms: number };
  /** Striker: the strike. pop and each hit are ms on their own meters, each started after the last tap. */
  strike: { lane: Lane; pop: number; hits: number[] };
  /** Host, when finished: back to the lobby (online) or a new game (solo). */
  playAgain: Record<string, never>;
}

export interface ServerMessages {
  table: TableView;
  oops: { text: string };
}

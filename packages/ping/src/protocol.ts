/**
 * Messages between the game server (or anything else running a PingRace)
 * and the browser, for the online race. Shared so both sides agree.
 */
export const ROOM_NAME = "ping";
export const MAX_PLAYERS = 8;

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

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export interface JoinOptions {
  name: string;
}

export type Phase = "lobby" | "countdown" | "running" | "results";

export interface RacerView {
  id: string;
  name: string;
  isHost: boolean;
  isYou: boolean;
  connected: boolean;
  /** In the current race (false for someone who joined mid-race). */
  racing: boolean;
  /** Current swing angle in degrees, as the server has judged so far. */
  deg: number;
  peakCm: number;
  perfect: number;
  good: number;
  /** Off-beat taps plus skipped beats. */
  misses: number;
  /** 1 = winner. Only in results. */
  place?: number;
}

export interface RaceView {
  code: string;
  phase: Phase;
  trackId: string;
  /**
   * Milliseconds from when this message was sent until the run starts
   * (t = 0, the first beat after the count-in). Negative once running.
   * Only in countdown and running.
   */
  startsInMs?: number;
  racers: RacerView[];
  /** Round number, counting from 1. */
  race: number;
}

export interface ClientMessages {
  /** Host only: start the race (from the lobby or the results). */
  start: Record<string, never>;
  /** A tap, as ms into the run by the player's own clock. */
  tap: { t: number };
}

export interface ServerMessages {
  race: RaceView;
  oops: { text: string };
}

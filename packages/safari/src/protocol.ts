/**
 * Messages between the game server (or anything else running a SafariTrip)
 * and the browser. Shared so both sides agree.
 */
import type { Photo, Shot } from "./camera";
import type { TripRules } from "./rules";

export const ROOM_NAME = "safari";
/** Most people in one jeep convoy (a private room). */
export const MAX_PLAYERS = 8;
/** Quick play tables, and "play with bots", fill up to this many photographers. */
export const TABLE_SEATS = 4;

export const NAME_MAX = 16;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export interface JoinOptions {
  name: string;
  /** solo, private (default) or quick: the shared lobby's modes. */
  mode?: "solo" | "private" | "quick";
  /** The host's rules when making a room. */
  rules?: Partial<TripRules>;
}

export type Phase = "lobby" | "countdown" | "running" | "results";

export interface PhotographerView {
  id: string;
  name: string;
  isHost: boolean;
  isYou: boolean;
  isBot: boolean;
  connected: boolean;
  /** On the current ride (false for someone who joined mid-ride). */
  riding: boolean;
  shotsTaken: number;
  score: number;
  /** Different animals photographed. */
  species: number;
  /** 1 = best album. Only in results. */
  place?: number;
  /** Every photo, only in results (everyone compares albums at the end). */
  photos?: Photo[];
}

export interface TripView {
  code: string;
  phase: Phase;
  rules: TripRules;
  /** Trail seed and length: everyone draws the same jungle from them. Not in the lobby. */
  seed?: string;
  lengthMs: number;
  /** Ms from when this was sent until the ride starts (t = 0). Only in countdown and running. */
  startsInMs?: number;
  /** Trip number, counting from 1. */
  trip: number;
  players: PhotographerView[];
  /** Your own photos this ride, as the server judged them. */
  yourPhotos: Photo[];
}

export interface ClientMessages {
  /** Host only: start the ride (from the lobby or the results). */
  start: Record<string, never>;
  /** Host only, before a ride: change the rules. */
  setRules: { rules: Partial<TripRules> };
  /** A photo, as ms into the ride by the player's own clock. */
  shot: Shot;
}

export interface ServerMessages {
  trip: TripView;
  oops: { text: string };
}

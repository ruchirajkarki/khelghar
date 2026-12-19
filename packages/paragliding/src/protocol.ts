/**
 * Messages between the game server (or anything else running a GlideRace)
 * and the browser. Shared so both sides agree.
 */
import type { BotBrain } from "./bot";
import type { Control, LandingKind } from "./flight";
import type { FlightOptions } from "./options";
import type { Score } from "./score";

export const ROOM_NAME = "paragliding";
/** People and bots in one race. */
export const MAX_PLAYERS = 8;
/** Quick play matches this many, then bots fill the rest. */
export const QUICK_SEATS = 4;

export const NAME_MAX = 16;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export interface JoinOptions {
  name?: string;
  /** Shared lobby: "solo" | "private" | "quick". */
  mode?: string;
  /** Room rules from whoever made the room. */
  options?: Partial<FlightOptions>;
}

export type Phase = "lobby" | "countdown" | "flying" | "results";

export interface PilotView {
  id: string;
  name: string;
  isHost: boolean;
  isYou: boolean;
  isBot: boolean;
  connected: boolean;
  /** Flying in this race (false for someone who joined mid-race). */
  inRace: boolean;
  /** 0 to 7: which canopy colour. */
  colour: number;
  /** Where the server's copy of the flight is (it runs a second behind). */
  step: number;
  x: number;
  y: number;
  control: Control;
  landed: LandingKind | null;
  /** Once landed. */
  score: Score | null;
  /** 1 = winner. Only in results. */
  place?: number;
  /** Bots only: so browsers can fly the same bot smoothly themselves. */
  brain?: BotBrain;
}

export interface RaceView {
  code: string;
  phase: Phase;
  options: FlightOptions;
  /** The sky's seed for this race (everyone flies the same sky). */
  seed: number;
  /** Race number, counting from 1 (0 before the first). */
  race: number;
  /** Milliseconds from when this was sent until launch. Negative once flying. */
  startsInMs?: number;
  pilots: PilotView[];
}

export interface ClientMessages {
  /** Host only: start a race (from the lobby or the results). */
  start: Record<string, never>;
  /** Host only, before a race: change the room rules. */
  setOptions: Partial<FlightOptions>;
  /** From physics step s on, hold control c. */
  input: { s: number; c: Control };
}

export interface ServerMessages {
  race: RaceView;
  oops: { text: string };
}

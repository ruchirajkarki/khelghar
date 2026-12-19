/**
 * Messages between the browser and the draw-guess room. The room never puts
 * the word in shared state: each player is sent their own `RoomView`.
 */
import type { DrawOp, Stroke } from "./canvas";
import type { GameView, RoundChoice, TurnSecondsChoice } from "./rules";

export interface JoinOptions {
  name: string;
  rounds?: RoundChoice;
  turnSeconds?: TurnSecondsChoice;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
}

export interface RoomView {
  code: string;
  stage: "lobby" | "playing";
  rounds: RoundChoice;
  turnSeconds: TurnSecondsChoice;
  people: LobbyPlayer[];
  /** Your player id in this room. */
  you: string | null;
  game: GameView | null;
}

export type ChatKind =
  /** Someone's message, seen by everyone. */
  | "say"
  /** Seen only by the drawer and players who already guessed. */
  | "solved"
  /** "X guessed the word!" */
  | "correct"
  /** Room news (joined, left, turn over...). */
  | "note";

export interface ChatLine {
  id: number;
  kind: ChatKind;
  playerId: string | null;
  name: string;
  text: string;
}

/** What the server sends. */
export interface ServerMessages {
  room: RoomView;
  chat: ChatLine;
  chatHistory: ChatLine[];
  /** One live drawing op from the drawer. */
  draw: DrawOp;
  /** The whole picture so far (on join, reconnect and new turns). */
  drawing: { strokes: Stroke[] };
  /** Only to you: "so close!", "you got it, +80", or why a line was held back. */
  whisper: { text: string; tone: "good" | "close" | "warn" };
  oops: { text: string };
}

/** What the browser sends. */
export interface ClientMessages {
  chat: { text: string };
  draw: DrawOp;
  settings: { rounds?: RoundChoice; turnSeconds?: TurnSecondsChoice };
  start: Record<string, never>;
  playAgain: Record<string, never>;
}

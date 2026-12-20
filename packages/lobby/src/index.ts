/**
 * The shared lobby: three ways into every game.
 *
 * - solo: you alone; bots (or the computer) take every other seat at once.
 * - private: a room with a short code to share with friends.
 * - quick: matched with strangers; if the table isn't full after
 *   QUICK_PLAY_WAIT_MS, bots fill the empty seats and the game starts.
 *
 * Types here are shared by the web site and the game server.
 */

export type PlayMode = "solo" | "private" | "quick";

export const PLAY_MODES: readonly PlayMode[] = ["solo", "private", "quick"];

export function isPlayMode(x: unknown): x is PlayMode {
  return typeof x === "string" && (PLAY_MODES as readonly string[]).includes(x);
}

/** How long quick play waits for strangers before bots fill the empty seats. */
export const QUICK_PLAY_WAIT_MS = 20_000;

/** Every game's join options include these. Games add their own fields. */
export interface LobbyJoinOptions {
  /** Defaults to "private" (a room with a code). */
  mode?: PlayMode;
  name?: string;
}

/** Where the table is in the lobby, sent as "lobby" on every change. */
export interface LobbyInfo {
  mode: PlayMode;
  /** The room's code (friends join a private room with it). */
  code: string;
  seats: number;
  /** People (not bots) at the table now. */
  humans: number;
  /** Quick play only: when bots fill the empty seats, ms since epoch. */
  botsAt: number | null;
  /** True once the game has started. */
  playing: boolean;
}

/** Voice chat ticket for this room, sent as "voice" when you join. */
export type VoiceGrant =
  | {
      enabled: true;
      /** LiveKit server address (wss://…). */
      url: string;
      token: string;
      /** Mics start muted with strangers (quick play), on with friends. */
      startMuted: boolean;
    }
  | { enabled: false; reason: string };

/** A player report (voice or chat), sent by the browser as "report". */
export interface ReportMessage {
  /** The reported player's name as shown at the table. */
  name: string;
  reason: string;
}

export const REPORT_REASON_MAX = 200;

/**
 * Table talk: the chat beside every game. Players type (or tap a quick
 * message); games add notes ("Ram Bot rolled a 6") and bot banter.
 */
export interface TalkLine {
  id: string;
  /** ms since epoch. */
  at: number;
  kind: "player" | "bot" | "note";
  /** Who said it (players and bots); notes have none. */
  name: string | null;
  /** The sender's session id, so a browser can tell its own lines. */
  from: string | null;
  text: string;
}

/** Longest line a player can send. */
export const TALK_MAX = 160;
/** Lines kept for people who join later. */
export const TALK_HISTORY = 50;

/** One-tap messages, so most table talk needs no typing. */
export const QUICK_TALK = [
  "Ramro!",
  "Well played",
  "Your turn",
  "Hurry up!",
  "Sorry!",
  "Haha",
  "Good game",
  "One more?",
] as const;

/** Tidy what a player typed: one line, no runs of spaces, capped length. */
export function cleanTalk(text: unknown): string {
  if (typeof text !== "string") return "";
  return text.replace(/\s+/g, " ").trim().slice(0, TALK_MAX);
}

/** Shared lobby messages, server to browser. Games add their own. */
export type LobbyServerMessages = {
  lobby: LobbyInfo;
  voice: VoiceGrant;
  /** A new line of table talk. */
  talk: TalkLine;
  /** Recent table talk, sent when you sit down. */
  talkHistory: TalkLine[];
};

/** Shared lobby messages, browser to server. */
export type LobbyClientMessages = {
  report: ReportMessage;
  /** Quick play or private room: start now, bots fill the empty seats. */
  startWithBots: Record<string, never>;
  /** Say something at the table. */
  talk: { text: string };
};

/** Words for each mode, so every game's lobby reads the same. */
export const MODE_LABELS: Record<PlayMode, { title: string; blurb: string }> = {
  solo: { title: "Play solo", blurb: "Just you against the computer. No waiting." },
  private: { title: "Play with friends", blurb: "Make a room and share the code, or join theirs." },
  quick: {
    title: "Quick play",
    blurb: "Get matched with other players. Bots fill in if it's quiet.",
  },
};

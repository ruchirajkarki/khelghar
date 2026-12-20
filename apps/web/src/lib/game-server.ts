/**
 * Talking to the game server (Colyseus) from the browser. Shared by every
 * online game, and by the shared lobby.
 */
import type { PlayMode } from "@khelghar/lobby";

/** Game server address: NEXT_PUBLIC_GAME_SERVER_URL, or this host on port 2567. */
export function gameServerUrl() {
  const fromEnv = process.env.NEXT_PUBLIC_GAME_SERVER_URL;
  if (fromEnv) return fromEnv;
  const secure = window.location.protocol === "https:";
  return `${secure ? "wss" : "ws"}://${window.location.hostname}:2567`;
}

/** A Colyseus client. The SDK is only downloaded when a game needs it. */
export async function sdkClient() {
  const { Client } = await import("@colyseus/sdk");
  return new Client(gameServerUrl());
}

/** A join error in words for the player. */
export function friendlyError(e: unknown, code?: string): string {
  const text = e instanceof Error ? e.message : String(e ?? "");
  if (/full/i.test(text)) return "That table is full.";
  if (/not open to you/i.test(text)) return "This game isn't open to you right now.";
  if (code && /not found|invalid|no room|locked/i.test(text)) {
    return `No open table with the code ${code}. Check the code with your friend.`;
  }
  if (/fetch|network|ECONNREFUSED|failed/i.test(text)) {
    return "Can't reach the game server right now. Try again in a moment.";
  }
  return text || "Something went wrong. Try again.";
}

/**
 * A signed note saying which account is joining which game (null for guests
 * or players the game isn't open to). The game server needs it for beta and
 * switched-off games, and uses it to name the account behind a seat.
 */
export async function fetchSeatTicket(game: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/seat-ticket?game=${encodeURIComponent(game)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const { ticket } = (await res.json()) as { ticket: string | null };
    return typeof ticket === "string" ? ticket : null;
  } catch {
    return null;
  }
}

/**
 * Join options plus the seat ticket for `game`, for games that connect with
 * their own code instead of joinTable(). Beta and switched-off games need it.
 */
export async function withSeatTicket<T extends object>(game: string, options: T) {
  const seatTicket = await fetchSeatTicket(game);
  return seatTicket ? { ...options, seatTicket } : options;
}

/** How the lobby asks the server for a table in each mode. */
export type JoinRequest =
  | { mode: "solo" }
  | { mode: "private"; code?: undefined }
  | { mode: "private"; code: string }
  | { mode: "quick" };

/**
 * Get a table on the game server.
 * - solo: a new hidden table, started at once with bots.
 * - private without a code: a new hidden table with a code to share.
 * - private with a code: join a friend's table.
 * - quick: join an open quick-play table, or open one and wait.
 */
export async function joinTable(
  roomName: string,
  req: JoinRequest,
  options: Record<string, unknown>,
) {
  const [client, withTicket] = await Promise.all([sdkClient(), withSeatTicket(roomName, options)]);
  options = withTicket;
  const mode: PlayMode = req.mode;
  if (req.mode === "private" && req.code) return client.joinById(req.code, options);
  if (req.mode === "quick") return client.joinOrCreate(roomName, { ...options, mode });
  return client.create(roomName, { ...options, mode });
}

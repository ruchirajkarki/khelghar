/**
 * Which games aren't open to everyone, read from the site
 * (GET /api/internal/game-access) and kept for a few seconds. Every room is
 * guarded here (guardRooms in rooms/index.ts): joining a game in "groups" or
 * "off" mode needs a seat ticket for that very game, which the site only
 * signs for players allowed to play it (and staff). Games open to everyone
 * take guests as before.
 *
 * If the site can't be reached, the last rules read stay in force; before
 * the first read every game is open (the site guards its pages either way).
 */
import { type Client, Room, ServerError } from "@colyseus/core";
import { INTERNAL_ENABLED, INTERNAL_SECRET, SITE_INTERNAL_URL } from "./config";
import { type SeatAuth, verifySeatTicket } from "./seat-ticket";

type Mode = "groups" | "off";
const TTL_MS = 10_000;

let modes: Record<string, Mode> = {};
let readAt = 0;
let reading: Promise<void> | null = null;

async function read() {
  const res = await fetch(`${SITE_INTERNAL_URL}/api/internal/game-access`, {
    headers: { authorization: `Bearer ${INTERNAL_SECRET}` },
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`site answered ${res.status}`);
  modes = ((await res.json()) as { modes: Record<string, Mode> }).modes ?? {};
  readAt = Date.now();
}

/** The current rules (restricted games only). */
export async function restrictedGames(): Promise<Record<string, Mode>> {
  if (!INTERNAL_ENABLED) return {};
  if (Date.now() - readAt > TTL_MS) {
    reading ??= read()
      .catch((e) => console.error("reading game access failed; keeping the last rules", e))
      .finally(() => {
        reading = null;
      });
    // Wait on the very first read; afterwards refresh in the background.
    if (readAt === 0) await reading;
  }
  return modes;
}

/** Drop the cached rules (the site calls this after an admin changes them). */
export function forgetRestrictedGames() {
  readAt = 0;
}

export const NOT_OPEN = "This game isn't open to you.";

/** May this ticket sit at `game`? Returns the seat's auth, or throws a 403. */
export async function admit(game: string, ticket: unknown): Promise<SeatAuth> {
  const auth = verifySeatTicket(ticket);
  const mode = (await restrictedGames())[game];
  if (mode && (!auth.userId || auth.game !== game)) throw new ServerError(403, NOT_OPEN);
  return auth;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = { klass: new (...args: any[]) => Room };

/**
 * Give every room an onAuth that checks the seat ticket and the game's
 * access (`client.auth` is then a SeatAuth). A room's own onAuth still runs
 * after it.
 */
export function guardRooms<T extends Record<string, Handler>>(rooms: T): T {
  for (const [game, handler] of Object.entries(rooms)) {
    const proto = handler.klass.prototype as Room;
    const own = proto.onAuth === Room.prototype.onAuth ? null : proto.onAuth;
    proto.onAuth = async function (
      this: Room,
      client: Client,
      options: { seatTicket?: unknown } | undefined,
      context: Parameters<Room["onAuth"]>[2],
    ) {
      const auth = await admit(game, options?.seatTicket);
      return own ? own.call(this, client, options, context) : auth;
    };
  }
  return rooms;
}

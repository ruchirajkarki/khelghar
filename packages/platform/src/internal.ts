import "server-only";
/**
 * The private link between the site, the admin app and the game server, keyed by one shared
 * secret (KHELGHAR_INTERNAL_SECRET, set on all three). Used for:
 * - seat tickets: the site signs "this browser is account X" and the game
 *   server checks the signature when the player sits down (format must match
 *   apps/game-server/src/seat-ticket.ts),
 * - reports: the game server posts them to /api/internal/reports,
 * - live rooms: the admin app asks the game server's /admin/rooms,
 * - game access: the admin app tells the site (and it the game server) to re-read the rules.
 * Without the secret, all of it switches off and the games still work.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const SECRET = process.env.KHELGHAR_INTERNAL_SECRET ?? "";
export const internalEnabled = SECRET.length >= 16;

/** Where the site reaches the game server from inside the server (not the browser's URL). */
const GAME_SERVER_INTERNAL_URL = (
  process.env.GAME_SERVER_INTERNAL_URL ?? "http://localhost:2567"
).replace(/\/$/, "");

const SEAT_TICKET_MS = 10 * 60_000;

function sign(purpose: string, payload: string) {
  return createHmac("sha256", SECRET).update(`${purpose}:${payload}`).digest("base64url");
}

/**
 * A short-lived signed ticket: "account `userId` may sit at `game`". The game
 * server needs one for games that aren't open to everyone (see game-access.ts).
 */
export function signSeatTicket(userId: string, game: string): string | null {
  if (!internalEnabled) return null;
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, g: game, exp: Date.now() + SEAT_TICKET_MS }),
  ).toString("base64url");
  return `${payload}.${sign("seat", payload)}`;
}

/** Where the admin app reaches the site from inside the server. */
const SITE_INTERNAL_URL = (process.env.SITE_INTERNAL_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);

/**
 * For the admin app: the access rules changed, so have the site drop its cached
 * copy and tell the game server (in that order: the game server reads the rules
 * from the site). If the site can't be reached both catch up within seconds.
 */
export async function announceAccessChange(): Promise<void> {
  if (!internalEnabled) return;
  try {
    const res = await fetch(`${SITE_INTERNAL_URL}/api/internal/game-access`, {
      method: "POST",
      headers: { authorization: `Bearer ${SECRET}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`site answered ${res.status}`);
  } catch (e) {
    console.warn("could not tell the site that game access changed", e);
  }
}

/** For the site: tell the game server the access rules changed, so it re-reads them. */
export async function refreshGameServerAccess(): Promise<void> {
  if (!internalEnabled) return;
  try {
    await gameServer("/admin/access/refresh", { method: "POST" });
  } catch {
    // It re-reads the rules every few seconds anyway.
  }
}

/** True when the request carries `Authorization: Bearer <secret>`. */
export function isInternalRequest(req: Request): boolean {
  if (!internalEnabled) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${SECRET}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** A live room as the game server lists it. */
export interface LiveRoom {
  roomId: string;
  game: string;
  mode: string;
  clients: number;
  maxClients: number;
  locked: boolean;
  createdAt: string | null;
  players: { name: string; userId: string | null }[];
}

export type LiveRoomsResult =
  | { ok: true; rooms: LiveRoom[] }
  | { ok: false; reason: "not-configured" | "unreachable"; message: string };

async function gameServer(path: string, init?: RequestInit) {
  return fetch(`${GAME_SERVER_INTERNAL_URL}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${SECRET}`, ...(init?.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
}

export async function listLiveRooms(): Promise<LiveRoomsResult> {
  if (!internalEnabled) {
    return {
      ok: false,
      reason: "not-configured",
      message: "Set KHELGHAR_INTERNAL_SECRET on the site and the game server to see live rooms.",
    };
  }
  try {
    const res = await gameServer("/admin/rooms");
    if (!res.ok) throw new Error(`game server answered ${res.status}`);
    const body = (await res.json()) as { rooms: LiveRoom[] };
    return { ok: true, rooms: body.rooms };
  } catch (e) {
    return {
      ok: false,
      reason: "unreachable",
      message: `Can't reach the game server (${e instanceof Error ? e.message : String(e)}).`,
    };
  }
}

export async function closeLiveRoom(roomId: string): Promise<boolean> {
  if (!internalEnabled) return false;
  try {
    const res = await gameServer(`/admin/rooms/${encodeURIComponent(roomId)}/close`, {
      method: "POST",
    });
    return res.ok;
  } catch {
    return false;
  }
}

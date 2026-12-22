/**
 * Seat tickets: the site signs "account X may sit at game G" (for ten
 * minutes), the browser passes it as the `seatTicket` join option, and the
 * room checks it here (access.ts). The format must match
 * packages/platform/src/internal.ts.
 *
 * Guests have no ticket. For games open to everyone a missing, bad or old
 * ticket just means a guest seat; games that aren't open (beta groups,
 * switched off) need a ticket for that game.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { INTERNAL_ENABLED, INTERNAL_SECRET } from "./config";

export interface SeatAuth {
  /** The verified account id, or null for a guest. */
  userId: string | null;
  /** The game the site said this account may play ("" for any open game), or null for a guest. */
  game: string | null;
}

const GUEST: SeatAuth = { userId: null, game: null };

export function verifySeatTicket(ticket: unknown, now = Date.now()): SeatAuth {
  if (!INTERNAL_ENABLED || typeof ticket !== "string" || ticket.length > 600) return GUEST;
  const [payload, sig] = ticket.split(".");
  if (!payload || !sig) return GUEST;
  const want = createHmac("sha256", INTERNAL_SECRET).update(`seat:${payload}`).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return GUEST;
  try {
    const { uid, g, exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      g?: unknown;
      exp?: unknown;
    };
    if (typeof uid !== "string" || !uid || typeof exp !== "number" || exp < now) return GUEST;
    return { userId: uid, game: typeof g === "string" ? g : "" };
  } catch {
    return GUEST;
  }
}

/** The account behind a client, as checked when it joined. */
export function userIdOf(client: { auth?: unknown }): string | null {
  const a = client.auth as Partial<SeatAuth> | undefined;
  return typeof a?.userId === "string" ? a.userId : null;
}

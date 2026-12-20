/**
 * Seat tickets: the site signs "this browser is account X" (for ten
 * minutes), the browser passes it as the `seatTicket` join option, and the
 * room checks it here. The format must match apps/web/src/lib/internal.ts.
 *
 * Guests have no ticket and play as before. A bad or old ticket is ignored,
 * never an error: tickets only link reports and bans to accounts.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { INTERNAL_ENABLED, INTERNAL_SECRET } from "./config";

export interface SeatAuth {
  /** The verified account id, or null for a guest. */
  userId: string | null;
}

export function verifySeatTicket(ticket: unknown, now = Date.now()): SeatAuth {
  if (!INTERNAL_ENABLED || typeof ticket !== "string" || ticket.length > 600)
    return { userId: null };
  const [payload, sig] = ticket.split(".");
  if (!payload || !sig) return { userId: null };
  const want = createHmac("sha256", INTERNAL_SECRET).update(`seat:${payload}`).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { userId: null };
  try {
    const { uid, exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
    };
    if (typeof uid !== "string" || !uid || typeof exp !== "number" || exp < now)
      return { userId: null };
    return { userId: uid };
  } catch {
    return { userId: null };
  }
}

/** The account behind a client, as checked when it joined. */
export function userIdOf(client: { auth?: unknown }): string | null {
  const a = client.auth as Partial<SeatAuth> | undefined;
  return typeof a?.userId === "string" ? a.userId : null;
}

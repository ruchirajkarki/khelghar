// GET /api/seat-ticket: a short-lived signed ticket that tells the game
// server which account is sitting down. Guests get { ticket: null } and play
// as before; the ticket only links reports and bans to accounts.
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { signSeatTicket } from "@/lib/internal";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  const ticket = session ? signSeatTicket(session.user.id) : null;
  return Response.json({ ticket }, { headers: { "cache-control": "no-store" } });
}

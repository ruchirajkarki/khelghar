// GET /api/seat-ticket?game=<slug>: a short-lived signed ticket saying which
// account is sitting down at that game. The game server needs one for games
// that aren't open to everyone (beta groups, switched off), and uses it to
// link reports to accounts. Guests get { ticket: null }: they can only join
// games open to everyone. A player who may not play the game gets 403.

import { accessFor } from "@khelghar/platform/game-access";
import { GAMES } from "@khelghar/platform/games";
import { signSeatTicket } from "@khelghar/platform/internal";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";

const SLUGS = new Set(GAMES.map((g) => g.slug));
const noStore = { "cache-control": "no-store" };

export async function GET(req: Request) {
  const game = new URL(req.url).searchParams.get("game") ?? "";
  if (game && !SLUGS.has(game)) return Response.json({ error: "Unknown game" }, { status: 400 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ ticket: null }, { headers: noStore });

  if (game) {
    const access = (await accessFor(session.user)).check(game);
    if (!access.ok) {
      return Response.json(
        { ticket: null, error: "This game isn't open to you." },
        { status: 403, headers: noStore },
      );
    }
  }
  return Response.json({ ticket: signSeatTicket(session.user.id, game) }, { headers: noStore });
}

// POST /api/internal/plays: the game server counts a finished online game here.
// Only the game server may call it (Bearer KHELGHAR_INTERNAL_SECRET).
import { db } from "@khelghar/platform/db";
import { gamePlay } from "@khelghar/platform/db/schema";
import { isPlayable } from "@khelghar/platform/games";
import { isInternalRequest } from "@khelghar/platform/internal";

export async function POST(req: Request) {
  if (!isInternalRequest(req)) return Response.json({ error: "Not allowed" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as {
    game?: unknown;
    mode?: unknown;
    people?: unknown;
  } | null;
  const game = body?.game;
  if (typeof game !== "string" || !isPlayable(game))
    return Response.json({ error: "Unknown game" }, { status: 400 });
  await db.insert(gamePlay).values({
    slug: game,
    place: "online",
    mode: typeof body?.mode === "string" ? body.mode.slice(0, 10) : null,
    people: Number.isInteger(body?.people) ? Math.min(Number(body?.people), 100) : null,
  });
  return Response.json({ ok: true }, { status: 201 });
}

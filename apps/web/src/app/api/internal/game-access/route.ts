// GET /api/internal/game-access: the game server reads which games aren't
// open to everyone ({ modes: { slug: "groups" | "off" } }). Only the game
// server may call it (Bearer KHELGHAR_INTERNAL_SECRET).
import { forgetGameAccess, restrictedModes } from "@khelghar/platform/game-access";
import { isInternalRequest, refreshGameServerAccess } from "@khelghar/platform/internal";

export async function GET(req: Request) {
  if (!isInternalRequest(req)) return Response.json({ error: "Not allowed" }, { status: 401 });
  return Response.json(
    { modes: await restrictedModes() },
    { headers: { "cache-control": "no-store" } },
  );
}

/** The admin app changed the rules: drop our cached copy, then have the game server re-read them. */
export async function POST(req: Request) {
  if (!isInternalRequest(req)) return Response.json({ error: "Not allowed" }, { status: 401 });
  forgetGameAccess();
  await refreshGameServerAccess();
  return Response.json({ ok: true });
}

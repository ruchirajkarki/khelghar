// GET /api/internal/game-access: the game server reads which games aren't
// open to everyone ({ modes: { slug: "groups" | "off" } }). Only the game
// server may call it (Bearer KHELGHAR_INTERNAL_SECRET).
import { restrictedModes } from "@/lib/game-access";
import { isInternalRequest } from "@/lib/internal";

export async function GET(req: Request) {
  if (!isInternalRequest(req)) return Response.json({ error: "Not allowed" }, { status: 401 });
  return Response.json(
    { modes: await restrictedModes() },
    { headers: { "cache-control": "no-store" } },
  );
}

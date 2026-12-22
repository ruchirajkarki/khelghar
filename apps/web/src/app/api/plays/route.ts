// POST /api/plays {game}: the browser counts a game played on the device
// (lib/count-play.ts). Anyone can call it, so it takes nothing but a known
// game, only from our own pages, and only so often from one address.
import { db } from "@khelghar/platform/db";
import { gamePlay } from "@khelghar/platform/db/schema";
import { isPlayable } from "@khelghar/platform/games";

const WINDOW_MS = 60_000;
/** Generous: a whole household or mobile network can share one address. */
const PER_WINDOW = 30;
const MAX_ADDRESSES = 10_000;
const seen = new Map<string, { until: number; n: number }>();

function tooMany(address: string, now = Date.now()) {
  const entry = seen.get(address);
  if (entry && entry.until > now) return ++entry.n > PER_WINDOW;
  if (seen.size >= MAX_ADDRESSES) {
    for (const [key, e] of seen) if (e.until <= now) seen.delete(key);
    if (seen.size >= MAX_ADDRESSES) return true;
  }
  seen.set(address, { until: now + WINDOW_MS, n: 1 });
  return false;
}

/** Browsers set these headers themselves; a page on another site can't fake them. */
function fromOurPages(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  // Older Safari doesn't send it.
  const origin = req.headers.get("origin");
  return origin !== null && URL.parse(origin)?.host === req.headers.get("host");
}

export async function POST(req: Request) {
  if (!fromOurPages(req)) return Response.json({ error: "Not allowed" }, { status: 403 });
  // Caddy sets this to the visitor's address and drops whatever they sent.
  if (tooMany(req.headers.get("x-forwarded-for") ?? "local"))
    return Response.json({ error: "Too many" }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { game?: unknown } | null;
  const game = body?.game;
  if (typeof game !== "string" || !isPlayable(game))
    return Response.json({ error: "Unknown game" }, { status: 400 });
  await db.insert(gamePlay).values({ slug: game, place: "device" });
  return Response.json({ ok: true }, { status: 201 });
}

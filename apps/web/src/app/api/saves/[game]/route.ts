// Account saves for solo games: GET, PUT and DELETE /api/saves/<game>.
// Signed-in players only. The newer save (by the browser's savedAt) wins,
// so an old tab can't overwrite newer progress.

import { db } from "@khelghar/platform/db";
import { gameSave } from "@khelghar/platform/db/schema";
import { and, eq, lte } from "drizzle-orm";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";

const MAX_BYTES = 64 * 1024;
const GAME_SLUG = /^[a-z0-9-]{1,40}$/;

type Ctx = { params: Promise<{ game: string }> };

async function who(ctx: Ctx) {
  const { game } = await ctx.params;
  if (!GAME_SLUG.test(game))
    return { error: Response.json({ error: "Unknown game" }, { status: 400 }) };
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session)
    return { error: Response.json({ error: "Sign in to save to your account" }, { status: 401 }) };
  return { game, userId: session.user.id };
}

export async function GET(_req: Request, ctx: Ctx) {
  const w = await who(ctx);
  if ("error" in w) return w.error;
  const [row] = await db
    .select({ data: gameSave.data, savedAt: gameSave.savedAt })
    .from(gameSave)
    .where(and(eq(gameSave.userId, w.userId), eq(gameSave.game, w.game)))
    .limit(1);
  if (!row) return Response.json({ save: null });
  return Response.json({ save: { data: row.data, savedAt: row.savedAt.getTime() } });
}

export async function PUT(req: Request, ctx: Ctx) {
  const w = await who(ctx);
  if ("error" in w) return w.error;
  const text = await req.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "Save is too big" }, { status: 413 });
  let body: { data?: unknown; savedAt?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Bad save" }, { status: 400 });
  }
  const savedAt =
    typeof body.savedAt === "number" && Number.isFinite(body.savedAt) ? body.savedAt : NaN;
  if (body.data === undefined || Number.isNaN(savedAt))
    return Response.json({ error: "Bad save" }, { status: 400 });
  // Don't trust a clock far in the future.
  const at = new Date(Math.min(savedAt, Date.now() + 60_000));
  const rows = await db
    .insert(gameSave)
    .values({ userId: w.userId, game: w.game, data: body.data, savedAt: at, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [gameSave.userId, gameSave.game],
      set: { data: body.data, savedAt: at, updatedAt: new Date() },
      setWhere: lte(gameSave.savedAt, at),
    })
    .returning({ savedAt: gameSave.savedAt });
  // No row back means the account already had a newer save.
  return Response.json({ ok: true, stored: rows.length > 0 });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const w = await who(ctx);
  if ("error" in w) return w.error;
  await db.delete(gameSave).where(and(eq(gameSave.userId, w.userId), eq(gameSave.game, w.game)));
  return Response.json({ ok: true });
}

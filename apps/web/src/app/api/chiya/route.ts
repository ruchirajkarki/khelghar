import { checkSave, parseProgress } from "@khelghar/chiya";
import { db } from "@khelghar/platform/db";
import { chiyaSave } from "@khelghar/platform/db/schema";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";

/**
 * Chiya Pasal saves for signed-in players.
 * GET: the saved shop and how long ago it was saved (by the server's clock),
 * so the game can add what the stoves earned meanwhile.
 * PUT: save the shop. The save is checked against the last one: nothing may
 * go backwards and the rupees can't grow faster than the game allows.
 * A refused save gets 409 with the server's copy, which the game then uses.
 */

async function userId() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.id ?? null;
}

export async function GET() {
  const id = await userId();
  if (!id) return Response.json({ error: "Sign in to save on your account." }, { status: 401 });
  const [row] = await db.select().from(chiyaSave).where(eq(chiyaSave.userId, id)).limit(1);
  if (!row) return Response.json({ progress: null, awayMs: 0 });
  return Response.json({ progress: row.progress, awayMs: Date.now() - row.savedAt.getTime() });
}

export async function PUT(request: Request) {
  const id = await userId();
  if (!id) return Response.json({ error: "Sign in to save on your account." }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad save." }, { status: 400 });
  }
  const next = parseProgress((body as { progress?: unknown } | null)?.progress);
  if (!next) return Response.json({ error: "Bad save." }, { status: 400 });

  const now = new Date();
  const [row] = await db.select().from(chiyaSave).where(eq(chiyaSave.userId, id)).limit(1);
  const prev = row ? parseProgress(row.progress) : null;
  const check = checkSave(prev, next, row ? now.getTime() - row.savedAt.getTime() : 0);
  if (!check.ok) {
    return Response.json(
      {
        error: check.reason,
        progress: row?.progress ?? null,
        awayMs: row ? now.getTime() - row.savedAt.getTime() : 0,
      },
      { status: 409 },
    );
  }
  await db
    .insert(chiyaSave)
    .values({ userId: id, progress: next, savedAt: now })
    .onConflictDoUpdate({ target: chiyaSave.userId, set: { progress: next, savedAt: now } });
  return Response.json({ ok: true });
}

/** Start over: forget the saved shop. */
export async function DELETE() {
  const id = await userId();
  if (!id) return Response.json({ error: "Sign in to save on your account." }, { status: 401 });
  await db.delete(chiyaSave).where(eq(chiyaSave.userId, id));
  return Response.json({ ok: true });
}

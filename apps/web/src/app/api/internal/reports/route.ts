// POST /api/internal/reports: the game server saves a player report here.
// Only the game server may call it (Bearer KHELGHAR_INTERNAL_SECRET); the
// account ids in the body come from seat tickets the game server checked.
import { inArray } from "drizzle-orm";
import { db } from "@khelghar/platform/db";
import { playerReport, user } from "@khelghar/platform/db/schema";
import { isInternalRequest } from "@khelghar/platform/internal";

const str = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const id = (x: unknown) => {
  const s = str(x, 64);
  return s || null;
};

export async function POST(req: Request) {
  if (!isInternalRequest(req)) return Response.json({ error: "Not allowed" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }

  const report = {
    game: str(body.game, 40),
    roomCode: str(body.code, 20),
    mode: str(body.mode, 10) || "private",
    reporterName: str(body.reporterName, 40) || null,
    reporterUserId: id(body.reporterUserId),
    reportedName: str(body.name, 40),
    reportedUserId: id(body.reportedUserId),
    reason: str(body.reason, 300),
  };
  if (!report.game || !report.roomCode || !report.reportedName) {
    return Response.json({ error: "game, code and name are required" }, { status: 400 });
  }

  // An account may have been deleted since the ticket was signed.
  const ids = [report.reporterUserId, report.reportedUserId].filter((x): x is string => !!x);
  if (ids.length) {
    const found = new Set(
      (await db.select({ id: user.id }).from(user).where(inArray(user.id, ids))).map((r) => r.id),
    );
    if (report.reporterUserId && !found.has(report.reporterUserId)) report.reporterUserId = null;
    if (report.reportedUserId && !found.has(report.reportedUserId)) report.reportedUserId = null;
  }

  const [row] = await db.insert(playerReport).values(report).returning({ id: playerReport.id });
  return Response.json({ id: row?.id }, { status: 201 });
}

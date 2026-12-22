// GET /api/players/<id>: the short version of a player, for the side panel.
import { db } from "@khelghar/platform/db";
import { playerReport, session, user } from "@khelghar/platform/db/schema";
import { canActOn, roleOf } from "@khelghar/platform/permissions";
import { count, desc, eq } from "drizzle-orm";
import { banActive } from "@/lib/players";
import { staffApi } from "@/lib/staff";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return staffApi({ user: ["get"] }, async (staff) => {
    const [p] = await db.select().from(user).where(eq(user.id, id));
    if (!p) return null;
    const [[seen], [total], reports] = await Promise.all([
      db
        .select({ at: session.updatedAt })
        .from(session)
        .where(eq(session.userId, id))
        .orderBy(desc(session.updatedAt))
        .limit(1),
      db.select({ n: count() }).from(playerReport).where(eq(playerReport.reportedUserId, id)),
      db
        .select({
          id: playerReport.id,
          game: playerReport.game,
          reason: playerReport.reason,
          status: playerReport.status,
          createdAt: playerReport.createdAt,
        })
        .from(playerReport)
        .where(eq(playerReport.reportedUserId, id))
        .orderBy(desc(playerReport.createdAt))
        .limit(5),
    ]);
    const banned = banActive(p);
    return {
      id: p.id,
      name: p.name,
      email: p.email,
      role: roleOf(p.role),
      createdAt: p.createdAt,
      lastSeen: seen?.at ?? null,
      banned,
      banReason: banned ? p.banReason : null,
      banExpires: banned ? p.banExpires : null,
      reportCount: total?.n ?? 0,
      reports,
      mayAct: canActOn(staff, p),
    };
  });
}

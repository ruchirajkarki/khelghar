import "server-only";
import { db } from "@khelghar/platform/db";
import { adminAudit, user } from "@khelghar/platform/db/schema";
import { aliasedTable, and, count, desc, eq, like } from "drizzle-orm";

export interface ActivityRow {
  id: number;
  action: string;
  detail: string;
  createdAt: Date;
  actorId: string | null;
  actorName: string | null;
  targetId: string | null;
  targetName: string | null;
}

/** The staff log, newest first. */
export async function readActivity({
  limit,
  offset = 0,
  kind,
  actorId,
  targetId,
}: {
  limit: number;
  offset?: number;
  /** The part before the dot: "user", "report", "game"... */
  kind?: string;
  actorId?: string;
  targetId?: string;
}): Promise<{ rows: ActivityRow[]; total: number }> {
  const actor = aliasedTable(user, "actor");
  const target = aliasedTable(user, "target");
  const where = and(
    kind ? like(adminAudit.action, `${kind}.%`) : undefined,
    actorId ? eq(adminAudit.actorId, actorId) : undefined,
    targetId ? eq(adminAudit.targetUserId, targetId) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: adminAudit.id,
        action: adminAudit.action,
        detail: adminAudit.detail,
        createdAt: adminAudit.createdAt,
        actorId: adminAudit.actorId,
        actorName: actor.name,
        targetId: adminAudit.targetUserId,
        targetName: target.name,
      })
      .from(adminAudit)
      .leftJoin(actor, eq(actor.id, adminAudit.actorId))
      .leftJoin(target, eq(target.id, adminAudit.targetUserId))
      .where(where)
      .orderBy(desc(adminAudit.createdAt), desc(adminAudit.id))
      .limit(limit)
      .offset(offset),
    db.select({ n: count() }).from(adminAudit).where(where),
  ]);
  return { rows, total: total?.n ?? 0 };
}

import "server-only";
import { db } from "@khelghar/platform/db";
import { playerReport, type ReportStatus, session, user } from "@khelghar/platform/db/schema";
import { and, count, desc, eq, isNull, ne } from "drizzle-orm";
import { readActivity } from "./activity";

const HISTORY = 20;
/** Postgres refuses ids past this, and a made-up address can hold any number. */
const MAX_ID = 2_147_483_647;

export async function readReportCounts(): Promise<Record<ReportStatus, number>> {
  const rows = await db
    .select({ status: playerReport.status, n: count() })
    .from(playerReport)
    .groupBy(playerReport.status);
  const n = (s: ReportStatus) => rows.find((r) => r.status === s)?.n ?? 0;
  return { open: n("open"), resolved: n("resolved"), dismissed: n("dismissed") };
}

/** One report with what a moderator needs to judge it. Null when there is no such report. */
export async function readReport(id: number) {
  if (!Number.isInteger(id) || id < 1 || id > MAX_ID) return null;
  const [r] = await db.select().from(playerReport).where(eq(playerReport.id, id));
  if (!r) return null;

  const person = async (userId: string | null) =>
    userId ? ((await db.select().from(user).where(eq(user.id, userId)))[0] ?? null) : null;
  // A guest has no account, only the name they used.
  const samePerson = r.reportedUserId
    ? eq(playerReport.reportedUserId, r.reportedUserId)
    : and(isNull(playerReport.reportedUserId), eq(playerReport.reportedName, r.reportedName));

  const [reported, reporter, resolver, [seen], others, filed, staffActions] = await Promise.all([
    person(r.reportedUserId),
    person(r.reporterUserId),
    person(r.resolvedBy),
    r.reportedUserId
      ? db
          .select({ at: session.updatedAt })
          .from(session)
          .where(eq(session.userId, r.reportedUserId))
          .orderBy(desc(session.updatedAt))
          .limit(1)
      : [],
    db
      .select()
      .from(playerReport)
      .where(and(samePerson, ne(playerReport.id, id)))
      .orderBy(desc(playerReport.createdAt))
      .limit(HISTORY),
    r.reporterUserId
      ? db
          .select({ status: playerReport.status, n: count() })
          .from(playerReport)
          .where(eq(playerReport.reporterUserId, r.reporterUserId))
          .groupBy(playerReport.status)
      : [],
    r.reportedUserId
      ? readActivity({ targetId: r.reportedUserId, kind: "user", limit: HISTORY })
      : null,
  ]);
  return {
    r,
    reported,
    reporter,
    resolverName: resolver?.name ?? null,
    lastSeen: seen?.at ?? null,
    /** Other reports about the same account, or about a guest with the same name. */
    others,
    /** How many reports the reporter has sent, and how many were dismissed. */
    filed: {
      total: filed.reduce((sum, f) => sum + f.n, 0),
      dismissed: filed.find((f) => f.status === "dismissed")?.n ?? 0,
    },
    /** Bans, lifted bans and role changes. */
    staffActions: staffActions?.rows ?? [],
  };
}
export type ReportDetail = NonNullable<Awaited<ReturnType<typeof readReport>>>;

import "server-only";
/** Play counts. What counts as a play: docs/admin.md ("Play counts"). */
import { db } from "@khelghar/platform/db";
import { gamePlay } from "@khelghar/platform/db/schema";
import { and, count, eq, gte, sql } from "drizzle-orm";
import { daysAgo, fillDays } from "./days";

const playDay = sql<string>`to_char(${gamePlay.createdAt} at time zone 'Asia/Kathmandu', 'YYYY-MM-DD')`;

/** Plays per game over the last days, by slug. Games nobody played are left out. */
export async function readPlaysByGame(days: number): Promise<Record<string, number>> {
  const rows = await db
    .select({ slug: gamePlay.slug, n: count() })
    .from(gamePlay)
    .where(gte(gamePlay.createdAt, daysAgo(days)))
    .groupBy(gamePlay.slug);
  return Object.fromEntries(rows.map((r) => [r.slug, r.n]));
}

export async function readPlaysPerDay(days: number, slug?: string) {
  const rows = await db
    .select({ day: playDay, n: count() })
    .from(gamePlay)
    .where(and(gte(gamePlay.createdAt, daysAgo(days)), slug ? eq(gamePlay.slug, slug) : undefined))
    .groupBy(playDay);
  return fillDays(rows, days);
}

export async function readGamePlays(slug: string, days: number) {
  const [perDay, [all], ways] = await Promise.all([
    readPlaysPerDay(days, slug),
    db
      .select({
        n: count(),
        last: sql<Date | null>`max(${gamePlay.createdAt})`.mapWith(gamePlay.createdAt),
      })
      .from(gamePlay)
      .where(eq(gamePlay.slug, slug)),
    db
      .select({
        place: gamePlay.place,
        mode: gamePlay.mode,
        n: count(),
        people: sql<number | null>`avg(${gamePlay.people})::float`,
      })
      .from(gamePlay)
      .where(and(eq(gamePlay.slug, slug), gte(gamePlay.createdAt, daysAgo(days))))
      .groupBy(gamePlay.place, gamePlay.mode)
      .orderBy(sql`count(*) desc`),
  ]);
  return { perDay, total: all?.n ?? 0, last: all?.last ?? null, ways };
}
export type GamePlaysData = Awaited<ReturnType<typeof readGamePlays>>;

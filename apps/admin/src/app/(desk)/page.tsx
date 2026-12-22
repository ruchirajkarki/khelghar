import { db } from "@khelghar/platform/db";
import { playerReport, session, user } from "@khelghar/platform/db/schema";
import { count, countDistinct, gte, sql } from "drizzle-orm";
import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { PageHead, Section } from "@/components/bits";
import { readActivity } from "@/lib/activity";
import { requireStaff } from "@/lib/staff";
import { ControlRoom } from "./control-room";
import { DayBars } from "./day-bars";

export const metadata = { title: "Control room" };

const DAYS = 14;

/** Day keys (Kathmandu time) for the last n days, oldest first. */
function lastDays(n: number) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" });
  return Array.from({ length: n }, (_, i) =>
    fmt.format(new Date(Date.now() - (n - 1 - i) * 86_400_000)),
  );
}

export default async function ControlRoomPage() {
  await requireStaff({ stats: ["view"] });
  const since = (days: number) => new Date(Date.now() - days * 86_400_000);
  // Kathmandu days. Account times are stored without a zone (they are UTC), so say so first.
  const signupDay = sql<string>`to_char(${user.createdAt} at time zone 'UTC' at time zone 'Asia/Kathmandu', 'YYYY-MM-DD')`;
  const reportDay = sql<string>`to_char(${playerReport.createdAt} at time zone 'Asia/Kathmandu', 'YYYY-MM-DD')`;
  const newest = sql<number>`count(*) filter (where ${gte(user.createdAt, since(7))})`.mapWith(
    Number,
  );

  const [[people], [active], signups, reports, activity] = await Promise.all([
    db
      .select({
        total: count(),
        fresh: newest,
        banned: sql<number>`count(*) filter (where ${user.banned})`.mapWith(Number),
        staff: sql<number>`count(*) filter (where ${user.role} in ('admin', 'moderator'))`.mapWith(
          Number,
        ),
      })
      .from(user),
    db
      .select({ n: countDistinct(session.userId) })
      .from(session)
      .where(gte(session.updatedAt, since(7))),
    db
      .select({ day: signupDay, n: count() })
      .from(user)
      .where(gte(user.createdAt, since(DAYS)))
      .groupBy(signupDay),
    db
      .select({ day: reportDay, n: count() })
      .from(playerReport)
      .where(gte(playerReport.createdAt, since(DAYS)))
      .groupBy(reportDay),
    readActivity({ limit: 6 }),
  ]);
  const days = lastDays(DAYS);
  const perDay = (rows: { day: string; n: number }[]) => {
    const by = new Map(rows.map((r) => [r.day, r.n]));
    return days.map((day) => ({ day, n: by.get(day) ?? 0 }));
  };

  return (
    <div className="space-y-10">
      <PageHead title="Control room" />
      <ControlRoom
        players={people?.total ?? 0}
        newPlayers={people?.fresh ?? 0}
        activePlayers={active?.n ?? 0}
        banned={people?.banned ?? 0}
        staffCount={people?.staff ?? 0}
      />
      <div className="grid gap-10 lg:grid-cols-2">
        <DayBars title="Sign-ups" days={perDay(signups)} />
        <DayBars title="Reports filed" days={perDay(reports)} tone="danger" />
      </div>
      <Section
        title="Latest staff activity"
        aside={
          <Link
            href="/activity"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            All activity
          </Link>
        }
      >
        <ActivityList rows={activity.rows} />
      </Section>
    </div>
  );
}

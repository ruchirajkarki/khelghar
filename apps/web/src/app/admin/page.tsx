import { and, count, countDistinct, eq, gte, sql } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { playerReport, session, user } from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { listLiveRooms } from "@/lib/internal";
import { ago, gameLabel } from "./_ui/format";

export const metadata = { title: "Overview" };

const DAYS = 14;

/** Day keys (Kathmandu time) for the last n days, oldest first. */
function lastDays(n: number) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" });
  return Array.from({ length: n }, (_, i) =>
    fmt.format(new Date(Date.now() - (n - 1 - i) * 86_400_000)),
  );
}

export default async function AdminOverview() {
  await requireStaff({ stats: ["view"] });
  const since = (days: number) => new Date(Date.now() - days * 86_400_000);
  const dayKey = (col: typeof user.createdAt | typeof playerReport.createdAt) =>
    sql<string>`to_char(${col} at time zone 'Asia/Kathmandu', 'YYYY-MM-DD')`;

  const [
    players,
    newPlayers,
    active,
    banned,
    staff,
    openReports,
    weekReports,
    signupRows,
    reportRows,
    rooms,
    latest,
  ] = await Promise.all([
    db.select({ n: count() }).from(user),
    db
      .select({ n: count() })
      .from(user)
      .where(gte(user.createdAt, since(7))),
    db
      .select({ n: countDistinct(session.userId) })
      .from(session)
      .where(gte(session.updatedAt, since(7))),
    db.select({ n: count() }).from(user).where(eq(user.banned, true)),
    db.select({ n: count() }).from(user).where(sql`${user.role} in ('admin', 'moderator')`),
    db.select({ n: count() }).from(playerReport).where(eq(playerReport.status, "open")),
    db
      .select({ n: count() })
      .from(playerReport)
      .where(gte(playerReport.createdAt, since(7))),
    db
      .select({ day: dayKey(user.createdAt), n: count() })
      .from(user)
      .where(gte(user.createdAt, since(DAYS)))
      .groupBy(dayKey(user.createdAt)),
    db
      .select({ day: dayKey(playerReport.createdAt), n: count() })
      .from(playerReport)
      .where(gte(playerReport.createdAt, since(DAYS)))
      .groupBy(dayKey(playerReport.createdAt)),
    listLiveRooms(),
    db
      .select({
        id: playerReport.id,
        game: playerReport.game,
        reportedName: playerReport.reportedName,
        reason: playerReport.reason,
        createdAt: playerReport.createdAt,
      })
      .from(playerReport)
      .where(and(eq(playerReport.status, "open")))
      .orderBy(sql`${playerReport.createdAt} desc`)
      .limit(5),
  ]);

  const days = lastDays(DAYS);
  const signups = new Map(signupRows.map((r) => [r.day, r.n]));
  const reports = new Map(reportRows.map((r) => [r.day, r.n]));
  const seated = rooms.ok ? rooms.rooms.reduce((s, r) => s + r.players.length, 0) : 0;

  const figures: { label: string; value: string; note?: string; href?: string }[] = [
    {
      label: "Players",
      value: String(players[0]?.n ?? 0),
      note: `${newPlayers[0]?.n ?? 0} new this week`,
      href: "/admin/players",
    },
    {
      label: "Active this week",
      value: String(active[0]?.n ?? 0),
      note: "accounts with a session",
    },
    {
      label: "Open reports",
      value: String(openReports[0]?.n ?? 0),
      note: `${weekReports[0]?.n ?? 0} filed this week`,
      href: "/admin/reports",
    },
    {
      label: "Live rooms",
      value: rooms.ok ? String(rooms.rooms.length) : "—",
      note: rooms.ok ? `${seated} people seated` : "game server not linked",
      href: "/admin/rooms",
    },
    { label: "Banned", value: String(banned[0]?.n ?? 0), href: "/admin/players?status=banned" },
    {
      label: "Staff",
      value: String(staff[0]?.n ?? 0),
      note: "admins and moderators",
      href: "/admin/players?role=staff",
    },
  ];

  return (
    <div className="mt-8 space-y-12">
      <section aria-label="Figures">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
          {figures.map((f) => (
            <div key={f.label} className="border-t border-line pt-3">
              <dt className="text-sm text-muted">{f.label}</dt>
              <dd className="mt-1 font-heading text-3xl tabular-nums">
                {f.href ? (
                  <Link href={f.href} className="hover:text-accent">
                    {f.value}
                  </Link>
                ) : (
                  f.value
                )}
              </dd>
              {f.note && <dd className="mt-0.5 text-xs text-muted">{f.note}</dd>}
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-12 lg:grid-cols-2">
        <DayBars title="Sign-ups" days={days} values={signups} />
        <DayBars title="Reports filed" days={days} values={reports} tone="danger" />
      </div>

      <section aria-labelledby="latest-reports">
        <div className="flex items-baseline justify-between">
          <h2 id="latest-reports" className="text-2xl">
            Waiting for a moderator
          </h2>
          <Link
            href="/admin/reports"
            className="text-sm text-muted underline underline-offset-4 hover:text-fg"
          >
            All reports
          </Link>
        </div>
        {latest.length === 0 ? (
          <p className="mt-3 text-muted">No open reports.</p>
        ) : (
          <ul className="mt-3 border-t border-line">
            {latest.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line py-3"
              >
                <span className="font-semibold">{r.reportedName}</span>
                <span className="text-sm text-muted">{gameLabel(r.game)}</span>
                <span className="min-w-0 flex-1 truncate text-sm">
                  {r.reason || "No reason given"}
                </span>
                <span className="text-sm text-muted">{ago(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm text-muted">
        Plays per game aren't counted yet: finished games aren't saved anywhere. That comes with
        points and match history.
      </p>
    </div>
  );
}

/** Daily counts as plain columns; each one labelled for screen readers. */
function DayBars({
  title,
  days,
  values,
  tone = "accent",
}: {
  title: string;
  days: string[];
  values: Map<string, number>;
  tone?: "accent" | "danger";
}) {
  const max = Math.max(1, ...days.map((d) => values.get(d) ?? 0));
  const total = days.reduce((s, d) => s + (values.get(d) ?? 0), 0);
  const short = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <section aria-label={`${title}, last ${days.length} days`}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl">{title}</h2>
        <p className="text-sm text-muted">
          <span className="tabular-nums text-fg">{total}</span> in {days.length} days
        </p>
      </div>
      <ol className="mt-4 flex h-32 items-end gap-1 border-b border-line">
        {days.map((d) => {
          const v = values.get(d) ?? 0;
          return (
            <li
              key={d}
              className="group relative flex h-full flex-1 items-end"
              aria-label={`${short(d)}: ${v}`}
            >
              <div
                className={`w-full rounded-t-[2px] ${tone === "danger" ? "bg-danger/70" : "bg-accent"} ${v === 0 ? "opacity-0" : ""}`}
                style={{ height: `${(v / max) * 100}%`, minHeight: v ? 3 : 0 }}
              />
              <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-[3px] bg-fg px-1.5 py-0.5 text-xs text-bg group-hover:block">
                {short(d)}: {v}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>{short(days[0]!)}</span>
        <span>today</span>
      </div>
    </section>
  );
}

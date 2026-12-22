import { db } from "@khelghar/platform/db";
import {
  playerReport,
  REPORT_STATUSES,
  type ReportStatus,
  user,
} from "@khelghar/platform/db/schema";
import { aliasedTable, count, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Ago } from "@/components/ago";
import { Empty, PageHead } from "@/components/bits";
import { FilterLinks, Pager, withParams } from "@/components/filters";
import { HandleReport } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { gameLabel, REPORT_STATUS, tableMode } from "@/lib/format";
import { reopenReport } from "@/lib/player-actions";
import { requireStaff } from "@/lib/staff";

export const metadata = { title: "Reports" };

const PAGE = 25;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  await requireStaff({ report: ["list"] });
  const sp = await searchParams;
  const status: ReportStatus = REPORT_STATUSES.includes(sp.status as ReportStatus)
    ? (sp.status as ReportStatus)
    : "open";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const href = (s: ReportStatus, p?: number) =>
    withParams("/reports", { status: s === "open" ? undefined : s, page: p });

  const reported = aliasedTable(user, "reported");
  const reporter = aliasedTable(user, "reporter");
  const resolver = aliasedTable(user, "resolver");
  const [rows, counts] = await Promise.all([
    db
      .select({
        r: playerReport,
        reportedAccount: reported.name,
        reportedBanned: reported.banned,
        reporterAccount: reporter.name,
        resolverName: resolver.name,
      })
      .from(playerReport)
      .leftJoin(reported, eq(reported.id, playerReport.reportedUserId))
      .leftJoin(reporter, eq(reporter.id, playerReport.reporterUserId))
      .leftJoin(resolver, eq(resolver.id, playerReport.resolvedBy))
      .where(eq(playerReport.status, status))
      .orderBy(status === "open" ? playerReport.createdAt : desc(playerReport.resolvedAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE),
    db
      .select({ status: playerReport.status, n: count() })
      .from(playerReport)
      .groupBy(playerReport.status),
  ]);
  const n = (s: ReportStatus) => counts.find((c) => c.status === s)?.n ?? 0;

  return (
    <div>
      <PageHead title="Reports">
        Players report each other from the voice panel at a table. A report is linked to an account
        when that player was signed in; guests only have the name they used.
        {status === "open" && " Oldest first."}
      </PageHead>
      <div className="mt-6">
        <FilterLinks
          label="Filter reports"
          current={status}
          options={REPORT_STATUSES.map((s) => ({
            id: s,
            label: REPORT_STATUS[s],
            count: n(s),
            href: href(s),
          }))}
        />
      </div>

      {rows.length === 0 ? (
        <Empty>
          {status === "open" ? "Nothing waiting. Every report has been looked at." : "None yet."}
        </Empty>
      ) : (
        <ol className="mt-4 border-t">
          {rows.map(({ r, reportedAccount, reportedBanned, reporterAccount, resolverName }) => (
            <li key={r.id} className="grid gap-4 border-b py-5 lg:grid-cols-[1fr_20rem]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h2 className="text-lg font-semibold">
                    {r.reportedUserId ? (
                      <Link
                        href={`/players/${r.reportedUserId}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {r.reportedName}
                      </Link>
                    ) : (
                      r.reportedName
                    )}
                  </h2>
                  <span className="text-sm text-muted-foreground">
                    {r.reportedUserId ? `account ${reportedAccount}` : "guest, no account"}
                    {reportedBanned && <span className="text-destructive">, banned</span>}
                  </span>
                </div>
                <p className="mt-1.5">
                  {r.reason || <span className="text-muted-foreground">No reason given.</span>}
                </p>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  #{r.id}, {gameLabel(r.game)}, {tableMode(r.mode).toLowerCase()}{" "}
                  <span className="font-mono">{r.roomCode}</span>, reported by{" "}
                  {r.reporterUserId ? (
                    <Link href={`/players/${r.reporterUserId}`} className="underline">
                      {r.reporterName ?? reporterAccount}
                    </Link>
                  ) : (
                    (r.reporterName ?? "a guest")
                  )}{" "}
                  <Ago at={r.createdAt} />
                </p>
                {r.status !== "open" && (
                  <p className="mt-2 text-sm">
                    {REPORT_STATUS[r.status]} by {resolverName ?? "a deleted account"}{" "}
                    <Ago at={r.resolvedAt} />
                    {r.resolution && <span className="block">{r.resolution}</span>}
                  </p>
                )}
              </div>
              {r.status === "open" ? (
                <div className="space-y-2">
                  <HandleReport id={r.id} />
                  {r.reportedUserId && !reportedBanned && (
                    <Button asChild variant="outline">
                      <Link href={`/players/${r.reportedUserId}?report=${r.id}#ban`}>
                        Ban {r.reportedName}…
                      </Link>
                    </Button>
                  )}
                </div>
              ) : (
                <ActionForm action={reopenReport} hidden={{ reportId: r.id }} submit="Reopen" />
              )}
            </li>
          ))}
        </ol>
      )}
      <Pager page={page} pages={Math.ceil(n(status) / PAGE)} href={(p) => href(status, p)} />
    </div>
  );
}

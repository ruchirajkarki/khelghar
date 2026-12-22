import { db } from "@khelghar/platform/db";
import {
  playerReport,
  REPORT_STATUSES,
  type ReportStatus,
  user,
} from "@khelghar/platform/db/schema";
import { cn } from "cn";
import { asc, desc, eq } from "drizzle-orm";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { Ago } from "@/components/ago";
import { Empty, PageHead } from "@/components/bits";
import { FilterLinks, Pager, withParams } from "@/components/filters";
import { gameLabel, REPORT_STATUS } from "@/lib/format";
import { banActive } from "@/lib/players";
import { readReport, readReportCounts } from "@/lib/reports";
import { requireStaff } from "@/lib/staff";
import { KeepFresh } from "./inbox-parts";
import { ReportView } from "./report-view";

export const metadata = { title: "Reports" };

const PAGE = 25;

/**
 * An inbox: the queue on the left, the chosen report on the right. Phones show
 * one at a time: the queue, or the report when the address names one.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; report?: string }>;
}) {
  const staff = await requireStaff({ report: ["list"] });
  const sp = await searchParams;
  const status: ReportStatus = REPORT_STATUSES.includes(sp.status as ReportStatus)
    ? (sp.status as ReportStatus)
    : "open";
  const counts = await readReportCounts();
  const pages = Math.max(1, Math.ceil(counts[status] / PAGE));
  // Closing the last report of the last page leaves the address on a page that's gone.
  const page = Math.min(pages, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const href = (s: ReportStatus, p?: number, report?: number) =>
    withParams("/reports", {
      status: s === "open" ? undefined : s,
      page: p && p > 1 ? p : undefined,
      report,
    });

  const rows = await db
    .select({
      id: playerReport.id,
      name: playerReport.reportedName,
      reason: playerReport.reason,
      game: playerReport.game,
      createdAt: playerReport.createdAt,
      banned: user.banned,
      banExpires: user.banExpires,
    })
    .from(playerReport)
    .leftJoin(user, eq(user.id, playerReport.reportedUserId))
    .where(eq(playerReport.status, status))
    .orderBy(
      ...(status === "open"
        ? [asc(playerReport.createdAt), asc(playerReport.id)]
        : [desc(playerReport.resolvedAt), desc(playerReport.id)]),
    )
    .limit(PAGE)
    .offset((page - 1) * PAGE);

  const asked = sp.report !== undefined;
  const chosen = asked ? Number(sp.report) : rows[0]?.id;
  const detail = chosen === undefined ? null : await readReport(chosen);
  const at = rows.findIndex((r) => r.id === chosen);
  const nextId = [rows[at + 1], rows[0]].find((r) => r && r.id !== chosen)?.id;

  return (
    <div>
      <KeepFresh pin={!asked && chosen !== undefined ? href(status, page, chosen) : undefined} />
      <div className={cn(asked && "max-lg:hidden")}>
        <PageHead title="Reports">
          Players report each other from the voice panel at a table.
          {status === "open" && " Oldest first."}
        </PageHead>
      </div>
      <div className="mt-6 grid gap-8 max-lg:mt-0 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className={cn("min-w-0 max-lg:mt-6", asked && "max-lg:hidden")}>
          <FilterLinks
            label="Filter reports"
            current={status}
            options={REPORT_STATUSES.map((s) => ({
              id: s,
              label: REPORT_STATUS[s],
              count: counts[s],
              href: href(s),
            }))}
          />
          {rows.length === 0 ? (
            <Empty>
              {status === "open" ? "Nothing waiting. Every report has been looked at." : "None yet."}
            </Empty>
          ) : (
            <nav aria-label="Reports" className="mt-3">
              <ol className="border-t">
                {rows.map((r) => (
                  <li key={r.id} className="border-b">
                    <Link
                      href={href(status, page, r.id)}
                      aria-current={r.id === chosen ? "true" : undefined}
                      className={cn(
                        "block px-3 py-2.5 text-sm hover:bg-accent",
                        r.id === chosen && "lg:bg-accent",
                      )}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="truncate font-medium">
                          {r.name}
                          {banActive(r) && (
                            <span className="font-normal text-destructive">, banned</span>
                          )}
                        </span>
                        <Ago at={r.createdAt} className="shrink-0 text-xs text-muted-foreground" />
                      </span>
                      <span className="mt-0.5 line-clamp-2 break-words">
                        {r.reason || <span className="text-muted-foreground">No reason given</span>}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {gameLabel(r.game)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <Pager
            page={page}
            pages={pages}
            href={(p) => href(status, p)}
            oldestFirst={status === "open"}
          />
        </div>

        <div className={cn("min-w-0 lg:border-l lg:pl-8", !asked && "max-lg:hidden")}>
          {asked && (
            <Link
              href={href(status, page)}
              className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground lg:hidden"
            >
              <ArrowLeftIcon className="size-4" aria-hidden />
              All reports
            </Link>
          )}
          {detail ? (
            <ReportView
              key={detail.r.id}
              detail={detail}
              staff={staff}
              next={href(status, page, nextId)}
            />
          ) : (
            asked && <Empty>There is no such report.</Empty>
          )}
        </div>
      </div>
    </div>
  );
}

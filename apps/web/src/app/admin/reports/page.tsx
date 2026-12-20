import { aliasedTable, count, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { lobbyUi } from "@/components/lobby/ui";
import { db } from "@/db";
import { playerReport, REPORT_STATUSES, type ReportStatus, user } from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { closeReport, reopenReport } from "../actions";
import { ActionForm } from "../_ui/action-form";
import { ago, fmtTime, gameLabel } from "../_ui/format";

export const metadata = { title: "Reports" };

const LABEL: Record<ReportStatus, string> = { open: "Open", resolved: "Handled", dismissed: "Dismissed" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaff({ report: ["list"] });
  const sp = await searchParams;
  const status: ReportStatus = REPORT_STATUSES.includes(sp.status as ReportStatus) ? (sp.status as ReportStatus) : "open";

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
      .limit(100),
    db.select({ status: playerReport.status, n: count() }).from(playerReport).groupBy(playerReport.status),
  ]);
  const n = Object.fromEntries(counts.map((c) => [c.status, c.n])) as Partial<Record<ReportStatus, number>>;

  return (
    <div className="mt-8">
      <nav className="flex flex-wrap gap-2" aria-label="Filter reports">
        {REPORT_STATUSES.map((s) => (
          <Link key={s} href={`/admin/reports${s === "open" ? "" : `?status=${s}`}`} className={lobbyUi.chip(status === s)} aria-current={status === s ? "true" : undefined}>
            {LABEL[s]} <span className="tabular-nums opacity-70">{n[s] ?? 0}</span>
          </Link>
        ))}
      </nav>
      <p className="mt-4 max-w-2xl text-sm text-muted">
        Players report each other from the voice panel at a table. A report is linked to an account
        when both players were signed in; guests only have the name they used at the table.
        {status === "open" && " Oldest first."}
      </p>

      {rows.length === 0 ? (
        <p className="mt-8">{status === "open" ? "Nothing waiting. Every report has been looked at." : "None yet."}</p>
      ) : (
        <ol className="mt-6 border-t border-line">
          {rows.map(({ r, reportedAccount, reportedBanned, reporterAccount, resolverName }) => (
            <li key={r.id} className="grid gap-4 border-b border-line py-5 lg:grid-cols-[1fr_22rem]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm text-muted">#{r.id}</span>
                  <h2 className="text-lg font-semibold">
                    {r.reportedUserId ? (
                      <Link href={`/admin/players/${r.reportedUserId}`} className="hover:text-accent">
                        {r.reportedName}
                      </Link>
                    ) : (
                      r.reportedName
                    )}
                  </h2>
                  {r.reportedUserId ? (
                    <span className="text-sm text-muted">
                      account {reportedAccount}
                      {reportedBanned ? <span className="text-danger">, banned</span> : null}
                    </span>
                  ) : (
                    <span className="text-sm text-muted">guest, no account</span>
                  )}
                </div>
                <p className="mt-2">{r.reason || <span className="text-muted">No reason given.</span>}</p>
                <p className="mt-2 text-sm text-muted">
                  {gameLabel(r.game)}, {r.mode === "quick" ? "quick play" : `${r.mode} table`} <span className="font-mono">{r.roomCode}</span>
                  {" · "}reported by{" "}
                  {r.reporterUserId ? (
                    <Link href={`/admin/players/${r.reporterUserId}`} className="underline underline-offset-2 hover:text-fg">
                      {r.reporterName ?? reporterAccount}
                    </Link>
                  ) : (
                    (r.reporterName ?? "a guest")
                  )}
                  {" · "}
                  <span title={fmtTime(r.createdAt)}>{ago(r.createdAt)}</span>
                </p>
                {r.status !== "open" && (
                  <p className="mt-2 text-sm">
                    <span className="text-muted">
                      {LABEL[r.status]} by {resolverName ?? "a deleted account"} {ago(r.resolvedAt)}
                      {r.resolution ? ": " : "."}
                    </span>
                    {r.resolution}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                {r.status === "open" ? (
                  <>
                    <ActionForm action={closeReport} hidden={{ reportId: r.id, status: "resolved" }} submit="Mark handled" submitClass={lobbyUi.quietButton} className="space-y-2">
                      <label htmlFor={`note-${r.id}`} className="sr-only">
                        What was done
                      </label>
                      <input id={`note-${r.id}`} name="note" maxLength={300} placeholder="What was done (optional)" className={`${lobbyUi.input} py-2 text-sm`} />
                    </ActionForm>
                    <div className="flex flex-wrap items-start gap-3">
                      {r.reportedUserId && !reportedBanned && (
                        <Link href={`/admin/players/${r.reportedUserId}?report=${r.id}#ban`} className={lobbyUi.quietButton}>
                          Ban {r.reportedName}…
                        </Link>
                      )}
                      <ActionForm action={closeReport} hidden={{ reportId: r.id, status: "dismissed" }} submit="Dismiss" submitClass="px-1 py-2 text-sm text-muted hover:text-fg" />
                    </div>
                  </>
                ) : (
                  <ActionForm action={reopenReport} hidden={{ reportId: r.id }} submit="Reopen" submitClass={lobbyUi.quietButton} />
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

import { can, canActOn } from "@khelghar/platform/permissions";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ActivityList } from "@/components/activity-list";
import { Ago } from "@/components/ago";
import { Empty, Section } from "@/components/bits";
import { fmtDate, fmtTime, gameLabel, REPORT_STATUS, tableMode } from "@/lib/format";
import { reopenReport } from "@/lib/player-actions";
import { banActive } from "@/lib/players";
import type { ReportDetail } from "@/lib/reports";
import type { Staff } from "@/lib/staff";
import { BanHere, HandleHere, TableStillOpen } from "./inbox-parts";

/** The open report: what happened and what to do on one side, the player's history on the other. */
export function ReportView({
  detail,
  staff,
  next,
}: {
  detail: ReportDetail;
  staff: Staff;
  /** Where to go once this one is closed. */
  next: string;
}) {
  const { r, reported, reporter, resolverName, lastSeen, others, filed, staffActions } = detail;
  const banned = reported ? banActive(reported) : false;
  const mayClose = can(staff.role, { report: ["resolve"] });
  const reporterName = r.reporterName ?? reporter?.name ?? "a guest";

  return (
    <article className="@container">
      <header>
        <h2 className="text-xl font-semibold tracking-tight">
          {reported ? (
            <Link href={`/players/${reported.id}`} className="underline-offset-4 hover:underline">
              {r.reportedName}
            </Link>
          ) : (
            r.reportedName
          )}
          {banned && <span className="text-base font-medium text-destructive">, banned</span>}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Report #{r.id}, {gameLabel(r.game)}, {tableMode(r.mode).toLowerCase()}{" "}
          <span className="font-mono">{r.roomCode}</span>, <Ago at={r.createdAt} />
        </p>
      </header>

      <div className="mt-5 grid gap-8 @2xl:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <div>
            <p className="break-words">
              {r.reason || <span className="text-muted-foreground">No reason given.</span>}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Reported by{" "}
              {reporter ? (
                <Link href={`/players/${reporter.id}`} className="text-foreground underline">
                  {reporterName}
                </Link>
              ) : (
                reporterName
              )}
              {filed.total > 1 &&
                `, who has sent ${filed.total} reports (${filed.dismissed} dismissed)`}
              .
            </p>
          </div>

          <TableStillOpen game={r.game} code={r.roomCode} />

          {r.status !== "open" ? (
            <Section title={REPORT_STATUS[r.status]}>
              <p className="py-3 text-sm">
                {r.resolution || "No note."}
                <span className="block text-muted-foreground">
                  {resolverName ?? "A deleted account"}, <Ago at={r.resolvedAt} />
                </span>
              </p>
              {mayClose && (
                <ActionForm action={reopenReport} hidden={{ reportId: r.id }} submit="Reopen" />
              )}
            </Section>
          ) : (
            <>
              {mayClose && (
                <Section title="Close the report">
                  <div className="pt-3">
                    <HandleHere id={r.id} next={next} />
                  </div>
                </Section>
              )}
              {reported && !banned && canActOn(staff, reported) && (
                <Section title={`Ban ${r.reportedName}`}>
                  <div className="pt-3">
                    <BanHere
                      userId={reported.id}
                      name={r.reportedName}
                      reportId={r.id}
                      next={next}
                    />
                  </div>
                </Section>
              )}
            </>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <Section title="Who they are">
            {reported ? (
              <dl className="grid grid-cols-2 gap-3 py-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Account</dt>
                  <dd className="break-words">{reported.name}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Joined</dt>
                  <dd>{fmtDate(reported.createdAt)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Last seen</dt>
                  <dd>{lastSeen ? <Ago at={lastSeen} /> : "never"}</dd>
                </div>
                {banned && (
                  <div>
                    <dt className="text-muted-foreground">Ban ends</dt>
                    <dd>{reported.banExpires ? fmtTime(reported.banExpires) : "when lifted"}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="py-3 text-sm text-muted-foreground">
                A guest, or an account that was deleted. There is nothing to ban; you can only close
                the table while it is open.
              </p>
            )}
          </Section>

          <Section title={reported ? "Other reports about them" : "Other reports with this name"}>
            {others.length === 0 ? (
              <Empty>None.</Empty>
            ) : (
              <>
                {!reported && (
                  <p className="pt-3 text-sm text-muted-foreground">
                    Anyone can use a guest name, so these may be about different people.
                  </p>
                )}
                <ul className="text-sm">
                  {others.map((o) => (
                    <li key={o.id} className="border-b py-2.5 break-words">
                      <Link
                        href={`/reports?report=${o.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {o.reason || "No reason given"}
                      </Link>
                      <span className="block text-muted-foreground">
                        <span className={o.status === "open" ? "text-destructive" : undefined}>
                          {REPORT_STATUS[o.status]}
                        </span>
                        , {gameLabel(o.game)}, <Ago at={o.createdAt} />
                      </span>
                      {o.resolution && (
                        <span className="block text-muted-foreground">Outcome: {o.resolution}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          {reported && (
            <Section title="Bans and role changes">
              <ActivityList rows={staffActions} hideTarget />
            </Section>
          )}
        </div>
      </div>
    </article>
  );
}

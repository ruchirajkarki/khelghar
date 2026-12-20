import { and, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import Link from "next/link";
import { lobbyUi } from "@/components/lobby/ui";
import { db } from "@/db";
import { playerReport, user } from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { ago, fmtDate, ROLE_LABEL } from "../_ui/format";

export const metadata = { title: "Players" };

const PAGE = 25;
const FILTERS = [
  { id: "all", label: "Everyone" },
  { id: "staff", label: "Staff" },
  { id: "banned", label: "Banned" },
  { id: "reported", label: "Reported" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; role?: string; page?: string }>;
}) {
  await requireStaff({ user: ["list"] });
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const filter: Filter =
    sp.role === "staff"
      ? "staff"
      : FILTERS.some((f) => f.id === sp.status)
        ? (sp.status as Filter)
        : "all";
  const page = Math.max(1, Number(sp.page) || 1);

  const openAgainst = db
    .select({ userId: playerReport.reportedUserId, n: count().as("n") })
    .from(playerReport)
    .where(eq(playerReport.status, "open"))
    .groupBy(playerReport.reportedUserId)
    .as("open_against");

  const where: SQL[] = [];
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(user.name, like), ilike(user.email, like), eq(user.id, q))!);
  }
  if (filter === "staff") where.push(sql`${user.role} in ('admin', 'moderator')`);
  if (filter === "banned") where.push(eq(user.banned, true));
  if (filter === "reported") where.push(sql`${openAgainst.n} > 0`);
  const cond = where.length ? and(...where) : undefined;

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        banned: user.banned,
        banExpires: user.banExpires,
        createdAt: user.createdAt,
        openReports: openAgainst.n,
      })
      .from(user)
      .leftJoin(openAgainst, eq(openAgainst.userId, user.id))
      .where(cond)
      .orderBy(desc(user.createdAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE),
    db
      .select({ n: count() })
      .from(user)
      .leftJoin(openAgainst, eq(openAgainst.userId, user.id))
      .where(cond),
  ]);
  const pages = Math.max(1, Math.ceil((total?.n ?? 0) / PAGE));
  const href = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = {
      q: q || undefined,
      status: filter === "all" || filter === "staff" ? undefined : filter,
      role: filter === "staff" ? "staff" : undefined,
      page: undefined,
      ...over,
    };
    for (const [k, v] of Object.entries(merged))
      if (v !== undefined && v !== "") p.set(k, String(v));
    const s = p.toString();
    return `/admin/players${s ? `?${s}` : ""}`;
  };

  return (
    <div className="mt-8">
      <search>
        <form className="flex max-w-xl gap-2">
          <label htmlFor="q" className="sr-only">
            Search players
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q}
            placeholder="Name, email or account id"
            className={lobbyUi.input}
          />
          {filter !== "all" && (
            <input type="hidden" name={filter === "staff" ? "role" : "status"} value={filter} />
          )}
          <button type="submit" className={lobbyUi.secondaryButton}>
            Search
          </button>
        </form>
      </search>

      <nav className="mt-4 flex flex-wrap gap-2" aria-label="Filter players">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={href({
              status: f.id === "all" || f.id === "staff" ? undefined : f.id,
              role: f.id === "staff" ? "staff" : undefined,
            })}
            className={lobbyUi.chip(filter === f.id)}
            aria-current={filter === f.id ? "true" : undefined}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      <p className="mt-6 text-sm text-muted">
        {total?.n ?? 0} {total?.n === 1 ? "account" : "accounts"}
        {q && <> matching &ldquo;{q}&rdquo;</>}
      </p>

      {rows.length === 0 ? (
        <p className="mt-4">Nobody here.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-4 font-medium">Player</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 font-medium">Open reports</th>
                <th className="py-2 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="py-3 pr-4">
                    <Link
                      href={`/admin/players/${r.id}`}
                      className="font-semibold hover:text-accent"
                    >
                      {r.name}
                    </Link>
                    <div className="text-muted">{r.email}</div>
                  </td>
                  <td className="py-3 pr-4">{ROLE_LABEL[r.role ?? "user"] ?? r.role}</td>
                  <td className="py-3 pr-4">
                    {r.banned ? (
                      <span className="text-danger">
                        Banned{r.banExpires ? ` until ${fmtDate(r.banExpires)}` : ""}
                      </span>
                    ) : (
                      <span className="text-muted">Active</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 tabular-nums">
                    {r.openReports ? (
                      <span className="text-danger">{r.openReports}</span>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </td>
                  <td className="py-3 text-muted" title={fmtDate(r.createdAt)}>
                    {ago(r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-6 flex items-center gap-4 text-sm" aria-label="Pages">
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className={lobbyUi.quietButton}>
              Newer
            </Link>
          ) : null}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={href({ page: page + 1 })} className={lobbyUi.quietButton}>
              Older
            </Link>
          ) : null}
        </nav>
      )}
    </div>
  );
}

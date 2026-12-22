import { db } from "@khelghar/platform/db";
import { playerReport, user } from "@khelghar/platform/db/schema";
import { and, asc, count, desc, eq, gt, inArray } from "drizzle-orm";
import Link from "next/link";
import { Ago } from "@/components/ago";
import { Empty, PageHead } from "@/components/bits";
import { FilterLinks, Pager, withParams } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtDate, plural, ROLE_LABEL } from "@/lib/format";
import { banActive, matchPlayer } from "@/lib/players";
import { requireStaff } from "@/lib/staff";

export const metadata = { title: "Players" };

const PAGE = 25;
const FILTERS = [
  { id: "all", label: "Everyone" },
  { id: "staff", label: "Staff" },
  { id: "banned", label: "Banned" },
  { id: "reported", label: "Reported" },
];
const SORTS = {
  newest: { label: "Newest first", by: desc(user.createdAt) },
  oldest: { label: "Oldest first", by: asc(user.createdAt) },
  name: { label: "By name", by: asc(user.name) },
};
type Sort = keyof typeof SORTS;

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; show?: string; sort?: string; page?: string }>;
}) {
  await requireStaff({ user: ["list"] });
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const show = FILTERS.some((f) => f.id === sp.show) ? (sp.show as string) : "all";
  const sort: Sort = sp.sort && Object.hasOwn(SORTS, sp.sort) ? (sp.sort as Sort) : "newest";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const openAgainst = db
    .select({ userId: playerReport.reportedUserId, n: count().as("n") })
    .from(playerReport)
    .where(eq(playerReport.status, "open"))
    .groupBy(playerReport.reportedUserId)
    .as("open_against");
  const where = and(
    q ? matchPlayer(q) : undefined,
    show === "staff" ? inArray(user.role, ["admin", "moderator"]) : undefined,
    show === "banned" ? eq(user.banned, true) : undefined,
    show === "reported" ? gt(openAgainst.n, 0) : undefined,
  );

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
      .where(where)
      .orderBy(SORTS[sort].by, asc(user.id))
      .limit(PAGE)
      .offset((page - 1) * PAGE),
    db
      .select({ n: count() })
      .from(user)
      .leftJoin(openAgainst, eq(openAgainst.userId, user.id))
      .where(where),
  ]);
  const found = total?.n ?? 0;
  const href = (over: { show?: string; sort?: string; page?: number }) =>
    withParams("/players", {
      q,
      show: (over.show ?? show) === "all" ? undefined : (over.show ?? show),
      sort: (over.sort ?? sort) === "newest" ? undefined : (over.sort ?? sort),
      page: over.page,
    });
  const status = (r: (typeof rows)[number]) =>
    banActive(r) ? (
      <span className="text-destructive">
        Banned{r.banExpires ? ` until ${fmtDate(r.banExpires)}` : ""}
      </span>
    ) : (
      <span className="text-muted-foreground">Active</span>
    );

  return (
    <div>
      <PageHead title="Players" />
      <search className="mt-6 block">
        <form className="flex max-w-md gap-2">
          <Input
            key={q}
            type="search"
            name="q"
            defaultValue={q}
            aria-label="Search players"
            placeholder="Name, email or account id"
          />
          {show !== "all" && <input type="hidden" name="show" value={show} />}
          {sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </search>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <FilterLinks
          label="Filter players"
          current={show}
          options={FILTERS.map((f) => ({ ...f, href: href({ show: f.id }) }))}
        />
        <FilterLinks
          label="Sort players"
          current={sort}
          options={Object.entries(SORTS).map(([id, s]) => ({
            id,
            label: s.label,
            href: href({ sort: id }),
          }))}
        />
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        {plural(found, "account")}
        {q && <> matching “{q}”</>}
      </p>

      {rows.length === 0 ? (
        <Empty>Nobody here.</Empty>
      ) : (
        <>
          <ul className="mt-2 border-t md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="border-b">
                <Link href={`/players/${r.id}`} className="block py-3">
                  <span className="flex justify-between gap-3">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-sm">{status(r)}</span>
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">{r.email}</span>
                  <span className="text-sm text-muted-foreground">
                    {ROLE_LABEL[r.role ?? "user"]}, joined <Ago at={r.createdAt} />
                    {r.openReports ? (
                      <span className="text-destructive">
                        , {plural(r.openReports, "open report")}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-2 hidden md:block">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {["Player", "Role", "Status", "Open reports", "Joined"].map((h) => (
                    <TableHead key={h} className="text-muted-foreground">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link
                        href={`/players/${r.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {r.name}
                      </Link>
                      <div className="text-muted-foreground">{r.email}</div>
                    </TableCell>
                    <TableCell>{ROLE_LABEL[r.role ?? "user"] ?? r.role}</TableCell>
                    <TableCell>{status(r)}</TableCell>
                    <TableCell className="tabular-nums">
                      <span
                        className={r.openReports ? "text-destructive" : "text-muted-foreground"}
                      >
                        {r.openReports ?? 0}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Ago at={r.createdAt} className="text-muted-foreground" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      <Pager page={page} pages={Math.ceil(found / PAGE)} href={(p) => href({ page: p })} />
    </div>
  );
}

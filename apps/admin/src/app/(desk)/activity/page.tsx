import { db } from "@khelghar/platform/db";
import { user } from "@khelghar/platform/db/schema";
import { asc, inArray } from "drizzle-orm";
import { ActivityList } from "@/components/activity-list";
import { PageHead, selectClass } from "@/components/bits";
import { FilterLinks, Pager, withParams } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { readActivity } from "@/lib/activity";
import { requireStaff } from "@/lib/staff";

export const metadata = { title: "Staff activity" };

const PAGE = 50;
const KINDS = [
  { id: "", label: "Everything" },
  { id: "user", label: "Bans and roles" },
  { id: "session", label: "Sign-outs" },
  { id: "report", label: "Reports" },
  { id: "room", label: "Rooms" },
  { id: "game", label: "Games" },
  { id: "group", label: "Groups" },
];

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; by?: string; page?: string }>;
}) {
  await requireStaff({ stats: ["view"] });
  const sp = await searchParams;
  const kind = KINDS.some((k) => k.id === sp.kind) ? (sp.kind ?? "") : "";
  const by = (sp.by ?? "").slice(0, 64);
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const [{ rows, total }, staff] = await Promise.all([
    readActivity({
      limit: PAGE,
      offset: (page - 1) * PAGE,
      kind: kind || undefined,
      actorId: by || undefined,
    }),
    db
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(inArray(user.role, ["admin", "moderator"]))
      .orderBy(asc(user.name)),
  ]);

  return (
    <div>
      <PageHead title="Staff activity">
        Every ban, role change, handled report, closed room and game setting, with who did it.
      </PageHead>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <FilterLinks
          label="Filter activity"
          current={kind}
          options={KINDS.map((k) => ({
            ...k,
            href: withParams("/activity", { kind: k.id, by }),
          }))}
        />
        <form className="flex items-center gap-2">
          {kind && <input type="hidden" name="kind" value={kind} />}
          <label htmlFor="by" className="sr-only">
            Done by
          </label>
          <select key={by} id="by" name="by" defaultValue={by} className={selectClass}>
            <option value="">By anyone</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                By {s.name}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline">
            Show
          </Button>
        </form>
      </div>
      <div className="mt-4 border-t">
        <ActivityList rows={rows} />
      </div>
      <Pager
        page={page}
        pages={Math.ceil(total / PAGE)}
        href={(p) => withParams("/activity", { kind, by, page: p })}
      />
    </div>
  );
}

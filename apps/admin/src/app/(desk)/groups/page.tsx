import { db } from "@khelghar/platform/db";
import { gameGroupAccess, playerGroup, playerGroupMember } from "@khelghar/platform/db/schema";
import { can } from "@khelghar/platform/permissions";
import { asc, count } from "drizzle-orm";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Empty, labelClass, PageHead, Section } from "@/components/bits";
import { Input } from "@/components/ui/input";
import { plural } from "@/lib/format";
import { createGroup } from "@/lib/game-actions";
import { gameName } from "@/lib/managed-games";
import { requireStaff } from "@/lib/staff";

export const metadata = { title: "Groups" };

export default async function GroupsPage() {
  const staff = await requireStaff({ game: ["block"] });
  const [groups, members, grants] = await Promise.all([
    db.select().from(playerGroup).orderBy(asc(playerGroup.name)),
    db
      .select({ id: playerGroupMember.groupId, n: count() })
      .from(playerGroupMember)
      .groupBy(playerGroupMember.groupId),
    db.select().from(gameGroupAccess),
  ]);
  const memberCount = new Map(members.map((m) => [m.id, m.n]));

  return (
    <div className="space-y-10">
      <div>
        <PageHead title="Groups">
          Groups of players, like beta testers. A game set to “Chosen groups” opens only to the
          groups you pick on its page.
        </PageHead>
        {groups.length === 0 ? (
          <Empty>No groups yet.</Empty>
        ) : (
          <ul className="mt-6 border-t">
            {groups.map((g) => {
              const games = grants.filter((x) => x.groupId === g.id).map((x) => gameName(x.slug));
              return (
                <li key={g.id} className="grid gap-1 border-b py-3 sm:grid-cols-[1fr_7rem_1fr]">
                  <span>
                    <Link
                      href={`/groups/${g.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {g.name}
                    </Link>
                    {g.description && (
                      <span className="block text-sm text-muted-foreground">{g.description}</span>
                    )}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {plural(memberCount.get(g.id) ?? 0, "player")}
                  </span>
                  <span className="text-sm">
                    {games.length ? (
                      `Unlocks ${games.join(", ")}`
                    ) : (
                      <span className="text-muted-foreground">Unlocks no games yet</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {can(staff.role, { group: ["manage"] }) ? (
        <Section title="New group" className="max-w-xl">
          <ActionForm action={createGroup} submit="Create group" className="space-y-3 pt-4">
            <div>
              <label htmlFor="name" className={labelClass}>
                Name
              </label>
              <Input
                id="name"
                name="name"
                required
                maxLength={60}
                placeholder="Beta testers"
                className="mt-1"
              />
            </div>
            <div>
              <label htmlFor="description" className={labelClass}>
                What it&apos;s for (optional)
              </label>
              <Input
                id="description"
                name="description"
                maxLength={200}
                placeholder="Friends trying new games before launch"
                className="mt-1"
              />
            </div>
          </ActionForm>
        </Section>
      ) : (
        <p className="text-sm text-muted-foreground">
          Only admins make groups and change who is in them.
        </p>
      )}
    </div>
  );
}

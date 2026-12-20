import { asc, count, eq } from "drizzle-orm";
import Link from "next/link";
import { lobbyUi } from "@/components/lobby/ui";
import { db } from "@/db";
import { gameGroupAccess, playerGroup, playerGroupMember } from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { can } from "@/lib/permissions";
import { ActionForm } from "../_ui/action-form";
import { MANAGED_GAMES } from "../_ui/game-access";
import { createGroup } from "../game-actions";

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
  const name = (slug: string) => MANAGED_GAMES.find((g) => g.slug === slug)?.name ?? slug;
  const gamesOf = (id: number) => grants.filter((g) => g.groupId === id).map((g) => name(g.slug));

  return (
    <div className="mt-8">
      <p className="max-w-2xl text-sm text-muted">
        Groups of players, like beta testers. A game set to “Chosen groups” opens only to the groups
        you pick on its page.
      </p>

      {groups.length === 0 ? (
        <p className="mt-6">No groups yet.</p>
      ) : (
        <ul className="mt-6 border-t border-line">
          {groups.map((g) => {
            const games = gamesOf(g.id);
            return (
              <li
                key={g.id}
                className="grid gap-1 border-b border-line py-4 sm:grid-cols-[14rem_8rem_1fr]"
              >
                <span>
                  <Link href={`/admin/groups/${g.id}`} className="font-semibold hover:text-accent">
                    {g.name}
                  </Link>
                  {g.description && (
                    <span className="block text-sm text-muted">{g.description}</span>
                  )}
                </span>
                <span className="text-sm tabular-nums text-muted">
                  {memberCount.get(g.id) ?? 0}{" "}
                  {(memberCount.get(g.id) ?? 0) === 1 ? "player" : "players"}
                </span>
                <span className="text-sm">
                  {games.length ? (
                    `Unlocks ${games.join(", ")}`
                  ) : (
                    <span className="text-muted">Unlocks no games yet</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {can(staff.role, { group: ["manage"] }) ? (
        <section aria-labelledby="new-group" className="mt-10 max-w-xl">
          <h2 id="new-group" className="text-xl">
            New group
          </h2>
          <ActionForm
            action={createGroup}
            submit="Create group"
            submitClass={lobbyUi.secondaryButton}
            className="mt-3 space-y-3"
          >
            <div>
              <label htmlFor="name" className={lobbyUi.label}>
                Name
              </label>
              <input
                id="name"
                name="name"
                required
                maxLength={60}
                placeholder="Beta testers"
                className={`${lobbyUi.input} mt-1`}
              />
            </div>
            <div>
              <label htmlFor="description" className={lobbyUi.label}>
                What it's for (optional)
              </label>
              <input
                id="description"
                name="description"
                maxLength={200}
                placeholder="Friends trying new games before launch"
                className={`${lobbyUi.input} mt-1`}
              />
            </div>
          </ActionForm>
        </section>
      ) : (
        <p className="mt-8 text-sm text-muted">
          Only admins make groups and change who is in them.
        </p>
      )}
    </div>
  );
}

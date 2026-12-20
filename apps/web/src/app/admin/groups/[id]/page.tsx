import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lobbyUi } from "@/components/lobby/ui";
import { db } from "@/db";
import { gameGroupAccess, gameSetting, playerGroup, playerGroupMember, user } from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { can } from "@/lib/permissions";
import { ActionForm } from "../../_ui/action-form";
import { ago } from "../../_ui/format";
import { MANAGED_GAMES, MODE_LABEL } from "../../_ui/game-access";
import { addToGroup, deleteGroup, removeFromGroup } from "../../game-actions";

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff({ game: ["block"] });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [group] = await db.select().from(playerGroup).where(eq(playerGroup.id, id));
  if (!group) notFound();

  const [members, grants] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        addedAt: playerGroupMember.addedAt,
      })
      .from(playerGroupMember)
      .innerJoin(user, eq(user.id, playerGroupMember.userId))
      .where(eq(playerGroupMember.groupId, id))
      .orderBy(asc(user.name)),
    db
      .select({ slug: gameGroupAccess.slug, mode: gameSetting.mode })
      .from(gameGroupAccess)
      .leftJoin(gameSetting, eq(gameSetting.slug, gameGroupAccess.slug))
      .where(eq(gameGroupAccess.groupId, id)),
  ]);
  const manage = can(staff.role, { group: ["manage"] });

  return (
    <div className="mt-6">
      <Link href="/admin/groups" className="text-sm text-muted hover:text-fg">
        ← Groups
      </Link>
      <h2 className="mt-2 text-3xl">{group.name}</h2>
      {group.description && <p className="mt-1 text-muted">{group.description}</p>}

      <section aria-labelledby="games" className="mt-8 border-t border-line pt-6">
        <h3 id="games" className="text-xl">
          Games it unlocks
        </h3>
        {grants.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            None yet. Open a game&apos;s page under Games, set it to “Chosen groups” and tick this
            group.
          </p>
        ) : (
          <ul className="mt-2 text-sm">
            {grants.map((g) => (
              <li key={g.slug} className="py-1">
                <Link href={`/admin/games/${g.slug}`} className="font-semibold hover:text-accent">
                  {MANAGED_GAMES.find((x) => x.slug === g.slug)?.name ?? g.slug}
                </Link>{" "}
                <span className="text-muted">
                  {(g.mode ?? "on") === "groups"
                    ? "(beta, groups only)"
                    : `(now ${MODE_LABEL[g.mode ?? "on"].toLowerCase()}, so the group makes no difference)`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="members" className="mt-10 border-t border-line pt-6">
        <h3 id="members" className="text-xl">
          Players <span className="text-muted">({members.length})</span>
        </h3>
        {manage && (
          <ActionForm
            action={addToGroup}
            hidden={{ groupId: id }}
            submit="Add to group"
            submitClass={lobbyUi.quietButton}
            className="mt-3 flex max-w-xl flex-col gap-2"
          >
            <label htmlFor="who" className="sr-only">
              Player's email or account id
            </label>
            <input
              id="who"
              name="who"
              required
              placeholder="Player's email or account id"
              className={lobbyUi.input}
            />
          </ActionForm>
        )}
        {members.length === 0 ? (
          <p className="mt-4 text-sm text-muted">Nobody in this group yet.</p>
        ) : (
          <ul className="mt-4 border-t border-line text-sm">
            {members.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3"
              >
                <Link href={`/admin/players/${m.id}`} className="font-semibold hover:text-accent">
                  {m.name}
                </Link>
                <span className="min-w-0 flex-1 text-muted">{m.email}</span>
                <span className="text-muted">added {ago(m.addedAt)}</span>
                {manage && (
                  <ActionForm
                    action={removeFromGroup}
                    hidden={{ groupId: id, userId: m.id }}
                    submit="Remove"
                    submitClass={lobbyUi.quietButton}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {manage && (
        <section aria-labelledby="delete" className="mt-12 border-t border-line pt-6">
          <h3 id="delete" className="text-xl">
            Delete group
          </h3>
          <p className="mt-1 text-sm text-muted">
            Its players lose access to the games it unlocks. A game left with no group stays open to
            staff only.
          </p>
          <ActionForm
            action={deleteGroup}
            hidden={{ groupId: id }}
            submit="Delete group"
            confirm={`Yes, delete ${group.name}`}
            submitClass={`${lobbyUi.quietButton} mt-3`}
          />
        </section>
      )}
    </div>
  );
}

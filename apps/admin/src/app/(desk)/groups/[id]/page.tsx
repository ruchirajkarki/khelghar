import { db } from "@khelghar/platform/db";
import {
  gameGroupAccess,
  gameSetting,
  playerGroup,
  playerGroupMember,
  user,
} from "@khelghar/platform/db/schema";
import { can } from "@khelghar/platform/permissions";
import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Ago } from "@/components/ago";
import { Empty, PageHead, Section } from "@/components/bits";
import { Input } from "@/components/ui/input";
import { addToGroup, deleteGroup, removeFromGroup } from "@/lib/game-actions";
import { gameName, MODE_LABEL } from "@/lib/managed-games";
import { requireStaff } from "@/lib/staff";

export const metadata = { title: "Group" };

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff({ game: ["block"] });
  const raw = (await params).id;
  if (!/^\d{1,9}$/.test(raw)) notFound();
  const id = Number(raw);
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
    <div className="space-y-10">
      <PageHead title={group.name}>{group.description}</PageHead>

      <Section title={`Players (${members.length})`}>
        {manage && (
          <ActionForm
            action={addToGroup}
            hidden={{ groupId: id }}
            submit="Add to group"
            resetAfter
            className="flex max-w-xl flex-col gap-2 pt-4"
          >
            <Input
              name="who"
              required
              aria-label="Player's email or account id"
              placeholder="Player's email or account id"
            />
          </ActionForm>
        )}
        {members.length === 0 ? (
          <Empty>Nobody in this group yet.</Empty>
        ) : (
          <ul className="mt-4 border-t text-sm">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/players/${m.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {m.name}
                  </Link>
                  <span className="block text-muted-foreground">
                    {m.email}, added <Ago at={m.addedAt} />
                  </span>
                </div>
                {manage && (
                  <ActionForm
                    action={removeFromGroup}
                    hidden={{ groupId: id, userId: m.id }}
                    submit="Remove"
                    size="sm"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Games it unlocks">
        {grants.length === 0 ? (
          <Empty>
            None yet. Open a game under Games, set it to “Chosen groups” and tick this group.
          </Empty>
        ) : (
          <ul className="text-sm">
            {grants.map((g) => (
              <li key={g.slug} className="border-b py-2.5">
                <Link
                  href={`/games/${g.slug}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {gameName(g.slug)}
                </Link>{" "}
                <span className="text-muted-foreground">
                  {g.mode === "groups"
                    ? "chosen groups only"
                    : `now “${MODE_LABEL[g.mode ?? "on"]}”, so the group makes no difference`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {manage && (
        <Section title="Delete group">
          <p className="py-3 text-sm text-muted-foreground">
            Its players lose access to the games it unlocks. A game left with no group stays open to
            staff only.
          </p>
          <ActionForm
            action={deleteGroup}
            hidden={{ groupId: id }}
            submit="Delete group"
            confirm={`Yes, delete ${group.name}`}
          />
        </Section>
      )}
    </div>
  );
}

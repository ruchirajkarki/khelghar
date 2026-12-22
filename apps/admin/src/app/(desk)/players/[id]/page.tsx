import { db } from "@khelghar/platform/db";
import {
  account,
  gamePlayerBlock,
  playerGroup,
  playerGroupMember,
  playerReport,
  session,
  user,
} from "@khelghar/platform/db/schema";
import { can, canActOn, ROLE_NAMES, roleOf } from "@khelghar/platform/permissions";
import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ActivityList } from "@/components/activity-list";
import { Ago } from "@/components/ago";
import { Choice, Empty, PageHead, Section, selectClass } from "@/components/bits";
import { BanForm } from "@/components/forms";
import { Input } from "@/components/ui/input";
import { readActivity } from "@/lib/activity";
import { fmtDate, fmtTime, gameLabel, plural, REPORT_STATUS, ROLE_LABEL } from "@/lib/format";
import { addToGroup, blockGame, removeFromGroup, unblockGame } from "@/lib/game-actions";
import { gameName, MANAGED_GAMES } from "@/lib/managed-games";
import { setPlayerRole, signOutEverywhere, unbanPlayer } from "@/lib/player-actions";
import { banActive } from "@/lib/players";
import { requireStaff } from "@/lib/staff";

export const metadata = { title: "Player" };

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff({ user: ["get"] });
  const { id } = await params;

  const [p] = await db.select().from(user).where(eq(user.id, id));
  if (!p) notFound();

  const [sessions, logins, against, filed, history, groupsIn, allGroups, hiddenGames] =
    await Promise.all([
      db
        .select({ updatedAt: session.updatedAt, expiresAt: session.expiresAt })
        .from(session)
        .where(eq(session.userId, id))
        .orderBy(desc(session.updatedAt)),
      db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, id)),
      db
        .select()
        .from(playerReport)
        .where(eq(playerReport.reportedUserId, id))
        .orderBy(desc(playerReport.createdAt))
        .limit(50),
      db
        .select({
          id: playerReport.id,
          game: playerReport.game,
          reportedName: playerReport.reportedName,
          createdAt: playerReport.createdAt,
        })
        .from(playerReport)
        .where(eq(playerReport.reporterUserId, id))
        .orderBy(desc(playerReport.createdAt))
        .limit(20),
      readActivity({ targetId: id, limit: 30 }),
      db
        .select({ id: playerGroup.id, name: playerGroup.name })
        .from(playerGroupMember)
        .innerJoin(playerGroup, eq(playerGroup.id, playerGroupMember.groupId))
        .where(eq(playerGroupMember.userId, id))
        .orderBy(asc(playerGroup.name)),
      db
        .select({ id: playerGroup.id, name: playerGroup.name })
        .from(playerGroup)
        .orderBy(asc(playerGroup.name)),
      db
        .select({ slug: gamePlayerBlock.slug, reason: gamePlayerBlock.reason })
        .from(gamePlayerBlock)
        .where(eq(gamePlayerBlock.userId, id)),
    ]);

  const role = roleOf(p.role);
  const mayAct = canActOn(staff, p);
  const manageGroups = can(staff.role, { group: ["manage"] });
  const live = sessions.filter((s) => s.expiresAt > new Date()).length;
  const banned = banActive(p);
  const otherGroups = allGroups.filter((g) => !groupsIn.some((x) => x.id === g.id));
  const facts = [
    ["Email", `${p.email}${p.emailVerified ? "" : " (not verified)"}`],
    [
      "Signs in with",
      logins.map((l) => (l.providerId === "credential" ? "password" : l.providerId)).join(", ") ||
        "—",
    ],
    ["Joined", fmtDate(p.createdAt)],
    ["Last seen", sessions[0] ? <Ago key="seen" at={sessions[0].updatedAt} /> : "never"],
    ["Signed in on", plural(live, "device")],
    [
      "Account id",
      <code key="id" className="font-mono text-xs break-all">
        {p.id}
      </code>,
    ],
    ...(banned
      ? [
          ["Ban reason", p.banReason || "—"],
          ["Ban ends", p.banExpires ? fmtTime(p.banExpires) : "when lifted"],
        ]
      : []),
  ] as [string, React.ReactNode][];

  return (
    <div className="space-y-10">
      <div>
        <PageHead
          title={
            <>
              {p.name}{" "}
              <span className="text-base font-normal text-muted-foreground">
                {ROLE_LABEL[role]}
              </span>
              {banned && <span className="text-base font-medium text-destructive">, banned</span>}
            </>
          }
        />
        <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
        {!mayAct && (
          <p className="mt-6 text-sm text-muted-foreground">
            {staff.id === p.id
              ? "This is your account. Another admin has to change its role or ban it."
              : "Only an admin can act on another staff account."}
          </p>
        )}
      </div>

      {mayAct && (
        <div className="grid gap-10 lg:grid-cols-2">
          <Section id="ban" title={banned ? "Lift the ban" : "Ban"}>
            <div className="pt-4">
              {banned ? (
                <ActionForm action={unbanPlayer} hidden={{ userId: p.id }} submit="Lift ban" />
              ) : (
                <BanForm userId={p.id} name={p.name} />
              )}
            </div>
          </Section>
          <div className="space-y-10">
            {can(staff.role, { session: ["revoke"] }) && (
              <Section title="Sign out everywhere">
                <p className="py-3 text-sm text-muted-foreground">
                  Signs them out on {plural(live, "device")}. They can sign in again unless banned.
                </p>
                <ActionForm
                  action={signOutEverywhere}
                  hidden={{ userId: p.id }}
                  submit="Sign out everywhere"
                  confirm="Yes, sign them out"
                />
              </Section>
            )}
            {can(staff.role, { user: ["set-role"] }) && (
              <Section title="Role">
                <p className="py-3 text-sm text-muted-foreground">
                  Moderators handle reports, ban players and close rooms. Admins can also change
                  roles, groups and who can play each game.
                </p>
                <ActionForm
                  key={role}
                  action={setPlayerRole}
                  hidden={{ userId: p.id }}
                  submit="Save role"
                  className="space-y-3"
                >
                  <fieldset className="flex flex-wrap gap-2">
                    <legend className="sr-only">Role</legend>
                    {ROLE_NAMES.map((r) => (
                      <Choice key={r} name="role" value={r} defaultChecked={r === role}>
                        {ROLE_LABEL[r]}
                      </Choice>
                    ))}
                  </fieldset>
                </ActionForm>
              </Section>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Groups">
          {groupsIn.length === 0 ? (
            <Empty>Not in any group.</Empty>
          ) : (
            <ul className="text-sm">
              {groupsIn.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-3 border-b py-2">
                  <Link
                    href={`/groups/${g.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {g.name}
                  </Link>
                  {manageGroups && (
                    <ActionForm
                      action={removeFromGroup}
                      hidden={{ groupId: g.id, userId: p.id }}
                      submit="Remove"
                      variant="ghost"
                      size="sm"
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {manageGroups && otherGroups.length > 0 && (
            <ActionForm
              action={addToGroup}
              hidden={{ who: p.id }}
              submit="Add to group"
              className="mt-3 space-y-2"
            >
              <select name="groupId" aria-label="Group" className={selectClass}>
                {otherGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </ActionForm>
          )}
        </Section>

        <Section title={`Games hidden from ${p.name}`}>
          {hiddenGames.length === 0 ? (
            <Empty>None.</Empty>
          ) : (
            <ul className="text-sm">
              {hiddenGames.map((h) => (
                <li key={h.slug} className="flex items-center justify-between gap-3 border-b py-2">
                  <span>
                    <Link
                      href={`/games/${h.slug}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {gameName(h.slug)}
                    </Link>
                    {h.reason && <span className="text-muted-foreground"> {h.reason}</span>}
                  </span>
                  {mayAct && (
                    <ActionForm
                      action={unblockGame}
                      hidden={{ slug: h.slug, userId: p.id }}
                      submit="Show again"
                      variant="ghost"
                      size="sm"
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {mayAct && (
            <ActionForm
              action={blockGame}
              hidden={{ userId: p.id }}
              submit="Hide game"
              resetAfter
              className="mt-3 space-y-2"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <select name="slug" aria-label="Game" className={selectClass}>
                  {MANAGED_GAMES.filter((g) => !hiddenGames.some((h) => h.slug === g.slug)).map(
                    (g) => (
                      <option key={g.slug} value={g.slug}>
                        {g.name}
                      </option>
                    ),
                  )}
                </select>
                <Input
                  name="reason"
                  maxLength={300}
                  aria-label="Reason, only staff see it"
                  placeholder="Reason (only staff see it)"
                />
              </div>
            </ActionForm>
          )}
        </Section>
      </div>

      <Section title={`Reports about ${p.name} (${against.length})`}>
        {against.length === 0 ? (
          <Empty>None linked to this account.</Empty>
        ) : (
          <ul className="text-sm">
            {against.map((r) => (
              <li key={r.id} className="border-b py-2.5 break-words sm:flex sm:gap-4">
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/reports?report=${r.id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {r.reason || "No reason given"}
                  </Link>
                  <span className="block text-muted-foreground">
                    {gameLabel(r.game)} <span className="font-mono">{r.roomCode}</span>
                    {r.resolution && `. Outcome: ${r.resolution}`}
                  </span>
                </span>
                <span
                  className={r.status === "open" ? "text-destructive" : "text-muted-foreground"}
                >
                  {REPORT_STATUS[r.status]}, <Ago at={r.createdAt} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {filed.length > 0 && (
        <Section title={`Reports ${p.name} filed (${filed.length})`}>
          <ul className="text-sm">
            {filed.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-3 border-b py-2.5">
                <span>{r.reportedName}</span>
                <span className="text-muted-foreground">
                  {gameLabel(r.game)}, <Ago at={r.createdAt} />
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Staff actions">
        <ActivityList rows={history.rows} hideTarget />
      </Section>
    </div>
  );
}

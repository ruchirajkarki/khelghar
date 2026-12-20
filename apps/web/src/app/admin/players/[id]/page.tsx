import { aliasedTable, asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lobbyUi } from "@/components/lobby/ui";
import { db } from "@/db";
import {
  account,
  adminAudit,
  gamePlayerBlock,
  playerGroup,
  playerGroupMember,
  playerReport,
  session,
  user,
} from "@/db/schema";
import { canActOn, requireStaff } from "@/lib/admin";
import { can, ROLE_NAMES, roleOf } from "@/lib/permissions";
import { ActionForm } from "../../_ui/action-form";
import { ago, fmtDate, fmtTime, gameLabel, ROLE_LABEL } from "../../_ui/format";
import { MANAGED_GAMES } from "../../_ui/game-access";
import { banPlayer, setPlayerRole, signOutEverywhere, unbanPlayer } from "../../actions";
import { addToGroup, blockGame, removeFromGroup, unblockGame } from "../../game-actions";

/** The primary button in the danger colour, for a ban. */
const dangerButton = lobbyUi.button
  .replace("bg-accent", "bg-danger")
  .replace("text-accent-fg", "text-bg");

const BAN_LENGTHS = [
  { days: 1, label: "1 day" },
  { days: 3, label: "3 days" },
  { days: 7, label: "1 week" },
  { days: 30, label: "30 days" },
  { days: 365, label: "1 year" },
  { days: 0, label: "Until lifted" },
];

export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ report?: string; done?: string }>;
}) {
  const staff = await requireStaff({ user: ["get"] });
  const { id } = await params;
  const sp = await searchParams;
  const fromReport = Number(sp.report) || 0;

  const [p] = await db.select().from(user).where(eq(user.id, id));
  if (!p) notFound();

  const actor = aliasedTable(user, "actor");
  const [sessions, logins, against, filed, history, groupsIn, allGroups, hiddenGames] =
    await Promise.all([
      db
        .select({
          id: session.id,
          updatedAt: session.updatedAt,
          userAgent: session.userAgent,
          expiresAt: session.expiresAt,
        })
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
          status: playerReport.status,
        })
        .from(playerReport)
        .where(eq(playerReport.reporterUserId, id))
        .orderBy(desc(playerReport.createdAt))
        .limit(20),
      db
        .select({
          id: adminAudit.id,
          action: adminAudit.action,
          detail: adminAudit.detail,
          createdAt: adminAudit.createdAt,
          actorName: actor.name,
        })
        .from(adminAudit)
        .leftJoin(actor, eq(actor.id, adminAudit.actorId))
        .where(eq(adminAudit.targetUserId, id))
        .orderBy(desc(adminAudit.createdAt))
        .limit(30),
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
  const self = staff.id === p.id;
  const mayAct = canActOn(staff, p);
  const live = sessions.filter((s) => s.expiresAt > new Date());
  const banActive = p.banned && (!p.banExpires || p.banExpires > new Date());

  return (
    <div className="mt-6">
      <Link href="/admin/players" className="text-sm text-muted hover:text-fg">
        ← Players
      </Link>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-3xl">{p.name}</h2>
        <span className="text-muted">{ROLE_LABEL[role]}</span>
        {banActive && <span className="font-semibold text-danger">Banned</span>}
      </div>

      <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Item label="Email">
          {p.email} {p.emailVerified ? "" : <span className="text-muted">(not verified)</span>}
        </Item>
        <Item label="Signs in with">
          {logins
            .map((l) => (l.providerId === "credential" ? "password" : l.providerId))
            .join(", ") || "—"}
        </Item>
        <Item label="Joined">{fmtDate(p.createdAt)}</Item>
        <Item label="Last seen">{sessions[0] ? ago(sessions[0].updatedAt) : "never"}</Item>
        <Item label="Account id">
          <code className="break-all font-mono text-xs">{p.id}</code>
        </Item>
        <Item label="Signed in on">
          {live.length} {live.length === 1 ? "device" : "devices"}
        </Item>
        {banActive && (
          <>
            <Item label="Ban reason">{p.banReason || "—"}</Item>
            <Item label="Ban ends">{p.banExpires ? fmtTime(p.banExpires) : "when lifted"}</Item>
          </>
        )}
      </dl>

      {sp.done === "banned" && (
        <p
          role="status"
          className="mt-6 rounded-[5px] bg-surface px-4 py-2 text-sm ring-1 ring-line"
        >
          {p.name} is banned and signed out on every device.
        </p>
      )}
      {sp.done === "unbanned" && (
        <p
          role="status"
          className="mt-6 rounded-[5px] bg-surface px-4 py-2 text-sm ring-1 ring-line"
        >
          The ban is lifted. {p.name} can sign in again.
        </p>
      )}

      {self && (
        <p className="mt-6 text-sm text-muted">
          This is your account. Another admin has to change its role or ban it.
        </p>
      )}
      {!self && !mayAct && (
        <p className="mt-6 text-sm text-muted">Only an admin can act on another staff account.</p>
      )}

      {mayAct && (
        <div className="mt-8 grid gap-10 border-t border-line pt-8 lg:grid-cols-2">
          <section aria-labelledby="ban">
            <h3 id="ban" className="text-xl">
              {banActive ? "Lift the ban" : "Ban"}
            </h3>
            {banActive ? (
              <ActionForm
                action={unbanPlayer}
                hidden={{ userId: p.id }}
                submit="Lift ban"
                submitClass={`${lobbyUi.secondaryButton} mt-3`}
              />
            ) : (
              <ActionForm
                action={banPlayer}
                hidden={{ userId: p.id, reportId: fromReport }}
                submit="Ban player"
                confirm={`Yes, ban ${p.name}`}
                submitClass={dangerButton}
                className="mt-3 space-y-4"
              >
                {fromReport > 0 && (
                  <p className="text-sm text-muted">
                    Banning from report #{fromReport}; the report is marked handled.
                  </p>
                )}
                <div>
                  <label htmlFor="reason" className={lobbyUi.label}>
                    Reason (the player sees this)
                  </label>
                  <textarea
                    id="reason"
                    name="reason"
                    rows={2}
                    maxLength={300}
                    required
                    className={`${lobbyUi.input} mt-1`}
                  />
                </div>
                <fieldset>
                  <legend className={lobbyUi.label}>How long</legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {BAN_LENGTHS.map((b) => (
                      <label
                        key={b.days}
                        className="has-checked:bg-fg has-checked:text-bg rounded-[4px] px-3 py-2 text-sm ring-1 ring-inset ring-line"
                      >
                        <input
                          type="radio"
                          name="days"
                          value={b.days}
                          defaultChecked={b.days === 7}
                          className="sr-only"
                        />
                        {b.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="text-sm text-muted">Banning also signs them out on every device.</p>
              </ActionForm>
            )}
          </section>

          <div className="space-y-10">
            {can(staff.role, { session: ["revoke"] }) && (
              <section aria-labelledby="sessions">
                <h3 id="sessions" className="text-xl">
                  Sign out everywhere
                </h3>
                <p className="mt-1 text-sm text-muted">
                  Ends all {live.length} sessions. They can sign in again unless banned.
                </p>
                <ActionForm
                  action={signOutEverywhere}
                  hidden={{ userId: p.id }}
                  submit="Sign out everywhere"
                  confirm="Yes, sign them out"
                  submitClass={`${lobbyUi.quietButton} mt-3`}
                />
              </section>
            )}

            {can(staff.role, { user: ["set-role"] }) && (
              <section aria-labelledby="role">
                <h3 id="role" className="text-xl">
                  Role
                </h3>
                <p className="mt-1 text-sm text-muted">
                  Moderators handle reports, ban players and close rooms. Admins can also change
                  roles.
                </p>
                <ActionForm
                  action={setPlayerRole}
                  hidden={{ userId: p.id }}
                  submit="Save role"
                  submitClass={`${lobbyUi.quietButton}`}
                  className="mt-3 space-y-3"
                >
                  <div className="flex flex-wrap gap-2">
                    {ROLE_NAMES.map((r) => (
                      <label
                        key={r}
                        className="has-checked:bg-fg has-checked:text-bg rounded-[4px] px-3 py-2 text-sm ring-1 ring-inset ring-line"
                      >
                        <input
                          type="radio"
                          name="role"
                          value={r}
                          defaultChecked={r === role}
                          className="sr-only"
                        />
                        {ROLE_LABEL[r]}
                      </label>
                    ))}
                  </div>
                </ActionForm>
              </section>
            )}
          </div>
        </div>
      )}

      <section aria-labelledby="access" className="mt-12">
        <h3 id="access" className="text-xl">
          Games and groups
        </h3>
        <div className="mt-3 grid gap-8 lg:grid-cols-2">
          <div>
            <h4 className={lobbyUi.label}>Groups</h4>
            {groupsIn.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Not in any group.</p>
            ) : (
              <ul className="mt-1 text-sm">
                {groupsIn.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-3 py-1">
                    <Link
                      href={`/admin/groups/${g.id}`}
                      className="font-semibold hover:text-accent"
                    >
                      {g.name}
                    </Link>
                    {can(staff.role, { group: ["manage"] }) && (
                      <ActionForm
                        action={removeFromGroup}
                        hidden={{ groupId: g.id, userId: p.id }}
                        submit="Remove"
                        submitClass="text-sm text-muted hover:text-fg"
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {can(staff.role, { group: ["manage"] }) &&
              allGroups.some((g) => !groupsIn.some((x) => x.id === g.id)) && (
                <ActionForm
                  action={addToGroup}
                  hidden={{ who: p.id }}
                  submit="Add to group"
                  submitClass={lobbyUi.quietButton}
                  className="mt-3 flex flex-wrap items-center gap-2"
                >
                  <label htmlFor="groupId" className="sr-only">
                    Group
                  </label>
                  <select
                    id="groupId"
                    name="groupId"
                    className={`${lobbyUi.input} max-w-xs py-2 text-sm`}
                  >
                    {allGroups
                      .filter((g) => !groupsIn.some((x) => x.id === g.id))
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                  </select>
                </ActionForm>
              )}
          </div>
          <div>
            <h4 className={lobbyUi.label}>Games hidden from {p.name}</h4>
            {hiddenGames.length === 0 ? (
              <p className="mt-1 text-sm text-muted">None.</p>
            ) : (
              <ul className="mt-1 text-sm">
                {hiddenGames.map((h) => (
                  <li key={h.slug} className="flex flex-wrap items-center gap-3 py-1">
                    <Link
                      href={`/admin/games/${h.slug}`}
                      className="font-semibold hover:text-accent"
                    >
                      {MANAGED_GAMES.find((g) => g.slug === h.slug)?.name ?? h.slug}
                    </Link>
                    {h.reason && <span className="text-muted">{h.reason}</span>}
                    {mayAct && (
                      <ActionForm
                        action={unblockGame}
                        hidden={{ slug: h.slug, userId: p.id }}
                        submit="Show again"
                        submitClass="text-sm text-muted hover:text-fg"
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
                submitClass={lobbyUi.quietButton}
                className="mt-3 flex flex-wrap items-center gap-2"
              >
                <label htmlFor="slug" className="sr-only">
                  Game
                </label>
                <select id="slug" name="slug" className={`${lobbyUi.input} max-w-xs py-2 text-sm`}>
                  {MANAGED_GAMES.filter((g) => !hiddenGames.some((h) => h.slug === g.slug)).map(
                    (g) => (
                      <option key={g.slug} value={g.slug}>
                        {g.name}
                      </option>
                    ),
                  )}
                </select>
                <label htmlFor="block-reason" className="sr-only">
                  Reason
                </label>
                <input
                  id="block-reason"
                  name="reason"
                  maxLength={300}
                  placeholder="Reason (staff only)"
                  className={`${lobbyUi.input} w-auto flex-1 py-2 text-sm`}
                />
              </ActionForm>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="against" className="mt-12">
        <h3 id="against" className="text-xl">
          Reports about {p.name} <span className="text-muted">({against.length})</span>
        </h3>
        {against.length === 0 ? (
          <p className="mt-2 text-sm text-muted">None linked to this account.</p>
        ) : (
          <ul className="mt-3 border-t border-line text-sm">
            {against.map((r) => (
              <li
                key={r.id}
                className="grid gap-1 border-b border-line py-3 sm:grid-cols-[8rem_1fr_8rem]"
              >
                <span className="text-muted">
                  {gameLabel(r.game)} <span className="font-mono">{r.roomCode}</span>
                </span>
                <span>
                  {r.reason || <span className="text-muted">No reason given</span>}
                  {r.resolution && (
                    <span className="block text-muted">Outcome: {r.resolution}</span>
                  )}
                </span>
                <span className={r.status === "open" ? "text-danger" : "text-muted"}>
                  {r.status === "open" ? "Open" : r.status === "resolved" ? "Handled" : "Dismissed"}
                  , {ago(r.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {filed.length > 0 && (
        <section aria-labelledby="filed" className="mt-10">
          <h3 id="filed" className="text-xl">
            Reports {p.name} filed <span className="text-muted">({filed.length})</span>
          </h3>
          <ul className="mt-3 border-t border-line text-sm">
            {filed.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-4 border-b border-line py-2">
                <span>{r.reportedName}</span>
                <span className="text-muted">{gameLabel(r.game)}</span>
                <span className="text-muted">{ago(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="history" className="mt-10">
        <h3 id="history" className="text-xl">
          Staff actions
        </h3>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing yet.</p>
        ) : (
          <ul className="mt-3 border-t border-line text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-4 border-b border-line py-2">
                <span className="w-36 text-muted">{fmtTime(h.createdAt)}</span>
                <span className="font-medium">{ACTION_LABEL[h.action] ?? h.action}</span>
                <span className="min-w-0 flex-1">{h.detail}</span>
                <span className="text-muted">by {h.actorName ?? "a deleted account"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = {
  "user.ban": "Banned",
  "user.unban": "Ban lifted",
  "user.set-role": "Role changed",
  "session.revoke-all": "Signed out everywhere",
  "report.resolve": "Report handled",
  "report.dismiss": "Report dismissed",
  "game.block": "Game hidden",
  "game.unblock": "Game shown again",
  "group.add": "Added to group",
  "group.remove": "Removed from group",
};

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

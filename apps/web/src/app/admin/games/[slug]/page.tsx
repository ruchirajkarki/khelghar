import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lobbyUi } from "@/components/lobby/ui";
import { db } from "@/db";
import {
  GAME_MODES,
  gameGroupAccess,
  gamePlayerBlock,
  gameSetting,
  playerGroup,
  user,
} from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { can } from "@/lib/permissions";
import { ActionForm } from "../../_ui/action-form";
import { ago, fmtTime } from "../../_ui/format";
import { MANAGED_GAMES, MODE_HELP, MODE_LABEL } from "../../_ui/game-access";
import { blockGame, setGameAccess, unblockGame } from "../../game-actions";

const choice =
  "has-checked:bg-fg has-checked:text-bg rounded-[4px] px-3 py-2 text-sm ring-1 ring-inset ring-line";

export default async function GameAccessPage({ params }: { params: Promise<{ slug: string }> }) {
  const staff = await requireStaff({ game: ["block"] });
  const { slug } = await params;
  const game = MANAGED_GAMES.find((g) => g.slug === slug);
  if (!game) notFound();

  const [[setting], groups, granted, blocks] = await Promise.all([
    db.select().from(gameSetting).where(eq(gameSetting.slug, slug)),
    db.select().from(playerGroup).orderBy(asc(playerGroup.name)),
    db
      .select({ id: gameGroupAccess.groupId })
      .from(gameGroupAccess)
      .where(eq(gameGroupAccess.slug, slug)),
    db
      .select({
        userId: gamePlayerBlock.userId,
        name: user.name,
        email: user.email,
        reason: gamePlayerBlock.reason,
        createdAt: gamePlayerBlock.createdAt,
      })
      .from(gamePlayerBlock)
      .innerJoin(user, eq(user.id, gamePlayerBlock.userId))
      .where(eq(gamePlayerBlock.slug, slug))
      .orderBy(desc(gamePlayerBlock.createdAt)),
  ]);
  const mode = setting?.mode ?? "on";
  const grantedIds = new Set(granted.map((g) => g.id));
  const mayManage = can(staff.role, { game: ["manage"] });

  return (
    <div className="mt-6">
      <Link href="/admin/games" className="text-sm text-muted hover:text-fg">
        ← Games
      </Link>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-4">
        <h2 className="text-3xl">{game.name}</h2>
        <Link
          href={`/${slug}`}
          className="text-sm text-muted underline underline-offset-2 hover:text-fg"
        >
          Open the game
        </Link>
      </div>
      <p className="mt-1 text-sm text-muted">
        {MODE_LABEL[mode]}
        {setting ? `, set ${ago(setting.updatedAt)}` : ""}
      </p>

      <section aria-labelledby="who-plays" className="mt-8 border-t border-line pt-6">
        <h3 id="who-plays" className="text-xl">
          Who can play
        </h3>
        {mayManage ? (
          <ActionForm
            action={setGameAccess}
            hidden={{ slug }}
            submit="Save"
            submitClass={lobbyUi.secondaryButton}
            className="mt-3 max-w-2xl space-y-5"
          >
            <fieldset>
              <legend className="sr-only">Mode</legend>
              <div className="flex flex-wrap gap-2">
                {GAME_MODES.map((m) => (
                  <label key={m} className={choice}>
                    <input
                      type="radio"
                      name="mode"
                      value={m}
                      defaultChecked={m === mode}
                      className="sr-only"
                    />
                    {MODE_LABEL[m]}
                  </label>
                ))}
              </div>
              <ul className="mt-3 space-y-1 text-sm text-muted">
                {GAME_MODES.map((m) => (
                  <li key={m}>
                    <span className="text-fg">{MODE_LABEL[m]}:</span> {MODE_HELP[m]}
                  </li>
                ))}
              </ul>
            </fieldset>
            <fieldset>
              <legend className={lobbyUi.label}>
                Groups that can play it in “Chosen groups” mode
              </legend>
              {groups.length === 0 ? (
                <p className="mt-1 text-sm">
                  No groups yet.{" "}
                  <Link href="/admin/groups" className="underline underline-offset-2">
                    Make one
                  </Link>
                  , like “Beta testers”.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {groups.map((g) => (
                    <label key={g.id} className={choice}>
                      <input
                        type="checkbox"
                        name="groups"
                        value={g.id}
                        defaultChecked={grantedIds.has(g.id)}
                        className="sr-only"
                      />
                      {g.name}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            <div>
              <label htmlFor="note" className={lobbyUi.label}>
                Note for players when it is switched off (optional)
              </label>
              <input
                id="note"
                name="note"
                maxLength={300}
                defaultValue={setting?.note ?? ""}
                placeholder="Back after the Dashain update"
                className={`${lobbyUi.input} mt-1`}
              />
            </div>
          </ActionForm>
        ) : (
          <p className="mt-2 text-sm text-muted">Only admins change who can play a game.</p>
        )}
      </section>

      <section aria-labelledby="hidden" className="mt-10 border-t border-line pt-6">
        <h3 id="hidden" className="text-xl">
          Hidden from these players <span className="text-muted">({blocks.length})</span>
        </h3>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          They don't see {game.name} in the list and can't open it, whatever the mode. It applies to
          their account; signed out, they play as a guest.
        </p>
        <ActionForm
          action={blockGame}
          hidden={{ slug }}
          submit="Hide from player"
          submitClass={lobbyUi.quietButton}
          className="mt-4 max-w-2xl space-y-2"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="block-who" className="sr-only">
                Player's email or account id
              </label>
              <input
                id="block-who"
                name="who"
                required
                placeholder="Player's email or account id"
                className={lobbyUi.input}
              />
            </div>
            <div>
              <label htmlFor="block-reason" className="sr-only">
                Reason (staff only)
              </label>
              <input
                id="block-reason"
                name="reason"
                maxLength={300}
                placeholder="Reason (only staff see it)"
                className={lobbyUi.input}
              />
            </div>
          </div>
        </ActionForm>
        {blocks.length > 0 && (
          <ul className="mt-4 border-t border-line text-sm">
            {blocks.map((b) => (
              <li
                key={b.userId}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3"
              >
                <Link
                  href={`/admin/players/${b.userId}`}
                  className="font-semibold hover:text-accent"
                >
                  {b.name}
                </Link>
                <span className="text-muted">{b.email}</span>
                <span className="min-w-0 flex-1">
                  {b.reason || <span className="text-muted">No reason</span>}
                </span>
                <span className="text-muted" title={fmtTime(b.createdAt)}>
                  {ago(b.createdAt)}
                </span>
                <ActionForm
                  action={unblockGame}
                  hidden={{ slug, userId: b.userId }}
                  submit="Show again"
                  submitClass={lobbyUi.quietButton}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

import { db } from "@khelghar/platform/db";
import {
  gameGroupAccess,
  gamePlayerBlock,
  gameSetting,
  playerGroup,
  playerReport,
  user,
} from "@khelghar/platform/db/schema";
import { COUNTED_AT_START } from "@khelghar/platform/games";
import { can } from "@khelghar/platform/permissions";
import { asc, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Ago } from "@/components/ago";
import { Empty, PageHead, Section } from "@/components/bits";
import { GameAccessForm } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REPORT_STATUS } from "@/lib/format";
import { blockGame, unblockGame } from "@/lib/game-actions";
import { gameName, MANAGED_GAMES, MODE_LABEL } from "@/lib/managed-games";
import { readGamePlays } from "@/lib/plays";
import { requireStaff } from "@/lib/staff";
import { GamePlays } from "./game-plays";
import { GameTables } from "./game-tables";

const DAYS = 30;
const REPORTS_SHOWN = 8;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: gameName((await params).slug) };
}

export default async function GamePage({ params }: Props) {
  const staff = await requireStaff({ game: ["block"] });
  const { slug } = await params;
  const game = MANAGED_GAMES.find((g) => g.slug === slug);
  if (!game) notFound();

  const [[setting], groups, granted, blocks, plays, reports] = await Promise.all([
    db.select().from(gameSetting).where(eq(gameSetting.slug, slug)),
    db
      .select({ id: playerGroup.id, name: playerGroup.name })
      .from(playerGroup)
      .orderBy(asc(playerGroup.name)),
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
    readGamePlays(slug, DAYS),
    db
      .select()
      .from(playerReport)
      .where(eq(playerReport.game, slug))
      .orderBy(desc(playerReport.createdAt))
      .limit(REPORTS_SHOWN),
  ]);
  const mode = setting?.mode ?? "on";
  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

  return (
    <div className="space-y-10">
      <PageHead
        title={game.name}
        aside={
          <Button asChild variant="outline">
            <a href={`${siteUrl}/${slug}`} target="_blank" rel="noreferrer">
              Play it on the site
            </a>
          </Button>
        }
      >
        {MODE_LABEL[mode]}
        {setting && (
          <>
            , set <Ago at={setting.updatedAt} />
          </>
        )}
      </PageHead>

      <GamePlays plays={plays} days={DAYS} atStart={COUNTED_AT_START.has(slug)} />

      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Being played now">
          {COUNTED_AT_START.has(slug) ? (
            <Empty>This game has no online tables. People play it on their own device.</Empty>
          ) : (
            <GameTables slug={slug} />
          )}
        </Section>
        <Section title="Latest reports">
          {reports.length === 0 ? (
            <Empty>Nobody has been reported in this game.</Empty>
          ) : (
            <ul className="text-sm">
              {reports.map((r) => (
                <li key={r.id} className="border-b py-2.5 break-words">
                  <Link
                    href={`/reports?report=${r.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {r.reportedName}
                  </Link>
                  : {r.reason || "no reason given"}
                  <span className="block text-muted-foreground">
                    <span className={r.status === "open" ? "text-destructive" : undefined}>
                      {REPORT_STATUS[r.status]}
                    </span>
                    , <Ago at={r.createdAt} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Who can play">
        <div className="max-w-2xl pt-4">
          {can(staff.role, { game: ["manage"] }) ? (
            <GameAccessForm
              key={setting?.updatedAt.toISOString() ?? "default"}
              slug={slug}
              mode={mode}
              note={setting?.note ?? null}
              groupIds={granted.map((g) => g.id)}
              groups={groups}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Only admins change who can play a game.</p>
          )}
        </div>
      </Section>

      <Section title={`Hidden from these players (${blocks.length})`}>
        <p className="max-w-2xl pt-4 text-sm text-muted-foreground">
          They don&apos;t see {game.name} in the list and can&apos;t open it, whatever the setting
          above. It applies to their account; signed out, they play as a guest.
        </p>
        <ActionForm
          action={blockGame}
          hidden={{ slug }}
          submit="Hide from player"
          resetAfter
          className="mt-4 max-w-2xl space-y-2"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              name="who"
              required
              aria-label="Player's email or account id"
              placeholder="Player's email or account id"
            />
            <Input
              name="reason"
              maxLength={300}
              aria-label="Reason, only staff see it"
              placeholder="Reason (only staff see it)"
            />
          </div>
        </ActionForm>
        {blocks.length > 0 && (
          <ul className="mt-4 border-t text-sm">
            {blocks.map((b) => (
              <li
                key={b.userId}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-3"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/players/${b.userId}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {b.name}
                  </Link>{" "}
                  <span className="text-muted-foreground">{b.email}</span>
                  <span className="block text-muted-foreground">
                    {b.reason || "No reason"}, <Ago at={b.createdAt} />
                  </span>
                </div>
                <ActionForm
                  action={unblockGame}
                  hidden={{ slug, userId: b.userId }}
                  submit="Show again"
                  size="sm"
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

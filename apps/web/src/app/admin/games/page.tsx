import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { gameGroupAccess, gamePlayerBlock, gameSetting, playerGroup } from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { MANAGED_GAMES, MODE_LABEL } from "../_ui/game-access";

export const metadata = { title: "Games" };

export default async function GamesPage() {
  await requireStaff({ game: ["block"] });
  const [settings, grants, blocks] = await Promise.all([
    db.select().from(gameSetting),
    db
      .select({ slug: gameGroupAccess.slug, name: playerGroup.name })
      .from(gameGroupAccess)
      .innerJoin(playerGroup, eq(playerGroup.id, gameGroupAccess.groupId)),
    db
      .select({ slug: gamePlayerBlock.slug, n: count() })
      .from(gamePlayerBlock)
      .groupBy(gamePlayerBlock.slug),
  ]);
  const mode = new Map(settings.map((s) => [s.slug, s.mode]));
  const groupsOf = new Map<string, string[]>();
  for (const g of grants) groupsOf.set(g.slug, [...(groupsOf.get(g.slug) ?? []), g.name]);
  const blocked = new Map(blocks.map((b) => [b.slug, b.n]));
  const restricted = MANAGED_GAMES.filter((g) => (mode.get(g.slug) ?? "on") !== "on").length;

  return (
    <div className="mt-8">
      <p className="max-w-2xl text-sm text-muted">
        Who can see and play each game.{" "}
        {restricted === 0
          ? "Every game is open to everyone."
          : `${restricted} of ${MANAGED_GAMES.length} games aren't open to everyone.`}{" "}
        Staff always see every game. Put beta testers in a{" "}
        <Link href="/admin/groups" className="underline underline-offset-2 hover:text-fg">
          group
        </Link>
        , then open a game to that group.
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th className="py-2 pr-4 font-medium">Game</th>
              <th className="py-2 pr-4 font-medium">Who can play</th>
              <th className="py-2 font-medium">Hidden from</th>
            </tr>
          </thead>
          <tbody>
            {MANAGED_GAMES.map((g) => {
              const m = mode.get(g.slug) ?? "on";
              const n = blocked.get(g.slug) ?? 0;
              return (
                <tr key={g.slug} className="border-b border-line">
                  <td className="py-3 pr-4">
                    <Link
                      href={`/admin/games/${g.slug}`}
                      className="font-semibold hover:text-accent"
                    >
                      {g.name}
                    </Link>
                  </td>
                  <td
                    className={`py-3 pr-4 ${m === "off" ? "text-danger" : m === "groups" ? "text-fg" : "text-muted"}`}
                  >
                    {MODE_LABEL[m]}
                    {m === "groups" && (
                      <span className="text-muted">
                        : {(groupsOf.get(g.slug) ?? ["no group yet"]).join(", ")}
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-muted">
                    {n ? `${n} ${n === 1 ? "player" : "players"}` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

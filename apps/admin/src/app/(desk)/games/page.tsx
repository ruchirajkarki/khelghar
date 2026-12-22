import { db } from "@khelghar/platform/db";
import { gamePlayerBlock } from "@khelghar/platform/db/schema";
import { count } from "drizzle-orm";
import Link from "next/link";
import { PageHead } from "@/components/bits";
import { readPlaysByGame } from "@/lib/plays";
import { requireStaff } from "@/lib/staff";
import { GamesTable } from "./games-table";

export const metadata = { title: "Games" };

export default async function GamesPage() {
  await requireStaff({ game: ["block"] });
  const [blocks, plays] = await Promise.all([
    db
      .select({ slug: gamePlayerBlock.slug, n: count() })
      .from(gamePlayerBlock)
      .groupBy(gamePlayerBlock.slug),
    readPlaysByGame(30),
  ]);
  return (
    <div>
      <PageHead title="Games">
        Who can see and play each game. Staff always see every game. To test a game with a few
        people, put them in a{" "}
        <Link href="/groups" className="underline underline-offset-4">
          group
        </Link>{" "}
        and open the game to it.
      </PageHead>
      <GamesTable hidden={Object.fromEntries(blocks.map((b) => [b.slug, b.n]))} plays={plays} />
    </div>
  );
}

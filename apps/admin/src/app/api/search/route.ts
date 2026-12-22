// GET /api/search?q=: players by name, email or account id, for the search box.
import { db } from "@khelghar/platform/db";
import { user } from "@khelghar/platform/db/schema";
import { desc } from "drizzle-orm";
import { matchPlayer } from "@/lib/players";
import { staffApi } from "@/lib/staff";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  return staffApi({ user: ["list"] }, async () => ({
    players:
      q.length < 2
        ? []
        : await db
            .select({ id: user.id, name: user.name, email: user.email, banned: user.banned })
            .from(user)
            .where(matchPlayer(q))
            .orderBy(desc(user.createdAt))
            .limit(8),
  }));
}

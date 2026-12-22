import "server-only";
import { user } from "@khelghar/platform/db/schema";
import { eq, ilike, or } from "drizzle-orm";

const escapeLike = (s: string) => s.replace(/[%_\\]/g, (c) => `\\${c}`);

/** Name or email contains the words, or it is the account id. */
export const matchPlayer = (q: string) => {
  const like = `%${escapeLike(q)}%`;
  return or(ilike(user.name, like), ilike(user.email, like), eq(user.id, q));
};

/** Exactly this email (any case) or account id. */
export const isPlayer = (who: string) => or(eq(user.id, who), ilike(user.email, escapeLike(who)));

/** A ban that has run out is lifted at the next sign-in, so the flag alone isn't enough. */
export const banActive = (p: { banned: boolean | null; banExpires: Date | null }) =>
  Boolean(p.banned) && (!p.banExpires || p.banExpires > new Date());

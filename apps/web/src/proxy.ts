/**
 * Guards game pages: a game that is switched off, beta-only (groups) or
 * blocked for this player is not served. Hidden games read like a missing
 * page ("No game here"); switched-off games show a short note. Staff see
 * every game. Rules: @khelghar/platform/game-access. Only paths whose first segment is a game's
 * slug do any work here.
 */

import { type Access, accessFor } from "@khelghar/platform/game-access";
import { GAMES } from "@khelghar/platform/games";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

const SLUGS = new Set(GAMES.map((g) => g.slug));

export async function proxy(request: NextRequest) {
  const slug = request.nextUrl.pathname.split("/")[1] ?? "";
  if (!SLUGS.has(slug)) return NextResponse.next();

  let access: Access;
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    access = (await accessFor(session?.user ?? null)).check(slug);
  } catch (e) {
    // Never take the whole site down over the rules: if they can't be read, serve the page.
    console.error("game access check failed", e);
    return NextResponse.next();
  }
  if (access.ok) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/game-unavailable";
  url.search = "";
  url.searchParams.set("why", access.why);
  if (access.why === "off") {
    url.searchParams.set("game", slug);
    if (access.note) url.searchParams.set("note", access.note);
  }
  return NextResponse.rewrite(url);
}

export const config = {
  // Pages only: not the API, Next's own files, or anything with a file extension.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};

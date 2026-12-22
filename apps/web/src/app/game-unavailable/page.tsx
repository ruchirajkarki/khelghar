import { GAMES } from "@khelghar/platform/games";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Not available", robots: { index: false } };

/**
 * Shown in place of a game page by the proxy (proxy.ts): "off" for a game
 * that is switched off for now, "hidden" for one this player can't see,
 * which reads like any missing page so beta games stay unannounced.
 */
type Params = Promise<{ why?: string; game?: string; note?: string }>;

export default function GameUnavailable({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <Message searchParams={searchParams} />
    </Suspense>
  );
}

async function Message({ searchParams }: { searchParams: Params }) {
  const sp = await searchParams;
  const game = GAMES.find((g) => g.slug === sp.game);
  const off = sp.why === "off";

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-16">
      <h1 className="text-3xl sm:text-4xl">
        {off ? `${game?.name ?? "This game"} is switched off for now` : "No game here"}
      </h1>
      <p className="mt-4 text-muted">
        {off
          ? sp.note || "It is being worked on and will be back soon."
          : "There's no game at this address. It may have moved, or it isn't open yet."}
      </p>
      <Link
        href="/"
        className="mt-8 inline-block font-medium underline underline-offset-4 hover:text-accent"
      >
        See all games
      </Link>
    </main>
  );
}

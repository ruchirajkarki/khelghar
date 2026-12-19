import type { Metadata } from "next";
import Link from "next/link";
import { MokshapatGame } from "./mokshapat-game";

export const metadata: Metadata = {
  title: "Mokshapat",
  description: "Snakes and ladders as it began: a board of good and bad deeds. Play with friends or bots.",
};

export default function MokshapatPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Mokshapat</h1>
        <p className="text-muted">
          Snakes and ladders as it began: virtues lift you up, vices pull you down. First to Moksha wins.
        </p>
      </div>
      <MokshapatGame />
    </main>
  );
}

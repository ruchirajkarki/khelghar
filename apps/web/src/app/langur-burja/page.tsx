import type { Metadata } from "next";
import Link from "next/link";
import { LangurBurjaGame } from "./langur-burja-game";

export const metadata: Metadata = {
  title: "Langur Burja",
  description: "The Dashain dice game, for play points only. Play with friends or bots.",
};

export default function LangurBurjaPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Langur Burja</h1>
        <p className="text-muted">
          The Dashain dice game. Bet play points on the symbols and roll. Never real money.
        </p>
      </div>
      <LangurBurjaGame />
    </main>
  );
}

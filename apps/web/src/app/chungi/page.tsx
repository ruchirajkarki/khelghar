import type { Metadata } from "next";
import Link from "next/link";
import { ChungiGame } from "./chungi-game";

export const metadata: Metadata = {
  title: "Chungi",
  description: "Keep the rubber-band chungi in the air. Kick, knee, heel kick, and beat your best or your friends.",
};

export default function ChungiPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Chungi</h1>
        <p className="text-muted">
          Keep the rubber-band ball up with your feet. It gets faster with every kick.
        </p>
      </div>
      <ChungiGame />
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { DandiBiyoGame } from "./dandi-biyo-game";

export const metadata: Metadata = {
  title: "Dandi Biyo",
  description: "The village stick-and-peg game. Flick the biyo, whack it in the air, and dodge the catch. Alone for distance or with friends.",
};

export default function DandiBiyoPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Dandi Biyo</h1>
        <p className="text-muted">
          Flick the biyo out of the dulo, then whack it as far as you can. Timing is everything.
        </p>
      </div>
      <DandiBiyoGame />
    </main>
  );
}

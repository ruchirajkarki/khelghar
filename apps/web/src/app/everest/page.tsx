import type { Metadata } from "next";
import Link from "next/link";
import { EverestGame } from "./everest-game";

export const metadata: Metadata = {
  title: "Everest Climb",
  description: "A co-op climb up the South Col route. Share oxygen, fix ropes, read the weather, reach the top together.",
};

export default function EverestPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Everest Climb</h1>
        <p className="text-muted">
          Lead a team of four up the South Col route. Each climber has a job, and the team only makes it together.
        </p>
      </div>
      <EverestGame />
    </main>
  );
}

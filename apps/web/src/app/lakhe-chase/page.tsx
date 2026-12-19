import type { Metadata } from "next";
import Link from "next/link";
import { LakheChaseGame } from "./lakhe-game";

export const metadata: Metadata = {
  title: "Lakhe chase",
  description:
    "Festival tag through old Newari streets. One player is the Lakhe, the masked dancer; everyone else runs, dodges and grabs sweets.",
};

export default function LakheChasePage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Lakhe chase</h1>
        <p className="text-muted">
          The Lakhe is loose in the festival streets. Run, dodge through the lanes and grab sweets. Get caught, and you
          join the chase.
        </p>
      </div>
      <LakheChaseGame />
    </main>
  );
}

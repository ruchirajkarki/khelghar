import type { Metadata } from "next";
import Link from "next/link";
import { MaskDanceGame } from "./mask-dance-game";

export const metadata: Metadata = {
  title: "Mask Dance",
  description: "A Newari mask dance rhythm game: tap in time to the dhime drums and cymbals.",
};

export default function MaskDancePage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
      <div className="mb-4">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Mask Dance</h1>
        <p className="text-muted">
          The dhime drums and cymbals play. Tap in time and your masked dancer spins and leaps for the Indra Jatra crowd.
        </p>
      </div>
      <MaskDanceGame />
    </main>
  );
}

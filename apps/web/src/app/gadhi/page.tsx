import type { Metadata } from "next";
import Link from "next/link";
import { GadhiGame } from "./gadhi-game";

export const metadata: Metadata = {
  title: "Gadhi",
  description: "A hill-fort strategy game: grow a hill village, gather rice, timber, stone and salt, and hold the ridge with forts and khukuri soldiers.",
};

export default function GadhiPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Gadhi</h1>
        <p className="text-muted">Grow a hill village, raise forts on the ridge, and hold the high ground.</p>
      </div>
      <GadhiGame />
    </main>
  );
}

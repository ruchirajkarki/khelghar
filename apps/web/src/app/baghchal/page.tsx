import type { Metadata } from "next";
import Link from "next/link";
import { BaghchalPlay } from "./baghchal-play";

export const metadata: Metadata = {
  title: "Baghchal",
  description: "Tigers and goats, the classic board game from Nepal.",
};

export default function BaghchalPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <Link href="/" className="text-sm text-muted hover:text-fg">
            ← All games
          </Link>
          <h1 className="mt-1 text-3xl font-bold">Baghchal</h1>
          <p className="text-muted">
            4 tigers against 20 goats. Play the computer, a friend, or anyone online.
          </p>
        </div>
      </div>
      <BaghchalPlay />
    </main>
  );
}

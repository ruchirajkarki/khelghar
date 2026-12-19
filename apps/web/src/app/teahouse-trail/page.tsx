import type { Metadata } from "next";
import Link from "next/link";
import { TeahouseGame } from "./teahouse-game";

export const metadata: Metadata = {
  title: "Teahouse Trail",
  description: "A trekking lodge tycoon: grow one little teahouse into a chain of lodges up a mountain trail.",
};

export default function TeahouseTrailPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-6 sm:px-4">
      <div className="mb-4">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Teahouse Trail</h1>
        <p className="text-muted">
          Grow a little teahouse into a chain of lodges up the trail. Feed the trekkers, keep the showers hot and look after your porters.
        </p>
      </div>
      <TeahouseGame />
    </main>
  );
}

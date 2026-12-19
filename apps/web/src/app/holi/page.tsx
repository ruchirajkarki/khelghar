import type { Metadata } from "next";
import Link from "next/link";
import { HoliGame } from "./holi-game";

export const metadata: Metadata = {
  title: "Holi Colour Battle",
  description: "Two teams, one Kathmandu square, three minutes. Cover the ground in your colour.",
};

export default function HoliPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Holi Colour Battle</h1>
        <p className="text-muted">
          Two teams, one square, three minutes. Splash colour with pichkaris and balloons; the team that covers more ground wins.
        </p>
      </div>
      <HoliGame />
    </main>
  );
}

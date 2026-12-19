import type { Metadata } from "next";
import Link from "next/link";
import { ParaglidingGame } from "./paragliding-game";

export const metadata: Metadata = {
  title: "Pokhara Paragliding",
  description:
    "Launch from Sarangkot, ride thermals, dodge birds and clouds, and land on the target by Phewa Lake. Solo or race your friends in the same sky.",
};

export default function ParaglidingPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Pokhara Paragliding</h1>
        <p className="text-muted">
          Launch from Sarangkot, climb in thermals, dodge the birds and land on the target by Phewa Lake.
        </p>
      </div>
      <ParaglidingGame />
    </main>
  );
}

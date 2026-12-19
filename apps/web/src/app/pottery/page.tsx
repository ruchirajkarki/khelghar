import type { Metadata } from "next";
import Link from "next/link";
import { PotteryGame } from "./pottery-game";

export const metadata: Metadata = {
  title: "Mato",
  description: "A calm pottery wheel game set in Bhaktapur's pottery square: shape the clay, fire it under straw, paint it.",
};

export default function PotteryPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      <div className="mb-4">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">
          Mato <span className="text-xl font-normal text-muted">माटो</span>
        </h1>
        <p className="text-muted">
          A potter&apos;s wheel in Bhaktapur&apos;s pottery square. Shape the clay to each customer&apos;s order, fire it
          under straw and paint it.
        </p>
      </div>
      <PotteryGame />
    </main>
  );
}

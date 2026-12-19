import type { Metadata } from "next";
import Link from "next/link";
import { DrawGuessGame } from "./draw-guess-game";

export const metadata: Metadata = {
  title: "Draw and guess",
  description: "One friend draws a word from Nepal, everyone else races to guess it.",
};

export default function DrawGuessPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Draw and guess</h1>
        <p className="text-muted">
          Momo, Dharahara, load shedding: one friend draws, everyone else guesses in the chat.
        </p>
      </div>
      <DrawGuessGame />
    </main>
  );
}

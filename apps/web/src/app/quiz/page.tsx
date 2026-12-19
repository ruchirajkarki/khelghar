import type { Metadata } from "next";
import Link from "next/link";
import { QuizGame } from "./quiz-game";

export const metadata: Metadata = {
  title: "Nepal Quiz Battle",
  description: "Ten quick questions about Nepal. Play with 2 to 8 friends: faster right answers score more.",
};

export default function QuizPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Nepal Quiz Battle</h1>
        <p className="text-muted">
          Ten quick questions about Nepal, played with 2 to 8 friends. Faster right answers score more.
        </p>
      </div>
      <QuizGame />
    </main>
  );
}

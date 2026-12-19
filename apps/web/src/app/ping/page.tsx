import type { Metadata } from "next";
import Link from "next/link";
import { PingGame } from "./ping-game";

export const metadata: Metadata = {
  title: "Dashain Ping",
  description: "Swing the Dashain bamboo ping to the beat. Race your friends to swing highest in 30 seconds.",
};

export default function PingPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Dashain Ping</h1>
        <p className="text-muted">
          Tap on the beat to swing higher. Thirty seconds, highest swing wins.
        </p>
      </div>
      <PingGame />
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { RaftingGame } from "./rafting-game";

export const metadata: Metadata = {
  title: "Trishuli Rafting",
  description: "Share a raft on the Trishuli with friends or bots. Paddle together to steer through rapids, rocks and whirlpools.",
};

export default function RaftingPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-6 sm:px-4 sm:py-8">
      <div className="mb-4 sm:mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 font-heading text-3xl font-bold">Trishuli Rafting</h1>
        <p className="text-muted">
          Four paddles, one raft. Paddle together to steer through the rapids, and pull back anyone who falls in.
        </p>
      </div>
      <RaftingGame />
    </main>
  );
}

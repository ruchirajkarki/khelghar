import type { Metadata } from "next";
import Link from "next/link";
import { RmcsGame } from "./rmcs-game";

export const metadata: Metadata = {
  title: "Raja Mantri Chor Sipahi",
  description: "The chits game from school, played online with friends.",
};

export default function RmcsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Raja Mantri Chor Sipahi</h1>
        <p className="text-muted">
          The chits game, online with friends. Bots fill any empty seats.
        </p>
      </div>
      <RmcsGame />
    </main>
  );
}

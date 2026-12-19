import type { Metadata } from "next";
import Link from "next/link";
import { MomoShopGame } from "./momo-game";

export const metadata: Metadata = {
  title: "Momo Shop Rush",
  description: "Run a busy momo shop alone or with up to 3 friends: fold, steam, fry and serve before the customers walk out.",
};

export default function MomoShopPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Momo Shop Rush</h1>
        <p className="text-muted">
          Fold, steam, fry and serve momo before the customers lose patience. Alone, or with up to 3 friends.
        </p>
      </div>
      <MomoShopGame />
    </main>
  );
}

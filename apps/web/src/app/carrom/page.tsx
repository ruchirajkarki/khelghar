import type { Metadata } from "next";
import Link from "next/link";
import { CarromGame } from "./carrom-game";

export const metadata: Metadata = {
  title: "Carrom",
  description: "Flick the striker, pot your coins, chase the queen. Carrom for 2 or 4, online with friends or against bots, with rules you can change.",
};

export default function CarromPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Carrom</h1>
        <p className="text-muted">
          The board from every chautari and hostel common room. Flick the striker, pot your coins, chase the queen.
        </p>
      </div>
      <CarromGame />
    </main>
  );
}

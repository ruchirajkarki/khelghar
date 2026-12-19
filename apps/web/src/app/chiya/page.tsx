import type { Metadata } from "next";
import Link from "next/link";
import { ChiyaGame } from "./chiya-game";

export const metadata: Metadata = {
  title: "Chiya Pasal",
  description: "Grow one roadside tea stall into a café. Serve chiya to students, drivers and office folks.",
};

export default function ChiyaPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-3 py-6 sm:px-4">
      <div className="mb-4">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">
          Chiya Pasal <span className="font-normal text-muted">चिया पसल</span>
        </h1>
        <p className="text-muted">
          Start with one kettle on a roadside cart. Pour chiya for students, drivers and office folks, add stoves, samosa and
          sel roti, and grow into a café. Your stoves keep brewing while you&apos;re away.
        </p>
      </div>
      <ChiyaGame />
      <p className="mt-6 text-center text-xs text-muted">Rupees here are play money only. They can&apos;t be bought or cashed out.</p>
    </main>
  );
}

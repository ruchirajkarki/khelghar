import type { Metadata } from "next";
import Link from "next/link";
import { LukamariGame } from "./lukamari-game";

export const metadata: Metadata = {
  title: "Lukamari",
  description: "Hide and seek in an old Newari courtyard. Disguise as a pot, a pigeon or a sleeping dog, or be the seeker.",
};

export default function LukamariPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Lukamari</h1>
        <p className="text-muted">Hide and seek in an old Newari courtyard. Blend in, stay still, or find them all.</p>
      </div>
      <LukamariGame />
    </main>
  );
}

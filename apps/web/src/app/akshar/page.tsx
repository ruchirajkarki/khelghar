import type { Metadata } from "next";
import Link from "next/link";
import { AksharGame } from "./akshar-game";

export const metadata: Metadata = {
  title: "Akshar",
  description: "The daily Nepali word puzzle. One word a day, six tries.",
};

export default function AksharPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-3 py-6 sm:px-4">
      <div className="mb-4">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">
          Akshar <span className="font-normal text-muted">अक्षर</span>
        </h1>
        <p className="text-muted">Guess the day&apos;s Nepali word in six tries. Everyone gets the same word.</p>
      </div>
      <AksharGame />
      <p className="mt-6 text-center text-xs text-muted">
        Word list from the Nepali spell-check dictionary by Madan Puraskar Pustakalaya (LGPL 2.1).{" "}
        <Link href="/credits#akshar" className="underline hover:text-fg">
          Credits and licenses
        </Link>
      </p>
    </main>
  );
}

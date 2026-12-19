import type { Metadata } from "next";
import Link from "next/link";
import { TiharLightsLoader } from "./tihar-lights-loader";

export const metadata: Metadata = {
  title: "Tihar Lights",
  description: "A calm logic puzzle: string lights between the houses until every diyo glows. A new puzzle every day.",
};

export default function TiharLightsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Tihar Lights</h1>
        <p className="text-muted">
          String lights between the houses until every diyo glows. A new puzzle every day.
        </p>
      </div>
      <TiharLightsLoader />
    </main>
  );
}

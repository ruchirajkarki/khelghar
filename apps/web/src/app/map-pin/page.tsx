import type { Metadata } from "next";
import Link from "next/link";
import { MapPinLoader } from "./map-pin-loader";

export const metadata: Metadata = {
  title: "Drop the Pin: Nepal",
  description:
    "The game names a district, peak, lake or temple. Tap where it is on a blank map of Nepal. A new daily set every day, or race your friends.",
};

export default function MapPinPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Drop the Pin: Nepal</h1>
        <p className="text-muted">
          A district, a peak, a lake or a temple: tap where it is on the blank map. Closest pin wins.
        </p>
      </div>
      <MapPinLoader />
    </main>
  );
}

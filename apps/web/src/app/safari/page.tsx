import type { Metadata } from "next";
import Link from "next/link";
import { SafariLoader } from "./safari-loader";

export const metadata: Metadata = {
  title: "Chitwan Safari",
  description:
    "Ride a jeep through Chitwan National Park and photograph rhinos, gharials, peacocks and, if you're lucky, a tiger. A new safari every day.",
};

export default function SafariPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Chitwan Safari</h1>
        <p className="text-muted">
          Ride through the jungle with your camera. Catch each animal at its best moment; rarer animals score more.
        </p>
      </div>
      <SafariLoader />
    </main>
  );
}

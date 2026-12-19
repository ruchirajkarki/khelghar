import type { Metadata } from "next";
import Link from "next/link";
import { YatraLoader } from "./yatra-loader";

export const metadata: Metadata = {
  title: "Yatra",
  description: "A low-poly 3D village adventure: make a home in a Bandipur-style hill village, gather, build and get to know your neighbours.",
};

export default function YatraPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-6 sm:px-4">
      <div className="mb-4">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">
          Yatra <span className="text-xl font-normal text-muted">यात्रा</span>
        </h1>
        <p className="text-muted">
          Make a home in a hill village. Gather, build up your little mud hut and get to know the neighbours, who remember you.
        </p>
      </div>
      <YatraLoader />
    </main>
  );
}

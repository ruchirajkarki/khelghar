import type { Metadata } from "next";
import Link from "next/link";
import { AntakshariGame } from "./antakshari-game";

export const metadata: Metadata = {
  title: "Antakshari",
  description: "Sing a song from the last letter, online with friends and family over voice chat.",
};

export default function AntakshariPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Antakshari</h1>
        <p className="text-muted">
          Sing a song that starts with your letter. Friends vote, and your song&apos;s last letter
          goes to the next singer.
        </p>
      </div>
      <AntakshariGame />
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ChariotGame } from "./chariot-game";

export const metadata: Metadata = {
  title: "Chariot Pull",
  description:
    "Pull the tall festival chariot through the old lanes of Patan together. Pull on the beat, steer at the corners, hold under the low wires.",
};

export default function ChariotPullPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <div className="mb-6">
        <Link href="/" className="text-sm text-muted hover:text-fg">
          ← All games
        </Link>
        <h1 className="mt-1 text-3xl font-bold">Chariot Pull</h1>
        <p className="text-muted">
          Pull the festival chariot from Pulchowk through Patan as one team. Pull on the beat, steer
          at the corners, and hold while helpers lift the low wires.
        </p>
      </div>
      <ChariotGame />
    </main>
  );
}

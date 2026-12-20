import type { Metadata } from "next";
import Link from "next/link";
import { GamePage } from "@/components/game-page";
import { AksharGame } from "./akshar-game";

export const metadata: Metadata = {
  title: "Akshar",
  description: "The daily Nepali word puzzle. One word a day, six tries.",
};

export default function AksharPage() {
  return (
    <GamePage
      title="Akshar"
      native="अक्षर"
      blurb={<>Guess the day&apos;s Nepali word in six tries. Everyone gets the same word.</>}
      width="xl"
      after={
        <p className="mt-6 text-center text-xs text-muted">
          Word list from the Nepali spell-check dictionary by Madan Puraskar Pustakalaya (LGPL 2.1).{" "}
          <Link href="/credits#akshar" className="underline hover:text-fg">
            Credits and licenses
          </Link>
        </p>
      }
    >
      <AksharGame />
    </GamePage>
  );
}

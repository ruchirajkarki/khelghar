import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { DandiBiyoGame } from "./dandi-biyo-game";

export const metadata: Metadata = {
  title: "Dandi Biyo",
  description:
    "The village stick-and-peg game. Flick the biyo, whack it in the air, and dodge the catch. Alone for distance or with friends.",
};

export default function DandiBiyoPage() {
  return (
    <GamePage
      title="Dandi Biyo"
      blurb="Flick the biyo out of the dulo, then whack it as far as you can. Timing is everything."
    >
      <DandiBiyoGame />
    </GamePage>
  );
}

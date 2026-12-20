import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { ParaglidingGame } from "./paragliding-game";

export const metadata: Metadata = {
  title: "Pokhara Paragliding",
  description:
    "Launch from Sarangkot, ride thermals, dodge birds and clouds, and land on the target by Phewa Lake. Solo or race your friends in the same sky.",
};

export default function ParaglidingPage() {
  return (
    <GamePage
      title="Pokhara Paragliding"
      blurb="Launch from Sarangkot, climb in thermals, dodge the birds and land on the target by Phewa Lake."
    >
      <ParaglidingGame />
    </GamePage>
  );
}

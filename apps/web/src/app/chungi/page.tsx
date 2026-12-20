import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { ChungiGame } from "./chungi-game";

export const metadata: Metadata = {
  title: "Chungi",
  description:
    "Keep the rubber-band chungi in the air. Kick, knee, heel kick, and beat your best or your friends.",
};

export default function ChungiPage() {
  return (
    <GamePage
      title="Chungi"
      blurb="Keep the rubber-band ball up with your feet. It gets faster with every kick."
    >
      <ChungiGame />
    </GamePage>
  );
}

import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { BaghchalPlay } from "./baghchal-play";

export const metadata: Metadata = {
  title: "Baghchal",
  description: "Tigers and goats, the classic board game from Nepal.",
};

export default function BaghchalPage() {
  return (
    <GamePage
      title="Baghchal"
      blurb="4 tigers against 20 goats. Play the computer, a friend, or anyone online."
    >
      <BaghchalPlay />
    </GamePage>
  );
}

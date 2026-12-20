import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { MaskDanceGame } from "./mask-dance-game";

export const metadata: Metadata = {
  title: "Mask Dance",
  description: "A Newari mask dance rhythm game: tap in time to the dhime drums and cymbals.",
};

export default function MaskDancePage() {
  return (
    <GamePage
      title="Mask Dance"
      blurb="The dhime drums and cymbals play. Tap in time and your masked dancer spins and leaps for the Indra Jatra crowd."
      width="5xl"
    >
      <MaskDanceGame />
    </GamePage>
  );
}

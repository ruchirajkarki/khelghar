import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { KhukuriKingdomsGame } from "./kingdoms-game";

export const metadata: Metadata = {
  title: "Khukuri Kingdoms",
  description:
    "A hill-fort strategy game: grow a hill village, gather rice, timber, stone and salt, and hold the ridge with forts and khukuri soldiers.",
};

export default function KhukuriKingdomsPage() {
  return (
    <GamePage
      title="Khukuri Kingdoms"
      blurb="Grow a hill village, raise forts on the ridge, and hold the high ground."
    >
      <KhukuriKingdomsGame />
    </GamePage>
  );
}

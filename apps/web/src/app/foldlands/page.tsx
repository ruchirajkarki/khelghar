import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { FoldlandsLoader } from "./foldlands-loader";

export const metadata: Metadata = {
  title: "Foldlands",
  description:
    "The map is paper. Fold it and far-off roads touch, so a courier can carry letters between the day side and the night side.",
};

export default function FoldlandsPage() {
  return (
    <GamePage
      title="Foldlands"
      blurb="The map is paper. Fold it until two roads meet, and carry the letter across."
    >
      <FoldlandsLoader />
    </GamePage>
  );
}

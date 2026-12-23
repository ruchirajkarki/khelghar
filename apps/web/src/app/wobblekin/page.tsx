import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { WobblekinLoader } from "./wobblekin-loader";

export const metadata: Metadata = {
  title: "Wobblekin",
  description:
    "Breed soft little creatures that have never walked before. Race them, nest two you like, and watch their children learn to cross dunes, streams and gaps by real physics.",
};

export default function WobblekinPage() {
  return (
    <GamePage
      title="Wobblekin"
      blurb="These creatures have never walked before. Race them, put two you like in the nest, and see what their children can do."
    >
      <WobblekinLoader />
    </GamePage>
  );
}

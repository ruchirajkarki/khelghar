import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { TubWarLoader } from "./tub-war-loader";

export const metadata: Metadata = {
  title: "Tin Tide",
  description:
    "A sea battle in a bathtub, and the sea is your weapon. Push real waves with your hand to carry your tin ships, swamp the clockwork pirates and surf your way down to the sea.",
};

export default function TubWarPage() {
  return (
    <GamePage
      title="Tin Tide"
      blurb="A sea battle in a bathtub, and the sea is your weapon. Your ships fight on their own; you push the water."
    >
      <TubWarLoader />
    </GamePage>
  );
}

import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { SlipawayLoader } from "./slipaway-loader";

export const metadata: Metadata = {
  title: "Slipaway",
  description:
    "You're an octopus, breaking out of an aquarium tonight. Pour through gaps, cross the ceiling, steal the keys, and become whatever you're sitting on when the torch comes round.",
};

export default function SlipawayPage() {
  return (
    <GamePage
      title="Slipaway"
      blurb="You're an octopus. Tonight you're breaking out of the aquarium."
      width="max-w-6xl"
    >
      <SlipawayLoader />
    </GamePage>
  );
}

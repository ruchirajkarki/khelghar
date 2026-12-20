import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { MapPinLoader } from "./map-pin-loader";

export const metadata: Metadata = {
  title: "Drop the Pin: Nepal",
  description:
    "The game names a district, peak, lake or temple. Tap where it is on a blank map of Nepal. A new daily set every day, or race your friends.",
};

export default function MapPinPage() {
  return (
    <GamePage
      title="Drop the Pin: Nepal"
      blurb="A district, a peak, a lake or a temple: tap where it is on the blank map. Closest pin wins."
    >
      <MapPinLoader />
    </GamePage>
  );
}

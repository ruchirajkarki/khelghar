import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { SafariLoader } from "./safari-loader";

export const metadata: Metadata = {
  title: "Chitwan Safari",
  description:
    "Ride a jeep through Chitwan National Park and photograph rhinos, gharials, peacocks and, if you're lucky, a tiger. A new safari every day.",
};

export default function SafariPage() {
  return (
    <GamePage
      title="Chitwan Safari"
      blurb="Ride through the jungle with your camera. Catch each animal at its best moment; rarer animals score more."
    >
      <SafariLoader />
    </GamePage>
  );
}

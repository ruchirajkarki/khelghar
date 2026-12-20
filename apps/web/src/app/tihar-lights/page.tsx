import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { TiharLightsLoader } from "./tihar-lights-loader";

export const metadata: Metadata = {
  title: "Tihar Lights",
  description:
    "A calm logic puzzle: string lights between the houses until every diyo glows. A new puzzle every day.",
};

export default function TiharLightsPage() {
  return (
    <GamePage
      title="Tihar Lights"
      blurb="String lights between the houses until every diyo glows. A new puzzle every day."
    >
      <TiharLightsLoader />
    </GamePage>
  );
}

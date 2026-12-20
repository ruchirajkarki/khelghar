import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { HoliGame } from "./holi-game";

export const metadata: Metadata = {
  title: "Holi Colour Battle",
  description: "Two teams, one Kathmandu square, three minutes. Cover the ground in your colour.",
};

export default function HoliPage() {
  return (
    <GamePage
      title="Holi Colour Battle"
      blurb="Two teams, one square, three minutes. Splash colour with pichkaris and balloons; the team that covers more ground wins."
    >
      <HoliGame />
    </GamePage>
  );
}

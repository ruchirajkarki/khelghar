import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { CarromGame } from "./carrom-game";

export const metadata: Metadata = {
  title: "Carrom",
  description:
    "Flick the striker, pot your coins, chase the queen. Carrom for 2 or 4, online with friends or against bots, with rules you can change.",
};

export default function CarromPage() {
  return (
    <GamePage
      title="Carrom"
      blurb="The board from every chautari and hostel common room. Flick the striker, pot your coins, chase the queen."
    >
      <CarromGame />
    </GamePage>
  );
}

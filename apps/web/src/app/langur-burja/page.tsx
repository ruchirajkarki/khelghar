import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { LangurBurjaGame } from "./langur-burja-game";

export const metadata: Metadata = {
  title: "Langur Burja",
  description: "The Dashain dice game, for play points only. Play with friends or bots.",
};

export default function LangurBurjaPage() {
  return (
    <GamePage
      title="Langur Burja"
      blurb="The Dashain dice game. Bet play points on the symbols and roll. Never real money."
    >
      <LangurBurjaGame />
    </GamePage>
  );
}

import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { MokshapatGame } from "./mokshapat-game";

export const metadata: Metadata = {
  title: "Mokshapat",
  description:
    "Snakes and ladders as it began: a board of good and bad deeds. Play with friends or bots.",
};

export default function MokshapatPage() {
  return (
    <GamePage
      title="Mokshapat"
      blurb="Snakes and ladders as it began: virtues lift you up, vices pull you down. First to Moksha wins."
    >
      <MokshapatGame />
    </GamePage>
  );
}

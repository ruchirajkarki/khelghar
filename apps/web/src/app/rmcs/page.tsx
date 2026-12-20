import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { RmcsGame } from "./rmcs-game";

export const metadata: Metadata = {
  title: "Raja Mantri Chor Sipahi",
  description: "The chits game from school, played online with friends.",
};

export default function RmcsPage() {
  return (
    <GamePage
      title="Raja Mantri Chor Sipahi"
      blurb="The chits game, online with friends. Bots fill any empty seats."
    >
      <RmcsGame />
    </GamePage>
  );
}

import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { EverestGame } from "./everest-game";

export const metadata: Metadata = {
  title: "Everest Climb",
  description:
    "A co-op climb up the South Col route. Share oxygen, fix ropes, read the weather, reach the top together.",
};

export default function EverestPage() {
  return (
    <GamePage
      title="Everest Climb"
      blurb="Lead a team of four up the South Col route. Each climber has a job, and the team only makes it together."
    >
      <EverestGame />
    </GamePage>
  );
}

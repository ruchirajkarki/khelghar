import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { LakheChaseGame } from "./lakhe-game";

export const metadata: Metadata = {
  title: "Lakhe chase",
  description:
    "Festival tag through old Newari streets. One player is the Lakhe, the masked dancer; everyone else runs, dodges and grabs sweets.",
};

export default function LakheChasePage() {
  return (
    <GamePage
      title="Lakhe chase"
      blurb="The Lakhe is loose in the festival streets. Run, dodge through the lanes and grab sweets. Get caught, and you join the chase."
    >
      <LakheChaseGame />
    </GamePage>
  );
}

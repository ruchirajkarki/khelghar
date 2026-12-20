import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { ChariotGame } from "./chariot-game";

export const metadata: Metadata = {
  title: "Chariot Pull",
  description:
    "Pull the tall festival chariot through the old lanes of Patan together. Pull on the beat, steer at the corners, hold under the low wires.",
};

export default function ChariotPullPage() {
  return (
    <GamePage
      title="Chariot Pull"
      blurb="Pull the festival chariot from Pulchowk through Patan as one team. Pull on the beat, steer at the corners, and hold while helpers lift the low wires."
    >
      <ChariotGame />
    </GamePage>
  );
}

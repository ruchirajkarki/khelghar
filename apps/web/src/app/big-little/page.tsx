import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { BigLittleLoader } from "./big-little-loader";

export const metadata: Metadata = {
  title: "Big Little",
  description:
    "A 3D platform adventure with one borrowed whistle. Be as small as a beetle or as big as a house, keep your speed when you change, and get a harbour town's treasures back.",
};

export default function BigLittlePage() {
  return (
    <GamePage
      title="Big Little"
      blurb="One borrowed whistle, three sizes. Somebody is shrinking the town's treasures; go and get them back."
    >
      <BigLittleLoader />
    </GamePage>
  );
}

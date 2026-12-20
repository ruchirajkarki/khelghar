import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { TeahouseGame } from "./teahouse-game";

export const metadata: Metadata = {
  title: "Teahouse Trail",
  description:
    "A trekking lodge tycoon: grow one little teahouse into a chain of lodges up a mountain trail.",
};

export default function TeahouseTrailPage() {
  return (
    <GamePage
      title="Teahouse Trail"
      blurb="Grow a little teahouse into a chain of lodges up the trail. Feed the trekkers, keep the showers hot and look after your porters."
    >
      <TeahouseGame />
    </GamePage>
  );
}

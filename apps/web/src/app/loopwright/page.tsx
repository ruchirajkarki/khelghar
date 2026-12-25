import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { LoopwrightLoader } from "./loopwright-loader";

export const metadata: Metadata = {
  title: "Half a Coaster",
  description:
    "You're in the front car and the track ends just ahead. Draw the rest while you ride it: hills, loops, corkscrews and jumps, with a train full of passengers behind you.",
};

export default function LoopwrightPage() {
  return (
    <GamePage
      title="Half a Coaster"
      blurb="You're in the front car, and the track ends just ahead. Draw the rest of it while you ride."
    >
      <LoopwrightLoader />
    </GamePage>
  );
}

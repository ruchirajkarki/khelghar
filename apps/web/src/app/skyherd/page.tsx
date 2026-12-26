import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { SkyherdLoader } from "./skyherd-loader";

export const metadata: Metadata = {
  title: "Skyherd",
  description:
    "You're a shepherd in the sky, on the back of a great bird, and your flock is made of clouds. Drive them home over a dry valley and bring the rain.",
};

export default function SkyherdPage() {
  return (
    <GamePage
      title="Skyherd"
      blurb="Your flock is made of clouds. Fly behind them, keep them together, and drive them home to make it rain."
    >
      <SkyherdLoader />
    </GamePage>
  );
}

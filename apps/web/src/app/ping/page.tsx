import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { PingGame } from "./ping-game";

export const metadata: Metadata = {
  title: "Dashain Ping",
  description:
    "Swing the Dashain bamboo ping to the beat. Race your friends to swing highest in 30 seconds.",
};

export default function PingPage() {
  return (
    <GamePage
      title="Dashain Ping"
      blurb="Tap on the beat to swing higher. Thirty seconds, highest swing wins."
    >
      <PingGame />
    </GamePage>
  );
}

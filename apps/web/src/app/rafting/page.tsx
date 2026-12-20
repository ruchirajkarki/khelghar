import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { RaftingGame } from "./rafting-game";

export const metadata: Metadata = {
  title: "Trishuli Rafting",
  description:
    "Share a raft on the Trishuli with friends or bots. Paddle together to steer through rapids, rocks and whirlpools.",
};

export default function RaftingPage() {
  return (
    <GamePage
      title="Trishuli Rafting"
      blurb="Four paddles, one raft. Paddle together to steer through the rapids, and pull back anyone who falls in."
      width="5xl"
    >
      <RaftingGame />
    </GamePage>
  );
}

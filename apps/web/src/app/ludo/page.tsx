import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { LudoGame } from "./ludo-game";

export const metadata: Metadata = {
  title: "Ludo",
  description:
    "Ludo with your own house rules: 2 to 4 players, partners, blocks, safe squares. Play solo against bots, with friends by code, or quick play.",
};

export default function LudoPage() {
  return (
    <GamePage
      title="Ludo"
      native="लुडो"
      blurb="Race four tokens round the board and home before anyone else. Capture rivals, play by your own house rules, alone against bots or with friends."
    >
      <LudoGame />
    </GamePage>
  );
}

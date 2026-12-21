import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { LegionClaimGame } from "./legion-claim-game";

export const metadata: Metadata = {
  title: "Legion Claim",
  description:
    "Start as a single Level 1 fighter in a 4800x4800 open arena. Defeat enemies to claim them, slay rival commanders to swallow their armies, and ascend to Level 30.",
};

export default function LegionClaimPage() {
  return (
    <GamePage
      title="Legion Claim"
      width="6xl"
      blurb="Start alone at Level 1. Defeated foes rise in your colours, slain rival commanders surrender their entire army, and merging 3 identical fighters ascends all the way to Level 30."
    >
      <LegionClaimGame />
    </GamePage>
  );
}

import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { SandhookLoader } from "./sandhook-loader";

export const metadata: Metadata = {
  title: "Sandhook",
  description:
    "Hook a beast the size of a ship and ride the dunes behind it on a board. Swing wide, climb aboard, and pull the old iron out of its hide.",
};

export default function SandhookPage() {
  return (
    <GamePage
      title="Sandhook"
      blurb="Hook a beast the size of a ship, ride the dunes behind it, climb on, and pull the old iron out."
    >
      <SandhookLoader />
    </GamePage>
  );
}

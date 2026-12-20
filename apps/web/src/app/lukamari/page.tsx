import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { LukamariGame } from "./lukamari-game";

export const metadata: Metadata = {
  title: "Lukamari",
  description:
    "Hide and seek in an old Newari courtyard. Disguise as a pot, a pigeon or a sleeping dog, or be the seeker.",
};

export default function LukamariPage() {
  return (
    <GamePage
      title="Lukamari"
      blurb="Hide and seek in an old Newari courtyard. Blend in, stay still, or find them all."
    >
      <LukamariGame />
    </GamePage>
  );
}

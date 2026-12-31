import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { FirstContactLoader } from "./first-contact-loader";

export const metadata: Metadata = {
  title: "First Contact",
  description:
    "A visitor docks at your station, speaking a language nobody has heard. Try things, listen to what it calls them, and learn enough to answer it.",
};

export default function FirstContactPage() {
  return (
    <GamePage
      title="First Contact"
      blurb="A visitor has docked, and nobody speaks its language. Try things, listen, and learn its eight words."
    >
      <FirstContactLoader />
    </GamePage>
  );
}

import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { SwingbackLoader } from "./swingback-loader";

export const metadata: Metadata = {
  title: "Swingback",
  description:
    "Swing hand over hand through a forest that grows on the back of a walking giant. Let go as it steps and fly twice as far, from its tail to its crown, where your family is calling.",
};

export default function SwingbackPage() {
  return (
    <GamePage
      title="Swingback"
      blurb="A young gibbon, a forest on a walking giant's back, and a family calling from the far end of it. Hold to hang on. Let go to fly."
    >
      <SwingbackLoader />
    </GamePage>
  );
}

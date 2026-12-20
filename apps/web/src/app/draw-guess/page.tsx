import type { Metadata } from "next";
import { GamePage } from "@/components/game-page";
import { DrawGuessGame } from "./draw-guess-game";

export const metadata: Metadata = {
  title: "Draw and guess",
  description: "One friend draws a word from Nepal, everyone else races to guess it.",
};

export default function DrawGuessPage() {
  return (
    <GamePage
      title="Draw and guess"
      blurb="Momo, Dharahara, load shedding: one friend draws, everyone else guesses in the chat."
    >
      <DrawGuessGame />
    </GamePage>
  );
}
